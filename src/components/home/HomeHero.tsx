"use client";

import Link from "next/link";
import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Plus, Compass, Globe2, Trophy, Users, Rocket, Award } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { usePlatformStats } from "@/lib/data/hooks";
import { formatMoney } from "@/lib/domain/money";
import { AnimatedNumber, Skeleton } from "@/components/ui";

export function HomeHero() {
  const { firebaseUser } = useAuth();
  const { data: stats, isLoading: statsLoading } = usePlatformStats();
  const reduced = useReducedMotion();

  const hostHref = firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create";

  const statItems = [
    {
      label: "Live Hackathons",
      val: stats?.liveHackathons ?? null,
      fmt: (n: number) => n.toLocaleString("en-IN"),
      icon: Trophy,
      href: "/hackathons",
      gradient: "from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9]",
    },
    {
      label: "Builders",
      val: stats?.users ?? null,
      fmt: (n: number) => n.toLocaleString("en-IN"),
      icon: Users,
      href: "/leaderboard",
      gradient: "from-[#2563EB] to-[#6366F1]",
    },
    {
      label: "Prizes Listed",
      val: stats?.totalPrizePoolInPaise ?? null,
      fmt: (n: number) => (n > 0 ? formatMoney(n, "INR", { compact: true }) : "—"),
      icon: Award,
      href: "/hackathons?sort=prize",
      gradient: "from-[#F59E0B] to-[#EA580C]",
    },
    {
      label: "Registrations",
      val: stats?.totalRegistrations ?? null,
      fmt: (n: number) => n.toLocaleString("en-IN"),
      icon: Rocket,
      href: "/hackathons",
      gradient: "from-[#0284C7] to-[#06B6D4]",
    },
  ];

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-[#EEF4FF] via-[#F7FAFF] to-white border-b border-slate-200/80 pt-10 sm:pt-14 pb-12 sm:pb-16">
      <div aria-hidden className="absolute -top-32 right-0 w-[520px] h-[520px] rounded-full bg-[#1565D8]/10 blur-3xl pointer-events-none" />
      <div aria-hidden className="absolute -bottom-32 -left-20 w-[420px] h-[420px] rounded-full bg-sky-400/10 blur-3xl pointer-events-none" />

      <div className="container-app relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Copy & Dual CTAs */}
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="space-y-3">
              <span className="section-tag">
                <Globe2 size={13} /> Innovation Hacks · Global Innovation Platform
              </span>

              <div>
                <Link
                  href={hostHref}
                  className="group inline-flex flex-wrap items-center gap-2 sm:gap-2.5 rounded-full bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9] p-1.5 pl-4 pr-2 text-xs sm:text-sm font-display font-extrabold uppercase tracking-wide text-white shadow-[0_14px_30px_-6px_rgba(26,92,255,0.56),inset_0_1px_0_rgba(255,255,255,0.3)] hover:shadow-[0_18px_38px_-6px_rgba(26,92,255,0.72)] hover:-translate-y-0.5 active:scale-[0.98] transition-all ring-1 ring-inset ring-white/25"
                >
                  <Rocket size={14} className="shrink-0" />
                  <span>ORGANIZE YOUR HACKATHON AT</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1 text-[#0B3FD9] font-black shadow-xs">
                    0 COST
                    <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </div>
            </div>

            <h1 className="font-display font-bold text-3xl xs:text-4xl sm:text-5xl 3xl:text-6xl text-slate-900 tracking-tight leading-[1.08] text-balance">
              Discover <span className="gradient-text">global hackathons</span> — and anyone can host one.
            </h1>

            <p className="text-slate-600 text-base sm:text-lg 3xl:text-xl leading-relaxed max-w-2xl">
              Join the global 1st hackathon and innovation platform. Enter live coding sprints across India and the world, team up, ship projects, and launch your hackathon in minutes.
            </p>

            {/* Primary Dual CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 pt-1">
              <Link
                href="/hackathons"
                className="group btn-primary btn-lg !rounded-full !px-8 !shadow-[0_14px_30px_-6px_rgba(26,92,255,0.6),inset_0_1px_0_rgba(255,255,255,0.36)]"
              >
                <Compass size={18} className="transition-transform duration-300 group-hover:rotate-45" />
                <span>Explore Hackathons</span>
                <ArrowRight size={17} className="transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
              <Link
                href={hostHref}
                className="group btn-outline btn-lg !rounded-full !px-7 bg-white/95 !border-2 !border-[#1A5CFF]/80 hover:!border-[#0B3FD9] !shadow-[0_10px_24px_-8px_rgba(21,101,216,0.28)]"
              >
                <span className="w-6 h-6 rounded-full bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center group-hover:bg-[#1565D8] group-hover:text-white transition-colors">
                  <Plus size={14} />
                </span>
                <span>Host a Hackathon</span>
              </Link>
            </div>

            {/* Real-time Platform Metric Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
              {statItems.map((s) => (
                <Link
                  key={s.label}
                  href={s.href}
                  className="group relative rounded-2xl bg-gradient-to-b from-white via-white to-[#F4F8FF] border-2 border-[#DCE9FF] hover:border-[#1A5CFF] p-3.5 shadow-[0_10px_24px_-10px_rgba(26,92,255,0.22)] hover:shadow-[0_16px_32px_-8px_rgba(26,92,255,0.38)] hover:-translate-y-1 active:scale-[0.98] transition-all duration-200 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#4A5675] group-hover:text-[#0A1A3A] truncate transition-colors">
                      {s.label}
                    </span>
                    <span
                      className={`w-7 h-7 rounded-xl bg-gradient-to-br ${s.gradient} text-white flex items-center justify-center shadow-xs shrink-0 group-hover:scale-110 transition-transform`}
                    >
                      <s.icon size={13} />
                    </span>
                  </div>
                  <div className="font-display font-extrabold text-xl sm:text-2xl text-[#0A1A3A] mt-2 tabular-nums flex items-baseline justify-between gap-1">
                    {statsLoading ? (
                      <Skeleton className="h-7 w-16" />
                    ) : s.val != null ? (
                      <AnimatedNumber value={s.val} formatter={s.fmt} />
                    ) : (
                      "—"
                    )}
                    <ArrowRight
                      size={13}
                      className="text-[#1A5CFF] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all shrink-0"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </motion.div>

          {/* Right Hero Showcase Frame */}
          <motion.div
            initial={reduced ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reduced ? 0.01 : 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-5 relative group"
          >
            {/* Soft blue-cyan ambient glow */}
            <div
              aria-hidden
              className="absolute -inset-2.5 rounded-[34px] bg-gradient-to-tr from-[#0B3FD9]/30 via-[#0EA5E9]/25 to-[#6366F1]/25 blur-xl opacity-80 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
            />
            {/* Layered electric-blue gradient border & crisp white hairline mat */}
            <div className="relative p-[3px] rounded-[28px] bg-gradient-to-br from-[#60A5FA] via-[#1A5CFF] to-[#0284C7] shadow-[0_24px_60px_-14px_rgba(26,92,255,0.48),0_10px_28px_-8px_rgba(10,26,58,0.28)] transition-transform duration-300 group-hover:scale-[1.012]">
              <div className="p-[3px] rounded-[25px] bg-white/95">
                <div className="relative rounded-[22px] overflow-hidden bg-slate-900 ring-1 ring-[#1565D8]/20 aspect-[16/10] sm:aspect-[16/9]">
                  <Image
                    src="/images/hacksyra_welcome_2026.png"
                    alt="WELCOME HACKERS — HACKSYRA 2026 Global Hackathon Platform"
                    fill
                    priority
                    unoptimized
                    sizes="(max-width: 1024px) 100vw, 45vw"
                    className="object-cover object-top"
                  />
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

