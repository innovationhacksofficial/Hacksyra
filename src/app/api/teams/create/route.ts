import { z } from "zod";
import { customAlphabet, nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { slugify } from "@/lib/domain/slug";
import { toMillis } from "@/lib/domain/dates";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import type { Hackathon } from "@/types";

const inviteAlphabet = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);

const Body = z.object({
  hackathonId: z.string().min(4),
  name: z.string().trim().min(2, "Team name must be at least 2 characters.").max(60),
  description: z.string().trim().max(300).optional(),
  skills: z.array(z.string().trim().max(40)).max(10).default([]),
  isLookingForMembers: z.boolean().default(true),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "team-create" } },
  async ({ user, body, req }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(body.hackathonId);
    const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${body.hackathonId}_${user!.uid}`);
    const teamId = `team_${nanoid(12)}`;
    const inviteCode = inviteAlphabet();

    await db.runTransaction(async (tx) => {
      const codeRef = db.collection(COLLECTIONS.TEAM_INVITE_CODES).doc(inviteCode);
      const [hSnap, regSnap, codeSnap] = await Promise.all([
        tx.get(hRef),
        tx.get(regRef),
        tx.get(codeRef),
      ]);
      if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
      const h = hSnap.data() as Hackathon;

      const teamDeadline = toMillis(h.teamFormationDeadline ?? h.submissionCloseDate);
      if (teamDeadline && Date.now() >= teamDeadline) {
        throw Errors.gone("Team formation deadline has passed for this hackathon.");
      }
      if (!regSnap.exists || !["confirmed", "checked_in"].includes(regSnap.data()?.status)) {
        throw Errors.forbidden("You must have a confirmed registration for this hackathon before forming a team.");
      }
      if (regSnap.data()?.teamId) {
        throw Errors.conflict("You're already in a team for this hackathon. Leave it first to create a new one.");
      }
      if (codeSnap.exists) {
        throw Errors.conflict("Please retry team creation.");
      }

      const now = FieldValue.serverTimestamp();
      const teamRef = db.collection(COLLECTIONS.TEAMS).doc(teamId);
      tx.set(teamRef, {
        id: teamId,
        hackathonId: body.hackathonId,
        hackathonName: h.name,
        hackathonSlug: h.slug,
        name: body.name,
        slug: `${slugify(body.name) || "team"}-${nanoid(4).toLowerCase()}`,
        description: body.description ?? "",
        captainId: user!.uid,
        memberIds: [user!.uid],
        skills: body.skills,
        status: "forming",
        isPublic: true,
        isLookingForMembers: body.isLookingForMembers,
        maxSize: h.maxTeamSize || 4,
        createdAt: now,
        updatedAt: now,
      });
      tx.set(teamRef.collection("private").doc("meta"), { inviteCode, createdAt: now });
      tx.set(codeRef, { teamId, hackathonId: body.hackathonId, createdAt: now });
      tx.update(regRef, { teamId, teamName: body.name, registrationType: "team_captain", updatedAt: now });
      tx.update(hRef, { teamCount: FieldValue.increment(1), updatedAt: now });
    });

    await audit({ actorId: user!.uid, action: "team.created", resource: "teams", resourceId: teamId, req });
    return { id: teamId, inviteCode };
  }
);
