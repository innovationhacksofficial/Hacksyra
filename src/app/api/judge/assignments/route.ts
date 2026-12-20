import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { LIVE_STATUSES } from "@/lib/domain/status";
import { Errors, route } from "@/lib/server/api";
import { triggerJudgingStartedNotificationsForHackathon } from "@/lib/server/judging-notify";
import type { Hackathon, JudgeInvite, Project, SubmissionWithMeta } from "@/types";

type HydratedSnapshot = {
  title?: string;
  tagline?: string;
  description?: string;
  howItWorks?: string;
  challenges?: string;
  technologies?: string[];
  repositoryUrl?: string;
  liveUrl?: string;
  demoVideoUrl?: string;
  coverImage?: string;
};

type JudgeDiscoverHackathon = Pick<
  Hackathon,
  | "id"
  | "slug"
  | "name"
  | "tagline"
  | "coverImage"
  | "logoImage"
  | "organizerName"
  | "contactEmail"
  | "mode"
  | "status"
  | "startDate"
  | "endDate"
  | "judgingStartDate"
  | "judgingEndDate"
  | "totalPrizeInPaise"
  | "currency"
  | "registrationCount"
  | "submissionCount"
  | "judgingCriteria"
> & {
  requestStatus?: "pending" | "approved" | "declined" | null;
  organizerEmail?: string;
};

