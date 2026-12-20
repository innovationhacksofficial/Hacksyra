import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { route, Errors } from "@/lib/server/api";
import type { Team } from "@/types";

export const POST = route<undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 15, windowSec: 60, name: "team-leave" } },
  async ({ user, params }) => {
    const db = adminDb();
    const tRef = db.collection(COLLECTIONS.TEAMS).doc(params.id);

    await db.runTransaction(async (tx) => {
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists) throw Errors.notFound("Team not found.");
      const team = tSnap.data() as Team;

      if (team.status === "locked" || team.status === "dissolved") {
        throw Errors.conflict(`Cannot leave a ${team.status} team.`);
      }
      if (!team.memberIds.includes(user!.uid)) throw Errors.forbidden("You are not in this team.");
      if (team.captainId === user!.uid && team.memberIds.length > 1) {
        throw Errors.conflict("Transfer captaincy to a teammate before leaving the team.");
      }

      const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(team.hackathonId);
      const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${team.hackathonId}_${user!.uid}`);
      const projRef = team.projectId ? db.collection(COLLECTIONS.PROJECTS).doc(team.projectId) : null;
      const [hSnap, regSnap, projSnap] = await Promise.all([
        tx.get(hRef),
        tx.get(regRef),
        projRef ? tx.get(projRef) : Promise.resolve(null),
      ]);

      const now = FieldValue.serverTimestamp();
      if (regSnap.exists) {
        tx.update(regRef, {
          teamId: FieldValue.delete(),
          teamName: FieldValue.delete(),
          registrationType: "individual",
          updatedAt: now,
        });
      }
      if (projRef && projSnap?.exists) {
        tx.update(projRef, { memberIds: FieldValue.arrayRemove(user!.uid), updatedAt: now });
      }
      if (team.memberIds.length <= 1) {
        tx.update(tRef, { memberIds: [], status: "dissolved", updatedAt: now });
        if (hSnap.exists) {
          const curTeams = Number(hSnap.data()?.teamCount ?? 0);
          tx.update(hRef, { teamCount: Math.max(0, curTeams - 1), updatedAt: now });
        }
      } else {
        tx.update(tRef, {
          memberIds: FieldValue.arrayRemove(user!.uid),
          status: "forming",
          updatedAt: now,
        });
      }
    });

    return { ok: true };
  }
);
