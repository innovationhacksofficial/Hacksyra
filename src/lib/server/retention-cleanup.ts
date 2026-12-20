import "server-only";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toMillis } from "@/lib/domain/dates";
import { audit } from "@/lib/server/audit";
import type { Hackathon } from "@/types";

export const POST_WINNER_RETENTION_DAYS = 3;
export const POST_WINNER_RETENTION_MS = POST_WINNER_RETENTION_DAYS * 24 * 60 * 60 * 1000;

async function deleteRefsInBatches(
  db: FirebaseFirestore.Firestore,
  refs: FirebaseFirestore.DocumentReference[]
): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const batch = db.batch();
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

/**
 * Automatically deletes registration and submission records 3 days after winner announcement
 * (`resultsPublishedAt` / `dataRetentionDeleteAt`), while preserving aggregate stats, winners,
 * certificates, orders, invoices, and payout ledgers.
 */
export async function cleanupExpiredPostWinnerData(now = Date.now()): Promise<{
  hackathonsPurged: number;
  deletedRegistrations: number;
  deletedSubmissions: number;
  deletedSnapshots: number;
}> {
  const db = adminDb();
  const docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  // Paginate past already-purged hackathons so cleanup never permanently starves after 100 events.
  for (let page = 0; page < 10; page++) {
    let q = db
      .collection(COLLECTIONS.HACKATHONS)
      .where("resultsPublished", "==", true)
      .orderBy("updatedAt", "desc")
      .limit(100);
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get();
    if (snap.empty) break;
    docs.push(...snap.docs);
    cursor = snap.docs[snap.docs.length - 1];
    if (snap.docs.length < 100) break;
  }

  let hackathonsPurged = 0;
  let deletedRegistrations = 0;
  let deletedSubmissions = 0;
  let deletedSnapshots = 0;

  for (const hDoc of docs) {
    const h = hDoc.data() as Hackathon;
    if (h.dataPurgedAt) continue;

    let deleteAtMs = toMillis(h.dataRetentionDeleteAt);
    if (!deleteAtMs) {
      let publishedMs = toMillis(h.resultsPublishedAt) ?? toMillis(h.resultsAnnouncementDate);
      if (!publishedMs) {
        const wSnap = await db
          .collection(COLLECTIONS.WINNERS)
          .where("hackathonId", "==", hDoc.id)
          .limit(1)
          .get();
        if (!wSnap.empty) {
          publishedMs = toMillis((wSnap.docs[0].data() as { announcedAt?: never }).announcedAt);
        }
      }
      if (!publishedMs) {
        publishedMs = toMillis(h.updatedAt);
      }
      if (!publishedMs) continue;
      deleteAtMs = publishedMs + POST_WINNER_RETENTION_MS;
    }

    if (now < deleteAtMs) continue;

    // Fetch all registrations, submissions, and snapshots linked to this hackathon
    const [regsSnap, subsSnap, directSnaps] = await Promise.all([
      db.collection(COLLECTIONS.REGISTRATIONS).where("hackathonId", "==", hDoc.id).get(),
      db.collection(COLLECTIONS.SUBMISSIONS).where("hackathonId", "==", hDoc.id).get(),
      db.collection(COLLECTIONS.SUBMISSION_SNAPSHOTS).where("hackathonId", "==", hDoc.id).get(),
    ]);

    const snapshotRefMap = new Map<string, FirebaseFirestore.DocumentReference>();
    directSnaps.docs.forEach((d) => snapshotRefMap.set(d.id, d.ref));
    subsSnap.docs.forEach((d) => {
      const sid = (d.data() as { snapshotId?: string }).snapshotId;
      if (sid && !snapshotRefMap.has(sid)) {
        snapshotRefMap.set(sid, db.collection(COLLECTIONS.SUBMISSION_SNAPSHOTS).doc(sid));
      }
    });

    const [delRegs, delSubs, delSnaps] = await Promise.all([
      deleteRefsInBatches(
        db,
        regsSnap.docs.map((d) => d.ref)
      ),
      deleteRefsInBatches(
        db,
        subsSnap.docs.map((d) => d.ref)
      ),
      deleteRefsInBatches(db, Array.from(snapshotRefMap.values())),
    ]);

    await hDoc.ref.update({
      dataPurgedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await audit({
      actorId: "system",
      action: "hackathon.post_winner_data_purged",
      resource: "hackathons",
      resourceId: hDoc.id,
      metadata: {
        retentionDays: POST_WINNER_RETENTION_DAYS,
        deletedRegistrations: delRegs,
        deletedSubmissions: delSubs,
        deletedSnapshots: delSnaps,
      },
    });

    hackathonsPurged += 1;
    deletedRegistrations += delRegs;
    deletedSubmissions += delSubs;
    deletedSnapshots += delSnaps;
  }

  return {
    hackathonsPurged,
    deletedRegistrations,
    deletedSubmissions,
    deletedSnapshots,
  };
}
