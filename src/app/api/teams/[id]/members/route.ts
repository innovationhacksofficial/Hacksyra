import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { route, Errors } from "@/lib/server/api";
import type { Team } from "@/types";

export type TeamMemberSummary = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string | null;
  isCaptain: boolean;
};

export type TeamInviteSummary = {
  id: string;
  inviteeEmail: string;
  status: string;
};

export const GET = route<undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 60, windowSec: 60, name: "team-members" } },
  async ({ user, params }) => {
    const db = adminDb();
    const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(params.id).get();
    if (!tSnap.exists) throw Errors.notFound("Team not found.");
    const team = tSnap.data() as Team;
    if (!team.memberIds.includes(user!.uid)) throw Errors.forbidden();

    const memberIds = Array.isArray(team.memberIds) ? team.memberIds : [];
    const members: TeamMemberSummary[] = await Promise.all(
      memberIds.map(async (uid) => {
        const [uSnap, pSnap, authUser] = await Promise.all([
          db.collection(COLLECTIONS.USERS).doc(uid).get(),
          db.collection(COLLECTIONS.USER_PROFILES).doc(uid).get(),
          adminAuth().getUser(uid).catch(() => null),
        ]);
        const u = uSnap.data() as { displayName?: string; photoURL?: string; avatar?: string; email?: string } | undefined;
        const p = pSnap.data() as { displayName?: string; avatar?: string; photoURL?: string } | undefined;
        return {
          uid,
          displayName: p?.displayName || u?.displayName || authUser?.displayName || u?.email || authUser?.email || "Builder",
          photoURL: p?.avatar || p?.photoURL || u?.photoURL || u?.avatar || authUser?.photoURL || null,
          email: u?.email || authUser?.email || null,
          isCaptain: uid === team.captainId,
        };
      })
    );

    const invSnap = await db
      .collection(COLLECTIONS.TEAM_INVITATIONS)
      .where("teamId", "==", team.id)
      .get();

    const invitations: TeamInviteSummary[] = invSnap.docs
      .map((d) => {
        const data = d.data() as { id?: string; inviteeEmail?: string; status?: string };
        return {
          id: data.id ?? d.id,
          inviteeEmail: data.inviteeEmail ?? "",
          status: data.status ?? "pending",
        };
      })
      .filter((inv) => inv.inviteeEmail && inv.status === "pending");

    return { members, invitations };
  }
);
