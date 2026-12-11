import { z } from "zod";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toMillis } from "@/lib/domain/dates";
import { isSubmissionOpenAt } from "@/lib/domain/status";
import { route, Errors } from "@/lib/server/api";
import type { Hackathon, Project, Team } from "@/types";

const RequiredUrl = z
  .string()
  .trim()
  .min(1, "URL is required.")
  .max(500)
  .refine((v) => /^https?:\/\/.+/i.test(v), "Enter a valid URL starting with http:// or https://");

const OptionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => !v || /^https?:\/\/.+/i.test(v), "Enter a valid URL starting with http:// or https://")
  .optional()
  .or(z.literal(""));

const Body = z.object({
  hackathonId: z.string().min(4),
  projectId: z.string().min(4),
  teamId: z.string().optional(),
  description: z.string().trim().min(2, "Project description is required.").max(30000),
  technologies: z.array(z.string().trim().min(1).max(40)).min(1, "Add at least one technology used.").max(30),
  repositoryUrl: RequiredUrl,
  demoVideoUrl: RequiredUrl,
  documentationUrl: RequiredUrl,
  liveUrl: OptionalUrl,
});

function extractSection(markdown: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^##\\s+${escaped}\\s*\\n([\\s\\S]*?)(?=^##\\s+|(?![\\s\\S]))`, "im");
  const m = markdown.match(re);
  return m?.[1]?.trim() ?? "";
}

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 30, windowSec: 60, name: "project-details" } },
  async ({ user, body }) => {
    const db = adminDb();
    const uid = user!.uid;

    const [hSnap, regSnap] = await Promise.all([
      db.collection(COLLECTIONS.HACKATHONS).doc(body.hackathonId).get(),
      db.collection(COLLECTIONS.REGISTRATIONS).doc(`${body.hackathonId}_${uid}`).get(),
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

    const pRef = db.collection(COLLECTIONS.PROJECTS).doc(body.projectId);
    const pSnap = await pRef.get();
    if (!pSnap.exists) throw Errors.notFound("Save Project overview first before saving Project details.");

    const p = pSnap.data() as Project;
    if (!p.memberIds.includes(uid)) throw Errors.forbidden("You do not have access to this project.");

    let nextMembers = p.memberIds;
    const effectiveTeamId = body.teamId || (regSnap.data()?.teamId as string | undefined) || p.teamId;
    if (effectiveTeamId) {
      const tSnap = await db.collection(COLLECTIONS.TEAMS).doc(effectiveTeamId).get();
      if (tSnap.exists) {
        const t = tSnap.data() as Team;
        if (t.memberIds.includes(uid)) {
          nextMembers = Array.from(new Set([...p.memberIds, ...t.memberIds]));
        }
      }
    }

    const cleanTechs = Array.from(new Set(body.technologies.map((t) => t.trim()).filter(Boolean)));
    if (!cleanTechs.length) throw Errors.badRequest("Add at least one technology used.");

    const idea = extractSection(body.description, "Our Idea");
    const features = extractSection(body.description, "Key Features");
    const how = extractSection(body.description, "How we developed");
    const challenges = extractSection(body.description, "Challenges Faced");
    const learnings = extractSection(body.description, "Key Learnings");
    const future = extractSection(body.description, "Future Plans");
    if (!idea || !features || !how || !challenges || !learnings || !future) {
      throw Errors.badRequest("Please fill out all 6 Project details sections.");
    }

    await pRef.update({
      description: body.description,
      inspiration: idea,
      achievements: features,
      howItWorks: how,
      challenges,
      lessonsLearned: learnings,
      futurePlans: future,
      technologies: cleanTechs,
      repositoryUrl: body.repositoryUrl,
      demoVideoUrl: body.demoVideoUrl,
      documentationUrl: body.documentationUrl,
      liveUrl: body.liveUrl || "",
      memberIds: nextMembers,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { ok: true, id: body.projectId };
  }
);
