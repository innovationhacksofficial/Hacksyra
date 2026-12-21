"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  collection,
  deleteDoc,
  doc,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  ArrowRight,
  ArrowUp,
  Award,
  Bookmark,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  ExternalLink,
  Gavel,
  Gift,
  Mail,
  MapPin,
  Medal,
  MessageSquare,
  Rocket,
  Share2,
  ShieldCheck,
  Ticket,
  Trophy,
  UserPlus,
  Users,
  Wifi,
  X,
  ZoomIn,
} from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { sortByTime, useHackathonBySlug } from "@/lib/data/hooks";
import { useLiveDoc, useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { computeLiveStatus, isRegistrationOpenAt, isSubmissionOpenAt } from "@/lib/domain/status";
import { formatInZone, toDate, toMillis, viewerTimeZone, zoneAbbr } from "@/lib/domain/dates";
import { buildIcsContent, googleCalendarUrl } from "@/lib/domain/calendar";
import { formatMajor, formatMoney, getHackathonPrizeSummary, normalizePrizePerkText } from "@/lib/domain/money";
import { computeRegistrationFeeBreakdown } from "@/lib/payments/pricing";
import { triggerWhatsAppWinnerShare } from "@/lib/domain/whatsapp";
import { trackEvent, trackSocialShare } from "@/lib/analytics";
import {
  Avatar,
  Button,
  Countdown,
  EmptyState,
  NotConfigured,
  OrbLoader,
  StatusBadge,
  Tabs,
  useToast,
} from "@/components/ui";
import { Markdown } from "@/components/common/Markdown";
import type {
  Bookmark as BookmarkDoc,
  EmbeddedPrize,
  Follow,
  JudgeInvite,
  Registration,
  Submission,
  Team,
} from "@/types";

function resolveLinkedinUrl(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("linkedin.com/")) return `https://${trimmed}`;
  return `https://www.linkedin.com/in/${encodeURIComponent(trimmed.replace(/^@/, "").replace(/^in\//, ""))}`;
}

