"use client";

import Image from "next/image";
import Link from "next/link";
import { Trophy, Users, Sparkles, Rocket, ShieldCheck } from "lucide-react";
import { usePlatformStats } from "@/lib/data/hooks";
import { formatMoney } from "@/lib/domain/money";
import { AnimatedNumber, Skeleton } from "@/components/ui";
import { RobotMascot, type RobotMood, type RobotPrivacy } from "@/components/auth/RobotMascot";

export function AuthStatsPanel({
  mode,
  robotMood = "neutral",
  robotPrivacy = "open",
  robotIdle = false,
}: {
  mode: "login" | "signup";
  robotMood?: RobotMood;
  robotPrivacy?: RobotPrivacy;
  robotIdle?: boolean;
}) {
  const { data: stats, isLoading } = usePlatformStats();

  const metrics = [
    {
      label: "Students & builders",
      value: stats?.users ?? null,
      format: (n: number) => n.toLocaleString("en-IN"),
      icon: Users,
    },
    {
      label: "Live hackathons",
      value: stats?.liveHackathons ?? null,
      format: (n: number) => n.toLocaleString("en-IN"),
      icon: Trophy,
    },
    {
      label: "Total prizes listed",
      value: stats?.totalPrizePoolInPaise ?? null,
      format: (n: number) => (n > 0 ? formatMoney(n, "INR", { compact: true }) : "—"),
      icon: Sparkles,
    },
    {
      label: "Registrations",
      value: stats?.totalRegistrations ?? null,
      format: (n: number) => n.toLocaleString("en-IN"),
      icon: Rocket,
    },
  ];

  const headline =
    mode === "login"
      ? "Welcome back, builder."
      : "Discover hackathons - or host your own in minutes.";

  return (
    <div className="auth-panel-bg w-full h-full text-white p-4 sm:p-6 md:p-7 lg:p-8 flex flex-col justify-between relative overflow-hidden">
      {/* Faint 6% hexagon texture (inline SVG pattern, zero images) */}
      <svg aria-hidden="true" className="auth-hex-tex w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="hacksyra-hex" width="28" height="48" patternUnits="userSpaceOnUse" patternTransform="scale(0.95)">
            <path
              d="M14 0 L28 8 L28 24 L14 32 L0 24 L0 8 Z M14 32 L28 40 M14 32 L0 40"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hacksyra-hex)" />
      </svg>

      {/* Diagonal sweep inner glint layer */}
      <div aria-hidden="true" className="auth-panel-skew-edge" />

      {/* Mobile compact header (<768px, fixed 140px slot height) */}
      <div className="md:hidden relative z-10 h-full flex items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white p-1 shadow-sm shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={28} height={28} className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <span className="font-display font-bold text-base tracking-tight block leading-none">
                HACK<span className="text-[#BAE6FD]">SYRA</span>
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-widest text-blue-100/90 mt-0.5 block truncate">
                Innovation Hacks
              </span>
            </div>
          </Link>
          <p className="text-xs font-semibold text-white/95 mt-2 line-clamp-1">{headline}</p>
          <span className="auth-glass-pill inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white mt-1.5">
            <ShieldCheck size={11} /> Real-time Hackathon Platform
          </span>
        </div>

        <div className="mascot-stage shrink-0">
          <div aria-hidden="true" className="mascot-light-cone" />
          <RobotMascot mood={robotMood} privacy={robotPrivacy} idle={robotIdle} compact />
        </div>
      </div>

      {/* Desktop panel (>=768px) */}
      <div className="hidden md:flex md:flex-col md:justify-between md:h-full relative z-10">
        <div>
          <Link href="/" className="inline-flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-white p-1.5 shadow-md">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={36} height={36} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-display font-bold text-xl tracking-tight block leading-none">
                HACK<span className="text-[#BAE6FD]">SYRA</span>
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-blue-100/90 mt-1 block">
                Innovation Hacks
              </span>
            </div>
          </Link>

          <div className="mt-5 space-y-2.5">
            <span className="auth-glass-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-white">
              <ShieldCheck size={13} /> Real-time Hackathon Platform
            </span>
            <h2 className="font-display font-bold text-2xl leading-snug text-white">
              {headline}
            </h2>
            <p className="text-xs lg:text-sm text-blue-100/90 leading-relaxed">
              Compete in curated hackathons, form teams with builders worldwide, submit projects, and earn verified certificates.
            </p>
          </div>
        </div>

        {/* AI Robot Head Mascot between description text and Live platform pulse */}
        <div className="mascot-stage">
          <div aria-hidden="true" className="mascot-light-cone" />
          <RobotMascot mood={robotMood} privacy={robotPrivacy} idle={robotIdle} />
        </div>

        {/* Live platform stats (static glassmorphic cards) */}
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100/90 mb-2.5">Live platform pulse</p>
          <div className="grid grid-cols-2 gap-2.5">
            {metrics.map((m) => (
              <div key={m.label} className="auth-glass-stat rounded-2xl p-3">
                <div className="flex items-center justify-between text-blue-100 mb-1">
                  <span className="text-[11px] font-medium truncate">{m.label}</span>
                  <m.icon size={13} className="shrink-0 opacity-85" />
                </div>
                {isLoading ? (
                  <Skeleton className="h-6 w-16 bg-white/20" />
                ) : (
                  <p className="font-display font-bold text-lg text-white tabular-nums">
                    {m.value != null ? <AnimatedNumber value={m.value} formatter={m.format} /> : "—"}
                  </p>
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-blue-100/80 mt-4">
            Powered by <strong className="text-white">Innovation Hacks</strong> · Verified &amp; real-time
          </p>
        </div>
      </div>
    </div>
  );
}
