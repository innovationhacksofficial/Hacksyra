"use client";

import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Plus,
  Compass,
  Globe,
  Code2,
  Users,
  Rocket,
  Trophy,
  Laptop,
  Layers,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { usePlatformStats } from "@/lib/data/hooks";
import { formatMoney } from "@/lib/domain/money";
import { AnimatedNumber, Skeleton } from "@/components/ui";

const FEATURES = [
  { label: "Build", icon: Code2, color: "text-[#0047FF]", bgHover: "group-hover:bg-[#E3EEFF]" },
  { label: "Collaborate", icon: Users, color: "text-[#0066FF]", bgHover: "group-hover:bg-[#E3EEFF]" },
  { label: "Compete", icon: Rocket, color: "text-[#7C3AED]", bgHover: "group-hover:bg-[#F3E8FF]" },
  { label: "Win", icon: Trophy, color: "text-[#F59E0B]", bgHover: "group-hover:bg-[#FEF3C7]" },
  { label: "Go Global", icon: Globe, color: "text-[#0077B6]", bgHover: "group-hover:bg-[#E0F2FE]" },
];

export function HomeHero() {
  const { firebaseUser } = useAuth();
  const { data: stats, isLoading: statsLoading } = usePlatformStats();

  const hostHref = firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create";

  const statItems = [
    {
      label: "Live Hackathons",
      val: stats?.liveHackathons ?? null,
      fmt: (n: number) => n.toLocaleString("en-IN"),
      icon: Laptop,
      href: "/hackathons",
      iconWrap: "bg-gradient-to-br from-[#EBF2FF] to-[#DBEAFE] text-[#0047FF]",
      bottomGlow: "radial-gradient(ellipse 85% 60% at 50% 108%, rgba(0, 102, 255, 0.16), transparent 72%)",
      borderHover: "hover:border-[#93C5FD]",
    },
    {
      label: "Builders",
      val: stats?.users ?? null,
      fmt: (n: number) => n.toLocaleString("en-IN"),
      icon: Users,
      href: "/leaderboard",
      iconWrap: "bg-gradient-to-br from-[#F3ECFF] to-[#E9D8FD] text-[#7C3AED]",
      bottomGlow: "radial-gradient(ellipse 85% 60% at 50% 108%, rgba(124, 58, 237, 0.15), transparent 72%)",
      borderHover: "hover:border-[#C4B5FD]",
    },
    {
      label: "Prizes Listed",
      val: stats?.totalPrizePoolInPaise ?? null,
      fmt: (n: number) => (n > 0 ? formatMoney(n, "INR", { compact: true }) : "—"),
      icon: Trophy,
      href: "/hackathons?sort=prize",
      iconWrap: "bg-gradient-to-br from-[#FFF6E5] to-[#FFE7BA] text-[#D97706]",
      bottomGlow: "radial-gradient(ellipse 85% 60% at 50% 108%, rgba(245, 158, 11, 0.18), transparent 72%)",
      borderHover: "hover:border-[#FCD34D]",
    },
    {
      label: "Registrations",
      val: stats?.totalRegistrations ?? null,
      fmt: (n: number) => n.toLocaleString("en-IN"),
      icon: Layers,
      href: "/hackathons",
      iconWrap: "bg-gradient-to-br from-[#E3FBF7] to-[#CCFBF1] text-[#0D9488]",
      bottomGlow: "radial-gradient(ellipse 85% 60% at 50% 108%, rgba(0, 207, 255, 0.17), transparent 72%)",
      borderHover: "hover:border-[#5EEAD4]",
    },
  ];

  return (
    <section
      className="relative font-jakarta overflow-hidden lg:h-[calc(100dvh-64px)] lg:min-h-[590px] lg:max-h-[820px] flex flex-col justify-between"
      style={{
        background:
          "radial-gradient(640px circle at 76% 42%, rgba(0, 207, 255, 0.15), rgba(0, 102, 255, 0.05) 46%, transparent 72%), linear-gradient(180deg, #FFFFFF 0%, #F7FAFF 60%, #EEF5FF 90%, #FFFFFF 100%)",
      }}
    >
      {/* Desktop right-side seamless developer team showcase + curved cyan/blue ribbon arcs */}
      <div
        aria-hidden="true"
        className="hidden lg:block pointer-events-none select-none absolute top-0 bottom-[64px] right-0 w-[62%] xl:w-[60%] 2xl:w-[58%] z-[1] hero-visual-enter"
      >
        <div
          className="relative w-full h-full"
          style={{
            WebkitMaskImage:
              "radial-gradient(ellipse 96% 96% at 68% 46%, #000 62%, rgba(0,0,0,0.88) 76%, transparent 100%)",
            maskImage:
              "radial-gradient(ellipse 96% 96% at 68% 46%, #000 62%, rgba(0,0,0,0.88) 76%, transparent 100%)",
          }}
        >
          <Image
            src="/images/hacksyra-hero-team.webp"
            alt="Young developers collaborating around a HACKSYRA laptop — Global Level's First Hackathon Platform"
            fill
            priority
            quality={95}
            sizes="(max-width: 1024px) 100vw, 60vw"
            className="object-cover object-[right_center]"
          />
          {/* Smooth left feather so copy stays crystal legible on all laptop widths */}
          <div
            className="absolute inset-y-0 left-0 w-[38%]"
            style={{
              background:
                "linear-gradient(90deg, #FFFFFF 0%, rgba(250,252,255,0.92) 22%, rgba(248,251,255,0.45) 54%, rgba(248,251,255,0) 100%)",
            }}
          />
          {/* Soft bottom feather merging cleanly into wave horizon */}
          <div
            className="absolute inset-x-0 bottom-0 h-[20%]"
            style={{
              background:
                "linear-gradient(0deg, #EEF5FF 0%, rgba(238,245,255,0.5) 48%, rgba(238,245,255,0) 100%)",
            }}
          />
        </div>

        {/* Sweeping blue & cyan luminous curved light trails */}
        <svg
          viewBox="0 0 920 620"
          fill="none"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full hero-ribbon-float"
        >
          <defs>
            <linearGradient id="hxRibbonMain" x1="22%" y1="0%" x2="94%" y2="86%">
              <stop offset="0%" stopColor="#00CFFF" stopOpacity="0" />
              <stop offset="22%" stopColor="#00CFFF" stopOpacity="0.88" />
              <stop offset="56%" stopColor="#0066FF" stopOpacity="0.92" />
              <stop offset="86%" stopColor="#00CFFF" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#0047FF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="hxRibbonGlow" x1="16%" y1="10%" x2="96%" y2="92%">
              <stop offset="0%" stopColor="#00CFFF" stopOpacity="0" />
              <stop offset="30%" stopColor="#00CFFF" stopOpacity="0.45" />
              <stop offset="68%" stopColor="#0066FF" stopOpacity="0.40" />
              <stop offset="100%" stopColor="#00CFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="hxRibbonSoft" x1="28%" y1="100%" x2="100%" y2="68%">
              <stop offset="0%" stopColor="#0047FF" stopOpacity="0.52" />
              <stop offset="48%" stopColor="#00CFFF" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#E3EEFF" stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <path
            d="M 430 -12 C 210 120, 148 318, 224 446 C 302 574, 578 548, 935 596"
            stroke="url(#hxRibbonGlow)"
            strokeWidth="26"
            strokeLinecap="round"
          />
          <path
            d="M 430 -12 C 214 124, 154 318, 230 444 C 308 570, 580 544, 935 590"
            stroke="url(#hxRibbonMain)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M 204 412 C 262 550, 518 574, 935 538"
            stroke="url(#hxRibbonSoft)"
            strokeWidth="10"
            strokeLinecap="round"
            opacity="0.52"
          />
          <path
            d="M 424 -8 C 218 128, 162 316, 238 440 C 312 562, 576 538, 932 582"
            stroke="#FFFFFF"
            strokeOpacity="0.8"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Bottom-corner flowing ocean-blue & cyan waves tucked neatly under the glass cards */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 210"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-[140px] sm:h-[168px] lg:h-[180px] z-[2]"
      >
        <defs>
          <linearGradient id="hxWaveLeftDeep" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0047FF" />
            <stop offset="65%" stopColor="#0066FF" />
            <stop offset="100%" stopColor="#00CFFF" />
          </linearGradient>
          <linearGradient id="hxWaveLeftCyan" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00CFFF" stopOpacity="0.82" />
            <stop offset="55%" stopColor="#0088FF" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#E3EEFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hxWaveRightDeep" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0047FF" />
            <stop offset="55%" stopColor="#0077B6" />
            <stop offset="100%" stopColor="#00CFFF" />
          </linearGradient>
          <linearGradient id="hxWaveRightSoft" x1="100%" y1="20%" x2="25%" y2="100%">
            <stop offset="0%" stopColor="#00CFFF" stopOpacity="0.64" />
            <stop offset="55%" stopColor="#60B8FF" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d="M -20 26 C 64 84, 114 148, 226 215 L -20 215 Z" fill="url(#hxWaveLeftDeep)" />
        <path d="M -20 100 C 102 104, 188 158, 340 215 L -20 215 Z" fill="url(#hxWaveLeftCyan)" />
        <path d="M 1460 56 C 1280 102, 1152 152, 955 215 L 1460 215 Z" fill="url(#hxWaveRightSoft)" />
        <path d="M 1460 106 C 1326 140, 1222 174, 1104 215 L 1460 215 Z" fill="url(#hxWaveRightDeep)" />
        <path d="M 0 206 Q 360 198, 720 208 T 1440 202 L 1440 212 L 0 212 Z" fill="#FFFFFF" />
      </svg>

      {/* Mobile / Tablet FIRST — Hero developer team photo sits right at the top below header */}
      <div className="lg:hidden relative z-10 w-full px-0 sm:px-6 sm:pt-4 hero-visual-enter">
        <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full overflow-hidden rounded-none sm:rounded-[26px]">
          <Image
            src="/images/hacksyra-hero-team.webp"
            alt="Young developers collaborating around a HACKSYRA laptop — Global Level's First Hackathon Platform"
            fill
            priority
            quality={95}
            sizes="(max-width: 640px) 100vw, 960px"
            className="object-cover object-[72%_20%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.22) 0%, transparent 14%, transparent 70%, rgba(247,250,255,0.96) 100%)",
            }}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 600 120"
            fill="none"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-0 w-full h-[54px] sm:h-[72px] pointer-events-none"
          >
            <defs>
              <linearGradient id="hxMobileRibbonTop" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00CFFF" stopOpacity="0" />
                <stop offset="40%" stopColor="#0066FF" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#00CFFF" stopOpacity="0.92" />
              </linearGradient>
            </defs>
            <path
              d="M -10 56 C 145 108, 395 102, 615 58"
              stroke="url(#hxMobileRibbonTop)"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Main Two-Column Content — compact vertical rhythm fits 1 full screen */}
      <div className="relative z-10 flex-1 flex items-center w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 pt-3 sm:pt-5 lg:pt-4 pb-3 lg:pb-2">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-4 items-center">
          {/* LEFT COLUMN — wider span so headline locks cleanly onto 2 crisp lines */}
          <div className="lg:col-span-7 space-y-3.5 sm:space-y-4 xl:space-y-[18px]">
            {/* Bold zero-cost promo highlight (top badge removed for cleaner hierarchy) */}
            <div className="flex flex-col items-start hero-rise hero-rise-1">
              <Link
                href={hostHref}
                prefetch={firebaseUser ? undefined : false}
                className="group relative overflow-hidden inline-flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-4 sm:px-5 py-2 sm:py-2.5 rounded-2xl sm:rounded-full text-white shadow-[0_12px_28px_-8px_rgba(0,71,255,0.58),inset_0_1px_0_rgba(255,255,255,0.38)] hover:shadow-[0_16px_34px_-8px_rgba(0,71,255,0.72)] hover:-translate-y-0.5 active:scale-[0.985] transition-[transform,box-shadow] duration-200 ring-1 ring-inset ring-white/25 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-700 hover:before:translate-x-[420%]"
                style={{
                  background: "linear-gradient(90deg, #0047FF 0%, #0066FF 55%, #00AEEF 100%)",
                }}
              >
                <span className="relative z-10 text-[12.5px] xs:text-[13px] sm:text-[15px] xl:text-[16px] font-jakarta font-extrabold tracking-[-0.015em] leading-tight">
                  Organize Your Paid &amp; Free Hackathons at Zero Cost.
                </span>
                <span className="relative z-10 inline-flex items-center gap-1 text-[11px] sm:text-[12.5px] font-jakarta font-extrabold text-[#0047FF] bg-white px-2.5 sm:px-3 py-0.5 rounded-full shadow-xs whitespace-nowrap">
                  No Hidden Charges.
                  <ArrowRight size={13} strokeWidth={2.6} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </Link>
            </div>

            {/* Main Hero Heading — Locked to exact 2 lines on desktop! */}
            <h1 className="hero-rise hero-rise-2 font-jakarta font-extrabold text-[#050B2C] text-[27px] xs:text-[31px] sm:text-[42px] md:text-[46px] lg:text-[38px] xl:text-[46px] 2xl:text-[52px] 3xl:text-[58px] tracking-[-0.032em] leading-[1.12]">
              <span className="lg:whitespace-nowrap block">
                Discover{" "}
                <span
                  className="bg-clip-text text-transparent"
                  style={{
                    backgroundImage: "linear-gradient(90deg, #0047FF 0%, #0066FF 52%, #00A8FF 100%)",
                  }}
                >
                  Global Hackathons
                </span>
              </span>
              <span className="lg:whitespace-nowrap block">
                — And Anyone Can{" "}
                <span className="relative inline-block whitespace-nowrap">
                  Host One.
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 280 16"
                    fill="none"
                    className="absolute left-0 -bottom-1 w-full h-[9px] sm:h-[11px] pointer-events-none"
                  >
                    <defs>
                      <linearGradient id="hxUnderlineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#0047FF" />
                        <stop offset="55%" stopColor="#00CFFF" />
                        <stop offset="100%" stopColor="#00CFFF" stopOpacity="0.45" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M 4 12 C 76 4, 178 2, 276 6"
                      stroke="url(#hxUnderlineGrad)"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </span>
            </h1>

            {/* Supporting Description */}
            <p className="hero-rise hero-rise-3 text-[#475569] text-[14.5px] sm:text-[16px] xl:text-[17px] leading-[1.6] font-normal max-w-[540px]">
              Join the{" "}
              <strong className="font-bold text-[#050B2C]">
                global level&apos;s first hackathon platform
              </strong>{" "}
              built for builders, colleges, and organizers. Enter live coding sprints across India and the world, team up, ship projects, and launch your hackathon in minutes.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="hero-rise hero-rise-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-0.5">
              <Link
                href="/hackathons"
                className="group relative overflow-hidden inline-flex items-center justify-center gap-2.5 h-[48px] xl:h-[52px] px-7 rounded-full font-jakarta font-bold text-[14.5px] xl:text-[15px] text-white transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 active:scale-[0.98] shadow-[0_12px_28px_-8px_rgba(0,102,255,0.6),inset_0_1px_0_rgba(255,255,255,0.35)] hover:shadow-[0_16px_34px_-8px_rgba(0,102,255,0.74)] before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
                style={{
                  background: "linear-gradient(90deg, #0047FF 0%, #0066FF 52%, #00CFFF 100%)",
                }}
              >
                <Compass size={18} className="shrink-0 transition-transform duration-300 group-hover:rotate-45" />
                <span>Explore Hackathons</span>
                <ArrowRight size={16} className="shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>

              <Link
                href={hostHref}
                prefetch={firebaseUser ? undefined : false}
                className="group inline-flex items-center justify-center gap-2 h-[48px] xl:h-[52px] px-6 sm:px-7 rounded-full font-jakarta font-bold text-[14.5px] xl:text-[15px] text-[#050B2C] bg-white/95 border-[1.5px] border-[#0066FF]/65 hover:border-[#0047FF] hover:text-[#0047FF] hover:bg-[#F5F8FF] shadow-[0_5px_16px_-8px_rgba(5,11,44,0.12)] hover:-translate-y-0.5 active:scale-[0.98] transition-[transform,border-color,color,background-color,box-shadow] duration-200"
              >
                <Plus size={16} strokeWidth={2.4} className="text-[#0047FF] shrink-0 transition-transform duration-200 group-hover:rotate-90" />
                <span>Host a Hackathon</span>
              </Link>
            </div>

            {/* 5-Icon Feature Row — 5 clean equal columns on mobile, airy flex row on desktop */}
            <div className="hero-rise hero-rise-5 grid grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:items-center sm:justify-start sm:gap-x-7 xl:gap-x-8 gap-y-2 pt-1 max-w-[500px]">
              {FEATURES.map((f) => (
                <div key={f.label} className="group flex flex-col items-center gap-1 cursor-default select-none">
                  <div
                    className={`w-9 h-9 xl:w-10 xl:h-10 rounded-xl flex items-center justify-center transition-[transform,background-color] duration-200 group-hover:-translate-y-0.5 group-hover:scale-105 ${f.bgHover}`}
                  >
                    <f.icon className={`w-[19px] h-[19px] sm:w-[21px] sm:h-[21px] ${f.color}`} strokeWidth={2.1} />
                  </div>
                  <span className="text-[10px] xs:text-[11px] sm:text-[12px] font-bold text-[#050B2C] tracking-[-0.01em] whitespace-nowrap">
                    {f.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="hidden lg:block lg:col-span-5" aria-hidden="true" />
        </div>
      </div>

      {/* BOTTOM ROW — 4 Crisp Glassmorphism Live Statistics Cards docked cleanly in viewport */}
      <div className="hero-rise hero-rise-6 relative z-20 w-full max-w-[1160px] mx-auto px-4 sm:px-8 pb-5 sm:pb-6 lg:pb-7 pt-2">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 xl:gap-5">
          {statItems.map((s) => (
            <Link
              key={s.label}
              href={s.href}
              className={`group relative overflow-hidden flex items-center gap-2.5 sm:gap-4 rounded-[18px] sm:rounded-[24px] bg-white/[0.95] backdrop-blur-xl border border-white ${s.borderHover} px-3 py-3 sm:px-5 sm:py-4 shadow-[0_16px_38px_-16px_rgba(0,71,255,0.22),0_4px_12px_-4px_rgba(5,11,44,0.06),inset_0_1px_0_rgba(255,255,255,1)] hover:-translate-y-1 hover:shadow-[0_22px_46px_-16px_rgba(0,71,255,0.32)] active:scale-[0.985] transition-[transform,border-color,box-shadow] duration-200`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ background: s.bottomGlow }}
              />

              <div
                className={`relative z-10 w-9 h-9 sm:w-[50px] sm:h-[50px] rounded-[12px] sm:rounded-[16px] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${s.iconWrap}`}
              >
                <s.icon className="w-[18px] h-[18px] sm:w-[23px] sm:h-[23px]" strokeWidth={2.1} />
              </div>

              <div className="relative z-10 min-w-0 flex-1">
                <p className="text-[10.5px] sm:text-[12.5px] font-bold text-[#050B2C]/80 group-hover:text-[#0047FF] truncate transition-colors">
                  {s.label}
                </p>
                <div className="font-stats font-bold text-[20px] sm:text-[29px] xl:text-[31px] text-[#050B2C] leading-[1.08] tracking-[-0.02em] mt-0.5 tabular-nums">
                  {statsLoading ? (
                    <Skeleton className="h-7 sm:h-8 w-14 rounded-lg" />
                  ) : s.val != null ? (
                    <AnimatedNumber value={s.val} formatter={s.fmt} />
                  ) : (
                    "—"
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
