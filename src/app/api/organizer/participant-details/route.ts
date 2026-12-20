import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { route, Errors } from "@/lib/server/api";
import type { Hackathon, Project, Registration, Submission, Team } from "@/types";

export const GET = route(
  { auth: "required", rateLimit: { limit: 60, windowSec: 60, name: "org-participant-details" } },
  async ({ user, req }) => {
    const hackathonId = req.nextUrl.searchParams.get("hackathonId")?.trim() || "";
    const participantUid = req.nextUrl.searchParams.get("userId")?.trim() || "";
    if (!hackathonId || !participantUid) {
      throw Errors.badRequest("hackathonId and userId are required.");
    }

    const db = adminDb();
    const hSnap = await db.collection(COLLECTIONS.HACKATHONS).doc(hackathonId).get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon;

    const isOrg = h.organizerId === user!.uid || (h.coOrganizerIds ?? []).includes(user!.uid);
    if (!isOrg && !isAdminRole(user!.role)) {
      throw Errors.forbidden("Only the organizer of this hackathon can view participant details.");
    }

    const regSnap = await db.collection(COLLECTIONS.REGISTRATIONS).doc(`${hackathonId}_${participantUid}`).get();
    if (!regSnap.exists) {
      throw Errors.notFound("This user is not registered for this hackathon.");
    }
    const registration = regSnap.data() as Registration;

    const [userDocSnap, orderSnap] = await Promise.all([
      db.collection(COLLECTIONS.USERS).doc(participantUid).get().catch(() => null),
      registration?.orderId
        ? db.collection(COLLECTIONS.ORDERS).doc(registration.orderId).get().catch(() => null)
        : Promise.resolve(null),
    ]);
    const participantUser = userDocSnap?.exists
      ? (() => {
          const d = userDocSnap.data() as Record<string, unknown>;
          return {
            degree: (d.degree as string | undefined) ?? null,
            graduationYear: (d.graduationYear as string | undefined) ?? null,
            country: (d.country as string | undefined) ?? null,
            bio: (d.bio as string | undefined) ?? null,
            experienceLevel: (d.experienceLevel as string | undefined) ?? null,
            githubUrl: (d.githubUrl as string | undefined) ?? null,
            linkedinUrl: (d.linkedinUrl as string | undefined) ?? null,
            websiteUrl: (d.websiteUrl as string | undefined) ?? null,
          };
        })()
      : null;
    const order = orderSnap?.exists
      ? (() => {
          const o = orderSnap.data() as Record<string, unknown>;
          return {
            orderNumber: (o.orderNumber as string | undefined) ?? null,
            status: (o.status as string | undefined) ?? null,
            total: Number(o.total ?? 0),
            currency: (o.currency as string | undefined) ?? "INR",
            tierName: (o.tierName as string | undefined) ?? null,
            gstAmount: Number(o.gstAmount ?? 0),
          };
        })()
      : null;

    let team: Team | null = null;
    if (registration?.teamId) {
      const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(registration.teamId).get();
      if (tSnap.exists) team = tSnap.data() as Team;
    }

    const memberIds = team?.memberIds?.length ? team.memberIds : [participantUid];
    const members = await Promise.all(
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
          isCaptain: team ? uid === team.captainId : false,
        };
      })
    );

    // Resolve submission (team or solo)
    const subId = `${hackathonId}_${team?.id || participantUid}`;
    let subSnap = await db.collection(COLLECTIONS.SUBMISSIONS).doc(subId).get();
    if (!subSnap.exists && team?.submissionId) {
      subSnap = await db.collection(COLLECTIONS.SUBMISSIONS).doc(team.submissionId).get();
    }
    const submission = subSnap.exists ? (subSnap.data() as Submission) : null;

    let snapshot: Record<string, unknown> | null = null;
    if (submission?.snapshotId) {
      const snapDoc = await db.collection(COLLECTIONS.SUBMISSION_SNAPSHOTS).doc(submission.snapshotId).get();
      if (snapDoc.exists) snapshot = snapDoc.data() as Record<string, unknown>;
    }

    // Resolve project (submission -> team -> memberIds linked to hackathon)
    let project: Project | null = null;
    const projectId = submission?.projectId || team?.projectId;
    if (projectId) {
      const pSnap = await db.collection(COLLECTIONS.PROJECTS).doc(projectId).get();
      if (pSnap.exists) project = pSnap.data() as Project;
    }
    if (!project) {
      const pQuery = await db
        .collection(COLLECTIONS.PROJECTS)
        .where("memberIds", "array-contains", participantUid)
        .limit(10)
        .get();
      const matched = pQuery.docs
        .map((d) => d.data() as Project)
        .find((p) => (p.linkedHackathons ?? []).includes(hackathonId));
      if (matched) project = matched;
    }

    return { registration, participantUser, order, team, members, project, submission, snapshot };
  }
);
