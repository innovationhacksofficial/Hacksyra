import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { enforceRateLimit, Errors, errorResponse, resolveUser } from "@/lib/server/api";
import type { Hackathon, Project, SubmissionWithMeta, Team } from "@/types";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const rl = await enforceRateLimit(req, "project-showcase", 60, 60);
    if (!rl.ok) return rl.response;
    const { id } = await context.params;
    const db = adminDb();
    const pSnap = await db.collection(COLLECTIONS.PROJECTS).doc(id).get();
    if (!pSnap.exists) throw Errors.notFound("Project not found.");
    const project = pSnap.data() as Project;

    const viewer = await resolveUser(req).catch(() => null);
    if (!viewer) {
      throw Errors.unauthorized("Sign in to view submitted projects.");
    }

    let team: Team | null = null;
    if (project.teamId) {
      const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(project.teamId).get();
      if (tSnap.exists) team = tSnap.data() as Team;
    }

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

    const isMember = Boolean(
      (project.memberIds ?? []).includes(viewer.uid) ||
        project.ownerId === viewer.uid ||
        (team?.memberIds ?? []).includes(viewer.uid) ||
        activeSubs.some((s) => (s.memberIds ?? []).includes(viewer.uid))
    );
    const isAdmin = isAdminRole(viewer.role);
    const viewerEmail = (viewer.email ?? "").trim().toLowerCase();
    const isHackathonReviewer = activeSubs.some((s) => {
      const h = hackMap.get(s.hackathonId) as
        | (Hackathon & { judgeUids?: string[]; judgeEmails?: string[] })
        | undefined;
      if (!h) return false;
      const isOrganizer =
        h.organizerId === viewer.uid || (h.coOrganizerIds ?? []).includes(viewer.uid);
      const subJudgeIds = (s as SubmissionWithMeta & { judgeIds?: string[] }).judgeIds ?? [];
      const isJudge =
        subJudgeIds.includes(viewer.uid) ||
        (h.judgeUids ?? []).includes(viewer.uid) ||
        (viewerEmail !== "" &&
          ((h.judgeEmails ?? []).some((e: string) => e.trim().toLowerCase() === viewerEmail) ||
            (h.judgeInvites ?? []).some(
              (j) =>
                j.uid === viewer.uid ||
                (j.email ?? "").trim().toLowerCase() === viewerEmail
            )));
      return isOrganizer || isJudge;
    });

    if (!isMember && !isAdmin && !isHackathonReviewer) {
      throw Errors.forbidden(
        "This project is private. Only its submitters and event organizers can view it."
      );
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
    }, { headers: rl.headers });
  } catch (err) {
    return errorResponse(err);
  }
}