export const GET = route(
  { auth: "required", rateLimit: { limit: 30, windowSec: 60, name: "judge-assignments" } },
  async ({ user }) => {
  const db = adminDb();
  const uid = user!.uid;
  const email = user!.emailVerified ? (user!.email ?? "").trim().toLowerCase() : "";

  // Query index-free top-level fields first; optionally fall back to collectionGroup only if an index exists.
  const [own, coOrg, byJudgeUid, byJudgeEmail, liveSnap, listedSnap, subAssigned, cgByUid, cgByEmail] = await Promise.all([
    db.collection(COLLECTIONS.HACKATHONS).where("organizerId", "==", uid).get(),
    db.collection(COLLECTIONS.HACKATHONS).where("coOrganizerIds", "array-contains", uid).get().catch(() => null),
    db.collection(COLLECTIONS.HACKATHONS).where("judgeUids", "array-contains", uid).get().catch(() => null),
    email ? db.collection(COLLECTIONS.HACKATHONS).where("judgeEmails", "array-contains", email).get().catch(() => null) : Promise.resolve(null),
    db.collection(COLLECTIONS.HACKATHONS).where("status", "in", LIVE_STATUSES).get().catch(() => null),
    db.collection(COLLECTIONS.HACKATHONS).where("isListed", "==", true).get().catch(() => null),
    db.collection(COLLECTIONS.SUBMISSIONS).where("judgeIds", "array-contains", uid).get().catch(() => null),
    db.collectionGroup(SUB.JUDGES).where("uid", "==", uid).get().catch(() => null),
    email ? db.collectionGroup(SUB.JUDGES).where("email", "==", email).get().catch(() => null) : Promise.resolve(null),
  ]);

  const isInvitedAnywhere = Boolean(
    byJudgeUid?.size ||
      byJudgeEmail?.size ||
      cgByUid?.size ||
      cgByEmail?.size ||
      liveSnap?.docs.some((d) =>
        ((d.data() as Hackathon).judgeInvites ?? []).some(
          (j) => j.uid === uid || (email !== "" && j.email?.trim().toLowerCase() === email)
        )
      )
  );

  if (user!.role !== "judge" && user!.role !== "super_admin") {
    const uDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get().catch(() => null);
    const uData = uDoc?.data() as { roles?: string[]; userType?: string } | undefined;
    const hasJudgeRole = Boolean(uData?.roles?.includes("judge") || uData?.userType === "judge");
    if (!hasJudgeRole && !isInvitedAnywhere) {
      throw Errors.forbidden("Judging Panel is restricted to Judge accounts or invited judges.");
    }
    if (!hasJudgeRole && isInvitedAnywhere) {
      void db
        .collection(COLLECTIONS.USERS)
        .doc(uid)
        .set({ roles: FieldValue.arrayUnion("judge") }, { merge: true })
        .catch(() => {});
    }
  }

  const hackDocs = new Map<string, Hackathon>();
  const addDoc = (id: string, data: Hackathon) => {
    if (!hackDocs.has(id)) hackDocs.set(id, { ...data, id });
  };

  own.docs.forEach((d) => addDoc(d.id, d.data() as Hackathon));
  coOrg?.docs.forEach((d) => addDoc(d.id, d.data() as Hackathon));
  byJudgeUid?.docs.forEach((d) => addDoc(d.id, d.data() as Hackathon));
  byJudgeEmail?.docs.forEach((d) => addDoc(d.id, d.data() as Hackathon));

  const allLiveMap = new Map<string, Hackathon>();
  liveSnap?.docs.forEach((d) => allLiveMap.set(d.id, { ...(d.data() as Hackathon), id: d.id }));
  listedSnap?.docs.forEach((d) => {
    if (!allLiveMap.has(d.id)) allLiveMap.set(d.id, { ...(d.data() as Hackathon), id: d.id });
  });

  allLiveMap.forEach((h, id) => {
    const isInvitedJudge = (h.judgeInvites ?? []).some(
      (j) => j.uid === uid || (email !== "" && j.email?.trim().toLowerCase() === email)
    );
    if (isInvitedJudge) addDoc(id, h);
  });

  const extraIds = new Set<string>();
  subAssigned?.docs.forEach((d) => {
    const hid = (d.data() as SubmissionWithMeta).hackathonId;
    if (hid && !hackDocs.has(hid)) extraIds.add(hid);
  });
  cgByUid?.docs.forEach((d) => {
    const hid = d.ref.parent.parent?.id;
    if (hid && !hackDocs.has(hid)) extraIds.add(hid);
  });
  cgByEmail?.docs.forEach((d) => {
    const hid = d.ref.parent.parent?.id;
    if (hid && !hackDocs.has(hid)) extraIds.add(hid);
  });

  if (extraIds.size > 0) {
    const fetched = await Promise.all(
      Array.from(extraIds).map((hid) => db.collection(COLLECTIONS.HACKATHONS).doc(hid).get())
    );
    fetched.forEach((snap) => {
      if (snap.exists) addDoc(snap.id, snap.data() as Hackathon);
    });
  }

  // Claim UID onto any invited judge records matched only by email
  if (email) {
    for (const h of hackDocs.values()) {
      const idx = (h.judgeInvites ?? []).findIndex((j) => j.email?.trim().toLowerCase() === email && (!j.uid || j.status === "invited"));
      if (idx >= 0) {
        const nextInvites: JudgeInvite[] = (h.judgeInvites ?? []).map((j, i) =>
          i === idx ? { ...j, uid, status: "accepted" } : j
        );
        void db
          .collection(COLLECTIONS.HACKATHONS)
          .doc(h.id)
          .update({
            judgeInvites: nextInvites,
            judgeUids: FieldValue.arrayUnion(uid),
          })
          .catch(() => {});
      }
    }
  }

  // Ensure judging-started Brevo emails fire if a hackathon's judging window opened
  for (const h of hackDocs.values()) {
    void triggerJudgingStartedNotificationsForHackathon(h).catch(() => {});
  }

  const hackathons = await Promise.all(
    Array.from(hackDocs.values()).map(async (h) => {
      const sSnap = await db.collection(COLLECTIONS.SUBMISSIONS).where("hackathonId", "==", h.id).get();
      const rawSubs = sSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as SubmissionWithMeta & { snapshot?: HydratedSnapshot; snapshotId?: string }))
        .filter((s) => s.status !== "withdrawn" && s.status !== "draft");

      // Hydrate immutable snapshot or fallback to project doc so judges always see description, video, tech stack, GitHub, and live link
      const hydratedSubs = await Promise.all(
        rawSubs.map(async (s) => {
          let snapshot: HydratedSnapshot | undefined = s.snapshot;
          if (!snapshot && s.snapshotId) {
            const snapDoc = await db.collection(COLLECTIONS.SUBMISSION_SNAPSHOTS).doc(s.snapshotId).get().catch(() => null);
            const snapData = snapDoc?.exists ? (snapDoc.data() as { project?: HydratedSnapshot }) : undefined;
            if (snapData?.project) snapshot = snapData.project;
          }
          if (!snapshot && s.projectId) {
            const pDoc = await db.collection(COLLECTIONS.PROJECTS).doc(s.projectId).get().catch(() => null);
            if (pDoc?.exists) {
              const p = pDoc.data() as Project;
              snapshot = {
                title: p.title,
                tagline: p.tagline,
                description: p.description,
                howItWorks: p.howItWorks,
                challenges: p.challenges,
                technologies: p.technologies,
                repositoryUrl: p.repositoryUrl,
                liveUrl: p.liveUrl,
                demoVideoUrl: p.demoVideoUrl,
                coverImage: p.coverImage,
              };
            }
          }
          if (h.isBlindJudging) {
            return {
              ...s,
              teamName: "Blind Submission",
              teamId: null,
              memberIds: [],
              submittedBy: "",
              projectId: "",
              snapshot: snapshot
                ? {
                    ...snapshot,
                    repositoryUrl: "",
                    liveUrl: "",
                  }
                : {
                    title: s.projectTitle,
                    tagline: s.projectTagline,
                    technologies: s.technologies ?? [],
                    coverImage: s.coverImage,
                  },
            };
          }
          return {
            ...s,
            snapshot: snapshot ?? {
              title: s.projectTitle,
              tagline: s.projectTagline,
              technologies: s.technologies ?? [],
              coverImage: s.coverImage,
            },
          };
        })
      );

      return { ...h, submissions: hydratedSubs };
    })
  );

  // Build list of live hackathons the judge has NOT been assigned to yet, with organizer email + request state
  const discoverCandidates = Array.from(allLiveMap.values()).filter((h) => !hackDocs.has(h.id));
  const orgIds = Array.from(new Set(discoverCandidates.map((h) => h.organizerId).filter(Boolean)));
  const [requestSnaps, orgUserSnaps] = await Promise.all([
    Promise.all(
      discoverCandidates.map((h) =>
        db
          .collection(COLLECTIONS.HACKATHONS)
          .doc(h.id)
          .collection(SUB.JUDGE_REQUESTS)
          .doc(uid)
          .get()
          .catch(() => null)
      )
    ),
    Promise.all(
      orgIds.map((orgId) => db.collection(COLLECTIONS.USERS).doc(orgId).get().catch(() => null))
    ),
  ]);

  const orgEmailMap = new Map<string, string>();
  orgUserSnaps.forEach((snap, idx) => {
    const emailVal = (snap?.data() as { email?: string } | undefined)?.email?.trim().toLowerCase();
    if (emailVal) orgEmailMap.set(orgIds[idx], emailVal);
  });

  const discoverHackathons: JudgeDiscoverHackathon[] = discoverCandidates.map((h, i) => {
    const reqDoc = requestSnaps[i];
    const reqStatus = reqDoc?.exists ? ((reqDoc.data() as { status?: "pending" | "approved" | "declined" }).status ?? "pending") : null;
    // Never fall back to private organizer account email; only expose explicitly configured public contactEmail.
    const organizerEmail = h.contactEmail?.trim().toLowerCase() || undefined;
    void orgEmailMap;
    return {
      id: h.id,
      slug: h.slug,
      name: h.name,
      tagline: h.tagline,
      coverImage: h.coverImage,
      logoImage: h.logoImage,
      organizerName: h.organizerName,
      contactEmail: h.contactEmail,
      organizerEmail,
      mode: h.mode,
      status: h.status,
      startDate: h.startDate,
      endDate: h.endDate,
      judgingStartDate: h.judgingStartDate,
      judgingEndDate: h.judgingEndDate,
      totalPrizeInPaise: h.totalPrizeInPaise,
      currency: h.currency,
      registrationCount: h.registrationCount,
      submissionCount: h.submissionCount,
      judgingCriteria: h.judgingCriteria,
      requestStatus: reqStatus,
    };
  });

  return { hackathons, discoverHackathons };
});

