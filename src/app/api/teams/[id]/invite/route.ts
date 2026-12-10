import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { route, Errors } from "@/lib/server/api";
import { sendEmail } from "@/lib/email/send";
import { teamInvitationEmail } from "@/lib/email/templates";
import { notify } from "@/lib/server/notify";
import type { Hackathon, Team } from "@/types";

const Body = z.object({ email: z.string().trim().email() });

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 25, windowSec: 60, name: "team-invite" } },
  async ({ user, body, params, req }) => {
    const db = adminDb();
    const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(params.id).get();
    if (!tSnap.exists) throw Errors.notFound("Team not found.");
    const team = tSnap.data() as Team & { hackathonName?: string; hackathonSlug?: string };
    if (!team.memberIds.includes(user!.uid)) throw Errors.forbidden();

    const [meta, hackSnap] = await Promise.all([
      tSnap.ref.collection("private").doc("meta").get(),
      team.hackathonId ? db.collection(COLLECTIONS.HACKATHONS).doc(team.hackathonId).get() : Promise.resolve(null),
    ]);
    let code = (meta.data()?.inviteCode as string) || "";
    if (!code) {
      code = nanoid(8).toUpperCase();
      await tSnap.ref.collection("private").doc("meta").set(
        { inviteCode: code, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    const hackathon = hackSnap?.exists ? (hackSnap.data() as Hackathon) : null;
    const hackathonName = hackathon?.name || team.hackathonName || "HACKSYRA Hackathon";
    const hackathonSlug = hackathon?.slug || team.hackathonSlug || "";

    const inviteeEmail = body.email.trim().toLowerCase();

    // Reuse an existing pending invitation doc if already invited (clean resend), or create a new one
    const existingInvSnap = await db
      .collection(COLLECTIONS.TEAM_INVITATIONS)
      .where("teamId", "==", team.id)
      .where("inviteeEmail", "==", inviteeEmail)
      .limit(1)
      .get();

    let invId: string;
    if (!existingInvSnap.empty) {
      invId = existingInvSnap.docs[0].id;
      await existingInvSnap.docs[0].ref.update({
        inviteCode: code,
        status: "pending",
        inviterId: user!.uid,
        hackathonName,
        hackathonSlug,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      invId = `inv_${nanoid(10)}`;
      await db.collection(COLLECTIONS.TEAM_INVITATIONS).doc(invId).set({
        id: invId,
        teamId: team.id,
        teamName: team.name,
        hackathonId: team.hackathonId,
        hackathonName,
        hackathonSlug,
        inviterId: user!.uid,
        inviteeEmail,
        inviteCode: code,
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Ensure O(1) code lookup exists even for older teams
    if (code) {
      await db.collection(COLLECTIONS.TEAM_INVITE_CODES).doc(code).set(
        { teamId: team.id, hackathonId: team.hackathonId, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    // If invitee already has a HACKSYRA account, push a real-time in-app notification immediately
    const existingUsers = await db.collection(COLLECTIONS.USERS).where("email", "==", inviteeEmail).limit(1).get();
    const joinLink = hackathonSlug
      ? `/hackathons/${hackathonSlug}/register?code=${encodeURIComponent(code)}`
      : `/dashboard/teams?code=${encodeURIComponent(code)}`;

    if (!existingUsers.empty) {
      await notify({
        userId: existingUsers.docs[0].id,
        type: "team_invitation",
        title: `Team Invite: Join "${team.name}"`,
        message: `${user!.name || user!.email || "A teammate"} invited you to join team "${team.name}" for ${hackathonName}. Invite code: ${code}`,
        linkUrl: joinLink,
        hackathonId: team.hackathonId,
      });
    }

    const origin = req.nextUrl.origin && !req.nextUrl.origin.includes("0.0.0.0") ? req.nextUrl.origin : undefined;
    const mail = teamInvitationEmail({
      inviterName: user!.name || user!.email || "A builder",
      teamName: team.name,
      hackathonName,
      hackathonSlug,
      inviteCode: code,
      origin,
    });

    const emailRes = await sendEmail({
      to: body.email.trim(),
      subject: mail.subject,
      tag: "team_invitation",
      replyTo: "support@innovationhacks.in",
      html: mail.html,
    });

    return {
      ok: true,
      id: invId,
      inviteCode: code,
      emailSent: emailRes.sent,
      emailProvider: emailRes.provider,
      emailError: emailRes.sent ? undefined : emailRes.reason,
    };
  }
);
