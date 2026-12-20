import { z } from "zod";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { nextStatusOnApprove } from "@/lib/domain/admin-logic";
import { isLive, EDITABLE_STATUSES } from "@/lib/domain/status";
import { toDate } from "@/lib/domain/dates";
import { RESERVED_SLUGS, SLUG_RE, buildSearchKeywords, slugify } from "@/lib/domain/slug";
import { safeHttpUrl } from "@/lib/security";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { triggerJudgingStartedNotificationsForHackathon } from "@/lib/server/judging-notify";
import type { Hackathon, HackathonVisibility } from "@/types";

const ALLOWED_KEYS = new Set([
  "name",
  "slug",
  "tagline",
  "summary",
  "description",
  "rules",
  "category",
  "themes",
  "technologies",
  "difficulty",
  "mode",
  "visibility",
  "inviteCode",
  "coverImage",
  "logoImage",
  "organizerName",
  "organizerPhotoURL",
  "bannerImages",
  "contactEmail",
  "whatsappUrl",
  "discordUrl",
  "supportChannel",
  "studentsOnly",
  "minAge",
  "eligibleCountries",
  "emailDomainRestrictions",
  "requiresApproval",
  "faq",
  "country",
  "city",
  "venueName",
  "venueAddress",
  "onlinePlatform",
  "eventTimezone",
  "publicationDate",
  "registrationOpenDate",
  "registrationCloseDate",
  "startDate",
  "endDate",
  "teamFormationDeadline",
  "submissionOpenDate",
  "submissionCloseDate",
  "judgingStartDate",
  "judgingEndDate",
  "resultsAnnouncementDate",
  "stages",
  "schedule",
  "starterKitEmail",
  "starterKitOverview",
  "resources",
  "allowSolo",
  "requiresTeam",
  "allowsIndividuals",
  "minTeamSize",
  "maxTeamSize",
  "registrationCapacity",
  "hasWaitlist",
  "registrationMode",
  "publicTeamDiscovery",
  "registrationQuestions",
  "tracks",
  "prizes",
  "totalPrizeInPaise",
  "sponsors",
  "judgingCriteria",
  "allowMultipleTracks",
  "allowMultipleProjects",
  "hasPublicVoting",
  "isBlindJudging",
  "notifyJudgesOnJudgingStart",
  "hasParticipationCertificates",
  "completedSteps",
  "completionPercentage",
]);

const DATE_KEYS = new Set([
  "publicationDate",
  "registrationOpenDate",
  "registrationCloseDate",
  "startDate",
  "endDate",
  "teamFormationDeadline",
  "submissionOpenDate",
  "submissionCloseDate",
  "judgingStartDate",
  "judgingEndDate",
  "resultsAnnouncementDate",
]);

function coerceDateField(val: unknown): Timestamp | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === "") return null;
  const d = toDate(val as never);
  return d ? Timestamp.fromDate(d) : null;
}

