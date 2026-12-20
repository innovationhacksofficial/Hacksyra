"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, deleteDoc, doc, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import {
  ArrowRight,
  Bookmark,
  Calendar as CalIcon,
  Flag,
  Globe,
  LayoutGrid,
  List,
  MapPin,
  Rocket,
  Search,
  SlidersHorizontal,
  Star,
  Tag,
  Trophy,
  Users,
  Wifi,
} from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useListedHackathons } from "@/lib/data/hooks";
import { useLiveQuery } from "@/lib/data/live";
import { computeLiveStatus, compareHackathonsUpcomingFirst, isRegistrationClosed, isRegistrationOpenAt } from "@/lib/domain/status";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { formatMoney, getHackathonPrizeSummary } from "@/lib/domain/money";
import { CATEGORIES } from "@/lib/domain/hackathon-schema";
import { HackathonCard } from "@/components/hackathons/HackathonCard";
import { Button, CardSkeleton, EmptyState, ErrorState, NotConfigured, Select, Sheet, useToast } from "@/components/ui";
import type { Bookmark as BookmarkDoc, Hackathon, HackathonMode, HackathonSortOption } from "@/types";
import type { WithId } from "@/lib/data/live";

type StatusFilter = "upcoming" | "open" | "closed" | "ended";

function formatShortDateRange(h: Hackathon): string {
  const start = toDate(h.startDate);
  const end = toDate(h.submissionCloseDate ?? h.endDate);
  if (!start) return "Dates TBA";
  const fmt = new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric", year: "numeric" });
  return end ? `${fmt.format(start)} – ${fmt.format(end)}` : fmt.format(start);
}

function getDeadlinePill(h: Hackathon, nowMs: number): { label: string; tone: "emerald" | "amber" | "rose" | "slate" } {
  const now = nowMs || Date.now();
  const status = computeLiveStatus(h, now);
  const isEnded = status === "completed" || status === "results_announced" || status === "archived" || status === "judging";
  const isUpcoming = status === "approved" || status === "published";
  if (isEnded) {
    return { label: status === "judging" ? "Judging in progress" : status === "results_announced" ? "Winners announced" : "Completed", tone: "slate" };
  }
  if (isRegistrationClosed(h, now)) {
    return { label: "Registration closed", tone: "rose" };
  }
  const targetMs = toMillis(
    status === "ongoing"
      ? h.submissionCloseDate ?? h.endDate
      : h.registrationCloseDate ?? h.endDate
  );
  if (nowMs > 0 && targetMs && targetMs > nowMs) {
    const days = Math.ceil((targetMs - nowMs) / 86_400_000);
    if (days >= 30) {
      const months = Math.round(days / 30);
      return { label: `about ${months} ${months === 1 ? "month" : "months"} left`, tone: isUpcoming ? "amber" : "emerald" };
    }
    if (days >= 1) {
      return { label: `${days} ${days === 1 ? "day" : "days"} left`, tone: isUpcoming ? "amber" : "emerald" };
    }
    return { label: "Closing today", tone: "amber" };
  }
  if (isUpcoming) return { label: "Upcoming", tone: "amber" };
  return { label: "Open for registration", tone: "emerald" };
}

