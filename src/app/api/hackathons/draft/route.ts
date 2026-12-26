import { nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { ensureOrganizerRole } from "@/lib/server/users";
import { audit } from "@/lib/server/audit";
import { route } from "@/lib/server/api";
import { DEFAULT_JUDGING_CRITERIA } from "@/lib/domain/rubric";
import { isUntitledDraftHackathon } from "@/lib/domain/status";
import type { Hackathon, Organization } from "@/types";

/** POST /api/hackathons/draft — creates an empty draft hackathon for any signed-in user. */
export const POST = route(
  { auth: "required", rateLimit: { limit: 15, windowSec: 60, name: "draft-create" } },
  async ({ user, req }) => {
    const db = adminDb();

    const [uSnap, orgSnap] = await Promise.all([
      db.collection(COLLECTIONS.USERS).doc(user!.uid).get(),
      db.collection(COLLECTIONS.ORGANIZATIONS).where("ownerId", "==", user!.uid).limit(1).get(),
    ]);
    const u = uSnap.data() as { displayName?: string; photoURL?: string; email?: string } | undefined;
    const org = orgSnap.empty ? null : (orgSnap.docs[0].data() as Organization);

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
      organizerName: "",
      organizerPhotoURL: null,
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
      notifyJudgesOnJudgingStart: true,
      hasParticipationCertificates: false,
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
      judgingCriteria: DEFAULT_JUDGING_CRITERIA.map((c) => ({ ...c })),
      judgeInvites: [],
      judgeEmails: [],
      judgeUids: [],
      registrationQuestions: [],
      stages: [],
      starterKitEmail: {
        enabled: true,
        subject: "Registration Confirmed – Welcome Aboard!",
        content:
          "Dear Innovator,\n\nCongratulations! Your registration for **{{Hackathon Name}}** is confirmed.\n\nWelcome to a global community of developers, innovators, and builders creating groundbreaking solutions together.\n\n**Next Steps:**\n- Join our official WhatsApp community for live updates & winner announcements.\n- Form or join your team under Dashboard -> Teams.\n- Check the timeline and judging criteria before submitting your project.",
      },
      starterKitOverview: "",
      resources: [],
      pricingDraft: { isFree: true, currency: "INR", tiers: [], coupons: [] },
      createdAt: now,
      updatedAt: now,
    });

    await ensureOrganizerRole(user!.uid);
    await audit({ actorId: user!.uid, actorEmail: user!.email, action: "hackathon.draft_created", resource: "hackathons", resourceId: id, req });
    return { id };
  }
);

/** DELETE /api/hackathons/draft — deletes all unpublished, untitled drafts owned by the signed-in user. */
export const DELETE = route(
  { auth: "required", rateLimit: { limit: 10, windowSec: 60, name: "draft-bulk-delete" } },
  async ({ user, req }) => {
    const db = adminDb();
    const snap = await db.collection(COLLECTIONS.HACKATHONS).where("organizerId", "==", user!.uid).get();
    const targets = snap.docs.filter((d) => isUntitledDraftHackathon(d.data() as Hackathon));

    if (targets.length === 0) {
      return { ok: true, deletedCount: 0, deletedIds: [] };
    }

    const refsToDelete: FirebaseFirestore.DocumentReference[] = [];
    const slugChecks: { ref: FirebaseFirestore.DocumentReference; ownerHackathonId: string }[] = [];

    for (const target of targets) {
      const h = target.data() as Hackathon & { reservedSlug?: string };
      const slugKeys = Array.from(
        new Set([h.slug, h.reservedSlug].filter((v): v is string => Boolean(v && v.trim())))
      );
      for (const slugKey of slugKeys) {
        slugChecks.push({ ref: db.collection(COLLECTIONS.SLUGS).doc(slugKey), ownerHackathonId: target.id });
      }
      refsToDelete.push(target.ref);
    }

    if (slugChecks.length > 0) {
      const slugSnaps = await db.getAll(...slugChecks.map((c) => c.ref));
      slugSnaps.forEach((slugSnap, idx) => {
        if (slugSnap.exists && slugSnap.data()?.hackathonId === slugChecks[idx].ownerHackathonId) {
          refsToDelete.push(slugChecks[idx].ref);
        }
      });
    }

    for (let i = 0; i < refsToDelete.length; i += 400) {
      const chunk = refsToDelete.slice(i, i + 400);
      const batch = db.batch();
      chunk.forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    await Promise.all(targets.map((target) => target.ref.collection("private").doc("access").delete().catch(() => {})));

    const deletedIds = targets.map((t) => t.id);
    await audit({
      actorId: user!.uid,
      actorEmail: user!.email,
      action: "hackathon.untitled_drafts_cleared",
      resource: "hackathons",
      metadata: { count: deletedIds.length },
      req,
    });

    return { ok: true, deletedCount: deletedIds.length, deletedIds };
  }
);