const Body = z.object({
  patch: z.record(z.unknown()),
});

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 40, windowSec: 60, name: "hackathon-edit" } },
  async ({ user, body, params, req }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.id);
    const hSnap = await hRef.get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon & { reservedSlug?: string };

    const owns = h.organizerId === user!.uid || (h.coOrganizerIds ?? []).includes(user!.uid) || isAdminRole(user!.role);
    if (!owns) throw Errors.forbidden();

    const currentlyLive = isLive(h.status);
    if (h.status === "pending_review" && !isAdminRole(user!.role)) {
      throw Errors.conflict("Hackathon cannot be edited while under admin review.");
    }
    if (h.status === "results_announced" || h.status === "completed") {
      if (!isAdminRole(user!.role)) {
        throw Errors.conflict(`Hackathon cannot be edited after results are announced ("${h.status}").`);
      }
    }
    if (!currentlyLive && !EDITABLE_STATUSES.includes(h.status)) {
      throw Errors.conflict(`Hackathon cannot be edited while status is "${h.status}".`);
    }

    const URL_FIELDS = new Set(["whatsappUrl", "discordUrl", "coverImage", "logoImage", "organizerPhotoURL", "website"]);
    const update: Record<string, unknown> = {};
    let timelineOrVisibilityChanged = false;

    for (const [k, rawVal] of Object.entries(body.patch)) {
      if (!ALLOWED_KEYS.has(k)) continue;
      let val = rawVal;

      if (URL_FIELDS.has(k) && typeof rawVal === "string" && rawVal.trim()) {
        const cleanUrl = safeHttpUrl(rawVal);
        if (!cleanUrl) throw Errors.badRequest(`Field "${k}" must be a valid http:// or https:// URL.`);
        val = cleanUrl;
      } else if (k === "bannerImages" && Array.isArray(rawVal)) {
        val = rawVal.map((item) => {
          if (typeof item !== "string" || !item.trim()) return "";
          const clean = safeHttpUrl(item);
          if (!clean) throw Errors.badRequest("All banner image URLs must be valid http:// or https:// URLs.");
          return clean;
        }).filter(Boolean).slice(0, 12);
      } else if (k === "slug") {
        const cleanSlug = slugify(String(rawVal ?? ""));
        if (!SLUG_RE.test(cleanSlug) || RESERVED_SLUGS.has(cleanSlug)) {
          throw Errors.badRequest("URL slug must be 3–60 lowercase letters, numbers, or hyphens (and not reserved).");
        }
        val = cleanSlug;
      } else if (DATE_KEYS.has(k)) {
        val = coerceDateField(rawVal);
        if (val === undefined) continue;
        timelineOrVisibilityChanged = true;
      } else if (k === "visibility") {
        timelineOrVisibilityChanged = true;
      } else if (k === "schedule" && Array.isArray(rawVal)) {
        val = rawVal.map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            ...obj,
            ...(obj.startTime ? { startTime: coerceDateField(obj.startTime) ?? obj.startTime } : {}),
            ...(obj.endTime ? { endTime: coerceDateField(obj.endTime) ?? obj.endTime } : {}),
          };
        });
      } else if (k === "stages" && Array.isArray(rawVal)) {
        val = rawVal.map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            ...obj,
            ...(obj.startDate ? { startDate: coerceDateField(obj.startDate) ?? obj.startDate } : {}),
            ...(obj.endDate ? { endDate: coerceDateField(obj.endDate) ?? obj.endDate } : {}),
          };
        });
      }

      update[k] = val;
      if (k === "prizes" && Array.isArray(val)) {
        update.totalPrizeInPaise = (val as { type?: string; cashAmount?: unknown; winnersCount?: unknown }[]).reduce(
          (sum, p) =>
            sum +
            (Number(p.cashAmount) > 0
              ? Math.round(Number(p.cashAmount) * Math.max(1, Number(p.winnersCount) || 1) * 100)
              : 0),
          0
        );
      }
      if (k === "judgeInvites" && Array.isArray(val)) {
        const list = val as { email?: string; uid?: string }[];
        update.judgeEmails = list
          .map((j) => j.email?.trim().toLowerCase())
          .filter((v): v is string => Boolean(v));
        update.judgeUids = list
          .map((j) => j.uid?.trim())
          .filter((v): v is string => Boolean(v));
      }
    }

    if (Object.keys(update).length === 0) {
      return { ok: true, requiresReview: false, slug: h.slug, status: h.status };
    }

    const desiredSlug = (update.slug as string | undefined) ?? h.slug;
    const oldSlug = h.reservedSlug || h.slug;
    const slugChanged = Boolean(update.slug && desiredSlug !== oldSlug);

    const mergedName = (update.name as string | undefined) ?? h.name;
    const mergedTagline = (update.tagline as string | undefined) ?? h.tagline;
    const mergedCat = (update.category as string | undefined) ?? h.category;
    const mergedCity = (update.city as string | undefined) ?? h.city;
    const mergedThemes = (update.themes as string[] | undefined) ?? h.themes;
    const mergedTech = (update.technologies as string[] | undefined) ?? h.technologies;
    update.searchKeywords = buildSearchKeywords(mergedName, mergedTagline, mergedCat, mergedCity, mergedThemes, mergedTech);
    update.updatedAt = FieldValue.serverTimestamp();

    if (currentlyLive && timelineOrVisibilityChanged) {
      const mergedVisibility = ((update.visibility as HackathonVisibility | undefined) ?? h.visibility ?? "public") as HackathonVisibility;
      const mergedForStatus = {
        ...h,
        ...update,
        visibility: mergedVisibility,
      };
      const next = nextStatusOnApprove(mergedForStatus);
      update.status = next.status;
      update.isListed = next.isListed;
    }

    // Move inviteCode into private server-only subcollection instead of world-readable hackathon doc.
    if (typeof update.inviteCode === "string") {
      const code = update.inviteCode.trim();
      await hRef.collection("private").doc("access").set(
        { inviteCode: code, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
      update.inviteCode = FieldValue.delete();
    }

    if (slugChanged || update.slug) {
      await db.runTransaction(async (tx) => {
        const newSlugRef = db.collection(COLLECTIONS.SLUGS).doc(desiredSlug);
        const oldSlugRef = oldSlug && oldSlug !== desiredSlug ? db.collection(COLLECTIONS.SLUGS).doc(oldSlug) : null;
        const [newSnap, oldSnap] = await Promise.all([
          tx.get(newSlugRef),
          oldSlugRef ? tx.get(oldSlugRef) : Promise.resolve(null),
        ]);
        if (newSnap.exists && newSnap.data()?.hackathonId !== params.id) {
          throw Errors.conflict("That URL slug is already in use by another hackathon.");
        }
        if (oldSlugRef && oldSnap?.exists && oldSnap.data()?.hackathonId === params.id) {
          tx.delete(oldSlugRef);
        }
        tx.set(newSlugRef, { hackathonId: params.id, updatedAt: FieldValue.serverTimestamp() });
        tx.update(hRef, { ...update, slug: desiredSlug, reservedSlug: desiredSlug });
      });
    } else {
      await hRef.update(update);
    }

    // Keep linked participant records aligned when name or URL slug updates
    if (slugChanged || (update.name && update.name !== h.name)) {
      const linkedPayload: Record<string, unknown> = {
        ...(slugChanged ? { hackathonSlug: desiredSlug } : {}),
        ...(update.name ? { hackathonName: mergedName } : {}),
      };
      const cols = [
        COLLECTIONS.REGISTRATIONS,
        COLLECTIONS.TEAMS,
        COLLECTIONS.SUBMISSIONS,
        COLLECTIONS.PROJECTS,
      ];
      await Promise.all(
        cols.map(async (colName) => {
          const snap = await db.collection(colName).where("hackathonId", "==", params.id).limit(500).get();
          if (snap.empty) return;
          const batch = db.batch();
          snap.docs.forEach((docSnap) => batch.update(docSnap.ref, linkedPayload));
          await batch.commit();
        })
      ).catch(() => {});
    }

    await audit({
      actorId: user!.uid,
      action: "hackathon.live_updated",
      resource: "hackathons",
      resourceId: params.id,
      metadata: { keys: Object.keys(update), slug: desiredSlug },
      req,
    });

    if (currentlyLive && (timelineOrVisibilityChanged || "judgingStartDate" in update || "judgeInvites" in update)) {
      void hRef
        .get()
        .then((s) => (s.exists ? triggerJudgingStartedNotificationsForHackathon({ ...(s.data() as Hackathon), id: params.id }) : null))
        .catch(() => {});
    }

    return {
      ok: true,
      requiresReview: false,
      slug: desiredSlug,
      status: (update.status as string | undefined) ?? h.status,
    };
  }
);
