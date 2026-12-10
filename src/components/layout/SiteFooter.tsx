"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";

const COLS = [
  {
    title: "Discover",
    links: [
      { label: "Browse Hackathons", href: "/hackathons" },
      { label: "Project Gallery", href: "/projects" },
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
          <Link href="/" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 p-1 shadow-xs flex items-center justify-center shrink-0">
              <Image src="/logos/ih_logo.png" alt="Innovation Hacks" width={36} height={36} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-display font-bold text-lg text-slate-900 tracking-tight">
                HACK<span className="text-[#1565D8]">SYRA</span>
              </span>
              <p className="text-xs text-slate-500">An Innovation Hacks Product · Discover, build &amp; host hackathons</p>
            </div>
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              href="/hackathons"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#DCE9FF] text-xs font-bold text-slate-800 hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8] hover:-translate-y-0.5 active:scale-[0.97] transition-all"
            >
              Explore Hackathons
            </Link>
            <Link
              href="/organizer/create"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white text-xs font-bold shadow-[0_8px_18px_-5px_rgba(21,101,216,0.45)] hover:shadow-[0_12px_24px_-6px_rgba(21,101,216,0.6)] hover:-translate-y-0.5 active:scale-[0.97] transition-all"
            >
              <Sparkles size={13} /> Host a Hackathon <ArrowRight size={13} />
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

        <div className="pt-6 border-t border-slate-200/80 flex flex-col items-center justify-center gap-3.5 text-center text-xs">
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
              href="/contact"
              className="px-3.5 py-1.5 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] font-bold text-[#1565D8] hover:bg-gradient-to-r hover:from-[#1565D8] hover:to-[#0284C7] hover:text-white hover:border-transparent hover:-translate-y-0.5 transition-all"
            >
              Support
            </Link>
          </nav>
          <p suppressHydrationWarning className="text-slate-500 font-medium tracking-wide">
            © {year} <span className="font-display font-bold text-slate-800">HACK<span className="text-[#1565D8]">SYRA</span></span> · Innovation Hacks · All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
