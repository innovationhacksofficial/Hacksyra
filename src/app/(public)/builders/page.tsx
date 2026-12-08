"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { collection, limit, query, where } from "firebase/firestore";
import { Search, Users, MapPin, GraduationCap, Trophy } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveQuery } from "@/lib/data/live";
import { Avatar, EmptyState, Input, ListSkeleton, NotConfigured } from "@/components/ui";
import { useAuth } from "@/components/providers/AuthProvider";
import type { AccountType, UserProfile } from "@/types";

type TypeFilter = "all" | AccountType;

export default function BuildersDirectoryPage() {
  const { notConfigured } = useAuth();
  const [search, setSearch] = useState("");
  const [lftOnly, setLftOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");

  const { data: builders, isLoading } = useLiveQuery<UserProfile>(["public-builders"], () =>
    query(collection(clientDb(), COLLECTIONS.USER_PROFILES), where("isPublic", "==", true), limit(120))
  );

  const counts = useMemo(() => {
    const list = builders ?? [];
    return {
      all: list.length,
      student: list.filter((b) => b.userType === "student").length,
      user: list.filter((b) => (b.userType ?? "user") === "user").length,
      organizer: list.filter((b) => b.userType === "organizer").length,
    };
  }, [builders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (builders ?? []).filter((b) => {
      const effectiveType: AccountType = b.userType ?? "user";
      if (typeFilter !== "all" && effectiveType !== typeFilter) return false;
      if (lftOnly && !b.lookingForTeam) return false;
      if (q) {
        const hay = `${b.displayName} ${b.username} ${b.college ?? ""} ${b.degree ?? ""} ${b.organization ?? ""} ${(b.skills ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [builders, search, lftOnly, typeFilter]);

  return (
    <div className="container-app py-8 sm:py-10 space-y-6">
      <div>
        <span className="section-tag">Community</span>
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">Users &amp; Students Directory</h1>
        <p className="text-sm sm:text-base text-slate-600 mt-1">
          Discover students, developers, designers, and organizers across the HACKSYRA community.
        </p>
      </div>

      {/* Category tabs: All / Students / Users / Organizers */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "all", label: `All (${counts.all})`, icon: Users },
            { id: "student", label: `Students (${counts.student})`, icon: GraduationCap },
            { id: "user", label: `Users (${counts.user})`, icon: Users },
            { id: "organizer", label: `Organizers (${counts.organizer})`, icon: Trophy },
          ] as const
        ).map((tab) => {
          const active = typeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                active
                  ? "bg-[#1565D8] text-white border-[#1565D8] shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-[#1565D8]/50"
              }`}
            >
              <tab.icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <Input placeholder="Search by name, @username, college, degree, or skill..." leftAdornment={<Search size={16} />} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={lftOnly} onChange={(e) => setLftOnly(e.target.checked)} className="w-4 h-4 rounded accent-[#1565D8]" />
          Looking for team only
        </label>
      </div>

      {notConfigured ? (
        <NotConfigured service="Firestore" />
      ) : isLoading ? (
        <ListSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No matching users or students" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-4 gap-4">
          {filtered.map((b) => {
            const kind: AccountType = b.userType ?? "user";
            return (
              <Link key={b.id} href={`/u/${b.username}`} className="card-hover p-5 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={b.displayName} src={b.photoURL} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold text-base text-slate-900 truncate">{b.displayName}</p>
                    <p className="text-xs text-slate-500 truncate">@{b.username}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={kind === "student" ? "badge-blue text-[10px]" : kind === "organizer" ? "badge-violet text-[10px]" : "badge-gray text-[10px]"}>
                      {kind === "student" ? "Student" : kind === "organizer" ? "Organizer" : "User"}
                    </span>
                    {b.lookingForTeam && <span className="badge-green text-[10px]">LFT</span>}
                  </div>
                </div>
                {b.bio && <p className="text-xs text-slate-600 line-clamp-2">{b.bio}</p>}
                <div className="flex flex-wrap gap-1 mt-auto pt-2 border-t border-slate-100">
                  {(b.skills ?? []).slice(0, 4).map((s) => (
                    <span key={s} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                      {s}
                    </span>
                  ))}
                </div>
                {(b.college || b.degree || b.country) && (
                  <p className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                    {kind === "student" ? <GraduationCap size={12} className="shrink-0" /> : <MapPin size={11} className="shrink-0" />}
                    <span className="truncate">
                      {[b.college, b.degree, b.graduationYear, b.country].filter(Boolean).join(" · ")}
                    </span>
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
