"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { ShieldCheck, Users, Trophy, Sparkles, Rocket } from "lucide-react";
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
      label: "Students",
      value: stats?.users != null ? stats.users.toLocaleString("en-IN") : "—",
      icon: Users,
    },
    {
      label: "Live Events",
      value: stats?.liveHackathons != null ? stats.liveHackathons.toLocaleString("en-IN") : "—",
      icon: Trophy,
    },
    {
      label: "Total Prizes",
      value:
        stats?.totalPrizePoolInPaise && stats.totalPrizePoolInPaise > 0
          ? formatMoney(stats.totalPrizePoolInPaise, "INR", { compact: true })
          : "—",
      icon: Sparkles,
    },
    {
      label: "Registrations",
      value: stats?.totalRegistrations != null ? stats.totalRegistrations.toLocaleString("en-IN") : "—",
      icon: Rocket,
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
      {/* Desktop Panel Content (balanced full-screen scale, inside colored diagonal) */}
      <div className={`hidden md:flex md:flex-col md:justify-center md:gap-5 my-auto ${alignRight ? "items-end text-right" : "items-start text-left"}`}>
        {/* Item 0: Brand + Badge */}
        <div
          className={`auth-item ${itemClass} space-y-3`}
          style={itemStyle(0)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <Link href="/" className={`inline-flex items-center gap-3 ${alignRight ? "flex-row-reverse" : ""}`}>
            <div className="w-12 h-12 rounded-2xl bg-white p-1.5 shadow-lg shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={42} height={42} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-bold text-2xl tracking-tight block leading-none text-white">
                HACK<span className="text-[#BAE6FD]">SYRA</span>
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-100/90 mt-1.5 block">
                INNOVATION HACKS
              </span>
            </div>
          </Link>
          <div>
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 border border-white/30 text-xs font-semibold text-white shadow-xs">
              <ShieldCheck size={14} /> Real-time Hackathon Platform
            </span>
          </div>
        </div>

        {/* Item 1: Uppercase 700 Title + Description */}
        <div
          className={`auth-item ${itemClass} max-w-[380px]`}
          style={itemStyle(1)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <h2 className="font-bold text-3xl lg:text-[36px] uppercase tracking-tight leading-[1.15] text-white">
            {isLogin ? "WELCOME BACK!" : "JOIN HACKSYRA!"}
          </h2>
          <p className="text-sm lg:text-[15px] text-blue-100/95 leading-relaxed mt-2">
            {isLogin
              ? "Sign in to manage hackathons, teams, submissions, and live judging."
              : "Discover curated hackathons — or host your own event in minutes."}
          </p>
        </div>

        {/* Item 2: Inline SVG AI Robot Mascot */}
        <div
          className={`auth-item ${itemClass} py-1`}
          style={itemStyle(2)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <RobotMascot mood={robotMood} privacy={robotPrivacy} />
        </div>

        {/* Item 3: Crisp 2x2 Live platform pulse stat cards */}
        <div
          className={`auth-item ${itemClass} w-full max-w-[380px]`}
          style={itemStyle(3)}
          onAnimationEnd={(e) => onItemEnd?.(e.currentTarget)}
          onTransitionEnd={(e) => onItemEnd?.(e.currentTarget)}
        >
          <p className="text-[11px] font-bold uppercase tracking-widest text-blue-100/85 mb-2">
            Live platform pulse
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-xl bg-white/15 border border-white/30 px-3.5 py-2.5 text-left"
              >
                <div className="flex items-center justify-between gap-2 text-blue-100">
                  <span className="text-[11px] font-medium truncate">{m.label}</span>
                  <m.icon size={14} className="shrink-0 opacity-90" />
                </div>
                {isLoading ? (
                  <Skeleton className="h-6 w-14 mt-1 bg-white/25" />
                ) : (
                  <p className="font-bold text-lg lg:text-xl text-white tabular-nums mt-0.5 leading-tight">{m.value}</p>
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
            <div className="w-8 h-8 rounded-xl bg-white p-1 shadow-sm shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={28} height={28} className="w-full h-full object-contain" />
            </div>
            <span className="font-bold text-base text-white leading-none">
              HACK<span className="text-[#BAE6FD]">SYRA</span>
            </span>
          </Link>
          <h2 className="font-bold text-lg uppercase text-white tracking-tight mt-1.5">
            {isLogin ? "WELCOME BACK!" : "JOIN HACKSYRA!"}
          </h2>
        </div>
        <RobotMascot mood={robotMood} privacy={robotPrivacy} compact />
      </div>
    </div>
  );
}
