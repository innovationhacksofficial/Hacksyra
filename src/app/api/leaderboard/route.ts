import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { aggregateScores } from "@/lib/domain/rubric";
import { enforceRateLimit, errorResponse } from "@/lib/server/api";
import { getOrComputeCached } from "@/lib/server/redis";
import type { Project, Registration, SubmissionWithMeta, UserProfile } from "@/types";

export const dynamic = "force-dynamic";
const LEADERBOARD_CACHE_KEY = "hacksyra:cache:leaderboard:v1";

type WinnerRow = {
  id: string;
  hackathonId: string;
  hackathonName: string;
  hackathonSlug: string;
  submissionId?: string;
  projectId?: string;
  projectTitle: string;
  teamName?: string | null;
  memberIds?: string[];
  prizeName: string;
  rank?: number | null;
  finalScore?: number | null;
  announcedAtIso?: string;
};

type UserStatsAcc = {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  hackathonIds: Set<string>;
  projectIds: Set<string>;
  winPoints: number;
  winsCount: number;
  judgeEvalBestBySubmission: Map<string, number>;
};

export async function GET(req: NextRequest) {
  try {
    const rl = await enforceRateLimit(req, "leaderboard", 60, 60);
    if (!rl.ok) return rl.response;

    const { data, hit } = await getOrComputeCached(LEADERBOARD_CACHE_KEY, 120, async () => {
      const db = adminDb();
      const [uSnap, pSnap, regSnap, projSnap, subSnap, evalSnap, winSnap, hackSnap] = await Promise.all([
        db.collection(COLLECTIONS.USERS).limit(5000).get(),
        db.collection(COLLECTIONS.USER_PROFILES).limit(5000).get(),
        db.collection(COLLECTIONS.REGISTRATIONS).limit(10000).get(),
        db.collection(COLLECTIONS.PROJECTS).limit(5000).get(),
        db.collection(COLLECTIONS.SUBMISSIONS).limit(5000).get(),
        db.collection(COLLECTIONS.EVALUATIONS).limit(5000).get(),
        db.collection(COLLECTIONS.WINNERS).limit(2000).get(),
        db.collection(COLLECTIONS.HACKATHONS).where("resultsPublished", "==", true).select().limit(1000).get(),
      ]);
      const publishedHackathonIds = new Set<string>(hackSnap.docs.map((d) => d.id));

    const usersMap = new Map<string, UserStatsAcc>();

    const ensureUser = (uid: string): UserStatsAcc => {
      let entry = usersMap.get(uid);
      if (!entry) {
        entry = {
          uid,
          displayName: "Builder",
          username: "",
          photoURL: null,
          hackathonIds: new Set<string>(),
          projectIds: new Set<string>(),
          winPoints: 0,
          winsCount: 0,
          judgeEvalBestBySubmission: new Map<string, number>(),
        };
        usersMap.set(uid, entry);
      }
      return entry;
    };

    // 1. Seed all non-banned users & public profiles so leaderboard stays accurate
    const excludedUids = new Set<string>();
    for (const d of uSnap.docs) {
      const u = d.data() as {
        uid?: string;
        displayName?: string;
        username?: string;
        photoURL?: string | null;
        role?: string;
        roles?: string[];
        status?: string;
        isBanned?: boolean;
        isActive?: boolean;
        deletedAt?: unknown;
      };
      const uid = u.uid || d.id;
      if (u.isBanned || u.isActive === false || u.deletedAt || u.status === "banned" || u.status === "deleted") {
        excludedUids.add(uid);
        continue;
      }
      if (
        u.role === "admin" ||
        u.role === "super_admin" ||
        u.roles?.includes("admin") ||
        u.roles?.includes("super_admin")
      ) {
        excludedUids.add(uid);
        continue;
      }
      const acc = ensureUser(uid);
      if (u.displayName?.trim()) acc.displayName = u.displayName.trim();
      if (u.username?.trim()) acc.username = u.username.trim();
      if (u.photoURL) acc.photoURL = u.photoURL;
    }

    for (const d of pSnap.docs) {
      const p = d.data() as UserProfile & { userId?: string; id?: string; avatar?: string };
      const uid = p.uid || p.userId || p.id || d.id;
      if (excludedUids.has(uid)) continue;
      if (p.isPublic === false) {
        excludedUids.add(uid);
        usersMap.delete(uid);
        continue;
      }
      const existing = usersMap.get(uid);
      const acc = existing ?? ensureUser(uid);
      if (p.displayName?.trim()) acc.displayName = p.displayName.trim();
      if (p.username?.trim()) acc.username = p.username.trim();
      if (p.photoURL || p.avatar) acc.photoURL = p.photoURL || p.avatar || acc.photoURL;
    }

    // 2. Confirmed / checked-in registrations -> real Hackathon counts
    for (const d of regSnap.docs) {
      const r = d.data() as Registration;
      if (!r.userId || !r.hackathonId) continue;
      if (!["confirmed", "checked_in"].includes(String(r.status))) continue;
      const acc = usersMap.get(r.userId);
      if (acc) acc.hackathonIds.add(r.hackathonId);
    }

    // 3. Published projects & submitted hackathon entries -> real Project counts
    for (const d of projSnap.docs) {
      const pr = d.data() as Project;
      if (pr.status === "draft" && !pr.isPublic) continue;
      const owners = new Set<string>([
        ...(pr.ownerId ? [pr.ownerId] : []),
        ...(pr.memberIds ?? []),
      ]);
      for (const uid of owners) {
        const acc = usersMap.get(uid);
        if (acc) acc.projectIds.add(pr.id || d.id);
      }
    }

    // Build fallback average judge scores per submission directly from evaluations
    const evalsBySub = new Map<string, { totalScore: number; hasConflict?: boolean; isDraft?: boolean }[]>();
    for (const d of evalSnap.docs) {
      const ev = d.data() as { submissionId?: string; totalScore?: number; hasConflict?: boolean; isDraft?: boolean };
      if (!ev.submissionId || typeof ev.totalScore !== "number") continue;
      const arr = evalsBySub.get(ev.submissionId) ?? [];
      arr.push({ totalScore: ev.totalScore, hasConflict: ev.hasConflict, isDraft: ev.isDraft });
      evalsBySub.set(ev.submissionId, arr);
    }

    const submissionMembers = new Map<string, string[]>();
    for (const d of subSnap.docs) {
      const sub = d.data() as SubmissionWithMeta;
      if (sub.status === "withdrawn" || sub.status === "draft") continue;
      const subId = sub.id || d.id;
      const projKey = sub.projectId || subId;
      const members = Array.from(new Set(sub.memberIds ?? []));
      submissionMembers.set(subId, members);

      const isPublishedHack = Boolean(sub.hackathonId && publishedHackathonIds.has(sub.hackathonId));
      const avgFromEvals = isPublishedHack && evalsBySub.has(subId) ? aggregateScores(evalsBySub.get(subId)!) : null;
      const effectiveScore = isPublishedHack
        ? typeof sub.finalScore === "number"
          ? sub.finalScore
          : avgFromEvals
        : null;

      for (const uid of members) {
        const acc = usersMap.get(uid);
        if (!acc) continue;
        if (sub.hackathonId) acc.hackathonIds.add(sub.hackathonId);
        acc.projectIds.add(projKey);
        if (typeof effectiveScore === "number" && effectiveScore > 0) {
          const prevBest = acc.judgeEvalBestBySubmission.get(subId) ?? 0;
          if (effectiveScore > prevBest) acc.judgeEvalBestBySubmission.set(subId, effectiveScore);
        }
      }
    }

    // 4. Published winners -> winsCount & rank-based winPoints + Recent Winners feed
    const winners: WinnerRow[] = [];
    for (const d of winSnap.docs) {
      const w = d.data() as {
        id?: string;
        hackathonId?: string;
        hackathonName?: string;
        hackathonSlug?: string;
        submissionId?: string;
        projectId?: string;
        projectTitle?: string;
        teamName?: string | null;
        memberIds?: string[];
        prizeName?: string;
        rank?: number | null;
        finalScore?: number | null;
        announcedAt?: { toDate?: () => Date };
      };
      const memberIds = Array.from(
        new Set([...(w.memberIds ?? []), ...(w.submissionId ? submissionMembers.get(w.submissionId) ?? [] : [])])
      );
      const pts = w.rank === 1 ? 500 : w.rank === 2 ? 350 : w.rank === 3 ? 250 : 200;

      for (const uid of memberIds) {
        const acc = usersMap.get(uid);
        if (!acc) continue;
        acc.winsCount += 1;
        acc.winPoints += pts;
        if (typeof w.finalScore === "number" && w.finalScore > 0 && w.submissionId) {
          const prevBest = acc.judgeEvalBestBySubmission.get(w.submissionId) ?? 0;
          if (w.finalScore > prevBest) acc.judgeEvalBestBySubmission.set(w.submissionId, w.finalScore);
        }
      }

      winners.push({
        id: w.id || d.id,
        hackathonId: w.hackathonId || "",
        hackathonName: w.hackathonName || "Hackathon",
        hackathonSlug: w.hackathonSlug || "",
        submissionId: w.submissionId,
        projectId: w.projectId,
        projectTitle: w.projectTitle || "Winning Project",
        teamName: w.teamName ?? null,
        memberIds,
        prizeName: w.prizeName || "Winner",
        rank: w.rank ?? null,
        finalScore: w.finalScore ?? null,
        announcedAtIso: w.announcedAt?.toDate ? w.announcedAt.toDate().toISOString() : undefined,
      });
    }

    winners.sort((a, b) => (b.announcedAtIso ?? "").localeCompare(a.announcedAtIso ?? ""));

    // 5. Compute points: winning + judge evaluations (score*2 per evaluated submission) + projects (150 ea) + hackathons (100 ea)
    const builders = Array.from(usersMap.values())
      .map((acc) => {
        const hackathonsCount = acc.hackathonIds.size;
        const projectsCount = acc.projectIds.size;
        let evalScoreSum = 0;
        for (const sc of acc.judgeEvalBestBySubmission.values()) {
          evalScoreSum += sc;
        }
        const judgePoints = Math.round(evalScoreSum * 2);
        const projectPoints = projectsCount * 150;
        const hackathonPoints = hackathonsCount * 100;
        const winPoints = acc.winPoints;
        const points = winPoints + judgePoints + projectPoints + hackathonPoints;

        return {
          uid: acc.uid,
          displayName: acc.displayName,
          username: acc.username,
          photoURL: acc.photoURL,
          hackathonsCount,
          projectsCount,
          winsCount: acc.winsCount,
          evalScoreAvg: acc.judgeEvalBestBySubmission.size > 0 ? Math.round((evalScoreSum / acc.judgeEvalBestBySubmission.size) * 10) / 10 : 0,
          winPoints,
          judgePoints,
          projectPoints,
          hackathonPoints,
          points,
        };
      })
      .sort(
        (a, b) =>
          b.points - a.points ||
          b.winsCount - a.winsCount ||
          b.judgePoints - a.judgePoints ||
          b.projectsCount - a.projectsCount ||
          b.hackathonsCount - a.hackathonsCount ||
          a.displayName.localeCompare(b.displayName)
      )
      .map((b, idx) => ({ ...b, rank: idx + 1 }));

      return {
        builders,
        winners: winners.slice(0, 20),
        updatedAt: new Date().toISOString(),
      };
    });

    return NextResponse.json(data, {
      headers: {
        ...rl.headers,
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        "X-Cache": hit ? "HIT" : "MISS",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