/** Displays panel judges with avatar, name, and company/affiliation for all hackathon visitors. */
function JudgePanelGrid({ judges }: { judges: JudgeInvite[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
      {judges.map((j, idx) => {
        const displayName = j.name?.trim() || "Panel Judge";
        const companyName = (j.company || j.title)?.trim();
        const liUrl = resolveLinkedinUrl(j.linkedinUrl);
        return (
          <div key={`${j.email || displayName}-${idx}`} className="flex items-center gap-4 min-w-0">
            <Avatar src={j.photoURL} name={displayName} size="lg" className="w-14 h-14 shrink-0 ring-1 ring-slate-200" />
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <p className="font-semibold text-sm sm:text-base text-slate-900 truncate">{displayName}</p>
                {liUrl && (
                  <a
                    href={liUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-[#1565D8] hover:underline shrink-0"
                  >
                    LinkedIn
                  </a>
                )}
              </div>
              {companyName && (
                <p className="text-xs sm:text-sm italic text-slate-600 truncate">{companyName}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function parsePrizePerks(p: EmbeddedPrize, currency: string): { text: string; badge?: string }[] {
  const rows: { text: string; badge?: string }[] = [];
  if (p.cashAmount && p.cashAmount > 0) {
    const formatted = formatMajor(p.cashAmount, p.currency || currency || "INR");
    rows.push(
      p.type === "cash"
        ? { text: `${formatted} Cash Prize`, badge: "Cash" }
        : { text: `Worth ${formatted}`, badge: "Value" }
    );
  }
  const rawDesc = (p.description ?? "").trim();
  const hasRowAmount = Boolean(p.cashAmount && p.cashAmount > 0);
  if (rawDesc) {
    const parts = rawDesc
      .split(/\r?\n|\s*\+\s*|\s*\|\s*|\s+\band\b\s+/i)
      .map((s) => normalizePrizePerkText(s, hasRowAmount))
      .filter(Boolean);
    for (const part of parts) {
      if (rows.length >= 4) break;
      if (!rows.some((r) => r.text.toLowerCase() === part.toLowerCase())) {
        rows.push({ text: part });
      }
    }
  }
  const genericNames = /^(1st|2nd|3rd|4th|5th|first|second|third|fourth|fifth)(\s+place)?(\s+prize)?$/i;
  if (p.name.trim() && (!genericNames.test(p.name.trim()) || rows.length === 0)) {
    if (!rows.some((r) => r.text.toLowerCase() === p.name.trim().toLowerCase())) {
      rows.unshift({ text: p.name.trim(), badge: p.sponsorName || undefined });
    }
  }
  return rows.slice(0, 4);
}

type TrophyTone = "gold" | "silver" | "bronze" | "green" | "purple" | "blue";

function PodiumTrophyArt({ tone, elevated = false }: { tone: TrophyTone; elevated?: boolean }) {
  const imageMap: Partial<Record<TrophyTone, { src: string; alt: string; glow: string; blend?: boolean }>> = {
    gold: { src: "/prizes/1st-prize.webp", alt: "1st Prize Trophy", glow: "rgba(251,191,36,0.42)", blend: true },
    silver: { src: "/prizes/2nd-prize.webp", alt: "2nd Prize Trophy", glow: "rgba(59,130,246,0.36)", blend: true },
    bronze: { src: "/prizes/3rd-prize.webp", alt: "3rd Prize Trophy", glow: "rgba(234,88,12,0.34)", blend: true },
    green: { src: "/prizes/4th-prize.webp", alt: "4th Prize Trophy", glow: "rgba(16,185,129,0.42)", blend: false },
    purple: { src: "/prizes/5th-prize.webp", alt: "5th Prize Trophy", glow: "rgba(168,85,247,0.42)", blend: false },
  };
  const trophyImg = imageMap[tone];
  if (trophyImg) {
    return (
      <div
        className={`relative flex items-center justify-center mx-auto ${
          elevated ? "w-48 h-44 sm:w-52 sm:h-48" : "w-40 h-36 sm:w-44 sm:h-40"
        }`}
      >
        <div
          className="absolute inset-4 rounded-full pointer-events-none"
          style={{ background: `radial-gradient(circle, ${trophyImg.glow} 0%, transparent 70%)` }}
        />
        <img
          src={trophyImg.src}
          alt={trophyImg.alt}
          className={`relative w-full h-full object-contain ${
            trophyImg.blend ? "mix-blend-multiply " : ""
          }drop-shadow-[0_14px_22px_rgba(15,23,42,0.16)]`}
        />
      </div>
    );
  }
  const palette = {
    gold: { gradA: "#FEF08A", gradB: "#F59E0B", gradC: "#92400E", leaf: "#FBBF24", glow: "rgba(251,191,36,0.45)" },
    silver: { gradA: "#F1F5F9", gradB: "#94A3B8", gradC: "#334155", leaf: "#93C5FD", glow: "rgba(59,130,246,0.45)" },
    bronze: { gradA: "#FDBA74", gradB: "#EA580C", gradC: "#7C2D12", leaf: "#FB923C", glow: "rgba(234,88,12,0.4)" },
    green: { gradA: "#6EE7B7", gradB: "#10B981", gradC: "#065F46", leaf: "#34D399", glow: "rgba(16,185,129,0.42)" },
    purple: { gradA: "#D8B4FE", gradB: "#9333EA", gradC: "#581C87", leaf: "#C084FC", glow: "rgba(168,85,247,0.42)" },
    blue: { gradA: "#BAE6FD", gradB: "#1565D8", gradC: "#1E3A8A", leaf: "#38BDF8", glow: "rgba(21,101,216,0.45)" },
  }[tone];
  const gid = `trophy-${tone}`;
  return (
    <div className="relative flex items-center justify-center w-28 h-24 mx-auto">
      <div
        className="absolute inset-2 rounded-full pointer-events-none"
        style={{ background: `radial-gradient(circle, ${palette.glow} 0%, transparent 70%)` }}
      />
      <svg viewBox="0 0 120 100" className="relative w-28 h-24 drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.gradA} />
            <stop offset="55%" stopColor={palette.gradB} />
            <stop offset="100%" stopColor={palette.gradC} />
          </linearGradient>
        </defs>
        {/* Laurel Wreath Left & Right */}
        <path
          d="M28 66 C18 54, 18 32, 31 20 M24 56 L17 51 M22 44 L15 41 M25 32 L19 28"
          stroke={palette.leaf}
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
          opacity="0.85"
        />
        <path
          d="M92 66 C102 54, 102 32, 89 20 M96 56 L103 51 M98 44 L105 41 M95 32 L101 28"
          stroke={palette.leaf}
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
          opacity="0.85"
        />
        {/* Cup Handles */}
        <path d="M39 24 C27 24, 27 46, 40 46" stroke={`url(#${gid})`} strokeWidth="4.5" fill="none" strokeLinecap="round" />
        <path d="M81 24 C93 24, 93 46, 80 46" stroke={`url(#${gid})`} strokeWidth="4.5" fill="none" strokeLinecap="round" />
        {/* Cup Body */}
        <path d="M38 16 H82 L77 50 C75 61, 67 67, 60 67 C53 67, 45 61, 43 50 Z" fill={`url(#${gid})`} />
        {/* Specular highlight */}
        <path d="M46 21 H54 L51 54 C48 51, 46 42, 46 21 Z" fill="white" opacity="0.28" />
        {/* Center Star */}
        <polygon
          points="60,26 63,34 71,34 65,39 67,47 60,42 53,47 55,39 49,34 57,34"
          fill="white"
          opacity="0.85"
        />
        {/* Stem & Base */}
        <rect x="55" y="66" width="10" height="12" rx="2" fill={`url(#${gid})`} />
        <path d="M42 78 H78 L82 88 H38 Z" fill={`url(#${gid})`} />
        <rect x="33" y="88" width="54" height="6" rx="3" fill={palette.gradC} />
      </svg>
    </div>
  );
}

function PodiumPrizeCard({
  prize,
  rankNum,
  currency,
  hostName,
  hostLogo,
  elevated = false,
}: {
  prize: EmbeddedPrize;
  rankNum: number;
  currency: string;
  hostName?: string;
  hostLogo?: string;
  elevated?: boolean;
}) {
  const tone: TrophyTone =
    rankNum === 1
      ? "gold"
      : rankNum === 2
        ? "silver"
        : rankNum === 3
          ? "bronze"
          : rankNum === 4
            ? "green"
            : rankNum === 5
              ? "purple"
              : "blue";

  const styles = {
    gold: {
      pill: "bg-gradient-to-r from-amber-500 to-yellow-500 text-white border-amber-400 shadow-[0_8px_20px_-6px_rgba(245,158,11,0.55)]",
      frame: "bg-gradient-to-b from-white via-amber-50/55 to-amber-50/90 border-amber-300 border-b-amber-500 shadow-[0_20px_46px_-14px_rgba(245,158,11,0.28)] hover:shadow-[0_26px_54px_-12px_rgba(245,158,11,0.4)]",
      glowTop: "from-amber-200/45 via-yellow-100/20 to-transparent",
      rankText: "from-amber-600 via-amber-500 to-yellow-600",
      subRank: "text-amber-700/80",
      boxBorder: "border-amber-200/90 bg-white/85 shadow-inner",
      rowAccent: "bg-white border-amber-200/80 hover:border-amber-400 shadow-xs",
      iconChip: "bg-amber-100 text-amber-700 border-amber-300",
      badgePill: "bg-amber-100 text-amber-800 border border-amber-200",
    },
    silver: {
      pill: "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white border-blue-400 shadow-[0_8px_20px_-6px_rgba(21,101,216,0.45)]",
      frame: "bg-gradient-to-b from-white via-blue-50/50 to-[#EEF4FF]/90 border-[#93C5FD] border-b-[#1565D8] shadow-[0_20px_44px_-14px_rgba(21,101,216,0.22)] hover:shadow-[0_26px_52px_-12px_rgba(21,101,216,0.34)]",
      glowTop: "from-sky-200/45 via-blue-100/20 to-transparent",
      rankText: "from-[#0F3C70] via-[#1565D8] to-[#0284C7]",
      subRank: "text-[#1565D8]/80",
      boxBorder: "border-blue-200/90 bg-white/85 shadow-inner",
      rowAccent: "bg-white border-blue-100 hover:border-[#1565D8]/60 shadow-xs",
      iconChip: "bg-[#EEF4FF] text-[#1565D8] border-[#B3D1FF]",
      badgePill: "bg-[#EEF4FF] text-[#1565D8] border border-[#B3D1FF]",
    },
    bronze: {
      pill: "bg-gradient-to-r from-orange-500 to-amber-600 text-white border-orange-400 shadow-[0_8px_20px_-6px_rgba(234,88,12,0.45)]",
      frame: "bg-gradient-to-b from-white via-orange-50/45 to-amber-50/75 border-orange-300 border-b-orange-500 shadow-[0_20px_44px_-14px_rgba(234,88,12,0.22)] hover:shadow-[0_26px_52px_-12px_rgba(234,88,12,0.34)]",
      glowTop: "from-orange-200/45 via-amber-100/20 to-transparent",
      rankText: "from-orange-700 via-orange-600 to-amber-600",
      subRank: "text-orange-700/80",
      boxBorder: "border-orange-200/90 bg-white/85 shadow-inner",
      rowAccent: "bg-white border-orange-200/70 hover:border-orange-400 shadow-xs",
      iconChip: "bg-orange-100 text-orange-700 border-orange-300",
      badgePill: "bg-orange-100 text-orange-800 border border-orange-200",
    },
    green: {
      pill: "bg-gradient-to-r from-emerald-600 to-green-500 text-white border-emerald-400 shadow-[0_8px_20px_-6px_rgba(16,185,129,0.5)]",
      frame: "bg-gradient-to-b from-white via-emerald-50/45 to-green-50/85 border-emerald-300 border-b-emerald-600 shadow-[0_20px_44px_-14px_rgba(16,185,129,0.22)] hover:shadow-[0_26px_52px_-12px_rgba(16,185,129,0.34)]",
      glowTop: "from-emerald-200/45 via-green-100/20 to-transparent",
      rankText: "from-emerald-700 via-emerald-600 to-green-600",
      subRank: "text-emerald-700/80",
      boxBorder: "border-emerald-200/90 bg-white/85 shadow-inner",
      rowAccent: "bg-white border-emerald-200/70 hover:border-emerald-400 shadow-xs",
      iconChip: "bg-emerald-100 text-emerald-700 border-emerald-300",
      badgePill: "bg-emerald-100 text-emerald-800 border border-emerald-200",
    },
    purple: {
      pill: "bg-gradient-to-r from-purple-700 to-fuchsia-600 text-white border-purple-400 shadow-[0_8px_20px_-6px_rgba(147,51,234,0.5)]",
      frame: "bg-gradient-to-b from-white via-purple-50/45 to-fuchsia-50/80 border-purple-300 border-b-purple-600 shadow-[0_20px_44px_-14px_rgba(147,51,234,0.22)] hover:shadow-[0_26px_52px_-12px_rgba(147,51,234,0.34)]",
      glowTop: "from-purple-200/45 via-fuchsia-100/20 to-transparent",
      rankText: "from-purple-700 via-purple-600 to-fuchsia-600",
      subRank: "text-purple-700/80",
      boxBorder: "border-purple-200/90 bg-white/85 shadow-inner",
      rowAccent: "bg-white border-purple-200/70 hover:border-purple-400 shadow-xs",
      iconChip: "bg-purple-100 text-purple-700 border-purple-300",
      badgePill: "bg-purple-100 text-purple-800 border border-purple-200",
    },
    blue: {
      pill: "bg-gradient-to-r from-[#1565D8] to-indigo-600 text-white border-blue-400 shadow-[0_8px_20px_-6px_rgba(21,101,216,0.45)]",
      frame: "bg-gradient-to-b from-white via-indigo-50/45 to-[#EEF4FF]/85 border-[#93C5FD] border-b-[#1565D8] shadow-[0_20px_44px_-14px_rgba(21,101,216,0.22)] hover:shadow-[0_26px_52px_-12px_rgba(21,101,216,0.34)]",
      glowTop: "from-blue-200/45 via-indigo-100/20 to-transparent",
      rankText: "from-[#1565D8] via-blue-600 to-indigo-600",
      subRank: "text-[#1565D8]/80",
      boxBorder: "border-blue-200/90 bg-white/85 shadow-inner",
      rowAccent: "bg-white border-blue-100 hover:border-[#1565D8]/60 shadow-xs",
      iconChip: "bg-[#EEF4FF] text-[#1565D8] border-[#B3D1FF]",
      badgePill: "bg-[#EEF4FF] text-[#1565D8] border border-[#B3D1FF]",
    },
  }[tone];

  const rankWord =
    rankNum === 1 ? "1ST" : rankNum === 2 ? "2ND" : rankNum === 3 ? "3RD" : `#${rankNum}`;
  const pillLabel =
    rankNum === 1
      ? "1ST PRIZE · CHAMPION"
      : rankNum === 2
        ? "2ND PRIZE"
        : rankNum === 3
          ? "3RD PRIZE"
          : rankNum === 4
            ? "4TH PRIZE"
            : rankNum === 5
              ? "5TH PRIZE"
              : prize.rank
                ? `${rankNum}TH PRIZE`
                : "SPECIAL PRIZE";

  const perkRows = parsePrizePerks(prize, currency);
  const rowIcons = [Trophy, Award, Gift, Award];

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      <span className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-[11px] font-extrabold tracking-wider uppercase ${styles.pill}`}>
        {rankNum === 1 ? <Crown size={13} /> : <Medal size={13} />}
        {pillLabel}
      </span>

      <div
        className={`relative w-full rounded-3xl border-2 border-b-[6px] p-5 sm:p-6 text-slate-900 overflow-hidden transition-all duration-300 hover:-translate-y-1.5 flex flex-col justify-between ${
          elevated ? "md:min-h-[455px]" : "md:min-h-[405px]"
        } ${styles.frame}`}
      >
        {/* Top spotlight glow & glossy edge */}
        <div className={`absolute inset-x-0 top-0 h-44 bg-gradient-to-b pointer-events-none ${styles.glowTop}`} />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent pointer-events-none" />

        {/* Subtle Left & Right Vertical Host Badges */}
        {hostLogo && (
          <>
            <div className="absolute left-3 top-6 w-8 h-14 rounded-xl border border-slate-200/80 bg-white/90 shadow-xs flex items-center justify-center opacity-85 pointer-events-none">
              <img src={hostLogo} alt="" className="w-6 h-6 object-contain" />
            </div>
            <div className="absolute right-3 top-6 w-8 h-14 rounded-xl border border-slate-200/80 bg-white/90 shadow-xs flex items-center justify-center opacity-85 pointer-events-none">
              <img src={hostLogo} alt="" className="w-6 h-6 object-contain" />
            </div>
          </>
        )}

        {/* Top 3D Trophy Artwork */}
        <div className="relative pt-1 pb-2 text-center space-y-1">
          <PodiumTrophyArt tone={tone} elevated={elevated} />
          {tone === "blue" && (
            <div className="leading-none pt-1">
              <span className={`block font-display font-black text-3xl sm:text-4xl tracking-tight bg-gradient-to-b bg-clip-text text-transparent ${styles.rankText}`}>
                {rankWord}
              </span>
              <span className={`block text-[11px] font-extrabold tracking-[0.28em] uppercase mt-0.5 ${styles.subRank}`}>
                PRIZE
              </span>
            </div>
          )}
        </div>

        {/* Crisp White Stacked Prize Details Box */}
        <div className={`relative rounded-2xl border p-2.5 space-y-2 ${styles.boxBorder}`}>
          {perkRows.map((row, idx) => {
            const Icon = rowIcons[idx % rowIcons.length];
            return (
              <div
                key={`${row.text}-${idx}`}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${styles.rowAccent}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${styles.iconChip}`}>
                    <Icon size={14} />
                  </span>
                  <span className="text-xs sm:text-[13px] font-bold text-slate-900 leading-snug break-words">
                    {row.text}
                  </span>
                </div>
                {row.badge && (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${styles.badgePill}`}>
                    {row.badge}
                  </span>
                )}
              </div>
            );
          })}

          <div className="pt-1 px-1 flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-500">
            <span>{(prize.winnersCount ?? 1) === 1 ? "1 Winner" : `${prize.winnersCount} Winners`}</span>
            <span className="truncate">{prize.sponsorName || hostName || "Official Award"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 3D Podium Prizes showcase driven dynamically by organizer prize entries. */
function Prizes3DShowcase({
  prizes,
  currency,
  hostName,
  hostLogo,
}: {
  prizes: EmbeddedPrize[];
  currency: string;
  hostName?: string;
  hostLogo?: string;
}) {
  if (!prizes.length) {
    return <EmptyState icon={<Trophy size={22} />} title="Prizes will be announced soon" />;
  }

  const sorted = [...prizes].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const p1 = sorted.find((p) => p.rank === 1) ?? sorted[0];
  const p2 = sorted.find((p) => p.rank === 2) ?? sorted.find((p) => p.id !== p1?.id);
  const p3 = sorted.find((p) => p.rank === 3) ?? sorted.find((p) => p.id !== p1?.id && p.id !== p2?.id);
  const topIds = new Set([p1?.id, p2?.id, p3?.id].filter(Boolean));
  const extras = sorted.filter((p) => !topIds.has(p.id));

  // Classic podium display order: 2nd (left) | 1st (center elevated) | 3rd (right)
  const podiumSlots: { prize: EmbeddedPrize; rankNum: number; orderCls: string; elevated: boolean }[] = [];
  if (p2) podiumSlots.push({ prize: p2, rankNum: p2.rank ?? 2, orderCls: "md:order-1", elevated: false });
  if (p1) podiumSlots.push({ prize: p1, rankNum: p1.rank ?? 1, orderCls: "md:order-2", elevated: Boolean(p2 || p3) });
  if (p3) podiumSlots.push({ prize: p3, rankNum: p3.rank ?? 3, orderCls: "md:order-3", elevated: false });

  return (
    <div className="space-y-6">
      <div
        className={`grid grid-cols-1 gap-6 items-end ${
          podiumSlots.length === 1
            ? "md:grid-cols-1 max-w-md mx-auto"
            : podiumSlots.length === 2
              ? "md:grid-cols-2 max-w-3xl mx-auto"
              : "md:grid-cols-3"
        }`}
      >
        {podiumSlots.map((slot) => (
          <div key={slot.prize.id} className={slot.orderCls}>
            <PodiumPrizeCard
              prize={slot.prize}
              rankNum={slot.rankNum}
              currency={currency}
              hostName={hostName}
              hostLogo={hostLogo}
              elevated={slot.elevated}
            />
          </div>
        ))}
      </div>

      {extras.length > 0 && (
        <div
          className={`grid grid-cols-1 gap-5 ${
            extras.length === 1
              ? "max-w-md mx-auto"
              : extras.length === 2
                ? "sm:grid-cols-2 max-w-3xl lg:max-w-4xl mx-auto"
                : "sm:grid-cols-2 lg:grid-cols-3"
          }`}
        >
          {extras.map((p, idx) => (
            <PodiumPrizeCard
              key={p.id}
              prize={p}
              rankNum={p.rank ?? idx + 4}
              currency={currency}
              hostName={hostName}
              hostLogo={hostLogo}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Custom geometric crest badges (original HACKSYRA style) for Achievements section. */
function AchievementCrestIcon({ kind }: { kind: "mode" | "streak" | "winner" | "generalist" }) {
  if (kind === "mode") {
    return (
      <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="crest-mode" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#1565D8" />
          </linearGradient>
        </defs>
        <path d="M28 4 L49 13 L45 38 L28 52 L11 38 L7 13 Z" fill="url(#crest-mode)" stroke="#BAE6FD" strokeWidth="2.5" />
        <circle cx="28" cy="27" r="10" fill="none" stroke="white" strokeWidth="2" />
        <ellipse cx="28" cy="27" rx="5" ry="10" fill="none" stroke="white" strokeWidth="1.6" />
        <line x1="18" y1="27" x2="38" y2="27" stroke="white" strokeWidth="1.6" />
      </svg>
    );
  }
  if (kind === "streak") {
    return (
      <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="crest-streak" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
        </defs>
        <rect x="10" y="10" width="36" height="36" rx="10" transform="rotate(45 28 28)" fill="url(#crest-streak)" stroke="#C7D2FE" strokeWidth="2.5" />
        <rect x="17" y="19" width="22" height="15" rx="2.5" fill="#0F172A" stroke="white" strokeWidth="1.8" />
        <path d="M24 24 L21 26.5 L24 29 M32 24 L35 26.5 L32 29 M29 23 L27 30" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <rect x="14" y="35" width="28" height="3" rx="1.5" fill="white" />
      </svg>
    );
  }
  if (kind === "winner") {
    return (
      <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="crest-winner" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        <circle cx="28" cy="28" r="23" fill="url(#crest-winner)" stroke="#FEF08A" strokeWidth="2.5" />
        <path d="M20 18 H36 L34 29 C33 33, 30.5 35, 28 35 C25.5 35, 23 33, 22 29 Z" fill="white" />
        <path d="M20 20 H16 C16 25, 18 27, 21 27 M36 20 H40 C40 25, 38 27, 35 27" stroke="white" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="26" y="35" width="4" height="5" fill="white" />
        <rect x="22" y="40" width="12" height="3" rx="1.5" fill="white" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="crest-gen" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <path d="M28 5 L47 16 L47 40 L28 51 L9 40 L9 16 Z" fill="url(#crest-gen)" stroke="#A7F3D0" strokeWidth="2.5" />
      <polygon points="28,15 31.5,23 40,23.5 33.5,29 35.5,37.5 28,33 20.5,37.5 22.5,29 16,23.5 24.5,23" fill="white" />
    </svg>
  );
}

/** Clean HACKSYRA Achievements showcase matching the compact 2x2 layout with original crest icons. */
function Achievements3DShowcase({
  mode,
  hasParticipationCertificates,
}: {
  mode?: string;
  hasParticipationCertificates?: boolean;
}) {
  const modeTitle =
    mode === "offline"
      ? "First In-Person Hackathon"
      : mode === "hybrid"
        ? "First Hybrid Hackathon"
        : "First Online Hackathon";

  const items: { id: string; title: string; level?: string; kind: "mode" | "streak" | "winner" | "generalist" }[] = [
    { id: "mode", title: modeTitle, kind: "mode" },
    { id: "streak", title: "X Hackathons", level: "level 1", kind: "streak" },
    { id: "winner", title: "Hackathon Winner", level: "level 1", kind: "winner" },
    {
      id: "generalist",
      title: hasParticipationCertificates ? "Verified Participation Certificate" : "Generalist",
      kind: "generalist",
    },
  ];

  return (
    <div className="space-y-4 py-2">
      <div className="flex items-center gap-4">
        <h2 className="font-display font-bold text-sm sm:text-base tracking-[0.16em] uppercase text-slate-800 shrink-0">
          HACKSYRA Achievements
        </h2>
        <div className="h-px bg-slate-200 flex-1" />
      </div>

      <p className="text-sm text-slate-700">Submitting to this hackathon could earn you:</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-5 max-w-2xl pt-1">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-4">
            <AchievementCrestIcon kind={item.kind} />
            <div className="min-w-0 space-y-1">
              <p className="font-display font-bold text-sm sm:text-base text-slate-900 leading-snug">{item.title}</p>
              {item.level && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
                  <ArrowUp size={11} className="text-slate-600" /> {item.level}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Highlighted banner when the organizer enables verified Participation Certificates. */
function ParticipationCertBanner() {
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!previewOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewOpen]);

  return (
    <>
      <div className="rounded-3xl border-2 border-emerald-300/80 bg-gradient-to-r from-emerald-50 via-white to-[#EEF4FF] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6 shadow-xs">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-5px_rgba(5,150,105,0.45)]">
            <Award size={22} />
          </div>
          <div className="space-y-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-extrabold uppercase tracking-wider">
              <CheckCircle2 size={11} /> Included For Participants
            </span>
            <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
              Verified Participation Certificates
            </h3>
            <p className="text-xs sm:text-sm text-slate-600">
              Eligible participants receive an official HACKSYRA verifiable digital certificate with instant PDF download and unique verification link.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                <CheckCircle2 size={12} className="text-emerald-600 shrink-0" /> Instant PDF Download
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#B3D1FF] text-[#1565D8] text-[11px] font-semibold">
                <ExternalLink size={12} className="shrink-0" /> QR Verification Link
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 text-[11px] font-semibold">
                <ShieldCheck size={12} className="text-[#1565D8] shrink-0" /> Official HACKSYRA Seal
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          aria-label="Preview Certificate of Participation"
          className="relative w-full md:w-72 lg:w-80 shrink-0 rounded-2xl border-2 border-[#B3D1FF] bg-white p-1.5 shadow-[0_14px_30px_-12px_rgba(21,101,216,0.28)] hover:border-[#1565D8] hover:-translate-y-0.5 transition-all duration-200 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-[#1565D8]/40"
        >
          <Image
            src="/certificates/participant-certs.jpeg"
            alt="HACKSYRA Certificate of Participation preview"
            width={1491}
            height={1055}
            sizes="(max-width: 768px) 100vw, 320px"
            className="w-full h-auto block rounded-xl"
          />
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-[11px] font-semibold backdrop-blur-xs shadow-sm group-hover:bg-[#1565D8] transition-colors">
            <ZoomIn size={12} /> Preview Certificate
          </span>
        </button>
      </div>

      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Certificate of Participation Preview"
          onClick={() => setPreviewOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full rounded-2xl bg-white p-2 sm:p-3 shadow-2xl border border-slate-200"
          >
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              aria-label="Close certificate preview"
              className="absolute -top-3 -right-3 z-10 w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center shadow-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
            <Image
              src="/certificates/participant-certs.jpeg"
              alt="HACKSYRA Certificate of Participation full preview"
              width={1491}
              height={1055}
              sizes="(max-width: 1024px) 100vw, 896px"
              className="w-full h-auto block rounded-xl"
            />
          </div>
        </div>
      )}
    </>
  );
}

type WinnerRecord = {
  id: string;
  hackathonId: string;
  submissionId: string;
  projectId: string;
  projectTitle: string;
  teamName?: string | null;
  prizeId?: string | null;
  prizeName: string;
  rank?: number | null;
  finalScore?: number | null;
};

export function HackathonDetailClient({ slug }: { slug: string }) {
  const sp = useSearchParams();
  const toast = useToast();
  const { firebaseUser, notConfigured } = useAuth();
  const rawTab = sp.get("tab");
  const [tab, setTab] = useState(rawTab && rawTab !== "tracks" ? rawTab : "overview");
  const [hostLogoError, setHostLogoError] = useState(false);

  const { data: rows, isLoading } = useHackathonBySlug(slug);
  const h = rows?.[0];

  const { data: rawWinners } = useLiveQuery<WinnerRecord>(
    ["hack-winners", h?.id ?? null],
    h?.id ? () => query(collection(clientDb(), COLLECTIONS.WINNERS), where("hackathonId", "==", h.id)) : null
  );
  const winners = useMemo(
    () =>
      [...(rawWinners ?? [])].sort(
        (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
      ),
    [rawWinners]
  );

  const tabItems = useMemo(
    () => [
      { id: "overview", label: "Overview", icon: <Compass size={14} /> },
      { id: "prizes", label: "Prizes", icon: <Trophy size={14} /> },
      {
        id: "winners",
        label: "Winners",
        icon: <Crown size={14} />,
        badge: winners.length > 0 ? winners.length : undefined,
      },
      { id: "schedule", label: "Schedule", icon: <Clock size={14} /> },
      { id: "judges", label: "Judges", icon: <Gavel size={14} /> },
      { id: "teams", label: "Teams & LFT", icon: <Users size={14} /> },
      { id: "gallery", label: "Projects", icon: <ExternalLink size={14} /> },
      { id: "rules", label: "Rules & FAQ", icon: <CheckCircle2 size={14} /> },
    ],
    [winners.length]
  );

  useEffect(() => {
    if (!h?.id) return;
    trackEvent("hackathon_view", { hackathon_id: h.id, slug: h.slug, mode: h.mode, is_free: Boolean(h.isFree) });
  }, [h?.id, h?.slug, h?.mode, h?.isFree]);

  const { data: myBookmarks } = useLiveQuery<BookmarkDoc>(
    ["my-bookmarks", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.BOOKMARKS), where("userId", "==", firebaseUser.uid))
      : null
  );
  const bookmark = useMemo(
    () => (h?.id ? myBookmarks?.find((b) => b.hackathonId === h.id) ?? null : null),
    [myBookmarks, h?.id]
  );

  const { data: follow } = useLiveDoc<Follow>(
    ["follow", firebaseUser?.uid ?? null, h?.organizerId ?? null],
    firebaseUser?.uid && h?.organizerId
      ? () => doc(clientDb(), COLLECTIONS.FOLLOWS, `${firebaseUser.uid}_${h.organizerId}`)
      : null
  );

  const { data: myRegs } = useLiveQuery<Registration>(
    ["my-regs", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.REGISTRATIONS), where("userId", "==", firebaseUser.uid))
      : null
  );
  const myReg = useMemo(
    () => (h?.id ? myRegs?.find((r) => r.hackathonId === h.id) ?? null : null),
    [myRegs, h?.id]
  );

  const { data: rawTeams } = useLiveQuery<Team>(
    ["hack-teams", h?.id ?? null, firebaseUser?.uid ?? null],
    h?.id && firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.TEAMS), where("hackathonId", "==", h.id), where("isPublic", "==", true))
      : null
  );
  const teams = useMemo(() => sortByTime(rawTeams, (t) => t.createdAt, "desc"), [rawTeams]);

  const { data: rawSubmissions } = useLiveQuery<Submission>(
    ["hack-my-subs", h?.id ?? null, firebaseUser?.uid ?? null],
    h?.id && firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.SUBMISSIONS), where("memberIds", "array-contains", firebaseUser.uid))
      : null
  );
  const submissions = useMemo(() => {
    if (!rawSubmissions || !h?.id) return undefined;
    return rawSubmissions
      .filter((s) => s.hackathonId === h.id && s.status !== "withdrawn")
      .sort((a, b) => (b.finalScore ?? -1) - (a.finalScore ?? -1));
  }, [rawSubmissions, h?.id]);

  if (notConfigured) {
    return (
      <div className="container-app py-10">
        <NotConfigured service="Firestore" />
      </div>
    );
  }

  if (isLoading) {
    return <OrbLoader fullScreen size="md" label="Loading Hackathon..." />;
  }

  if (!h) {
    return (
      <div className="container-app py-14 max-w-xl">
        <EmptyState
          title="Hackathon not found"
          description="This hackathon doesn't exist or hasn't been approved yet."
          action={<Button href="/hackathons">Browse all hackathons</Button>}
        />
      </div>
    );
  }

  const liveStatus = computeLiveStatus(h);
  const regOpen = isRegistrationOpenAt(h);
  const subOpen = isSubmissionOpenAt(h);
  const regOpenMs = toMillis(h.registrationOpenDate);
  const regUpcoming = regOpenMs != null && Date.now() < regOpenMs;
  const localTz = viewerTimeZone();
  const eventTz = h.eventTimezone || "Asia/Kolkata";
  const gcalUrl = googleCalendarUrl({
    title: h.name,
    start: h.startDate,
    end: h.endDate,
    details: h.summary,
    location: h.venueName || h.onlinePlatform || "Online",
  });

  function downloadIcs() {
    if (!h) return;
    const content = buildIcsContent({
      uid: h.id,
      title: h.name,
      start: h.startDate,
      end: h.endDate,
      description: h.summary,
      location: h.venueName || h.onlinePlatform,
      url: window.location.href,
    });
    if (!content) return;
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${h.slug}.ics`;
    a.click();
  }

  async function toggleBookmark() {
    if (!h || !firebaseUser) {
      toast.info("Sign in to bookmark this hackathon");
      return;
    }
    const ref = doc(clientDb(), COLLECTIONS.BOOKMARKS, `${firebaseUser.uid}_${h.id}`);
    if (bookmark) await deleteDoc(ref);
    else await setDoc(ref, { userId: firebaseUser.uid, hackathonId: h.id, createdAt: serverTimestamp() });
  }

  async function toggleFollow() {
    if (!h || !firebaseUser) {
      toast.info("Sign in to follow organizers");
      return;
    }
    try {
      await api("/api/follows", { method: "POST", body: { targetId: h.organizerId, targetType: "organizer" } });
    } catch (e) {
      toast.error("Couldn't update follow", e instanceof Error ? e.message : undefined);
    }
  }

  const prizeSummary = getHackathonPrizeSummary(h);
  const totalPrize = prizeSummary.fullLabel;

  const tierPrices = (h.pricingDraft?.tiers ?? [])
    .map((t) => Number(t.price ?? 0))
    .filter((p) => Number.isFinite(p) && p >= 0);
  const lowestTicketPaise = h.isFree
    ? 0
    : tierPrices.length > 0
      ? Math.min(...tierPrices)
      : Math.max(0, h.lowestTicketPriceInPaise ?? 0);
  const hasMultipleTiers = new Set(tierPrices).size > 1;
  const feeBreakdown = computeRegistrationFeeBreakdown(lowestTicketPaise);

  return (
    <div className="bg-[#F8FAFC] min-h-screen pb-16">
      {/* Top Banner */}
      <section className="bg-white border-b border-slate-200">
        <div className="container-app py-6 sm:py-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              {h.coverImage && (
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden border border-[#DCE9FF] bg-white shadow-xs">
                  <Image
                    src={h.coverImage}
                    alt={h.name}
                    fill
                    sizes="(max-width: 1024px) 100vw, 66vw"
                    className="object-contain"
                  />
                </div>
              )}

              <div>
                <h1 className="font-display font-bold text-2xl sm:text-4xl text-slate-900 tracking-tight">{h.name}</h1>
                {h.tagline && <p className="text-sm sm:text-base text-slate-600 mt-1">{h.tagline}</p>}
              </div>

              {/* Event Highlights & Quick Action Buttons */}
              <div className="rounded-3xl border border-[#DCE9FF] bg-gradient-to-br from-[#F8FBFF] via-white to-[#EEF4FF]/60 p-4 sm:p-5 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-2xl bg-white border border-slate-200/80 space-y-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      {h.mode === "online" ? <Wifi size={11} className="text-[#1565D8]" /> : <MapPin size={11} className="text-[#1565D8]" />} Format &amp; Venue
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate capitalize">
                      {h.mode}{h.city ? ` · ${h.city}` : ""}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-white border border-slate-200/80 space-y-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      <Users size={11} className="text-[#1565D8]" /> Team &amp; Eligibility
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {h.minTeamSize}–{h.maxTeamSize} members · {h.studentsOnly ? "Students" : "Open to all"}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-white border border-slate-200/80 space-y-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      <Clock size={11} className="text-[#1565D8]" /> Submissions Close
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {h.submissionCloseDate ? formatInZone(toDate(h.submissionCloseDate), localTz) : "TBA"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {h.contactEmail && (
                    <a
                      href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(h.contactEmail)}&su=${encodeURIComponent(`Question about ${h.name}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative overflow-hidden inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#0936C4] via-[#1565D8] to-[#0EA5E9] hover:from-[#072B9E] hover:to-[#0284C7] text-white text-xs font-extrabold border border-[#1D4ED8]/60 shadow-[0_8px_20px_-6px_rgba(21,101,216,0.5),inset_0_1px_0_rgba(255,255,255,0.38)] hover:shadow-[0_14px_28px_-6px_rgba(21,101,216,0.65)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
                    >
                      <Mail size={13} /> Message Organizer
                    </a>
                  )}
                  {(h.whatsappUrl || (h.supportChannel && /whatsapp|wa\.me/i.test(h.supportChannel))) && (
                    <a
                      href={h.whatsappUrl || h.supportChannel}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative overflow-hidden inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:from-emerald-700 hover:to-teal-600 text-white text-xs font-extrabold border border-emerald-700/50 shadow-[0_8px_20px_-6px_rgba(5,150,105,0.48),inset_0_1px_0_rgba(255,255,255,0.35)] hover:shadow-[0_14px_26px_-6px_rgba(5,150,105,0.62)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
                    >
                      <MessageSquare size={13} /> WhatsApp Updates
                    </a>
                  )}
                  {(h.discordUrl || (h.supportChannel && !/whatsapp|wa\.me/i.test(h.supportChannel))) && (
                    <a
                      href={h.discordUrl || h.supportChannel}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-indigo-200 bg-gradient-to-b from-indigo-50 to-indigo-100/70 hover:from-indigo-600 hover:to-violet-600 text-indigo-700 hover:text-white hover:border-transparent text-xs font-extrabold shadow-[0_4px_12px_-4px_rgba(79,70,229,0.2)] hover:shadow-[0_12px_24px_-6px_rgba(79,70,229,0.45)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200"
                    >
                      <ExternalLink size={13} /> Join Discord
                    </a>
                  )}
                  {(h.prizes?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab("prizes")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#B3D1FF] bg-gradient-to-b from-white to-[#F4F8FF] hover:border-[#1565D8] hover:from-[#EEF4FF] hover:to-white text-slate-800 hover:text-[#1565D8] text-xs font-extrabold shadow-[0_4px_12px_-4px_rgba(21,101,216,0.14)] hover:shadow-[0_10px_20px_-6px_rgba(21,101,216,0.26)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 cursor-pointer"
                    >
                      <Trophy size={13} className="text-amber-500" /> View Prizes
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab("winners")}
                    className={`relative overflow-hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-extrabold hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 cursor-pointer ${
                      winners.length > 0
                        ? "bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-white border-amber-600/40 shadow-[0_8px_20px_-5px_rgba(245,158,11,0.52),inset_0_1px_0_rgba(255,255,255,0.35)] hover:shadow-[0_14px_26px_-5px_rgba(245,158,11,0.68)]"
                        : "border-[#B3D1FF] bg-gradient-to-b from-white to-[#F4F8FF] hover:border-amber-400 hover:from-amber-50 hover:to-white text-slate-800 hover:text-amber-700 shadow-[0_4px_12px_-4px_rgba(21,101,216,0.14)] hover:shadow-[0_10px_20px_-6px_rgba(245,158,11,0.28)]"
                    }`}
                  >
                    <Crown size={13} className={winners.length > 0 ? "text-white" : "text-amber-500"} />
                    {winners.length > 0 ? `Winners (${winners.length})` : "Winners"}
                  </button>
                  {(h.judgeInvites?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab("judges")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#B3D1FF] bg-gradient-to-b from-white to-[#F4F8FF] hover:border-[#1565D8] hover:from-[#EEF4FF] hover:to-white text-slate-800 hover:text-[#1565D8] text-xs font-extrabold shadow-[0_4px_12px_-4px_rgba(21,101,216,0.14)] hover:shadow-[0_10px_20px_-6px_rgba(21,101,216,0.26)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 cursor-pointer"
                    >
                      <Gavel size={13} className="text-[#1565D8]" /> Judging Panel
                    </button>
                  )}
                  {h.hasParticipationCertificates && (
                    <button
                      type="button"
                      onClick={() => setTab("prizes")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-emerald-300 bg-gradient-to-b from-emerald-50 to-white hover:border-emerald-500 hover:from-emerald-100 hover:to-emerald-50 text-emerald-800 text-xs font-extrabold shadow-[0_4px_12px_-4px_rgba(5,150,105,0.18)] hover:shadow-[0_10px_20px_-6px_rgba(5,150,105,0.28)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 cursor-pointer"
                    >
                      <Award size={13} className="text-emerald-600" /> Participation Certificates
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Action Card */}
            <aside className="lg:col-span-4 rounded-3xl border border-[#DCE9FF] bg-white p-5 sm:p-6 space-y-4 sticky top-20 shadow-[0_14px_38px_-14px_rgba(21,101,216,0.18)]">
              <div className="grid grid-cols-3 gap-2 items-start pb-3 border-b border-slate-100">
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Prize Pool</span>
                  <p
                    className={`font-display font-extrabold text-[#1565D8] leading-tight ${
                      prizeSummary.hasCash ? "text-lg sm:text-xl truncate" : "text-sm sm:text-base line-clamp-2"
                    }`}
                    title={totalPrize}
                  >
                    {totalPrize}
                  </p>
                  {prizeSummary.hasCash && prizeSummary.nonCashHighlight && (
                    <p className="text-[11px] font-bold text-slate-600 truncate mt-0.5">+ {prizeSummary.nonCashHighlight}</p>
                  )}
                  {!prizeSummary.hasCash && prizeSummary.extraNonCashCount > 0 && (
                    <p className="text-[11px] font-bold text-slate-500 mt-0.5">+{prizeSummary.extraNonCashCount} more perks</p>
                  )}
                </div>
                <div className="min-w-0 text-center px-1 border-x border-slate-100">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Reg. Fee</span>
                  {h.isFree || lowestTicketPaise === 0 ? (
                    <p className="font-display font-extrabold text-base sm:text-lg text-emerald-600">Free</p>
                  ) : (
                    <p className="font-display font-extrabold text-lg sm:text-xl text-slate-900 tabular-nums">
                      {hasMultipleTiers ? `From ${formatMoney(lowestTicketPaise, h.currency || "INR")}` : formatMoney(lowestTicketPaise, h.currency || "INR")}
                    </p>
                  )}
                </div>
                <div className="min-w-0 text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Participants</span>
                  <p className="font-display font-extrabold text-lg sm:text-xl text-slate-900 tabular-nums">{h.registrationCount ?? 0}</p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {regUpcoming
                    ? "Registration opens in"
                    : liveStatus === "ongoing"
                      ? "Submissions close in"
                      : "Registration closes in"}
                </p>
                <Countdown
                  target={
                    regUpcoming
                      ? h.registrationOpenDate
                      : liveStatus === "ongoing"
                        ? h.submissionCloseDate
                        : h.registrationCloseDate
                  }
                  compact={false}
                />
              </div>

              {myReg && ["confirmed", "checked_in"].includes(myReg.status) ? (
                <div className="space-y-2.5">
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 size={16} /> You&apos;re registered!
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <Button
                      variant={subOpen ? "aqua" : "primary"}
                      size="sm"
                      href={`/hackathons/${h.slug}/register`}
                      leftIcon={<Ticket size={14} />}
                      className={`!rounded-full !font-bold !bg-gradient-to-r !from-[#1565D8] !via-[#0284C7] !to-[#2563EB] !text-white !border-0 !shadow-[0_10px_24px_-6px_rgba(21,101,216,0.45)] hover:!shadow-[0_14px_28px_-6px_rgba(21,101,216,0.6)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200 ${subOpen ? "" : "sm:col-span-2"}`}
                    >
                      View Ticket
                    </Button>
                    {subOpen && (
                      <Button
                        size="sm"
                        href={`/dashboard/submissions?hackathonId=${h.id}`}
                        rightIcon={<ArrowRight size={14} />}
                        className="!rounded-full !font-bold !bg-gradient-to-r !from-emerald-600 !to-teal-600 !text-white !border-0 !shadow-[0_10px_24px_-6px_rgba(5,150,105,0.45)] hover:!shadow-[0_14px_28px_-6px_rgba(5,150,105,0.6)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200"
                      >
                        Submit Project
                      </Button>
                    )}
                  </div>
                </div>
              ) : regOpen ? (
                <Button
                  size="lg"
                  href={`/hackathons/${h.slug}/register`}
                  className="w-full !rounded-full !bg-gradient-to-r !from-[#1565D8] !via-[#0284C7] !to-[#2563EB] !text-white !font-extrabold !border-0 !shadow-[0_14px_30px_-6px_rgba(21,101,216,0.52)] hover:!shadow-[0_18px_36px_-6px_rgba(21,101,216,0.68)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200"
                  leftIcon={<Rocket size={17} />}
                  rightIcon={<ArrowRight size={17} />}
                >
                  {h.isFree || lowestTicketPaise === 0
                    ? "Register Now"
                    : `Register Now · ${formatMoney(feeBreakdown.ticketTotal, h.currency || "INR")}`}
                </Button>
              ) : regUpcoming ? (
                <div className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-50 via-[#EEF4FF] to-sky-50 border border-[#B3D1FF] text-slate-900 flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold shadow-2xs">
                  <Clock size={15} className="text-[#1565D8] shrink-0" />
                  <span>Upcoming · Registration Opens {formatInZone(toDate(h.registrationOpenDate), localTz)}</span>
                </div>
              ) : (
                <Button disabled className="w-full !rounded-full" variant="secondary">
                  Registration Closed
                </Button>
              )}

              <div className="flex items-center gap-2.5 pt-0.5">
                <Button
                  variant={bookmark ? "primary" : "secondary"}
                  size="sm"
                  onClick={toggleBookmark}
                  leftIcon={<Bookmark size={14} className={bookmark ? "fill-white text-white" : "text-[#1565D8]"} />}
                  className={`flex-1 !rounded-full !font-bold transition-all duration-200 hover:!-translate-y-0.5 active:!scale-[0.97] ${
                    bookmark
                      ? "!bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !border-0 !shadow-[0_10px_24px_-6px_rgba(21,101,216,0.52)] ring-1 ring-inset ring-white/25"
                      : "!border-[#B3D1FF]/80 !bg-gradient-to-r !from-[#F8FBFF] !to-[#EEF4FF] !text-[#0F172A] hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!shadow-[0_10px_22px_-6px_rgba(21,101,216,0.45)]"
                  }`}
                >
                  {bookmark ? "Saved" : "Save"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    trackSocialShare("copy_link", `/hackathons/${h.slug}`);
                    toast.success("Link copied");
                  }}
                  leftIcon={<Share2 size={14} />}
                  className="flex-1 !rounded-full !font-bold !border-[#B3D1FF]/80 !bg-gradient-to-r !from-[#F8FBFF] !to-[#E0F2FE]/80 !text-[#1565D8] hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!shadow-[0_10px_22px_-6px_rgba(21,101,216,0.45)] hover:!-translate-y-0.5 active:!scale-[0.97] !transition-all !duration-200"
                >
                  Share
                </Button>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                {gcalUrl && (
                  <a
                    href={gcalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-full border border-[#B3D1FF] bg-gradient-to-b from-white to-[#F4F8FF] text-xs font-extrabold text-slate-700 shadow-[0_3px_10px_-3px_rgba(21,101,216,0.14)] hover:bg-gradient-to-r hover:from-[#1565D8] hover:to-[#0EA5E9] hover:text-white hover:border-transparent hover:-translate-y-0.5 hover:shadow-[0_10px_20px_-5px_rgba(21,101,216,0.42)] active:scale-[0.97] transition-all duration-200 flex-1"
                  >
                    <CalendarPlus size={13} /> Google Calendar
                  </a>
                )}
                <button
                  type="button"
                  onClick={downloadIcs}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-full border border-[#B3D1FF] bg-gradient-to-b from-white to-[#F4F8FF] text-xs font-extrabold text-slate-700 shadow-[0_3px_10px_-3px_rgba(21,101,216,0.14)] hover:bg-gradient-to-r hover:from-[#1565D8] hover:to-[#0EA5E9] hover:text-white hover:border-transparent hover:-translate-y-0.5 hover:shadow-[0_10px_20px_-5px_rgba(21,101,216,0.42)] active:scale-[0.97] transition-all duration-200 flex-1 cursor-pointer"
                >
                  <Calendar size={13} /> Download .ics
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative w-10 h-10 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                    {h.organizerPhotoURL && !hostLogoError ? (
                      <Image
                        src={h.organizerPhotoURL}
                        alt={h.organizerName || "Host Company"}
                        fill
                        sizes="40px"
                        className="object-contain p-1"
                        onError={() => setHostLogoError(true)}
                      />
                    ) : (
                      <Avatar name={h.organizerName || "Organizer"} size="sm" />
                    )}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Host Company
                    </span>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                      {h.organizerName || "Organizer"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleFollow}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] cursor-pointer ${
                    follow
                      ? "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white border-transparent shadow-sm"
                      : "bg-gradient-to-r from-[#EEF4FF] to-[#E0F2FE] text-[#1565D8] border-[#B3D1FF] hover:from-[#1565D8] hover:to-[#0284C7] hover:text-white hover:border-transparent hover:shadow-md"
                  }`}
                >
                  {follow ? <CheckCircle2 size={13} /> : <UserPlus size={13} />}
                  {follow ? "Following" : "Follow"}
                </button>
              </div>
            </aside>
          </div>

          <div className="mt-6">
            <Tabs items={tabItems} value={tab} onChange={setTab} variant="pill" />
          </div>
        </div>
      </section>

      {/* Tab Content */}
      <section className="container-app py-6 sm:py-8">
        {tab === "overview" && (
          <div className="space-y-10">
            {winners.length > 0 && (
              <div className="rounded-3xl border-2 border-amber-300/80 bg-gradient-to-r from-amber-50 via-white to-[#EEF4FF] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold uppercase tracking-wider">
                    <Crown size={12} /> Official Winners Announced
                  </span>
                  <h2 className="font-display font-extrabold text-lg sm:text-xl text-slate-900">
                    Top honors awarded for {h.name}!
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {winners
                      .slice(0, 3)
                      .map((w, i) => `${i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉"} ${w.projectTitle}`)
                      .join("  ·  ")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => setTab("winners")}
                    rightIcon={<ArrowRight size={14} />}
                    className="!rounded-full !bg-gradient-to-r !from-amber-500 !to-orange-500 !text-white !font-bold !border-0 !shadow-sm hover:!shadow-md"
                  >
                    View Winners Podium
                  </Button>
                  {(h.organizerId === firebaseUser?.uid || (h.coOrganizerIds ?? []).includes(firebaseUser?.uid ?? "")) && (
                    <Button
                      size="sm"
                      onClick={() => {
                        void triggerWhatsAppWinnerShare({
                          hackathonName: h.name,
                          hackathonSlug: h.slug,
                          whatsappUrl: h.whatsappUrl,
                          winners,
                        }).then(({ copied, openedGroup }) => {
                          toast.success(
                            openedGroup ? "Opened WhatsApp Group!" : "Opened WhatsApp Share!",
                            copied ? "Winner message copied — paste & send it in your WhatsApp group." : undefined
                          );
                        });
                      }}
                      leftIcon={<MessageSquare size={14} />}
                      className="!rounded-full !bg-gradient-to-r !from-emerald-600 !to-green-600 !text-white !font-bold !border-0 !shadow-sm hover:!shadow-md"
                    >
                      Announce on WhatsApp Group
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 lg:p-10 shadow-[0_8px_28px_-14px_rgba(15,23,42,0.08)]">
              <div className="max-w-4xl space-y-5">
                {h.summary && <p className="text-base sm:text-[17px] font-medium text-slate-800 leading-[1.7]">{h.summary}</p>}
                <Markdown content={h.description} />
              </div>
            </div>

            {(h.prizes?.length ?? 0) > 0 && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="section-tag">Rewards &amp; Honors</span>
                    <h2 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 flex items-center gap-2">
                      <Trophy size={22} className="text-amber-500" /> Hackathon Prizes
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white text-xs font-extrabold shadow-sm">
                    Total Pool:{" "}
                    {prizeSummary.hasCash && prizeSummary.nonCashHighlight
                      ? `${totalPrize} + ${prizeSummary.nonCashHighlight}`
                      : totalPrize}
                  </span>
                </div>
                <Prizes3DShowcase
                  prizes={h.prizes!}
                  currency={h.currency || "INR"}
                  hostName={h.organizerName}
                  hostLogo={h.organizerPhotoURL || h.logoImage}
                />
                {h.hasParticipationCertificates && <ParticipationCertBanner />}
              </div>
            )}

            {!(h.prizes?.length) && h.hasParticipationCertificates && <ParticipationCertBanner />}

            <Achievements3DShowcase mode={h.mode} hasParticipationCertificates={h.hasParticipationCertificates} />

            {(h.judgeInvites?.length ?? 0) > 0 && (
              <div className="card p-6 sm:p-8 space-y-5">
                <h2 className="font-display font-bold text-base sm:text-lg tracking-wider uppercase text-slate-800 border-b border-slate-200 pb-3">
                  Judges
                </h2>
                <JudgePanelGrid judges={h.judgeInvites!} />
              </div>
            )}
          </div>
        )}

        {tab === "prizes" && (
          <div className="space-y-6">
            <Prizes3DShowcase
              prizes={h.prizes ?? []}
              currency={h.currency || "INR"}
              hostName={h.organizerName}
              hostLogo={h.organizerPhotoURL || h.logoImage}
            />
            {h.hasParticipationCertificates && <ParticipationCertBanner />}
          </div>
        )}

        {tab === "winners" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-[#DCE9FF] bg-gradient-to-br from-[#F8FBFF] via-white to-[#EEF4FF]/70 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold uppercase tracking-wider">
                  <Crown size={12} /> Official Results &amp; Podium
                </span>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
                  {winners.length > 0 ? "Announced Hackathon Winners" : "Winner Announcement"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  {winners.length > 0
                    ? "Congratulations to the winning builders! Click any project to view its full showcase."
                    : "Official winners are reviewed and announced by the hackathon organizer right here or on the WhatsApp channel."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {winners.length > 0 &&
                  (h.organizerId === firebaseUser?.uid || (h.coOrganizerIds ?? []).includes(firebaseUser?.uid ?? "")) && (
                    <Button
                      size="sm"
                      onClick={() => {
                        void triggerWhatsAppWinnerShare({
                          hackathonName: h.name,
                          hackathonSlug: h.slug,
                          whatsappUrl: h.whatsappUrl,
                          winners,
                        }).then(({ copied, openedGroup }) => {
                          toast.success(
                            openedGroup ? "Opened WhatsApp Group!" : "Opened WhatsApp Share!",
                            copied ? "Winner message copied — paste & send it in your WhatsApp group." : undefined
                          );
                        });
                      }}
                      leftIcon={<MessageSquare size={15} />}
                      className="!rounded-full !bg-gradient-to-r !from-emerald-600 !to-green-600 !text-white !font-bold !border-0 !shadow-[0_10px_22px_-6px_rgba(16,185,129,0.5)] hover:!shadow-[0_14px_26px_-6px_rgba(16,185,129,0.65)] hover:!-translate-y-0.5 !transition-all"
                    >
                      Announce on WhatsApp Group
                    </Button>
                  )}
                {winners.length > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      void triggerWhatsAppWinnerShare({
                        hackathonName: h.name,
                        hackathonSlug: h.slug,
                        whatsappUrl: undefined,
                        winners,
                        directCompose: true,
                      });
                    }}
                    leftIcon={<Share2 size={14} />}
                    className="!rounded-full !border-[#DCE9FF] !bg-white !text-emerald-700 !font-bold hover:!bg-emerald-50"
                  >
                    Share to WhatsApp
                  </Button>
                )}
                {(h.organizerId === firebaseUser?.uid || (h.coOrganizerIds ?? []).includes(firebaseUser?.uid ?? "")) && (
                  <Button
                    href={`/organizer/judging?hackathonId=${h.id}&tab=scores`}
                    leftIcon={<Trophy size={15} />}
                    className="!rounded-full !bg-gradient-to-r !from-amber-500 !to-orange-500 !text-white !font-bold !border-0 !shadow-[0_10px_22px_-6px_rgba(245,158,11,0.5)] hover:!shadow-[0_14px_26px_-6px_rgba(245,158,11,0.65)] hover:!-translate-y-0.5 !transition-all"
                  >
                    {winners.length > 0 ? "Manage Winners" : "Announce Winners"}
                  </Button>
                )}
              </div>
            </div>

            {winners.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {winners.map((w, idx) => {
                  const rank = w.rank ?? idx + 1;
                  const isFirst = rank === 1;
                  const isSecond = rank === 2;
                  const isThird = rank === 3;
                  const badgeStyle = isFirst
                    ? "from-amber-400 via-amber-500 to-yellow-500 text-white shadow-amber-500/35"
                    : isSecond
                      ? "from-slate-500 via-slate-600 to-slate-700 text-white shadow-slate-500/30"
                      : isThird
                        ? "from-orange-500 via-amber-600 to-orange-700 text-white shadow-orange-500/30"
                        : "from-[#1565D8] to-[#0284C7] text-white shadow-blue-500/30";
                  return (
                    <div
                      key={w.id}
                      className={`rounded-3xl border bg-white p-6 space-y-4 shadow-sm hover:-translate-y-1 hover:shadow-xl transition-all duration-300 ${
                        isFirst
                          ? "border-amber-300 ring-2 ring-amber-200/70"
                          : "border-[#DCE9FF]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-gradient-to-r shadow-md ${badgeStyle}`}
                        >
                          <Medal size={13} />
                          {rank === 1 ? "1st Place" : rank === 2 ? "2nd Place" : rank === 3 ? "3rd Place" : `Rank #${rank}`}
                        </span>
                        {typeof w.finalScore === "number" && (
                          <span className="px-2.5 py-1 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] text-[#1565D8] text-xs font-extrabold tabular-nums">
                            Score: {w.finalScore.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-600">{w.prizeName}</p>
                        <h3 className="font-display font-extrabold text-lg text-slate-900 leading-snug">{w.projectTitle}</h3>
                        <p className="text-xs font-semibold text-slate-500">{w.teamName || "Solo Builder"}</p>
                      </div>
                      <Button
                        size="sm"
                        href={`/projects/${w.projectId}`}
                        rightIcon={<ArrowRight size={14} />}
                        className="w-full !rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-bold !border-0 !shadow-sm hover:!shadow-md"
                      >
                        Inspect Winning Project
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="card p-6 sm:p-8 text-center space-y-4 border-[#DCE9FF]">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-50 to-[#EEF4FF] border border-amber-200 flex items-center justify-center text-amber-500">
                  <Crown size={26} />
                </div>
                <div className="space-y-1 max-w-lg mx-auto">
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    Winners will be announced by the organizer
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Once judging finishes, the hackathon organizer reviews evaluations and publishes official winners right here or on the WhatsApp channel.
                  </p>
                </div>
                <div className="inline-flex flex-wrap items-center justify-center gap-3 pt-2">
                  {h.judgingEndDate && (
                    <span className="px-3.5 py-2 rounded-2xl bg-[#F8FBFF] border border-[#DCE9FF] text-xs font-semibold text-slate-700">
                      Judging closes: <strong className="text-slate-900">{formatInZone(toDate(h.judgingEndDate), localTz)}</strong>
                    </span>
                  )}
                  {h.resultsAnnouncementDate && (
                    <span className="px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                      Announcement date: <strong>{formatInZone(toDate(h.resultsAnnouncementDate), localTz)}</strong>
                    </span>
                  )}
                  {h.whatsappUrl && (
                    <a
                      href={h.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
                    >
                      <MessageSquare size={13} /> Open WhatsApp Channel
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "schedule" && (
          <div className="max-w-4xl">
            <div className="card p-5 sm:p-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 flex items-center gap-2">
                    <Clock size={18} className="text-[#1565D8]" /> Key Milestones
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Event timezone: <strong>{zoneAbbr(eventTz)}</strong> · Your local timezone: <strong>{zoneAbbr(localTz)}</strong>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1 rounded-full bg-[#EEF4FF] border border-[#DCE9FF] text-[11px] font-bold text-[#1565D8]">
                  <Calendar size={12} /> Official Timeline
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {[
                  { label: "Registration Opens", phase: "Registration", val: h.registrationOpenDate },
                  { label: "Registration Deadline", phase: "Registration", val: h.registrationCloseDate },
                  { label: "Submissions Open", phase: "Submissions", val: h.submissionOpenDate },
                  { label: "Submission Deadline", phase: "Submissions", val: h.submissionCloseDate },
                  { label: "Judging Opens", phase: "Judging", val: h.judgingStartDate },
                  { label: "Judging Deadline", phase: "Judging", val: h.judgingEndDate },
                  { label: "Results Announced", phase: "Results", val: h.resultsAnnouncementDate },
                ]
                  .filter((item) => Boolean(item.val))
                  .map((item) => (
                    <div key={item.label} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs sm:text-sm">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                          {item.phase}
                        </span>
                        <span className="font-semibold text-slate-900">{item.label}</span>
                      </div>
                      <div className="sm:text-right">
                        <p className="font-semibold text-slate-900">
                          {formatInZone(toDate(item.val as never), localTz)} ({zoneAbbr(localTz)})
                        </p>
                        {localTz !== eventTz && (
                          <p className="text-[11px] text-slate-400">
                            {formatInZone(toDate(item.val as never), eventTz)} ({zoneAbbr(eventTz)})
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {tab === "judges" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5 space-y-3">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <Gavel size={18} className="text-[#1565D8]" /> Judging Rubric
              </h2>
              {(h.judgingCriteria ?? []).map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{c.name}</p>
                    {c.description && <p className="text-xs text-slate-500">{c.description}</p>}
                  </div>
                  <span className="badge-violet shrink-0">{c.weight}%</span>
                </div>
              ))}
            </div>
            <div className="card p-5 space-y-4">
              <h2 className="font-display font-bold text-lg text-slate-900">Judges</h2>
              {!(h.judgeInvites?.length) ? (
                <EmptyState title="Judges will be announced soon" />
              ) : (
                <JudgePanelGrid judges={h.judgeInvites} />
              )}
            </div>
          </div>
        )}

        {tab === "teams" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <Users size={18} className="text-[#1565D8]" /> Teams Looking for Members
              </h2>
              <Button size="sm" href="/dashboard/teams">
                Manage My Team
              </Button>
            </div>
            {!teams || teams.length === 0 ? (
              <EmptyState
                title={firebaseUser ? "No public teams formed yet" : "Sign in to view teams"}
                description={
                  firebaseUser
                    ? "Register for this hackathon and create the first team!"
                    : "Sign in to browse teams looking for members or create your own."
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {teams.map((t) => (
                  <div key={t.id} className="card p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display font-bold text-base text-slate-900">{t.name}</h3>
                      <span className="badge-blue">
                        {t.memberIds.length}/{t.maxSize}
                      </span>
                    </div>
                    {t.description && <p className="text-xs text-slate-600">{t.description}</p>}
                    <div className="flex flex-wrap gap-1">
                      {(t.skills ?? []).map((s) => (
                        <span key={s} className="px-2 py-0.5 rounded bg-slate-100 text-xs text-slate-700">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "gallery" && (
          <div className="space-y-4">
            {(h.organizerId === firebaseUser?.uid ||
              (h.coOrganizerIds ?? []).includes(firebaseUser?.uid ?? "")) && (
              <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F5F9FF] border-[#DCE9FF]">
                <div>
                  <p className="font-display font-bold text-sm text-slate-900">Organizer Submission Review</p>
                  <p className="text-xs text-slate-600">
                    All submitted projects are private to their creators. Review every team&apos;s submission in your Organizer Submissions console.
                  </p>
                </div>
                <Button href="/organizer/submissions" size="sm" className="shrink-0">
                  Open Submissions
                </Button>
              </div>
            )}
            {!submissions || submissions.length === 0 ? (
              <EmptyState
                title={firebaseUser ? "No project submitted by your team yet" : "Submitted projects are private"}
                description={
                  firebaseUser
                    ? "Only your own submitted projects appear here. Organizers can inspect all entries from Organizer Submissions."
                    : "Projects submitted to this hackathon are visible only to the submitters, organizers, and assigned judges."
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {submissions.map((s) => (
                  <Link key={s.id} href={`/projects/${s.projectId}`} className="card-hover p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={s.status} />
                      {s.finalScore != null && <span className="text-xs font-bold text-[#1565D8]">Score: {s.finalScore}</span>}
                    </div>
                    <h3 className="font-display font-bold text-base text-slate-900">{(s as unknown as { projectTitle?: string }).projectTitle || "Project"}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2">{(s as unknown as { projectTagline?: string }).projectTagline}</p>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1565D8] pt-1">
                      View complete project <ExternalLink size={11} />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "rules" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-6">
              <h2 className="font-display font-bold text-lg text-slate-900 mb-3">Rules &amp; Guidelines</h2>
              <Markdown content={h.rules} />
            </div>
            <div className="card p-6 space-y-4">
              <h2 className="font-display font-bold text-lg text-slate-900">FAQs</h2>
              {(h.faq ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">No FAQs added yet.</p>
              ) : (
                h.faq!.map((f) => (
                  <div key={f.id} className="pb-3 border-b last:border-0 border-slate-100">
                    <p className="font-semibold text-sm text-slate-900">{f.question}</p>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1">{f.answer}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

