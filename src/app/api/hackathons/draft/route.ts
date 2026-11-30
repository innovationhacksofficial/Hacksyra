import { nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { ensureOrganizerRole } from "@/lib/server/users";
import { audit } from "@/lib/server/audit";
import { route, Errors } from "@/lib/server/api";
import type { Organization } from "@/types";

/** POST /api/hackathons/draft — creates an empty draft hackathon (requires one-time verified organizer profile unless admin). */
export const POST = route(
  { auth: "required", rateLimit: { limit: 15, windowSec: 60, name: "draft-create" } },
  async ({ user, req }) => {
    const db = adminDb();
    const isAdmin = isAdminRole(user!.role);

    const [uSnap, orgSnap] = await Promise.all([
      db.collection(COLLECTIONS.USERS).doc(user!.uid).get(),
      db.collection(COLLECTIONS.ORGANIZATIONS).where("ownerId", "==", user!.uid).limit(1).get(),
    ]);
    const u = uSnap.data() as { displayName?: string; photoURL?: string; email?: string } | undefined;
    const org = orgSnap.empty ? null : (orgSnap.docs[0].data() as Organization);

    if (!isAdmin && org?.verificationStatus !== "verified") {
      throw Errors.forbidden(
        org?.verificationStatus === "pending"
          ? "Your organizer verification request is under admin review. Once approved, you can create hackathons anytime."
          : "Complete one-time organizer verification first in Organizer → Profile & Verification."
      );
    }

    const id = `hack_${nanoid(12)}`;
    const now = FieldValue.serverTimestamp();

    await db.collection(COLLECTIONS.HACKATHONS).doc(id).set({
      id,
      name: "",
      slug: "",
      tagline: "",
      summary: "",
      description: "",
      rules: "",
      category: "ai_ml",
      themes: [],
      technologies: [],
      difficulty: "open",
      mode: "online",
      status: "draft",
      visibility: "public",
      organizerId: user!.uid,
      organizationId: org?.id ?? null,
      organizerType: org && org.type !== "individual" ? "organization" : "user",
      organizerName: org?.name || u?.displayName || user!.name || "Organizer",
      organizerPhotoURL: org?.logo ?? u?.photoURL ?? null,
      coOrganizerIds: [],
      contactEmail: org?.contactEmail || u?.email || user!.email || "",
      bannerImages: [],
      eventTimezone: "Asia/Kolkata",
      isPublic: true,
      allowsIndividuals: true,
      requiresTeam: false,
      studentsOnly: false,
      requiresApproval: false,
      minTeamSize: 1,
      maxTeamSize: 4,
      allowSolo: true,
      publicTeamDiscovery: true,
      hasWaitlist: true,
      registrationMode: "open",
      isFree: true,
      currency: "INR",
      allowMultipleTracks: false,
      allowMultipleProjects: false,
      hasPublicVoting: false,
      isBlindJudging: false,
      registrationCount: 0,
      teamCount: 0,
      submissionCount: 0,
      viewCount: 0,
      isFeatured: false,
      isStaffPick: false,
      isListed: false,
      completionPercentage: 0,
      completedSteps: [],
      tracks: [],
      prizes: [],
      sponsors: [],
      faq: [],
      schedule: [],
      judgingCriteria: [
        { id: "c1", name: "Impact & Usefulness", description: "How well does it solve a real problem?", weight: 40, maxScore: 10 },
        { id: "c2", name: "Technical Execution", description: "Engineering depth and polish", weight: 35, maxScore: 10 },
        { id: "c3", name: "Innovation & Demo", description: "Originality and clarity of presentation", weight: 25, maxScore: 10 },
      ],
      judgeInvites: [],
      registrationQuestions: [],
      stages: [],
      pricingDraft: { isFree: true, currency: "INR", tiers: [], coupons: [] },
      createdAt: now,
      updatedAt: now,
    });

    await ensureOrganizerRole(user!.uid);
    await audit({ actorId: user!.uid, actorEmail: user!.email, action: "hackathon.draft_created", resource: "hackathons", resourceId: id, req });
    return { id };
  }
);

