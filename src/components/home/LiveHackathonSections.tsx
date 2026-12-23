"use client";

import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Flame,
  Clock,
  Star,
  Compass,
  Globe2,
  Plus,
  Wifi,
  MapPin,
  Trophy,
  Users,
  Calendar,
  Building2,
  Sparkles,
  Blocks,
  ShieldCheck,
  Wallet,
  Code2,
} from "lucide-react";
import { useListedHackathons } from "@/lib/data/hooks";
import { computeLiveStatus, compareHackathonsUpcomingFirst, isRegistrationClosed } from "@/lib/domain/status";
import { toDate, toMillis } from "@/lib/domain/dates";
import { formatMoney, getHackathonPrizeSummary } from "@/lib/domain/money";
import { CardSkeleton, EmptyState, ErrorState, NotConfigured } from "@/components/ui";
import { useAuth } from "@/components/providers/AuthProvider";
import type { Hackathon } from "@/types";
import type { WithId } from "@/lib/data/live";

const FEED_TABS = [
  { id: "all", label: "All live", icon: Compass },
  { id: "featured", label: "Featured", icon: Star },
  { id: "live_now", label: "Live now", icon: Flame },
  { id: "ending_soon", label: "Ending soon", icon: Clock },
  { id: "upcoming", label: "Upcoming", icon: Calendar },
] as const;

function formatCleanDateOnly(h: WithId<Hackathon>): string {
  const start = toDate(h.startDate);
  const end = toDate(h.endDate);
  if (!start) return "Dates TBA";
  const tz = h.eventTimezone || "Asia/Kolkata";
  const fullFmt = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: tz,
  });
  const shortFmt = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: tz,
  });
  const startFull = fullFmt.format(start);
  if (!end) return startFull;
  const endFull = fullFmt.format(end);
  if (startFull === endFull) return startFull;
  const startYear = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: tz }).format(start);
  const endYear = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: tz }).format(end);
  return startYear === endYear ? `${shortFmt.format(start)} – ${endFull}` : `${startFull} – ${endFull}`;
}

function getTimeRemainingBadge(h: WithId<Hackathon>, now: number): { label: string; tone: string } {
  const status = computeLiveStatus(h, now);
  if (status === "results_announced") {
    return {
      label: "Winners announced",
      tone: "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-[0_4px_12px_-2px_rgba(245,158,11,0.45)]",
    };
  }
  if (status === "completed") {
    return {
      label: "Completed",
      tone: "bg-slate-600 text-white",
    };
  }
  if (status === "judging") {
    return {
      label: "Judging live",
      tone: "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_4px_12px_-2px_rgba(124,58,237,0.4)]",
    };
  }
  if (isRegistrationClosed(h, now)) {
    return {
      label: "Registration closed",
      tone: "bg-gradient-to-r from-rose-600 to-rose-500 text-white shadow-[0_4px_12px_-2px_rgba(225,29,72,0.38)]",
    };
  }
  if (status === "published") {
    const openMs = toMillis(h.registrationOpenDate);
    if (openMs && openMs > now) {
      const daysToOpen = Math.max(1, Math.ceil((openMs - now) / 86_400_000));
      return {
        label: `Upcoming · Opens in ${daysToOpen}d`,
        tone: "bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-white shadow-[0_4px_12px_-2px_rgba(245,158,11,0.45)]",
      };
    }
    return {
      label: "Upcoming",
      tone: "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-[0_4px_12px_-2px_rgba(245,158,11,0.45)]",
    };
  }
  const targetMs =
    status === "ongoing" || status === "registration_closed"
      ? toMillis(h.submissionCloseDate) ?? toMillis(h.endDate)
      : toMillis(h.registrationCloseDate) ?? toMillis(h.endDate);

  if (!targetMs || targetMs <= now) {
    return {
      label: status === "ongoing" ? "Live now" : "Open now",
      tone: "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-[0_4px_12px_-2px_rgba(16,185,129,0.4)]",
    };
  }

  const diffDays = Math.max(1, Math.ceil((targetMs - now) / 86_400_000));
  if (diffDays >= 30) {
    const months = Math.round(diffDays / 30);
    return {
      label: `about ${months} ${months === 1 ? "month" : "months"} left`,
      tone: "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-[0_4px_12px_-2px_rgba(16,185,129,0.4)]",
    };
  }
  return {
    label: `${diffDays} ${diffDays === 1 ? "day" : "days"} left`,
    tone:
      diffDays <= 3
        ? "bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-[0_4px_12px_-2px_rgba(244,63,94,0.4)]"
        : "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-[0_4px_12px_-2px_rgba(16,185,129,0.4)]",
  };
}

