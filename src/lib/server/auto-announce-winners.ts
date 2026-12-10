import "server-only";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isLive } from "@/lib/domain/status";
import { toMillis } from "@/lib/domain/dates";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { POST_WINNER_RETENTION_MS } from "@/lib/server/retention-cleanup";
import type { Hackathon, SubmissionWithMeta } from "@/types";

type SubmissionRecord = SubmissionWithMeta & {
  judgeScoreCount?: number;
};

/**
 * Automatically announces winners once a hackathon's judging period has ended
 * (when scored submissions exist and winners haven't already been published).
 * Organizers can still manually announce winners earlier via `/api/organizer/hackathons/[id]/winners`.
 */
export async function autoAnnounceWinnersIfReady(
  hackathonId: string,
  now: number = Date.now()
): Promise<{ announced: boolean; count: number; reason?: string }> {
  const db = adminDb();
  const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(hackathonId);
  const hSnap = await hRef.get();
  if (!hSnap.exists) return { announced: false, count: 0, reason: "not_found" };

  const h = hSnap.data() as Hackathon;
  if (!isLive(h.status)) return { announced: false, count: 0, reason: "not_live" };
  if (h.resultsPublished) return { announced: false, count: 0, reason: "already_published" };

  const judgingEndMs =
    toMillis(h.judgingEndDate) ??
    toMillis(h.resultsAnnouncementDate) ??
    toMillis(h.endDate) ??
    toMillis(h.submissionCloseDate);

  if (judgingEndMs == null || now < judgingEndMs) {
    return { announced: false, count: 0, reason: "judging_in_progress" };
  }

  const subsSnap = await db
    .collection(COLLECTIONS.SUBMISSIONS)
    .where("hackathonId", "==", hackathonId)
    .get();

  const scoredSubs = subsSnap.docs
    .map((d) => ({ ...(d.data() as SubmissionRecord), id: d.id }))
    .filter((s) => s.status !== "draft" && s.status !== "withdrawn" && typeof s.finalScore === "number")
    .sort((a, b) => {
      const scoreDiff = (b.finalScore ?? 0) - (a.finalScore ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      const countDiff = (b.judgeScoreCount ?? 0) - (a.judgeScoreCount ?? 0);
      if (countDiff !== 0) return countDiff;
      return (toMillis(a.submittedAt) ?? Number.MAX_SAFE_INTEGER) - (toMillis(b.submittedAt) ?? Number.MAX_SAFE_INTEGER);
    });

  if (scoredSubs.length === 0) {
    return { announced: false, count: 0, reason: "no_scored_submissions" };
  }

  const logRef = db.collection(COLLECTIONS.REMINDER_LOG).doc(`${hackathonId}_auto_winners`);
  const acquired = await db.runTransaction(async (tx) => {
    const [freshH, logSnap] = await Promise.all([tx.get(hRef), tx.get(logRef)]);
    if (!freshH.exists || freshH.data()?.resultsPublished === true || logSnap.exists) {
      return false;
    }
    tx.set(logRef, {
      hackathonId,
      type: "auto_announce_winners",
      judgingEndMs,
      createdAt: FieldValue.serverTimestamp(),
    });
    return true;
  });

  if (!acquired) return { announced: false, count: 0, reason: "already_processed" };

  const sortedPrizes = [...(h.prizes ?? [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  const maxWinners = Math.min(Math.max(1, sortedPrizes.length || 3), scoredSubs.length);
  const selectedSubs = scoredSubs.slice(0, maxWinners);

  const serverNow = FieldValue.serverTimestamp();
  const batch = db.batch();

  const existingWinners = await db.collection(COLLECTIONS.WINNERS).where("hackathonId", "==", hackathonId).get();
  existingWinners.docs.forEach((d) => batch.delete(d.ref));

  const winnerUserIds = new Set<string>();
  selectedSubs.forEach((sub, idx) => {
    const rank = idx + 1;
    const prize = sortedPrizes.find((p) => p.rank === rank) ?? sortedPrizes[idx];
    const wid = `win_${nanoid(10)}`;
    const prizeName =
      prize?.name ||
      (rank === 1 ? "1st Place Winner" : rank === 2 ? "2nd Place Winner" : rank === 3 ? "3rd Place Winner" : `Winner #${rank}`);

    batch.set(db.collection(COLLECTIONS.WINNERS).doc(wid), {
      id: wid,
      hackathonId,
      hackathonName: h.name,
      hackathonSlug: h.slug,
      submissionId: sub.id,
      projectId: sub.projectId,
      projectTitle: sub.projectTitle || "Winning Project",
      teamName: sub.teamName ?? null,
      memberIds: sub.memberIds ?? [],
      prizeId: prize?.id ?? null,
      prizeName,
      rank,
      finalScore: sub.finalScore ?? null,
      announcedAt: serverNow,
    });

    batch.update(db.collection(COLLECTIONS.SUBMISSIONS).doc(sub.id), {
      status: "winner",
      rank,
      updatedAt: serverNow,
    });

    (sub.memberIds ?? []).forEach((uid: string) => winnerUserIds.add(uid));
  });

  const deleteAfterTs = Timestamp.fromMillis(now + POST_WINNER_RETENTION_MS);
  batch.update(hRef, {
    resultsPublished: true,
    status: "results_announced",
    resultsPublishedAt: serverNow,
    dataRetentionDeleteAt: deleteAfterTs,
    dataPurgedAt: null,
    updatedAt: serverNow,
  });

  await batch.commit();

  await audit({
    actorId: "system_auto",
    action: "hackathon.results_auto_announced",
    resource: "hackathons",
    resourceId: hackathonId,
    metadata: { count: selectedSubs.length, judgingEndMs },
  }).catch(() => {});

  const regsSnap = await db.collection(COLLECTIONS.REGISTRATIONS).where("hackathonId", "==", hackathonId).limit(500).get();
  const eligible = regsSnap.docs.filter((d) => ["confirmed", "checked_in"].includes(String(d.data().status ?? "")));
  await Promise.allSettled(
    eligible.map((r) => {
      const uid = String((r.data() as { userId?: string }).userId || "");
      if (!uid) return Promise.resolve();
      return notify({
        userId: uid,
        type: "results_published",
        title: winnerUserIds.has(uid)
          ? `🏆 Congratulations! You won at ${h.name}!`
          : `Winners announced for ${h.name}`,
        message: "Judging has concluded and official winners are now live on HACKSYRA.",
        linkUrl: `/hackathons/${h.slug}?tab=winners`,
        hackathonId,
        email: { subject: `Winners Announced: ${h.name}`, replyTo: "support@innovationhacks.in" },
      });
    })
  );

  return { announced: true, count: selectedSubs.length };
}