function HorizontalHackathonRow({
  hackathon: h,
  bookmarked,
  nowMs,
  onToggleBookmark,
}: {
  hackathon: WithId<Hackathon>;
  bookmarked: boolean;
  nowMs: number;
  onToggleBookmark: (h: WithId<Hackathon>, currentlySaved: boolean) => void;
}) {
  const status = computeLiveStatus(h, nowMs || undefined);
  const regOpen = isRegistrationOpenAt(h, nowMs || undefined);
  const pill = getDeadlinePill(h, nowMs);
  const prizeSummary = getHackathonPrizeSummary(h);
  const ticketLabel = h.isFree
    ? "Free entry"
    : h.lowestTicketPriceInPaise
      ? `From ${formatMoney(h.lowestTicketPriceInPaise, h.currency || "INR")}`
      : "Paid entry";
  const hostLogo = h.organizerPhotoURL;
  const thumb = h.logoImage || h.coverImage;
  const pillStyles = {
    emerald: "bg-emerald-600 text-white",
    amber: "bg-amber-500 text-white",
    rose: "bg-rose-600 text-white",
    slate: "bg-slate-600 text-white",
  }[pill.tone];

  return (
    <article className="group relative bg-white rounded-[28px] border border-slate-200 hover:border-[#1565D8]/60 shadow-xs hover:shadow-md transition-all overflow-hidden">
      <div
        className={`absolute left-0 top-0 bottom-0 w-1.5 ${
          pill.tone === "emerald"
            ? "bg-gradient-to-b from-emerald-500 to-[#1565D8]"
            : pill.tone === "amber"
              ? "bg-gradient-to-b from-amber-400 to-orange-500"
              : pill.tone === "rose"
                ? "bg-gradient-to-b from-rose-500 to-slate-400"
                : "bg-slate-300"
        }`}
      />
      <div className="p-5 sm:p-6 pl-6 sm:pl-7 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Left Thumbnail + Main Title/Stats */}
        <div className="lg:col-span-7 flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
          <Link
            href={`/hackathons/${h.slug}`}
            className={`relative rounded-2xl overflow-hidden border border-slate-200 shrink-0 flex items-center justify-center shadow-xs ${
              !h.logoImage && h.coverImage
                ? "w-full sm:w-40 aspect-video bg-white"
                : "w-20 h-20 sm:w-24 sm:h-24 aspect-square bg-white"
            }`}
          >
            {thumb ? (
              <Image
                src={thumb}
                alt={h.name}
                fill
                sizes="(max-width: 640px) 100vw, 160px"
                className="object-contain p-0.5"
              />
            ) : (
              <span className="font-display font-extrabold text-xl text-white tracking-wider">
                {h.name.slice(0, 2).toUpperCase()}
              </span>
            )}
          </Link>

          <div className="min-w-0 space-y-2.5 flex-1">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  href={`/hackathons/${h.slug}`}
                  className="font-display font-bold text-lg sm:text-xl text-slate-900 group-hover:text-[#1565D8] transition-colors leading-snug"
                >
                  {h.name}
                </Link>
                {h.isFeatured && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] text-[#1565D8] text-[11px] font-bold">
                    <Star size={10} /> Featured
                  </span>
                )}
              </div>
              {h.tagline && <p className="text-xs sm:text-sm text-slate-600 line-clamp-1">{h.tagline}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold text-xs shadow-xs ${pillStyles}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-white/95" />
                {pill.label}
              </span>
              {pill.tone === "rose" && status === "ongoing" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Live
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-slate-600 font-medium capitalize">
                {h.mode === "online" ? <Globe size={14} className="text-[#1565D8]" /> : h.mode === "hybrid" ? <Wifi size={14} className="text-[#1565D8]" /> : <MapPin size={14} className="text-[#1565D8]" />}
                {h.mode === "offline" ? "In-person" : h.mode}
                {h.city ? ` · ${h.city}` : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm text-slate-700 pt-0.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 min-w-0">
                <Trophy size={14} className="text-amber-500 shrink-0" />
                <span className="truncate max-w-[260px] sm:max-w-[340px]">
                  {prizeSummary.listingText || ticketLabel}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <Users size={14} className="text-slate-400" />
                <strong className="text-slate-900">{h.registrationCount ?? 0}</strong> participants
              </span>
              {h.isFree && prizeSummary.listingText && (
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Free entry
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Meta & Stylish Action Buttons */}
        <div className="lg:col-span-5 lg:border-l lg:border-slate-100 lg:pl-5 flex flex-col justify-between gap-3">
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <Flag size={13} className="text-[#1565D8] shrink-0" />
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-slate-300 bg-slate-50 font-semibold text-slate-800 truncate">
                {hostLogo && (
                  <Image src={hostLogo} alt="" width={16} height={16} className="w-4 h-4 rounded-sm object-contain shrink-0" />
                )}
                <span className="truncate">{h.organizerName || "Organizer Host"}</span>
              </span>
            </div>

            <div className="flex items-center gap-2 text-slate-600 font-medium">
              <CalIcon size={13} className="text-slate-400 shrink-0" />
              <span>{formatShortDateRange(h)}</span>
            </div>

            {(h.technologies?.length ?? 0) > 0 && (
              <div className="flex items-start gap-2 pt-0.5">
                <Tag size={13} className="text-slate-400 shrink-0 mt-1" />
                <div className="flex flex-wrap gap-1.5">
                  {h.technologies!.slice(0, 3).map((tech) => (
                    <span
                      key={tech}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#EEF4FF] to-[#E0F2FE] border border-[#93C5FD] text-[#0F52B0] text-[11px] font-bold shadow-[0_2px_8px_-3px_rgba(21,101,216,0.22)]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {regOpen && status !== "completed" && status !== "archived" ? (
              <Link
                href={`/hackathons/${h.slug}/register`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] hover:from-[#1254B8] hover:to-[#0369A1] text-white text-xs font-bold shadow-sm hover:shadow-md transition-all"
              >
                Register Now <ArrowRight size={13} />
              </Link>
            ) : (
              <Link
                href={`/hackathons/${h.slug}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#0F3C70] to-[#1565D8] hover:opacity-95 text-white text-xs font-bold shadow-sm hover:shadow-md transition-all"
              >
                Open Event <ArrowRight size={13} />
              </Link>
            )}
            <Link
              href={`/hackathons/${h.slug}`}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full border border-slate-300 bg-white hover:border-[#1565D8] hover:text-[#1565D8] text-slate-700 text-xs font-semibold transition-all"
            >
              View Details
            </Link>
            <button
              type="button"
              onClick={() => onToggleBookmark(h, bookmarked)}
              aria-label={bookmarked ? "Remove bookmark" : "Save hackathon"}
              className={`inline-flex items-center justify-center w-8 h-8 rounded-full border transition-all ${
                bookmarked
                  ? "bg-[#EEF4FF] border-[#1565D8] text-[#1565D8]"
                  : "bg-white border-slate-200 text-slate-500 hover:border-[#1565D8] hover:text-[#1565D8]"
              }`}
            >
              <Bookmark size={14} className={bookmarked ? "fill-[#1565D8]" : ""} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function HackathonsDiscovery() {
  const searchParams = useSearchParams();
  const { firebaseUser } = useAuth();
  const toast = useToast();

  const initialQ = searchParams.get("q") || searchParams.get("search") || "";
  const [queryText, setQueryText] = useState(initialQ);
  const [selectedModes, setSelectedModes] = useState<HackathonMode[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<StatusFilter[]>([]);
  const [category, setCategory] = useState<string>("all");
  const [price, setPrice] = useState<"all" | "free" | "paid">("all");
  const [soloOnly, setSoloOnly] = useState(false);
  const [sort, setSort] = useState<HackathonSortOption>("starting_soon");
  const [view, setView] = useState<"list" | "grid" | "calendar">("list");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    const q = searchParams.get("q") || searchParams.get("search");
    if (q != null) setQueryText(q);
  }, [searchParams]);

  const { data: hackathons, isLoading, error, notConfigured } = useListedHackathons({ sort: "startDate", limit: 100 });
  const { data: bookmarks } = useLiveQuery<BookmarkDoc>(
    ["bookmarks", firebaseUser?.uid ?? null],
    firebaseUser?.uid ? () => query(collection(clientDb(), COLLECTIONS.BOOKMARKS), where("userId", "==", firebaseUser.uid)) : null
  );

  const bookmarkedIds = useMemo(() => new Set((bookmarks ?? []).map((b) => b.hackathonId)), [bookmarks]);

  function toggleMode(m: HackathonMode) {
    setSelectedModes((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  }

  function toggleStatusFilter(s: StatusFilter) {
    setSelectedStatuses((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  async function toggleBookmark(h: WithId<Hackathon>, currentlySaved: boolean) {
    if (!firebaseUser) {
      toast.info("Sign in to bookmark", "Save hackathons to track deadlines from your dashboard.");
      return;
    }
    if (!firebaseReady()) return;
    const ref = doc(clientDb(), COLLECTIONS.BOOKMARKS, `${firebaseUser.uid}_${h.id}`);
    try {
      if (currentlySaved) await deleteDoc(ref);
      else await setDoc(ref, { userId: firebaseUser.uid, hackathonId: h.id, createdAt: serverTimestamp() });
    } catch {
      toast.error("Couldn't update bookmark");
    }
  }

  const activeFilterCount =
    selectedModes.length +
    selectedStatuses.length +
    (category !== "all" ? 1 : 0) +
    (price !== "all" ? 1 : 0) +
    (soloOnly ? 1 : 0);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const list = (hackathons ?? []).filter((h) => {
      if (selectedModes.length > 0 && !selectedModes.includes(h.mode)) return false;
      if (selectedStatuses.length > 0) {
        const now = nowMs || Date.now();
        const live = computeLiveStatus(h, now);
        const mapped: StatusFilter =
          live === "approved" || live === "published"
            ? "upcoming"
            : live === "completed" || live === "results_announced" || live === "archived" || live === "judging"
              ? "ended"
              : isRegistrationClosed(h, now)
                ? "closed"
                : "open";
        if (!selectedStatuses.includes(mapped)) return false;
      }
      if (category !== "all" && h.category !== category) return false;
      if (price === "free" && !h.isFree) return false;
      if (price === "paid" && h.isFree) return false;
      if (soloOnly && !h.allowSolo) return false;
      if (q) {
        const hay = `${h.name} ${h.tagline ?? ""} ${h.organizerName ?? ""} ${h.city ?? ""} ${(h.technologies ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sort === "ending_soon") return (toMillis(a.submissionCloseDate ?? a.registrationCloseDate) ?? 0) - (toMillis(b.submissionCloseDate ?? b.registrationCloseDate) ?? 0);
      if (sort === "most_participants") return (b.registrationCount ?? 0) - (a.registrationCount ?? 0);
      if (sort === "largest_prize") return (b.totalPrizeInPaise ?? 0) - (a.totalPrizeInPaise ?? 0);
      if (sort === "newest") return (toMillis(b.createdAt) ?? 0) - (toMillis(a.createdAt) ?? 0);
      return compareHackathonsUpcomingFirst(a, b, nowMs || Date.now());
    });
  }, [hackathons, queryText, selectedModes, selectedStatuses, category, price, soloOnly, sort, nowMs]);

  function resetAll() {
    setQueryText("");
    setSelectedModes([]);
    setSelectedStatuses([]);
    setCategory("all");
    setPrice("all");
    setSoloOnly(false);
  }

  const filterForm = (
    <div className="space-y-5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <span className="font-display font-bold text-sm text-slate-900">Filters</span>
        <button
          type="button"
          onClick={resetAll}
          disabled={activeFilterCount === 0 && !queryText}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1565D8] disabled:opacity-40"
        >
          Clear filters
          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[11px]">{activeFilterCount}</span>
        </button>
      </div>

      {/* Location */}
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Location</p>
        {(
          [
            { value: "online", label: "Online" },
            { value: "offline", label: "In-person" },
            { value: "hybrid", label: "Hybrid" },
          ] as { value: HackathonMode; label: string }[]
        ).map((item) => (
          <label key={item.value} className="flex items-center gap-2.5 text-sm text-slate-700 hover:text-slate-900 cursor-pointer">
            <input
              type="checkbox"
              checked={selectedModes.includes(item.value)}
              onChange={() => toggleMode(item.value)}
              className="w-4 h-4 rounded border-slate-300 accent-[#1565D8]"
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>

      {/* Status */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Status</p>
        {(
          [
            { value: "upcoming", label: "Upcoming", dot: "bg-amber-500" },
            { value: "open", label: "Open / Live", dot: "bg-emerald-500" },
            { value: "closed", label: "Registration closed", dot: "bg-rose-500" },
            { value: "ended", label: "Ended", dot: "bg-slate-400" },
          ] as { value: StatusFilter; label: string; dot: string }[]
        ).map((st) => (
          <label key={st.value} className="flex items-center gap-2.5 text-sm text-slate-700 hover:text-slate-900 cursor-pointer">
            <input
              type="checkbox"
              checked={selectedStatuses.includes(st.value)}
              onChange={() => toggleStatusFilter(st.value)}
              className="w-4 h-4 rounded border-slate-300 accent-[#1565D8]"
            />
            <span>{st.label}</span>
            <span className={`w-2 h-2 rounded-full ${st.dot}`} />
          </label>
        ))}
      </div>

      {/* Category */}
      <div className="pt-2 border-t border-slate-100">
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace(/_/g, " ").toUpperCase()}
            </option>
          ))}
        </Select>
      </div>

      {/* Entry Fee */}
      <div className="pt-1">
        <Select label="Entry Fee" value={price} onChange={(e) => setPrice(e.target.value as "all" | "free" | "paid")}>
          <option value="all">Free &amp; Paid</option>
          <option value="free">Free only</option>
          <option value="paid">Paid tickets</option>
        </Select>
      </div>

      <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={soloOnly}
          onChange={(e) => setSoloOnly(e.target.checked)}
          className="w-4 h-4 rounded border-slate-300 accent-[#1565D8]"
        />
        Solo participation allowed
      </label>
    </div>
  );

  const sortOptions: { value: HackathonSortOption; label: string }[] = [
    { value: "starting_soon", label: "Starting soon" },
    { value: "ending_soon", label: "Submission date" },
    { value: "newest", label: "Recently added" },
    { value: "largest_prize", label: "Prize amount" },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-14">
      {/* Hero Banner */}
      <section
        className="relative overflow-hidden text-white py-10 sm:py-14"
        style={{
          background:
            "radial-gradient(420px circle at 95% 5%, rgba(255,255,255,0.12), transparent 65%), radial-gradient(420px circle at 5% 95%, rgba(34,211,238,0.16), transparent 65%), linear-gradient(90deg, #0A2540 0%, #0F3C70 50%, #1565D8 100%)",
        }}
      >
        <div className="container-app relative text-center max-w-4xl space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold tracking-wide text-blue-100">
            <Globe size={12} /> HACKSYRA Opportunity Directory
          </span>
          <h1 className="font-display font-extrabold text-2xl sm:text-4xl text-white tracking-tight leading-tight">
            Discover &amp; compete in online and in-person hackathons
          </h1>
          <p className="text-sm sm:text-base text-blue-100/90 max-w-2xl mx-auto">
            Browse verified events, build projects with teammates, and earn verifiable certificates.
          </p>
        </div>
      </section>

      {/* Main Directory */}
      <div className="container-app pt-7 sm:pt-9 space-y-6">
        {/* Centered Search Bar + Stylish Search Button */}
        <form
          onSubmit={(e) => e.preventDefault()}
          className="max-w-4xl mx-auto flex flex-col sm:flex-row gap-3 items-stretch"
        >
          <div className="relative flex-1">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              placeholder="Search by hackathon title, tech stack, city, or keyword..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              className="w-full h-12 pl-12 pr-5 rounded-full bg-white border border-slate-300 focus:border-[#1565D8] focus:ring-2 focus:ring-[#1565D8]/20 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs outline-none transition-all"
            />
          </div>
          <button
            type="submit"
            className="h-12 px-8 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] hover:from-[#1254B8] hover:to-[#0369A1] text-white font-bold text-sm shadow-md hover:shadow-lg transition-all inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <Search size={16} /> Search
          </button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden h-12"
            leftIcon={<SlidersHorizontal size={15} />}
          >
            Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""}
          </Button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start pt-1">
          {/* Left Sidebar Filters */}
          <aside className="hidden lg:block lg:col-span-3 card p-5 sticky top-20">{filterForm}</aside>

          {/* Right Main Content */}
          <div className="lg:col-span-9 space-y-4">
            {/* Count + Sort Tabs + View Switcher */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-1 border-b border-slate-200">
              <p className="text-sm font-medium text-slate-600">
                Showing <strong className="text-slate-900">{filtered.length}</strong> {filtered.length === 1 ? "hackathon" : "hackathons"}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 overflow-x-auto">
                  <span className="text-xs font-semibold text-slate-500 mr-1">Sort:</span>
                  {sortOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSort(opt.value)}
                      className={`px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                        sort === opt.value
                          ? "border-[#1565D8] text-[#1565D8]"
                          : "border-transparent text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setView("list")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      view === "list" ? "bg-[#1565D8] text-white" : "text-slate-600 hover:text-[#1565D8]"
                    }`}
                  >
                    <List size={13} /> List
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("grid")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      view === "grid" ? "bg-[#1565D8] text-white" : "text-slate-600 hover:text-[#1565D8]"
                    }`}
                  >
                    <LayoutGrid size={13} /> Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("calendar")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      view === "calendar" ? "bg-[#1565D8] text-white" : "text-slate-600 hover:text-[#1565D8]"
                    }`}
                  >
                    <CalIcon size={13} /> Timeline
                  </button>
                </div>
              </div>
            </div>

            {/* Host / Action Banner Strip */}
            <div className="rounded-2xl bg-white border border-slate-200 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <p className="text-xs sm:text-sm font-medium text-slate-700">
                Ready to build, team up, or organize your own innovation sprint?
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href="/projects"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-300 bg-white hover:border-[#1565D8] hover:text-[#1565D8] text-slate-700 text-xs font-bold transition-all"
                >
                  Explore Projects
                </Link>
                <Link
                  href="/organizer/create"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9] hover:from-[#0832B3] hover:to-[#0284C7] text-white text-xs font-bold shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all"
                >
                  <Rocket size={13} /> Host a Hackathon <ArrowRight size={13} />
                </Link>
              </div>
            </div>

            {/* Results */}
            {notConfigured ? (
              <NotConfigured service="Firestore" />
            ) : error ? (
              <ErrorState message={error.message} />
            ) : isLoading ? (
              <CardSkeleton label="Loading Hackathons..." />
            ) : filtered.length === 0 ? (
              <EmptyState
                title="No matching hackathons"
                description="Adjust your filters or check back soon — or launch your own hackathon in minutes."
                action={
                  <div className="flex gap-2.5">
                    <Button variant="secondary" onClick={resetAll}>
                      Clear filters
                    </Button>
                    <Button href="/organizer/create">Host a Hackathon</Button>
                  </div>
                }
              />
            ) : view === "list" ? (
              <div className="space-y-4">
                {filtered.map((h) => (
                  <HorizontalHackathonRow
                    key={h.id}
                    hackathon={h}
                    bookmarked={bookmarkedIds.has(h.id)}
                    nowMs={nowMs}
                    onToggleBookmark={toggleBookmark}
                  />
                ))}
              </div>
            ) : view === "grid" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filtered.map((h) => (
                  <HackathonCard key={h.id} hackathon={h} bookmarked={bookmarkedIds.has(h.id)} />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((h) => (
                  <Link
                    key={h.id}
                    href={`/hackathons/${h.slug}`}
                    className="card-hover p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#1565D8]">
                        {formatInZone(toDate(h.startDate), h.eventTimezone)} → {formatInZone(toDate(h.endDate), h.eventTimezone)}
                      </p>
                      <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 mt-0.5">{h.name}</h3>
                      <p className="text-xs text-slate-500 capitalize">
                        {h.mode} {h.city ? `· ${h.city}` : ""} · {computeLiveStatus(h, nowMs || undefined).replace(/_/g, " ")}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white text-xs font-bold shrink-0">
                      View details <ArrowRight size={13} />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <Sheet open={mobileFiltersOpen} onClose={() => setMobileFiltersOpen(false)} title="Filter Hackathons">
        {filterForm}
      </Sheet>
    </div>
  );
}
