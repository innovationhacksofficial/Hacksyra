import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { isLive } from "@/lib/domain/status";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { route, Errors } from "@/lib/server/api";
import { POST_WINNER_RETENTION_MS } from "@/lib/server/retention-cleanup";
import { issueCertificatesOnWinnerAnnouncement } from "@/lib/server/certificates";
import { runInBackground } from "@/lib/server/background";
import { cacheDel } from "@/lib/server/redis";
import type { Hackathon } from "@/types";

const Body = z.object({
  winners: z
    .array(
      z.object({
        submissionId: z.string().min(4),
        prizeId: z.string().optional(),
        prizeName: z.string().min(1),
        rank: z.number().int().positive().optional(),
      })
    )
    .min(1, "Select at least one winner."),
});

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "org-winners" } },
  async ({ user, body, params, req }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.id);
    const hSnap = await hRef.get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon;
    if (!isAdminRole(user!.role) && h.organizerId !== user!.uid && !(h.coOrganizerIds ?? []).includes(user!.uid)) {
      throw Errors.forbidden();
    }
    if (!isLive(h.status) && h.status !== "results_announced" && h.status !== "completed") {
      throw Errors.conflict("Winners can only be announced for a live or completed hackathon.");
    }

    const now = FieldValue.serverTimestamp();
    const batch = db.batch();

    // Clear prior winners for idempotency
    const prev = await db.collection(COLLECTIONS.WINNERS).where("hackathonId", "==", params.id).get();
    prev.docs.forEach((d) => batch.delete(d.ref));

    const winnerUserIds = new Set<string>();
    const summaryLines: string[] = [];

    const seenSubmissionIds = new Set<string>();
    for (let i = 0; i < body.winners.length; i++) {
      const w = body.winners[i];
      if (seenSubmissionIds.has(w.submissionId)) continue;
      seenSubmissionIds.add(w.submissionId);
      const subRef = db.collection(COLLECTIONS.SUBMISSIONS).doc(w.submissionId);
      const subSnap = await subRef.get();
      if (!subSnap.exists) continue;
      const sub = subSnap.data()!;
      if (sub.hackathonId !== params.id) {
        throw Errors.badRequest("Winner submission does not belong to this hackathon.");
      }
      const wid = `win_${nanoid(10)}`;
      const rank = w.rank ?? i + 1;
      batch.set(db.collection(COLLECTIONS.WINNERS).doc(wid), {
        id: wid,
        hackathonId: params.id,
        hackathonName: h.name,
        hackathonSlug: h.slug,
        submissionId: w.submissionId,
        projectId: sub.projectId,
        projectTitle: sub.projectTitle,
        teamName: sub.teamName ?? null,
        memberIds: sub.memberIds ?? [],
        prizeId: w.prizeId ?? null,
        prizeName: w.prizeName,
        rank,
        finalScore: sub.finalScore ?? null,
        announcedAt: now,
      });
      batch.update(subRef, { status: "winner", rank, prizeName: w.prizeName, updatedAt: now });
      const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "🏆";
      summaryLines.push(`${medal} ${w.prizeName}: ${sub.projectTitle || "Winning Project"}${sub.teamName ? ` (${sub.teamName})` : ""}`);
      (sub.memberIds as string[] | undefined)?.forEach((u) => winnerUserIds.add(u));
    }

    // Post an official announcement update on the hackathon timeline
    const annId = `ann_${nanoid(10)}`;
    batch.set(hRef.collection(SUB.ANNOUNCEMENTS).doc(annId), {
      id: annId,
      hackathonId: params.id,
      authorId: user!.uid,
      title: `🏆 Official Winners Announced for ${h.name}!`,
      body: `Official winners are now live:\n\n${summaryLines.join("\n")}\n\nCongratulations to every builder and team!`,
      pinned: true,
      emailed: true,
      createdAt: now,
      updatedAt: now,
    });

    const announcedAt = Timestamp.now();
    const deleteAfterTs = Timestamp.fromMillis(Date.now() + POST_WINNER_RETENTION_MS);
    batch.update(hRef, {
      resultsPublished: true,
      status: "results_announced",
      resultsPublishedAt: announcedAt,
      dataRetentionDeleteAt: deleteAfterTs,
      dataPurgedAt: null,
      updatedAt: now,
    });
    await batch.commit();

    await audit({ actorId: user!.uid, action: "hackathon.results_published", resource: "hackathons", resourceId: params.id, metadata: { count: body.winners.length }, req });

    runInBackground("winners-notify-and-cache-clear", async () => {
      await cacheDel("hacksyra:cache:leaderboard:v1");
      const { serialByUserId } = await issueCertificatesOnWinnerAnnouncement({
        hackathonId: params.id,
        hackathon: h,
        winnerUserIds,
        organizerFallbackName: user!.name,
        announcedAt,
      }).catch((err) => {
        console.error("[winners] auto certificate issue failed", err);
        return { issued: 0, serialByUserId: new Map<string, string>() };
      });

      const regsSnap = await db
        .collection(COLLECTIONS.REGISTRATIONS)
        .where("hackathonId", "==", params.id)
        .select("userId", "status")
        .get();
      const eligible = regsSnap.docs.filter((d) => ["confirmed", "checked_in"].includes(String(d.data().status ?? "")));
      await Promise.allSettled(
        eligible.map((r) => {
          const uid = (r.data() as { userId: string }).userId;
          const certSerial = serialByUserId.get(uid);
          return notify({
            userId: uid,
            type: "results_published",
            title: winnerUserIds.has(uid) ? `🏆 Congratulations! You won at ${h.name}!` : `Results announced for ${h.name}`,
            message: certSerial
              ? `Winners are live and your verified certificate (#${certSerial}) is ready in My Certificates.`
              : "Check out the winning projects and official podium.",
            linkUrl: certSerial ? "/dashboard/certificates" : `/hackathons/${h.slug}?tab=winners`,
            hackathonId: params.id,
            email: { subject: `Results & Certificate Ready: ${h.name}`, replyTo: "support@innovationhacks.in" },
          });
        })
      );
    });

    return { ok: true, count: body.winners.length };
  }
);
