import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { slugify } from "@/lib/domain/slug";
import { toMillis } from "@/lib/domain/dates";
import { isSubmissionOpenAt } from "@/lib/domain/status";
import { route, Errors } from "@/lib/server/api";
import type { Hackathon, Project, Team } from "@/types";

const Body = z.object({
  hackathonId: z.string().min(4),
  teamId: z.string().optional(),
  projectId: z.string().optional(),
  title: z.string().trim().min(2, "Project name must be at least 2 characters.").max(60, "Project name must be 60 characters or less."),
  tagline: z.string().trim().min(2, "Short description is required.").max(200, "Short description must be 200 characters or less."),
  coverImage: z.string().trim().max(2000).optional(),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 30, windowSec: 60, name: "project-overview" } },
  async ({ user, body }) => {
    const db = adminDb();
    const uid = user!.uid;

    const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${body.hackathonId}_${uid}`);
    const [hSnap, regSnap] = await Promise.all([
      db.collection(COLLECTIONS.HACKATHONS).doc(body.hackathonId).get(),
      regRef.get(),
    ]);
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    if (!regSnap.exists || !["confirmed", "checked_in"].includes(regSnap.data()?.status)) {
      throw Errors.forbidden("You must have a confirmed registration for this hackathon.");
    }
    const h = hSnap.data() as Hackathon;
    const nowMs = Date.now();
    if (!isSubmissionOpenAt(h, nowMs)) {
      const openMs = toMillis(h.submissionOpenDate) ?? toMillis(h.startDate);
      if (openMs != null && nowMs < openMs) {
        throw Errors.forbidden("Project submissions are locked until the submission window opens.");
      }
      throw Errors.gone("The submission deadline for this hackathon has passed.");
    }

    let team: Team | null = null;
    const effectiveTeamId = body.teamId || (regSnap.data()?.teamId as string | undefined);
    if (effectiveTeamId) {
      const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(effectiveTeamId).get();
      if (tSnap.exists) {
        const t = tSnap.data() as Team;
        if (!t.memberIds.includes(uid)) throw Errors.forbidden("You are not a member of this team.");
        team = t;
      }
    }

    const existingProjectId = body.projectId || team?.projectId;
    const now = FieldValue.serverTimestamp();

    if (existingProjectId) {
      const pRef = db.collection(COLLECTIONS.PROJECTS).doc(existingProjectId);
      const pSnap = await pRef.get();
      if (pSnap.exists) {
        const p = pSnap.data() as Project;
        if (!p.memberIds.includes(uid)) throw Errors.forbidden("You do not have access to this project.");
        const nextMembers = team ? Array.from(new Set([...(p.memberIds ?? []), ...team.memberIds])) : p.memberIds;
        const updates: Record<string, unknown> = {
          title: body.title,
          tagline: body.tagline,
          description: p.description ?? "",
          coverImage: body.coverImage ?? p.coverImage ?? "",
          memberIds: nextMembers,
          ...(team ? { teamId: team.id } : {}),
          updatedAt: now,
        };
        await pRef.update(updates);
        if (team && team.projectId !== existingProjectId) {
          await db.collection(COLLECTIONS.TEAMS).doc(team.id).update({ projectId: existingProjectId, updatedAt: now });
        }
        return {
          id: existingProjectId,
          title: body.title,
          tagline: body.tagline,
          coverImage: (body.coverImage ?? p.coverImage ?? "") as string,
        };
      }
    }

    const projectId = `proj_${nanoid(10)}`;
    const memberIds = team ? Array.from(new Set([uid, ...team.memberIds])) : [uid];
    const slug = `${slugify(body.title) || "project"}-${projectId.slice(-4).toLowerCase()}`;

    await db.collection(COLLECTIONS.PROJECTS).doc(projectId).set({
      id: projectId,
      title: body.title,
      slug,
      tagline: body.tagline,
      description: "",
      coverImage: body.coverImage ?? "",
      galleryImages: [],
      technologies: [],
      ownerId: uid,
      ...(team ? { teamId: team.id } : {}),
      memberIds,
      status: "draft",
      isPublic: true,
      likesCount: 0,
      viewsCount: 0,
      bookmarksCount: 0,
      linkedHackathons: [body.hackathonId],
      createdAt: now,
      updatedAt: now,
    });

    if (team) {
      await db.collection(COLLECTIONS.TEAMS).doc(team.id).update({ projectId, updatedAt: now });
    }

    return {
      id: projectId,
      title: body.title,
      tagline: body.tagline,
      coverImage: body.coverImage ?? "",
    };
  }
);