function formatCategoryTag(raw: string): { label: string; style: string; icon: "ai" | "web3" | "fintech" | "security" | "default" } {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "ai_ml" || key === "ai" || key === "ml") {
    return {
      label: "AI & ML",
      style:
        "bg-gradient-to-r from-[#EEF2FF] via-[#E0E7FF] to-[#DBEAFE] border-[#818CF8]/60 text-[#3730A3] shadow-[0_4px_12px_-4px_rgba(79,70,229,0.35)]",
      icon: "ai",
    };
  }
  if (key === "web3" || key === "blockchain" || key === "crypto") {
    return {
      label: "Web3",
      style:
        "bg-gradient-to-r from-violet-50 via-purple-50 to-fuchsia-50 border-violet-300 text-violet-700 shadow-[0_4px_12px_-4px_rgba(124,58,237,0.35)]",
      icon: "web3",
    };
  }
  if (key === "fintech") {
    return {
      label: "FinTech",
      style:
        "bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-300 text-emerald-800 shadow-[0_4px_12px_-4px_rgba(5,150,105,0.28)]",
      icon: "fintech",
    };
  }
  if (key === "cybersecurity") {
    return {
      label: "Cybersecurity",
      style:
        "bg-gradient-to-r from-slate-100 to-blue-50 border-slate-300 text-slate-800 shadow-[0_4px_12px_-4px_rgba(15,23,42,0.2)]",
      icon: "security",
    };
  }
  const cleanLabel = raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    label: cleanLabel,
    style:
      "bg-gradient-to-r from-[#EEF4FF] to-[#E0F2FE] border-[#93C5FD] text-[#0F52B0] shadow-[0_4px_10px_-4px_rgba(21,101,216,0.25)]",
    icon: "default",
  };
}

