import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isSubmissionOpenAt } from "@/lib/domain/status";
import { route, Errors } from "@/lib/server/api";
import type { Hackathon } from "@/types";

export const POST = route<undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 15, windowSec: 60, name: "submit-withdraw" } },
  async ({ user, params }) => {
    const db = adminDb();
    const subRef = db.collection(COLLECTIONS.SUBMISSIONS).doc(params.id);
    const subSnap = await subRef.get();
    if (!subSnap.exists) throw Errors.notFound("Submission not found.");
    const sub = subSnap.data()!;
    if (!(sub.memberIds as string[]).includes(user!.uid)) throw Errors.forbidden();

    await db.runTransaction(async (tx) => {
      const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(sub.hackathonId);
      const [freshSub, hSnap] = await Promise.all([tx.get(subRef), tx.get(hRef)]);
      if (!freshSub.exists) throw Errors.notFound("Submission not found.");
      const s = freshSub.data()!;
      if (!(s.memberIds as string[]).includes(user!.uid)) throw Errors.forbidden();
      if (s.status === "withdrawn") return;
      if (s.status === "winner") throw Errors.conflict("Winning submissions cannot be withdrawn.");
      if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
      const h = hSnap.data() as Hackathon;
      if (h.resultsPublished || !isSubmissionOpenAt(h)) {
        throw Errors.gone("Submissions can't be withdrawn after the deadline.");
      }
      const now = FieldValue.serverTimestamp();
      tx.update(subRef, { status: "withdrawn", isPublic: false, updatedAt: now });
      const curCount = Number((h as { submissionCount?: number }).submissionCount ?? 0);
      tx.update(hRef, { submissionCount: Math.max(0, curCount - 1), updatedAt: now });
    });
    return { ok: true };
  }
);

