import { z } from "zod";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { route, Errors } from "@/lib/server/api";
import type { Team } from "@/types";

const Body = z.object({ newCaptainId: z.string().min(4) });

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "team-transfer" } },
  async ({ user, body, params }) => {
    const db = adminDb();
    const tRef = db.collection(COLLECTIONS.TEAMS).doc(params.id);

    await db.runTransaction(async (tx) => {
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists) throw Errors.notFound("Team not found.");
      const team = tSnap.data() as Team;

      if (team.status === "dissolved" || team.status === "locked") {
        throw Errors.conflict(`Cannot transfer captaincy on a ${team.status} team.`);
      }
      if (team.captainId !== user!.uid) throw Errors.forbidden("Only the team captain can transfer captaincy.");
      if (body.newCaptainId === user!.uid) throw Errors.badRequest("You are already the captain.");
      if (!team.memberIds.includes(body.newCaptainId)) throw Errors.badRequest("Selected user is not in your team.");

      const oldRegRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${team.hackathonId}_${user!.uid}`);
      const newRegRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${team.hackathonId}_${body.newCaptainId}`);
      const [oldRegSnap, newRegSnap] = await Promise.all([tx.get(oldRegRef), tx.get(newRegRef)]);

      const now = FieldValue.serverTimestamp();
      tx.update(tRef, { captainId: body.newCaptainId, updatedAt: now });
      if (oldRegSnap.exists) {
        tx.update(oldRegRef, { registrationType: "team_member", updatedAt: now });
      }
      if (newRegSnap.exists) {
        tx.update(newRegRef, { registrationType: "team_captain", updatedAt: now });
      }
    });

    return { ok: true };
  }
);