function HackathonRowCard({ hackathon: h }: { hackathon: WithId<Hackathon> }) {
  const now = Date.now();
  const status = computeLiveStatus(h, now);
  const regClosed = isRegistrationClosed(h, now);
  const badge = getTimeRemainingBadge(h, now);

  const prizeSummary = getHackathonPrizeSummary(h);

  const ticketLabel = h.isFree
    ? "Free Entry"
    : h.lowestTicketPriceInPaise
      ? formatMoney(h.lowestTicketPriceInPaise, h.currency || "INR")
      : "Paid";

  const dateText = formatCleanDateOnly(h);

  const leftAccent =
    status === "results_announced"
      ? "from-amber-400 via-orange-500 to-amber-500"
      : status === "judging"
        ? "from-violet-500 via-indigo-600 to-blue-600"
        : regClosed
          ? "from-rose-500 via-rose-400 to-slate-400"
          : "from-[#1A5CFF] via-[#0284C7] to-emerald-500";

  const primaryTag = formatCategoryTag(h.category);
  const extraTags = (h.technologies ?? [])
    .filter((t) => t.trim().toLowerCase() !== primaryTag.label.toLowerCase() && t.trim().toLowerCase() !== h.category.toLowerCase())
    .slice(0, 2);

  return (
    <Link
      href={`/hackathons/${h.slug}`}
      className="group relative block bg-white rounded-3xl border border-[#DCE9FF] p-5 sm:p-6 pl-6 sm:pl-7 shadow-[0_4px_20px_-4px_rgba(10,26,58,0.06)] hover:shadow-[0_18px_40px_-10px_rgba(26,92,255,0.18)] hover:border-[#1A5CFF]/60 hover:-translate-y-0.5 transition-all duration-200 overflow-hidden"
    >
      {/* Sleek vertical accent ribbon */}
      <span
        aria-hidden
        className={`absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b ${leftAccent}`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-5 lg:gap-6">
        {/* Left: Thumbnail (1:1 logo or 16:9 cover fallback) + Title & Live Metrics */}
        <div className="lg:col-span-8 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 min-w-0">
          <div
            className={`relative rounded-2xl overflow-hidden border border-[#DCE9FF] bg-white shrink-0 shadow-xs ${
              !h.logoImage && h.coverImage
                ? "w-full sm:w-44 aspect-video"
                : "w-24 h-24 sm:w-28 sm:h-28 aspect-square"
            }`}
          >
            {h.logoImage || h.coverImage ? (
              <Image
                src={h.logoImage || h.coverImage || ""}
                alt={h.name}
                fill
                sizes="(max-width: 640px) 100vw, 176px"
                className="object-contain p-0.5"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1A5CFF] to-[#0B3FD9] text-white font-display font-extrabold text-xl">
                {h.name.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <h3 className="font-display font-extrabold text-lg sm:text-xl text-[#0A1A3A] group-hover:text-[#1A5CFF] transition-colors truncate">
                {h.name}
              </h3>
              {h.tagline && (
                <p className="text-xs sm:text-sm text-[#4A5675] line-clamp-1 mt-0.5 font-medium">
                  {h.tagline}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide ${badge.tone}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                {badge.label}
              </span>
              {regClosed && status === "ongoing" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Live now
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F8FF] border border-[#DCE9FF] text-xs font-semibold text-[#0A1A3A]">
                {h.mode === "online" ? (
                  <Wifi size={13} className="text-[#1A5CFF]" />
                ) : (
                  <MapPin size={13} className="text-[#1A5CFF]" />
                )}
                <span className="capitalize">{h.mode}</span>
                {h.city ? ` · ${h.city}` : ""}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200/80 text-[#1565D8] text-[11px] font-bold">
                {ticketLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-[#0A1A3A] min-w-0">
                <Trophy size={15} className="text-amber-500 shrink-0" />
                <span className="truncate max-w-[230px] sm:max-w-[300px]">
                  {prizeSummary.listingText || "Prizes"}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums text-[#4A5675]">
                <Users size={15} className="text-[#1A5CFF]" />
                <strong className="text-[#0A1A3A]">{h.registrationCount ?? 0}</strong> participants
              </span>
            </div>
          </div>
        </div>

        {/* Right: Host, Date (no time), Clean Tags & Prominent Stylish CTA */}
        <div className="lg:col-span-4 lg:border-l lg:border-[#EEF4FF] lg:pl-6 pt-3 lg:pt-0 border-t border-slate-100 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4F8FF] border border-[#C9DAFF] text-[#0A1A3A] text-xs font-semibold max-w-full">
                {h.organizerPhotoURL ? (
                  <Image
                    src={h.organizerPhotoURL}
                    alt=""
                    width={16}
                    height={16}
                    className="w-4 h-4 rounded-sm object-contain shrink-0"
                  />
                ) : (
                  <Building2 size={12} className="text-[#1A5CFF] shrink-0" />
                )}
                <span className="truncate max-w-[200px]">{h.organizerName || "Verified Organizer"}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4A5675]">
              <Calendar size={13} className="text-[#1A5CFF] shrink-0" />
              <span>{dateText}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold tracking-wide ${primaryTag.style}`}
              >
                {primaryTag.icon === "ai" && <Sparkles size={11} className="shrink-0" />}
                {primaryTag.icon === "web3" && <Blocks size={11} className="shrink-0" />}
                {primaryTag.icon === "fintech" && <Wallet size={11} className="shrink-0" />}
                {primaryTag.icon === "security" && <ShieldCheck size={11} className="shrink-0" />}
                {primaryTag.icon === "default" && <Code2 size={11} className="shrink-0" />}
                <span>{primaryTag.label}</span>
              </span>
              {extraTags.map((t) => {
                const styled = formatCategoryTag(t);
                return (
                  <span
                    key={t}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${styled.style}`}
                  >
                    {styled.label}
                  </span>
                );
              })}
            </div>
          </div>

          <span
            className={`inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 rounded-full text-white text-xs font-bold shadow-md group-hover:shadow-lg group-hover:scale-[1.02] transition-all ${
              status === "results_announced"
                ? "bg-gradient-to-r from-amber-500 via-orange-500 to-[#1A5CFF]"
                : regClosed
                  ? "bg-gradient-to-r from-slate-700 to-[#1565D8]"
                  : "bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9]"
            }`}
          >
            <span>{status === "results_announced" ? "View Winners" : regClosed ? "View Details" : "Explore & Join"}</span>
            <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function LiveHackathonSections() {
  const { firebaseUser } = useAuth();
  const { data: hackathons, isLoading, error, notConfigured } = useListedHackathons({ sort: "startDate", limit: 36 });
  const [tab, setTab] = useState("all");

  const filtered = useMemo(() => {
    const list = hackathons ?? [];
    const now = Date.now();
    let res = list.filter((h) => {
      const st = computeLiveStatus(h, now);
      if (tab === "featured") return h.isFeatured || h.isStaffPick;
      if (tab === "live_now") return st === "ongoing" || st === "registration_open";
      if (tab === "ending_soon") {
        const close = toMillis(h.registrationCloseDate) ?? 0;
        return close > now && close - now < 10 * 86_400_000;
      }
      if (tab === "upcoming") return st === "published" || (st === "registration_open" && (toMillis(h.startDate) ?? 0) > now);
      return true;
    });

    if (tab === "ending_soon") {
      res = [...res].sort((a, b) => (toMillis(a.registrationCloseDate) ?? 0) - (toMillis(b.registrationCloseDate) ?? 0));
    } else {
      res = [...res].sort((a, b) => compareHackathonsUpcomingFirst(a, b, now));
    }
    return res.slice(0, 8);
  }, [hackathons, tab]);

  return (
    <section className="py-10 sm:py-14 bg-gradient-to-b from-[#F8FAFC] to-white">
      <div className="container-app space-y-6">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white border border-[#1A5CFF]/35 text-[#1A5CFF] text-[11px] font-bold uppercase tracking-wider shadow-xs">
              <Globe2 size={12} /> Real-Time Directory
            </span>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl text-[#0A1A3A] tracking-tight">
              Explore live hackathons
            </h2>
            <p className="text-sm sm:text-base text-[#4A5675] font-medium">
              Every approved event updates in real time as deadlines and statuses change.
            </p>
          </div>
          <Link
            href="/hackathons"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9] text-white font-bold text-sm shadow-[0_12px_26px_-6px_rgba(26,92,255,0.52)] hover:shadow-[0_16px_32px_-6px_rgba(26,92,255,0.7)] hover:-translate-y-0.5 active:scale-[0.98] transition-all self-start sm:self-auto"
          >
            <span>Browse all hackathons</span>
            <ArrowRight size={16} />
          </Link>
        </div>

        {/* Single-Row Stylish Status Filter Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {FEED_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0284C7] text-white shadow-[0_10px_22px_-6px_rgba(26,92,255,0.58)] -translate-y-0.5"
                    : "bg-white text-[#0A1A3A] border border-[#C9DAFF] shadow-[0_2px_10px_rgba(10,26,58,0.04)] hover:border-[#1A5CFF] hover:text-[#1A5CFF] hover:bg-[#F4F8FF] hover:-translate-y-0.5"
                }`}
              >
                <Icon size={15} className={active ? "text-white" : "text-[#1A5CFF]"} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {notConfigured ? (
          <NotConfigured service="Firestore Live Directory" />
        ) : error ? (
          <ErrorState message={error.message} />
        ) : isLoading ? (
          <CardSkeleton label="Loading Live Hackathons..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No hackathons match this filter yet"
            description="Try switching tabs or host your own hackathon right now."
            action={
              <div className="flex flex-wrap gap-2.5 justify-center">
                {tab !== "all" && (
                  <button
                    type="button"
                    onClick={() => setTab("all")}
                    className="btn-secondary btn-sm !rounded-full"
                  >
                    Show all live
                  </button>
                )}
                <Link
                  href={firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create"}
                  prefetch={firebaseUser ? undefined : false}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#1A5CFF] to-[#0284C7] text-white text-xs font-bold shadow-sm hover:-translate-y-0.5 transition-all"
                >
                  <Plus size={14} /> Host a Hackathon
                </Link>
              </div>
            }
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((h) => (
              <HackathonRowCard key={h.id} hackathon={h} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
