import "server-only";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { publicEnv } from "@/lib/env";
import type { CertificateType, Hackathon } from "@/types";

export type CertificateRecipientTarget = {
  userId: string;
  name: string;
  type: CertificateType;
};

/**
 * Issues lightweight permanent verification records in `certificates/{serial}` without storing
 * binary PDF/image files in the database. Existing `(userId, type)` certificates for the same
 * hackathon are skipped idempotently using a single collection query + chunked batch writes.
 */
export async function issueCertificatesBatch(params: {
  hackathonId: string;
  hackathon: Pick<Hackathon, "name" | "organizerId" | "organizerName">;
  organizerFallbackName?: string;
  issuedAt?: Timestamp | FirebaseFirestore.FieldValue;
  targets: CertificateRecipientTarget[];
}): Promise<{ issued: number; serialByUserId: Map<string, string> }> {
  const db = adminDb();
  const base = publicEnv.appUrl.replace(/\/$/, "");
  const year = new Date().getFullYear();
  const now = FieldValue.serverTimestamp();
  const issuedAt = params.issuedAt ?? now;
  const issuedBy = params.hackathon.organizerName || params.organizerFallbackName || "Innovation Hacks";

  const existingSnap = await db
    .collection(COLLECTIONS.CERTIFICATES)
    .where("hackathonId", "==", params.hackathonId)
    .select("userId", "type")
    .get();

  const existingKeys = new Set<string>();
  const serialByUserId = new Map<string, string>();
  for (const doc of existingSnap.docs) {
    const d = doc.data() as { userId?: string; type?: string };
    if (d.userId && d.type) {
      existingKeys.add(`${d.userId}:${d.type}`);
      if (!serialByUserId.has(d.userId)) serialByUserId.set(d.userId, doc.id);
    }
  }

  const toWrite: Array<{ serial: string; target: CertificateRecipientTarget }> = [];
  for (const target of params.targets) {
    if (!target.userId) continue;
    const key = `${target.userId}:${target.type}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    const serial = `HS-${year}-${nanoid(8).toUpperCase()}`;
    serialByUserId.set(target.userId, serial);
    toWrite.push({ serial, target });
  }

  for (let i = 0; i < toWrite.length; i += 400) {
    const chunk = toWrite.slice(i, i + 400);
    const batch = db.batch();
    for (const { serial, target } of chunk) {
      batch.set(db.collection(COLLECTIONS.CERTIFICATES).doc(serial), {
        id: serial,
        serialNumber: serial,
        hackathonId: params.hackathonId,
        hackathonName: params.hackathon.name,
        organizerId: params.hackathon.organizerId,
        userId: target.userId,
        recipientName: target.name || "Participant",
        type: target.type,
        issuedAt,
        issuedBy,
        verificationUrl: `${base}/verify/${serial}`,
        isRevoked: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
  }

  return { issued: toWrite.length, serialByUserId };
}

/**
 * Automatically issues permanent participation / winner certificates for ALL confirmed & checked-in
 * participants (and any winning team members) whenever winners are announced for a hackathon.
 */
export async function issueCertificatesOnWinnerAnnouncement(params: {
  hackathonId: string;
  hackathon: Pick<Hackathon, "name" | "organizerId" | "organizerName">;
  winnerUserIds: Set<string>;
  organizerFallbackName?: string;
  announcedAt?: Timestamp;
}): Promise<{ issued: number; serialByUserId: Map<string, string> }> {
  const db = adminDb();
  const regsSnap = await db
    .collection(COLLECTIONS.REGISTRATIONS)
    .where("hackathonId", "==", params.hackathonId)
    .select("userId", "userName", "status")
    .get();

  const targetMap = new Map<string, CertificateRecipientTarget>();
  for (const d of regsSnap.docs) {
    const r = d.data() as { userId?: string; userName?: string; status?: string };
    if (!r.userId || !["confirmed", "checked_in"].includes(String(r.status ?? ""))) continue;
    targetMap.set(r.userId, {
      userId: r.userId,
      name: (r.userName || "").trim() || "Participant",
      type: params.winnerUserIds.has(r.userId) ? "winner" : "participation",
    });
  }

  // Ensure winning team members without a direct registration row also receive their winner certificate.
  const missingWinners = Array.from(params.winnerUserIds).filter((uid) => uid && !targetMap.has(uid));
  for (let i = 0; i < missingWinners.length; i += 100) {
    const refs = missingWinners.slice(i, i + 100).map((uid) => db.collection(COLLECTIONS.USERS).doc(uid));
    const userSnaps = await db.getAll(...refs);
    for (const uSnap of userSnaps) {
      const displayName = (uSnap.data() as { displayName?: string } | undefined)?.displayName;
      targetMap.set(uSnap.id, {
        userId: uSnap.id,
        name: (displayName || "").trim() || "Participant",
        type: "winner",
      });
    }
  }

  return issueCertificatesBatch({
    hackathonId: params.hackathonId,
    hackathon: params.hackathon,
    organizerFallbackName: params.organizerFallbackName,
    issuedAt: params.announcedAt ?? Timestamp.now(),
    targets: Array.from(targetMap.values()),
  });
}
