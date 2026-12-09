import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { Errors, errorResponse, resolveUser } from "@/lib/server/api";
import type { Hackathon, Project, SubmissionWithMeta, Team } from "@/types";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const db = adminDb();
    const pSnap = await db.collection(COLLECTIONS.PROJECTS).doc(id).get();
    if (!pSnap.exists) throw Errors.notFound("Project not found.");
    const project = pSnap.data() as Project;

    const viewer = await resolveUser(req).catch(() => null);
    const isMember = Boolean(viewer && (project.memberIds ?? []).includes(viewer.uid));
    const isAdmin = Boolean(viewer && isAdminRole(viewer.role));
    const isPublicPublished = Boolean(project.isPublic && project.status === "published");

    if (!isPublicPublished && !isMember && !isAdmin) {
      throw Errors.forbidden("This project is private.");
    }

    let team: Team | null = null;
    if (project.teamId) {
      const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(project.teamId).get();
      if (tSnap.exists) team = tSnap.data() as Team;
    }

    const memberIds = Array.from(
      new Set([
        ...(team?.memberIds ?? []),
        ...(project.memberIds ?? []),
        ...(project.ownerId ? [project.ownerId] : []),
      ])
    );

    const members = await Promise.all(
      memberIds.map(async (uid) => {
        const [uSnap, pSnapUser, authUser] = await Promise.all([
          db.collection(COLLECTIONS.USERS).doc(uid).get(),
          db.collection(COLLECTIONS.USER_PROFILES).doc(uid).get(),
          adminAuth().getUser(uid).catch(() => null),
        ]);
        const u = uSnap.data() as { displayName?: string; photoURL?: string; avatar?: string; email?: string } | undefined;
        const prof = pSnapUser.data() as { displayName?: string; avatar?: string; photoURL?: string } | undefined;
        return {
          uid,
          displayName: prof?.displayName || u?.displayName || authUser?.displayName || u?.email || authUser?.email || "Builder",
          photoURL: prof?.avatar || prof?.photoURL || u?.photoURL || u?.avatar || authUser?.photoURL || null,
          email: isMember || isAdmin ? u?.email || authUser?.email || null : null,
          isCaptain: team ? uid === team.captainId : uid === project.ownerId,
        };
      })
    );

    const subSnap = await db
      .collection(COLLECTIONS.SUBMISSIONS)
      .where("projectId", "==", project.id)
      .get();

    const activeSubs = subSnap.docs
      .map((d) => d.data() as SubmissionWithMeta)
      .filter((s) => s.status !== "withdrawn" && s.status !== "draft");

    const hackIds = Array.from(
      new Set([...activeSubs.map((s) => s.hackathonId), ...(project.linkedHackathons ?? [])])
    ).filter(Boolean);

    const hackMap = new Map<string, Hackathon>();
    await Promise.all(
      hackIds.map(async (hid) => {
        const hDoc = await db.collection(COLLECTIONS.HACKATHONS).doc(hid).get();
        if (hDoc.exists) hackMap.set(hid, hDoc.data() as Hackathon);
      })
    );

    const submittedHackathons = activeSubs.map((s) => {
      const h = hackMap.get(s.hackathonId);
      const trackNames = (s.trackIds ?? []).map(
        (tid) => h?.tracks?.find((t) => t.id === tid)?.name ?? (tid === "general" ? "General" : tid)
      );
      const subTs = (s.submittedAt ?? s.updatedAt) as { toDate?: () => Date } | undefined;
      return {
        hackathonId: s.hackathonId,
        hackathonName: h?.name || s.hackathonName || "Hackathon",
        hackathonSlug: h?.slug || s.hackathonSlug,
        hackathonLogo: h?.organizerPhotoURL || h?.logoImage,
        hackathonBanner: h?.coverImage || h?.bannerImages?.[0],
        status: s.status,
        trackNames,
        submittedAtIso: subTs?.toDate ? subTs.toDate().toISOString() : undefined,
      };
    });

    return NextResponse.json({
      project,
      teamName: team?.name,
      members,
      submittedHackathons,
      canEdit: isMember || isAdmin,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
