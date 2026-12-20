"use client";

import Link from "next/link";
import { FileEdit, Trophy, Globe2, Wallet, ArrowRight } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";

export function HowHostingWorks() {
  const { firebaseUser } = useAuth();
  const hostHref = firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create";

  const steps = [
    {
      step: "01",
      title: "Create your event",
      description:
        "Configure basics, rules, schedules, starter kit emails, and custom registration questions in our interactive 8-step builder.",
      icon: FileEdit,
      tone: "bg-blue-50 text-[#1565D8]",
    },
    {
      step: "02",
      title: "Add prizes & judges",
      description:
        "Set up 1st, 2nd & 3rd prize slots, weighted judging rubrics totaling 100%, and invite judges with instant Brevo email onboarding.",
      icon: Trophy,
      tone: "bg-amber-50 text-amber-700",
    },
    {
      step: "03",
      title: "Publish & reach builders",
      description:
        "Launch live instantly—auto-notifying your followers and interest-matched students while enabling QR tickets, teams & WhatsApp updates.",
      icon: Globe2,
      tone: "bg-indigo-50 text-indigo-700",
    },
    {
      step: "04",
      title: "Run judging & payouts",
      description:
        "Collect project showcases, review judge scores & announce official winners yourself, and settle 98% of ticket revenue to your bank.",
      icon: Wallet,
      tone: "bg-emerald-50 text-emerald-700",
    },
  ];

  return (
    <section className="py-12 sm:py-16 bg-[#F8FAFC] border-y border-slate-200">
      <div className="container-app">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="section-tag">Host on HACKSYRA</span>
            <h2 className="section-title !mb-1">From idea to live hackathon in 4 steps</h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
              Anyone with an account—colleges, startups, communities, or enterprises—can host on HACKSYRA.
            </p>
          </div>
          <Link
            href={hostHref}
            prefetch={firebaseUser ? undefined : false}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white font-bold text-sm shadow-[0_10px_24px_-6px_rgba(21,101,216,0.5)] hover:shadow-[0_14px_28px_-6px_rgba(21,101,216,0.65)] hover:-translate-y-0.5 active:scale-[0.97] transition-all self-start md:self-auto"
          >
            Start hosting now <ArrowRight size={16} />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {steps.map((s) => (
            <div key={s.step} className="card p-5 sm:p-6 flex flex-col justify-between hover:border-[#1565D8]/40 transition-colors">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${s.tone}`}>
                    <s.icon size={21} />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400">STEP {s.step}</span>
                </div>
                <h3 className="font-display font-bold text-lg text-slate-900">{s.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">{s.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
