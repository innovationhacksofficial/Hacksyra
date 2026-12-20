import { z } from "zod";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { aggregateScores, weightedScore } from "@/lib/domain/rubric";
import { toMillis } from "@/lib/domain/dates";
import { isAdminRole } from "@/lib/auth/roles";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import type { Hackathon } from "@/types";

const Body = z.object({
  hackathonId: z.string().min(4),
  submissionId: z.string().min(4),
  scores: z.array(z.object({ criterionId: z.string(), score: z.number().min(0), comment: z.string().optional() })),
  comments: z.string().max(2000).optional(),
  hasConflict: z.boolean().default(false),
  submit: z.boolean().default(true),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 40, windowSec: 60, name: "judge-eval" } },
  async ({ user, body, req }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(body.hackathonId);
    const subRef = db.collection(COLLECTIONS.SUBMISSIONS).doc(body.submissionId);

    const [hSnap, subSnap] = await Promise.all([hRef.get(), subRef.get()]);
    if (!hSnap.exists || !subSnap.exists) throw Errors.notFound("Hackathon or submission not found.");
    const h = hSnap.data() as Hackathon;
    const sub = subSnap.data()!;
    if (sub.hackathonId !== body.hackathonId) {
      throw Errors.badRequest("Submission does not belong to this hackathon.");
    }
    if (sub.status === "withdrawn" || sub.status === "draft") {
      throw Errors.conflict(`Cannot evaluate a submission in status "${sub.status}".`);
    }

    const judgingStartMs = toMillis(h.judgingStartDate);
    if (judgingStartMs != null && Date.now() < judgingStartMs && !isAdminRole(user!.role)) {
      throw Errors.conflict("Judging has not started yet for this hackathon.");
    }
    const judgingEndMs = toMillis(h.judgingEndDate);
    if (
      (judgingEndMs != null && Date.now() >= judgingEndMs) ||
      h.resultsPublished ||
      h.status === "results_announced" ||
      h.status === "completed"
    ) {
      throw Errors.gone("Judging has ended for this hackathon. Scores are now locked.");
    }

    // Verify caller is assigned judge, organizer, or admin (require verified email for email-based match).
    const email = user!.emailVerified ? (user!.email ?? "").trim().toLowerCase() : "";
    const [jUid, jEmail] = await Promise.all([
      hRef.collection(SUB.JUDGES).where("uid", "==", user!.uid).limit(1).get(),
      email ? hRef.collection(SUB.JUDGES).where("email", "==", email).limit(1).get() : Promise.resolve(null),
    ]);
    const invitedOnDoc = (h.judgeInvites ?? []).some(
      (j) => j.uid === user!.uid || (email !== "" && j.email?.trim().toLowerCase() === email)
    );
    const isJudge = !jUid.empty || (jEmail ? !jEmail.empty : false) || invitedOnDoc || (sub.judgeIds ?? []).includes(user!.uid);
    const isOwner = h.organizerId === user!.uid || (h.coOrganizerIds ?? []).includes(user!.uid) || isAdminRole(user!.role);
    if (!isJudge && !isOwner) throw Errors.forbidden("You are not assigned to judge this hackathon.");

    const total = body.hasConflict ? 0 : weightedScore(h.judgingCriteria ?? [], body.scores);
    const evalId = `${body.submissionId}_${user!.uid}`;
    const evalRef = db.collection(COLLECTIONS.EVALUATIONS).doc(evalId);
    const now = FieldValue.serverTimestamp();

    const existingEval = await evalRef.get();
    await evalRef.set(
      {
        id: evalId,
        hackathonId: body.hackathonId,
        submissionId: body.submissionId,
        organizerId: h.organizerId,
        judgeId: user!.uid,
        judgeName: user!.name || user!.email || "Judge",
        scores: body.scores,
        totalScore: total,
        comments: body.comments ?? "",
        hasConflict: body.hasConflict,
        isDraft: !body.submit,
        ...(body.submit ? { submittedAt: now } : {}),
        ...(existingEval.exists ? {} : { createdAt: now }),
        updatedAt: now,
      },
      { merge: true }
    );

    // Recompute submission aggregate score across all submitted evaluations
    const allEvals = await db.collection(COLLECTIONS.EVALUATIONS).where("submissionId", "==", body.submissionId).limit(200).get();
    const avg = aggregateScores(allEvals.docs.map((d) => d.data() as { totalScore: number; hasConflict?: boolean; isDraft?: boolean }));

    if (avg !== null) {
      await subRef.update({ finalScore: avg, status: "judged", updatedAt: now });
    } else if (sub.status === "judged") {
      await subRef.update({ finalScore: FieldValue.delete(), status: "submitted", updatedAt: now });
    }

    await audit({ actorId: user!.uid, action: "judge.evaluation_saved", resource: "evaluations", resourceId: evalId, metadata: { total, finalScore: avg }, req });
    return { ok: true, totalScore: total, finalScore: avg };
  }
);

