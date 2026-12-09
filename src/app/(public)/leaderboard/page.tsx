"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { collection, orderBy, query } from "firebase/firestore";
import { Award, Code2, Crown, Gavel, Medal, Sparkles, Trophy } from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveQuery } from "@/lib/data/live";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api-client";
import { Avatar, DataList, EmptyState, ListSkeleton, NotConfigured } from "@/components/ui";
import type { SubmissionWithMeta, UserProfile } from "@/types";

type LeaderboardBuilder = {
  uid: string;
  rank: number;
  displayName: string;
  username: string;
  photoURL: string | null;
  hackathonsCount: number;
  projectsCount: number;
  winsCount: number;
  evalScoreAvg: number;
  winPoints: number;
  judgePoints: number;
  projectPoints: number;
  hackathonPoints: number;
  points: number;
};

type LeaderboardWinner = {
  id: string;
  hackathonId: string;
  hackathonName: string;
  hackathonSlug: string;
  projectId?: string;
  projectTitle: string;
  teamName?: string | null;
  prizeName: string;
  rank?: number | null;
  finalScore?: number | null;
};

type LeaderboardResponse = {
  builders: LeaderboardBuilder[];
  winners: LeaderboardWinner[];
  updatedAt: string;
};

export default function LeaderboardPage() {
  const { notConfigured } = useAuth();
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Subscribe to live public collections so any winner/evaluation/project/profile update triggers instant refresh
  const { data: liveWinners } = useLiveQuery<LeaderboardWinner>(
    ["leaderboard-live-winners"],
    firebaseReady() ? () => query(collection(clientDb(), COLLECTIONS.WINNERS), orderBy("announcedAt", "desc")) : null
  );
  const { data: liveSubs } = useLiveQuery<SubmissionWithMeta>(
    ["leaderboard-live-subs"],
    firebaseReady() ? () => query(collection(clientDb(), COLLECTIONS.SUBMISSIONS)) : null
  );
  const { data: liveProfiles } = useLiveQuery<UserProfile>(
    ["leaderboard-live-profiles"],
    firebaseReady() ? () => query(collection(clientDb(), COLLECTIONS.USER_PROFILES)) : null
  );

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await api<LeaderboardResponse>("/api/leaderboard");
      setData(res);
    } catch {
      /* keep previous data if transient reload fails */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard, liveWinners, liveSubs, liveProfiles]);

  useEffect(() => {
    const id = window.setInterval(() => void loadLeaderboard(), 15000);
    const onFocus = () => void loadLeaderboard();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadLeaderboard]);

  const ranked = data?.builders ?? [];
  const winners = data?.winners ?? [];

  return (
    <div className="container-app py-8 sm:py-10 space-y-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="section-tag">Live Standings</span>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">
            Builder Leaderboard &amp; Winners
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Real-time points across all builders from published wins, judge evaluation scores, shipped projects, and hackathon participation.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold self-start md:self-auto shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Live · {ranked.length} Builders
        </span>
      </div>

      {/* Transparent Points Formula Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: Crown, label: "Hackathon Wins", value: "+200 to +500 pts", tone: "bg-amber-50 text-amber-700 border-amber-200" },
          { icon: Gavel, label: "Judge Evaluations", value: "Score × 2 pts", tone: "bg-[#EEF4FF] text-[#1565D8] border-[#B3D1FF]" },
          { icon: Code2, label: "Projects Shipped", value: "+150 pts / project", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
          { icon: Sparkles, label: "Hackathons Joined", value: "+100 pts / event", tone: "bg-indigo-50 text-indigo-700 border-indigo-200" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className={`rounded-2xl border px-4 py-3 flex items-center gap-3 ${item.tone}`}>
              <Icon size={18} className="shrink-0" />
              <div className="min-w-0 leading-tight">
                <p className="text-[11px] font-bold uppercase tracking-wide opacity-80">{item.label}</p>
                <p className="text-xs sm:text-sm font-extrabold truncate">{item.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      {notConfigured ? (
        <NotConfigured service="Firestore" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Medal size={18} className="text-[#1565D8]" /> All Builders ({ranked.length})
            </h2>
            {loading && ranked.length === 0 ? (
              <ListSkeleton rows={6} />
            ) : ranked.length === 0 ? (
              <EmptyState title="No builders found yet" />
            ) : (
              <DataList
                items={ranked}
                keyExtractor={(b) => b.uid}
                columns={[
                  {
                    key: "rank",
                    header: "#",
                    cell: (b) => (
                      <span
                        className={`font-display font-extrabold ${
                          b.rank === 1
                            ? "text-amber-600"
                            : b.rank === 2
                              ? "text-[#1565D8]"
                              : b.rank === 3
                                ? "text-orange-600"
                                : "text-slate-600"
                        }`}
                      >
                        #{b.rank}
                      </span>
                    ),
                  },
                  {
                    key: "builder",
                    header: "Builder",
                    cell: (b) => {
                      const profileHref = b.username ? `/u/${b.username}` : undefined;
                      const inner = (
                        <div className="flex items-center gap-3 group min-w-0">
                          <Avatar name={b.displayName} src={b.photoURL} size="sm" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 group-hover:text-[#1565D8] truncate">{b.displayName}</p>
                            {b.username && <p className="text-xs text-slate-500 truncate">@{b.username}</p>}
                          </div>
                        </div>
                      );
                      return profileHref ? <Link href={profileHref}>{inner}</Link> : inner;
                    },
                  },
                  {
                    key: "joined",
                    header: "Hackathons",
                    cell: (b) => <span className="font-semibold text-slate-800 tabular-nums">{b.hackathonsCount}</span>,
                  },
                  {
                    key: "projects",
                    header: "Projects",
                    cell: (b) => <span className="font-semibold text-slate-800 tabular-nums">{b.projectsCount}</span>,
                  },
                  {
                    key: "wins",
                    header: "Wins / Eval",
                    cell: (b) => (
                      <div className="flex items-center gap-1.5 text-xs">
                        {b.winsCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 font-bold">
                            <Trophy size={10} /> {b.winsCount}
                          </span>
                        )}
                        {b.judgePoints > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] text-[#1565D8] font-bold">
                            +{b.judgePoints} eval
                          </span>
                        )}
                        {b.winsCount === 0 && b.judgePoints === 0 && <span className="text-slate-400">—</span>}
                      </div>
                    ),
                  },
                  {
                    key: "score",
                    header: "Points",
                    cell: (b) => (
                      <div className="text-right sm:text-left">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#1565D8] font-display font-extrabold tabular-nums">
                          {b.points}
                        </span>
                      </div>
                    ),
                  },
                ]}
              />
            )}
          </div>

          <aside className="lg:col-span-4 space-y-4">
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Trophy size={18} className="text-amber-500" /> Recent Winners
            </h2>
            {winners.length === 0 ? (
              <EmptyState
                icon={<Award size={20} />}
                title="No winners announced yet"
                description="Once organizers publish results, winners appear here automatically."
              />
            ) : (
              <div className="space-y-3">
                {winners.map((w) => (
                  <Link
                    key={w.id}
                    href={w.projectId ? `/projects/${w.projectId}` : `/hackathons/${w.hackathonSlug}`}
                    className="winner-card block space-y-1.5 hover:border-amber-300 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge-amber text-[11px]">{w.prizeName}</span>
                      {typeof w.finalScore === "number" && (
                        <span className="text-[11px] font-bold text-[#1565D8]">Score {w.finalScore.toFixed(1)}</span>
                      )}
                    </div>
                    <p className="font-display font-bold text-base text-slate-900">{w.projectTitle}</p>
                    <p className="text-xs text-slate-600">
                      {w.hackathonName} {w.teamName ? `· ${w.teamName}` : ""}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
