import "server-only";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { isLive } from "@/lib/domain/status";
import { aggregateScores, weightedScore } from "@/lib/domain/rubric";
import { toMillis } from "@/lib/domain/dates";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { POST_WINNER_RETENTION_MS } from "@/lib/server/retention-cleanup";
import type { Hackathon, SubmissionWithMeta } from "@/types";

type SubmissionRecord = SubmissionWithMeta & {
  judgeScoreCount?: number;
};

type EvalRecord = {
  submissionId?: string;
  scores?: { criterionId: string; score: number }[];
  totalScore?: number;
  hasConflict?: boolean;
  isDraft?: boolean;
};

/**
 * Automatically announces winners once a hackathon's judging period has ended
 * (when submitted entries exist and winners haven't already been published).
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

  const [subsSnap, evalsSnap] = await Promise.all([
    db.collection(COLLECTIONS.SUBMISSIONS).where("hackathonId", "==", hackathonId).get(),
    db.collection(COLLECTIONS.EVALUATIONS).where("hackathonId", "==", hackathonId).get(),
  ]);

  const evalsBySub = new Map<string, EvalRecord[]>();
  for (const d of evalsSnap.docs) {
    const ev = d.data() as EvalRecord;
    if (!ev.submissionId) continue;
    const arr = evalsBySub.get(ev.submissionId) ?? [];
    arr.push(ev);
    evalsBySub.set(ev.submissionId, arr);
  }

  const validSubs = subsSnap.docs
    .map((d) => ({ ...(d.data() as SubmissionRecord), id: d.id }))
    .filter((s) => s.status !== "draft" && s.status !== "withdrawn")
    .map((s) => {
      const subEvals = evalsBySub.get(s.id) ?? [];
      const nonDraftEvals = subEvals.filter((e) => !e.isDraft);
      const aggScore = aggregateScores(
        nonDraftEvals.map((e) => ({
          totalScore: e.totalScore ?? 0,
          hasConflict: e.hasConflict,
          isDraft: e.isDraft,
        }))
      );
      // Fallback compute weighted score if totalScore was zeroed by conflict or missing finalScore
      let rawFallback = 0;
      if (nonDraftEvals.length > 0 && h.judgingCriteria?.length) {
        const computed = nonDraftEvals.map((e) =>
          typeof e.totalScore === "number" && e.totalScore > 0
            ? e.totalScore
            : Array.isArray(e.scores) && e.scores.length > 0
              ? weightedScore(h.judgingCriteria ?? [], e.scores)
              : 0
        );
        rawFallback = Math.round((computed.reduce((sum, n) => sum + n, 0) / computed.length) * 100) / 100;
      }
      const hasValidScore = typeof s.finalScore === "number" || aggScore !== null;
      const effectiveScore =
        typeof s.finalScore === "number"
          ? s.finalScore
          : aggScore !== null
            ? aggScore
            : rawFallback;
      return {
        sub: s,
        hasValidScore,
        effectiveScore,
        rawFallback,
        evalCount: nonDraftEvals.length,
      };
    })
    .sort((a, b) => {
      if (a.hasValidScore !== b.hasValidScore) return a.hasValidScore ? -1 : 1;
      const scoreDiff = b.effectiveScore - a.effectiveScore;
      if (scoreDiff !== 0) return scoreDiff;
      const rawDiff = b.rawFallback - a.rawFallback;
      if (rawDiff !== 0) return rawDiff;
      const countDiff = (b.sub.judgeScoreCount ?? b.evalCount) - (a.sub.judgeScoreCount ?? a.evalCount);
      if (countDiff !== 0) return countDiff;
      return (toMillis(a.sub.submittedAt) ?? Number.MAX_SAFE_INTEGER) - (toMillis(b.sub.submittedAt) ?? Number.MAX_SAFE_INTEGER);
    });

  if (validSubs.length === 0) {
    return { announced: false, count: 0, reason: "no_submissions" };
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
  const maxWinners = Math.min(Math.max(1, sortedPrizes.length || 3), validSubs.length);
  const selectedSubs = validSubs.slice(0, maxWinners);

  const serverNow = FieldValue.serverTimestamp();
  const batch = db.batch();

  const existingWinners = await db.collection(COLLECTIONS.WINNERS).where("hackathonId", "==", hackathonId).get();
  existingWinners.docs.forEach((d) => batch.delete(d.ref));

  const winnerUserIds = new Set<string>();
  const summaryLines: string[] = [];

  selectedSubs.forEach((entry, idx) => {
    const sub = entry.sub;
    const rank = idx + 1;
    const prize = sortedPrizes.find((p) => p.rank === rank) ?? sortedPrizes[idx];
    const wid = `win_${nanoid(10)}`;
    const prizeName =
      prize?.name ||
      (rank === 1 ? "1st Place Winner" : rank === 2 ? "2nd Place Winner" : rank === 3 ? "3rd Place Winner" : `Winner #${rank}`);

    const finalScore = entry.effectiveScore > 0 ? entry.effectiveScore : sub.finalScore ?? null;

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
      finalScore,
      announcedAt: serverNow,
    });

    batch.update(db.collection(COLLECTIONS.SUBMISSIONS).doc(sub.id), {
      status: "winner",
      rank,
      prizeName,
      ...(typeof finalScore === "number" ? { finalScore } : {}),
      updatedAt: serverNow,
    });

    const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "🏆";
    summaryLines.push(`${medal} ${prizeName}: ${sub.projectTitle || "Winning Project"}${sub.teamName ? ` (${sub.teamName})` : ""}`);

    (sub.memberIds ?? []).forEach((uid: string) => winnerUserIds.add(uid));
  });

  // Also publish an official pinned announcement update on the hackathon timeline
  const annId = `ann_${nanoid(10)}`;
  batch.set(hRef.collection(SUB.ANNOUNCEMENTS).doc(annId), {
    id: annId,
    hackathonId,
    authorId: "system_auto",
    title: `🏆 Official Winners Announced for ${h.name}!`,
    body: `The judging period has concluded and official winners are now live:\n\n${summaryLines.join("\n")}\n\nCongratulations to every builder and team!`,
    pinned: true,
    emailed: true,
    createdAt: serverNow,
    updatedAt: serverNow,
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
