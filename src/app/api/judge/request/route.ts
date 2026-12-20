import { z } from "zod";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { sendEmail } from "@/lib/email/send";
import { judgePermissionRequestEmail } from "@/lib/email/templates";
import { route, Errors } from "@/lib/server/api";
import { notify } from "@/lib/server/notify";
import type { Hackathon, JudgeInvite } from "@/types";

const Body = z.object({
  hackathonId: z.string().trim().min(4),
  note: z.string().trim().max(800).optional(),
  expertise: z.string().trim().max(160).optional(),
  linkedinUrl: z.string().trim().max(300).optional(),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "judge-request" } },
  async ({ user, body }) => {
    const db = adminDb();
    const uid = user!.uid;

    if (user!.role !== "judge" && user!.role !== "super_admin") {
      const uDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get().catch(() => null);
      const uData = uDoc?.data() as { roles?: string[]; userType?: string } | undefined;
      const hasJudgeRole = Boolean(uData?.roles?.includes("judge") || uData?.userType === "judge");
      if (!hasJudgeRole) {
        throw Errors.forbidden("Only Judge accounts can submit judge access requests.");
      }
    }

    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(body.hackathonId);
    const hSnap = await hRef.get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");

    const h = hSnap.data() as Hackathon;
    const email = (user!.email ?? "").trim().toLowerCase();
    const displayName = user!.name || email.split("@")[0] || "Judge Candidate";

    if (h.organizerId === uid || (h.coOrganizerIds ?? []).includes(uid)) {
      throw Errors.conflict("You already organize this hackathon and can judge it directly.");
    }

    const alreadyInvited = ((h.judgeInvites ?? []) as JudgeInvite[]).some(
      (j) => j.uid === uid || (email !== "" && j.email?.trim().toLowerCase() === email)
    );
    if (alreadyInvited) {
      throw Errors.conflict("You are already assigned as a judge for this hackathon.");
    }

    const reqRef = hRef.collection(SUB.JUDGE_REQUESTS).doc(uid);
    const now = FieldValue.serverTimestamp();
    await reqRef.set(
      {
        uid,
        email,
        name: displayName,
        hackathonId: body.hackathonId,
        expertise: body.expertise?.trim() || "",
        linkedinUrl: body.linkedinUrl?.trim() || "",
        note: body.note?.trim() || "",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    const recipientEmails = new Set<string>();
    const recipientUids = new Set<string>([h.organizerId, ...(h.coOrganizerIds ?? [])].filter(Boolean));
    let organizerName = h.organizerName || "Organizer";

    if (h.contactEmail?.trim().includes("@")) {
      recipientEmails.add(h.contactEmail.trim().toLowerCase());
    }
    if (h.organizerId) {
      const orgUserSnap = await db.collection(COLLECTIONS.USERS).doc(h.organizerId).get();
      const orgUser = orgUserSnap.data() as { email?: string; displayName?: string } | undefined;
      if (orgUser?.email?.trim()) recipientEmails.add(orgUser.email.trim().toLowerCase());
      if (orgUser?.displayName?.trim()) organizerName = orgUser.displayName.trim();
    }

    const tmpl = judgePermissionRequestEmail({
      organizerName,
      hackathonId: body.hackathonId,
      hackathonName: h.name,
      judgeName: displayName,
      judgeEmail: email || "Not provided",
      expertise: body.expertise?.trim() || undefined,
      linkedinUrl: body.linkedinUrl?.trim() || undefined,
      note: body.note?.trim() || undefined,
    });

    let emailSent = false;
    let emailReason: string | null = null;
    for (const to of recipientEmails) {
      const res = await sendEmail({ to, subject: tmpl.subject, html: tmpl.html, tag: "judge_request" });
      if (res.sent) emailSent = true;
      else if (!emailReason && res.reason) emailReason = res.reason;
    }

    await Promise.all(
      Array.from(recipientUids).map((orgUid) =>
        notify({
          userId: orgUid,
          type: "judge_invitation",
          title: `Judge permission request: ${displayName}`,
          message: `${displayName} requested permission to judge "${h.name}". Review and approve in Judging Console.`,
          linkUrl: `/organizer/judging?hackathonId=${encodeURIComponent(body.hackathonId)}`,
          hackathonId: body.hackathonId,
        })
      )
    );

    return {
      ok: true,
      status: "pending",
      emailSent,
      emailReason,
      organizerEmail: h.contactEmail?.trim().toLowerCase() || null,
    };
  }
);
