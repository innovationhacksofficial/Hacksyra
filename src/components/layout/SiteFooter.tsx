"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowRight, Rocket } from "lucide-react";

const COLS = [
  {
    title: "Discover",
    links: [
      { label: "Browse Hackathons", href: "/hackathons" },
      { label: "Leaderboard", href: "/leaderboard" },
    ],
  },
  {
    title: "Organizers",
    links: [
      { label: "Host a Hackathon", href: "/host" },
      { label: "Create Event Wizard", href: "/organizer/create" },
      { label: "Pricing & Payouts", href: "/pricing" },
      { label: "Organizer Console", href: "/organizer" },
    ],
  },
  {
    title: "Workspace",
    links: [
      { label: "Participant Hub", href: "/dashboard" },
      { label: "My Teams", href: "/dashboard/teams" },
      { label: "Certificates", href: "/dashboard/certificates" },
      { label: "Judge Portal", href: "/judge" },
    ],
  },
  {
    title: "Support",
    links: [
      { label: "About Innovation Hacks", href: "/about" },
      { label: "Resources & Guides", href: "/resources" },
      { label: "Help Center & FAQ", href: "/help" },
      { label: "Contact Us", href: "/contact" },
    ],
  },
];

export function SiteFooter() {
  const [year, setYear] = useState<number>(() => new Date().getFullYear());

  useEffect(() => {
    const syncYear = () => setYear(new Date().getFullYear());
    syncYear();
    const id = window.setInterval(syncYear, 60 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <footer className="bg-gradient-to-b from-[#F8FAFC] to-white border-t border-slate-200 mt-16 pt-12 pb-24 md:pb-10 text-slate-600 text-sm">
      <div className="container-app">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 mb-8 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Link href="/" className="w-10 h-10 rounded-xl bg-white border border-slate-200 p-1 shadow-xs flex items-center justify-center shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={36} height={36} className="w-full h-full object-contain" />
            </Link>
            <div>
              <Link href="/" className="font-display font-bold text-lg text-slate-900 tracking-tight hover:opacity-90 transition-opacity">
                HACK<span className="text-[#1565D8]">SYRA</span>
              </Link>
              <p className="text-xs text-slate-500">
                An{" "}
                <a
                  href="https://innovationhacks.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1565D8] hover:text-[#0B3FD9] underline decoration-[#1565D8]/30 underline-offset-2 hover:decoration-[#0B3FD9] transition-colors"
                >
                  Innovation Hacks
                </a>{" "}
                Product · Discover, build &amp; host hackathons
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              href="/hackathons"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#DCE9FF] text-xs font-bold text-slate-800 hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8] hover:-translate-y-0.5 active:scale-[0.97] transition-all"
            >
              Explore Hackathons
            </Link>
            <Link
              href="/organizer/create"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#0B3FD9] via-[#1A5CFF] to-[#0EA5E9] text-white text-xs font-bold shadow-[0_8px_20px_-5px_rgba(21,101,216,0.5),inset_0_1px_0_rgba(255,255,255,0.25)] hover:shadow-[0_12px_26px_-6px_rgba(21,101,216,0.65)] hover:-translate-y-0.5 active:scale-[0.97] transition-all"
            >
              <Rocket size={13} /> Host a Hackathon <ArrowRight size={13} />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
          {COLS.map((col) => (
            <div key={col.title}>
              <h3 className="font-display font-bold text-slate-900 text-sm mb-3">{col.title}</h3>
              <ul className="space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-slate-600 hover:text-[#1565D8] transition-colors text-xs sm:text-sm">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="pt-6 border-t border-slate-200/80 flex flex-col items-center justify-center gap-4 text-center text-xs">
          {/* Stylish Square Community Buttons (compact uniform size) */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <a
              href="https://www.linkedin.com/company/innovation-hacks-global/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Innovation Hacks on LinkedIn"
              className="relative overflow-hidden inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3.5 rounded-lg bg-gradient-to-b from-[#0A66C2] to-[#004182] text-white font-semibold text-[11px] sm:text-xs border border-[#0A66C2]/80 shadow-[0_4px_10px_-3px_rgba(10,102,194,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] hover:shadow-[0_8px_18px_-4px_rgba(10,102,194,0.58)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-150 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
              </svg>
              <span>LinkedIn</span>
            </a>

            <a
              href="https://www.instagram.com/innovationhacks.in/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Innovation Hacks on Instagram"
              className="relative overflow-hidden inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3.5 rounded-lg bg-gradient-to-br from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white font-semibold text-[11px] sm:text-xs border border-pink-500/60 shadow-[0_4px_10px_-3px_rgba(221,42,123,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] hover:shadow-[0_8px_18px_-4px_rgba(221,42,123,0.58)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-150 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
                <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
              </svg>
              <span>Instagram</span>
            </a>

            <a
              href="https://www.youtube.com/@innovation_hacks/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Innovation Hacks on YouTube"
              className="relative overflow-hidden inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3.5 rounded-lg bg-gradient-to-b from-[#FF0000] via-[#E62117] to-[#CC0000] text-white font-semibold text-[11px] sm:text-xs border border-red-600/80 shadow-[0_4px_10px_-3px_rgba(255,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.28)] hover:shadow-[0_8px_18px_-4px_rgba(255,0,0,0.55)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-150 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
              <span>YouTube</span>
            </a>

            <a
              href="https://www.whatsapp.com/channel/0029Vb8v6oNEAKWFnQ2SIl16"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Innovation Hacks WhatsApp Channel"
              className="relative overflow-hidden inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3.5 rounded-lg bg-gradient-to-b from-[#25D366] via-[#128C7E] to-[#075E54] text-white font-semibold text-[11px] sm:text-xs border border-emerald-700/80 shadow-[0_4px_10px_-3px_rgba(37,211,102,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] hover:shadow-[0_8px_18px_-4px_rgba(37,211,102,0.58)] hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-150 before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2m5.81 14.07c-.24.69-1.42 1.32-1.97 1.41-.5.08-1.14.12-1.84-.11-.42-.14-.97-.32-1.67-.62-2.94-1.27-4.86-4.23-5.01-4.43-.14-.2-1.19-1.59-1.19-3.03 0-1.44.75-2.15 1.02-2.44.27-.29.59-.37.78-.37.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.59.84 2.04.91 2.19.08.15.13.32.02.52-.1.2-.15.32-.3.5-.14.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.3.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.36 1.46.3.15.47.12.64-.08.17-.19.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.72.81 2.02.96.3.15.49.22.56.34.08.13.08.73-.17 1.42z" />
              </svg>
              <span>WhatsApp Channel</span>
            </a>
          </div>

          <nav aria-label="Footer discovery links" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-slate-500">
            <Link href="/hackathons/discover/online-hackathons" className="hover:text-[#1565D8] transition-colors">Online Hackathons</Link>
            <span aria-hidden="true">·</span>
            <Link href="/hackathons/discover/ai-hackathons" className="hover:text-[#1565D8] transition-colors">AI Hackathons</Link>
            <span aria-hidden="true">·</span>
            <Link href="/hackathons/discover/free-hackathons" className="hover:text-[#1565D8] transition-colors">Free Hackathons</Link>
            <span aria-hidden="true">·</span>
            <Link href="/hackathons/discover/india" className="hover:text-[#1565D8] transition-colors">Hackathons in India</Link>
            <span aria-hidden="true">·</span>
            <Link href="/hackathons/discover/student-hackathons" className="hover:text-[#1565D8] transition-colors">Student Hackathons</Link>
            <span aria-hidden="true">·</span>
            <Link href="/llms.txt" className="hover:text-[#1565D8] transition-colors">llms.txt</Link>
          </nav>

          <nav aria-label="Footer quick links" className="flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/privacy"
              className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 font-semibold text-slate-600 hover:border-[#1565D8]/50 hover:bg-[#EEF4FF] hover:text-[#1565D8] hover:-translate-y-0.5 transition-all"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 font-semibold text-slate-600 hover:border-[#1565D8]/50 hover:bg-[#EEF4FF] hover:text-[#1565D8] hover:-translate-y-0.5 transition-all"
            >
              Terms of Service
            </Link>
            <Link
              href="/refunds"
              className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 font-semibold text-slate-600 hover:border-[#1565D8]/50 hover:bg-[#EEF4FF] hover:text-[#1565D8] hover:-translate-y-0.5 transition-all"
            >
              Refund Policy
            </Link>
            <Link
              href="/contact"
              className="px-3.5 py-1.5 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] font-bold text-[#1565D8] hover:bg-gradient-to-r hover:from-[#1565D8] hover:to-[#0284C7] hover:text-white hover:border-transparent hover:-translate-y-0.5 transition-all"
            >
              Support
            </Link>
          </nav>
          <p suppressHydrationWarning className="text-slate-600 font-medium tracking-wide leading-relaxed">
            © {year}{" "}
            <Link href="/" className="font-display font-bold text-slate-900 hover:text-[#1565D8] transition-colors">
              HACK<span className="text-[#1565D8]">SYRA</span>
            </Link>{" "}
            ·{" "}
            <a
              href="https://innovationhacks.in"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-slate-800 hover:text-[#1565D8] underline decoration-[#1565D8]/30 underline-offset-2 hover:decoration-[#1565D8] transition-colors"
            >
              INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED
            </a>{" "}
            · All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
