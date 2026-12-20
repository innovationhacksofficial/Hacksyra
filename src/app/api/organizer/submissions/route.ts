import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { route } from "@/lib/server/api";
import { cleanupExpiredPostWinnerData } from "@/lib/server/retention-cleanup";
import type { Hackathon, Project, SubmissionWithMeta, Team } from "@/types";

export const GET = route(
  { auth: "required", rateLimit: { limit: 30, windowSec: 60, name: "org-submissions" } },
  async ({ user, req }) => {
    const isAdmin = isAdminRole(user!.role);
    // Restrict global retention sweep to admins only; never run globally on every organizer GET.
    if (req.nextUrl.searchParams.get("sweepOnly") === "1") {
      if (!isAdmin) return { ok: true, retention: null };
      const retention = await cleanupExpiredPostWinnerData().catch(() => null);
      return { ok: true, retention };
    }

    const db = adminDb();
    const uid = user!.uid;

    const hackMap = new Map<string, Hackathon>();
    if (isAdmin) {
      const hSnap = await db.collection(COLLECTIONS.HACKATHONS).limit(100).get();
      hSnap.docs.forEach((d) => hackMap.set(d.id, d.data() as Hackathon));
    } else {
      const [ownedSnap, coSnap] = await Promise.all([
        db.collection(COLLECTIONS.HACKATHONS).where("organizerId", "==", uid).get(),
        db.collection(COLLECTIONS.HACKATHONS).where("coOrganizerIds", "array-contains", uid).get(),
      ]);
      ownedSnap.docs.forEach((d) => hackMap.set(d.id, d.data() as Hackathon));
      coSnap.docs.forEach((d) => hackMap.set(d.id, d.data() as Hackathon));
    }

    const hackIds = Array.from(hackMap.keys());
    if (!hackIds.length) return { hackathons: [], submissions: [] };

    const subMap = new Map<string, SubmissionWithMeta>();
    for (let i = 0; i < hackIds.length; i += 10) {
      const chunk = hackIds.slice(i, i + 10);
      const snap = await db
        .collection(COLLECTIONS.SUBMISSIONS)
        .where("hackathonId", "in", chunk)
        .get();
      snap.docs.forEach((d) => subMap.set(d.id, d.data() as SubmissionWithMeta));
    }

    const submissions = await Promise.all(
      Array.from(subMap.values()).map(async (s) => {
        const h = hackMap.get(s.hackathonId);
        let projectSnapshot: Record<string, unknown> | null = null;
        if (s.snapshotId) {
          const snapDoc = await db.collection(COLLECTIONS.SUBMISSION_SNAPSHOTS).doc(s.snapshotId).get();
          if (snapDoc.exists) {
            projectSnapshot = (snapDoc.data()?.project as Record<string, unknown> | undefined) ?? null;
          }
        }
        if (!projectSnapshot && s.projectId) {
          const pDoc = await db.collection(COLLECTIONS.PROJECTS).doc(s.projectId).get();
          if (pDoc.exists) {
            const p = pDoc.data() as Project;
            projectSnapshot = {
              title: p.title,
              tagline: p.tagline ?? "",
              description: p.description ?? "",
              inspiration: p.inspiration ?? "",
              howItWorks: p.howItWorks ?? "",
              challenges: p.challenges ?? "",
              achievements: p.achievements ?? "",
              lessonsLearned: p.lessonsLearned ?? "",
              futurePlans: p.futurePlans ?? "",
              technologies: p.technologies ?? [],
              repositoryUrl: p.repositoryUrl ?? "",
              liveUrl: p.liveUrl ?? "",
              demoVideoUrl: p.demoVideoUrl ?? "",
              documentationUrl: p.documentationUrl ?? "",
              coverImage: p.coverImage ?? "",
            };
          }
        }

        const memberIds = Array.isArray(s.memberIds) && s.memberIds.length ? s.memberIds : [s.submittedBy];
        let captainId: string | undefined;
        if (s.teamId) {
          const tDoc = await db.collection(COLLECTIONS.TEAMS).doc(s.teamId).get();
          if (tDoc.exists) captainId = (tDoc.data() as Team).captainId;
        }
        const members = await Promise.all(
          memberIds.map(async (mUid) => {
            const [uSnap, pSnap, authUser] = await Promise.all([
              db.collection(COLLECTIONS.USERS).doc(mUid).get(),
              db.collection(COLLECTIONS.USER_PROFILES).doc(mUid).get(),
              adminAuth().getUser(mUid).catch(() => null),
            ]);
            const u = uSnap.data() as { displayName?: string; photoURL?: string; avatar?: string; email?: string } | undefined;
            const p = pSnap.data() as { displayName?: string; avatar?: string; photoURL?: string } | undefined;
            return {
              uid: mUid,
              displayName: p?.displayName || u?.displayName || authUser?.displayName || u?.email || authUser?.email || "Builder",
              photoURL: p?.avatar || p?.photoURL || u?.photoURL || u?.avatar || authUser?.photoURL || null,
              email: u?.email || authUser?.email || null,
              isCaptain: captainId ? mUid === captainId : false,
            };
          })
        );

        const trackNames = (s.trackIds ?? []).map(
          (tid) => h?.tracks?.find((t) => t.id === tid)?.name ?? (tid === "general" ? "General" : tid)
        );
        const subTs = (s.submittedAt ?? s.updatedAt) as { toDate?: () => Date } | undefined;

        return {
          ...s,
          hackathonName: s.hackathonName || h?.name || "Hackathon",
          hackathonSlug: s.hackathonSlug || h?.slug,
          trackNames,
          submittedAtIso: subTs?.toDate ? subTs.toDate().toISOString() : undefined,
          snapshotProject: projectSnapshot,
          members,
        };
      })
    );

    submissions.sort((a, b) => {
      const ta = a.submittedAtIso ? new Date(a.submittedAtIso).getTime() : 0;
      const tb = b.submittedAtIso ? new Date(b.submittedAtIso).getTime() : 0;
      return tb - ta;
    });

    return {
      hackathons: Array.from(hackMap.values()).map((h) => ({ id: h.id, name: h.name })),
      submissions,
    };
  }
);
