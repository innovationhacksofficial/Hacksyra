"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { usePlatformStats } from "@/lib/data/hooks";
import { formatMoney } from "@/lib/domain/money";
import { Skeleton } from "@/components/ui";
import { RobotMascot, type RobotMood, type RobotPrivacy } from "@/components/auth/RobotMascot";

export function AuthStatsPanel({
  side,
  itemClass,
  enterDelayBase,
  robotMood = "neutral",
  robotPrivacy = "open",
  onItemEnd,
}: {
  side: "login" | "signup";
  itemClass: string;
  enterDelayBase: string;
  robotMood?: RobotMood;
  robotPrivacy?: RobotPrivacy;
  onItemEnd?: (el: HTMLElement) => void;
}) {
  const { data: stats, isLoading } = usePlatformStats();

  const metrics = [
    {
      label: "Builders",
      value: stats?.users != null ? stats.users.toLocaleString("en-IN") : "—",
    },
    {
      label: "Live",
      value: stats?.liveHackathons != null ? stats.liveHackathons.toLocaleString("en-IN") : "—",
    },
    {
      label: "Prizes",
      value:
        stats?.totalPrizePoolInPaise && stats.totalPrizePoolInPaise > 0
          ? formatMoney(stats.totalPrizePoolInPaise, "INR", { compact: true })
          : "—",
    },
    {
      label: "Regs",
      value: stats?.totalRegistrations != null ? stats.totalRegistrations.toLocaleString("en-IN") : "—",
    },
  ];

  const isLogin = side === "login";
  const alignRight = isLogin;

  const itemStyle = (idx: number): CSSProperties =>
    ({
      "--i": idx,
      "--step": "0.1s",
      "--enter-delay-base": enterDelayBase,
    }) as CSSProperties;

  return (
    <div className="w-full h-full flex flex-col justify-between gap-2">
      {/* Desktop Panel Content (fits safely inside --su-top:68%..--su-bot:36% and --li-top:32%..--li-bot:64%) */}
      <div className={`hidden md:flex md:flex-col md:justify-center md:gap-4 my-auto ${alignRight ? "items-end text-right" : "items-start text-left"}`}>
        {/* Item 0: Brand + Badge */}
        <div
          className={`auth-item ${itemClass} space-y-2`}
          style={itemStyle(0)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <Link href="/" className={`inline-flex items-center gap-2.5 ${alignRight ? "flex-row-reverse" : ""}`}>
            <div className="w-9 h-9 rounded-lg bg-white p-1 shadow-md shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={32} height={32} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight block leading-none text-white">
                HACK<span className="text-[#BAE6FD]">SYRA</span>
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-widest text-blue-100/90 mt-1 block">
                INNOVATION HACKS
              </span>
            </div>
          </Link>
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[11px] font-semibold text-white">
              <ShieldCheck size={12} /> Real-time Hackathon Platform
            </span>
          </div>
        </div>

        {/* Item 1: Uppercase 700 Title + Description */}
        <div
          className={`auth-item ${itemClass} max-w-[300px]`}
          style={itemStyle(1)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <h2 className="font-bold text-2xl lg:text-[26px] uppercase tracking-tight leading-tight text-white">
            {isLogin ? "WELCOME BACK!" : "JOIN HACKSYRA!"}
          </h2>
          <p className="text-xs text-blue-100/90 leading-relaxed mt-1.5">
            {isLogin
              ? "Sign in to manage hackathons, teams, submissions, and judging."
              : "Discover curated hackathons — or host your own event in minutes."}
          </p>
        </div>

        {/* Item 2: Small Inline SVG AI Robot Mascot (110px) */}
        <div
          className={`auth-item ${itemClass} py-1`}
          style={itemStyle(2)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <RobotMascot mood={robotMood} privacy={robotPrivacy} />
        </div>

        {/* Item 3: Compact 1-row Live platform pulse cards (fits inside colored polygon!) */}
        <div
          className={`auth-item ${itemClass} w-full max-w-[330px]`}
          style={itemStyle(3)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-100/85 mb-1.5">
            Live platform pulse
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-lg bg-white/15 border border-white/25 px-2 py-1.5 text-center"
              >
                <p className="text-[9.5px] font-medium text-blue-100 truncate">{m.label}</p>
                {isLoading ? (
                  <Skeleton className="h-4 w-8 mx-auto mt-0.5 bg-white/25" />
                ) : (
                  <p className="font-bold text-xs text-white tabular-nums mt-0.5">{m.value}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Compact Header (<768px, 140px tall) */}
      <div className="md:hidden flex items-center justify-between gap-3 h-full">
        <div className="min-w-0">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-white p-1 shadow-sm shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={24} height={24} className="w-full h-full object-contain" />
            </div>
            <span className="font-bold text-sm text-white leading-none">
              HACK<span className="text-[#BAE6FD]">SYRA</span>
            </span>
          </Link>
          <h2 className="font-bold text-base uppercase text-white tracking-tight mt-1.5">
            {isLogin ? "WELCOME BACK!" : "JOIN HACKSYRA!"}
          </h2>
        </div>
        <RobotMascot mood={robotMood} privacy={robotPrivacy} compact />
      </div>
    </div>
  );
}
