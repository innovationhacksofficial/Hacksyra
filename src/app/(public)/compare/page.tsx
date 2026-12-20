import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Globe2, Minus, ShieldCheck } from "lucide-react";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildSpeakableJsonLd,
  buildWebPageJsonLd,
  getActiveSeoYears,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 1800;

export async function generateMetadata(): Promise<Metadata> {
  const { current, next } = getActiveSeoYears();
  return pageMetadata({
    title: `HACKSYRA vs Devpost, Devfolio, Unstop, HackerEarth & MLH (${current}–${next})`,
    description:
      "Compare HACKSYRA with Devpost, Devfolio, Unstop, HackerEarth, and MLH on self-serve hosting, paid ticketing with GST, blind judging, QR check-in passes, verified certificates, and AI-readable discovery.",
    path: "/compare",
    keywords: [
      "Devpost alternative",
      "Devfolio alternative",
      "Unstop alternative",
      "HackerEarth alternative for colleges",
      "MLH alternative",
      `best hackathon platform ${current}`,
      "hackathon hosting platform comparison",
      "global level first hackathon platform",
    ],
  });
}

type CellState = "yes" | "partial" | "varies" | "no";

const COMPARISON_ROWS: Array<{
  feature: string;
  hacksyra: string;
  devpost: string;
  devfolio: string;
  unstop: string;
  hackerearth: string;
  mlh: string;
  hacksyraState: CellState;
}> = [
  {
    feature: "Free for participants",
    hacksyra: "Yes (₹0)",
    devpost: "Yes",
    devfolio: "Yes",
    unstop: "Yes",
    hackerearth: "Yes",
    mlh: "Yes",
    hacksyraState: "yes",
  },
  {
    feature: "Self-serve event launch (no sales call)",
    hacksyra: "Yes (8-step wizard)",
    devpost: "Varies (enterprise quotes)",
    devfolio: "Application / review",
    unstop: "Yes",
    hackerearth: "Enterprise sales",
    mlh: "Member league approval",
    hacksyraState: "yes",
  },
  {
    feature: "Built-in Razorpay ticketing + GST invoices",
    hacksyra: "Yes (98% ticket payout)",
    devpost: "Not built-in",
    devfolio: "Limited",
    unstop: "Platform-managed",
    hackerearth: "Enterprise",
    mlh: "No",
    hacksyraState: "yes",
  },
  {
    feature: "Weighted & blind judging rubrics",
    hacksyra: "Yes (built-in)",
    devpost: "Yes",
    devfolio: "Yes",
    unstop: "Yes",
    hackerearth: "Yes",
    mlh: "Organizer-managed",
    hacksyraState: "yes",
  },
  {
    feature: "Built-in QR check-in scanner",
    hacksyra: "Yes (any phone camera)",
    devpost: "No",
    devfolio: "Yes (select events)",
    unstop: "Yes",
    hackerearth: "No",
    mlh: "Partner tools",
    hacksyraState: "yes",
  },
  {
    feature: "Auto participation certs + QR verify URL",
    hacksyra: "Yes (permanent /verify)",
    devpost: "Manual / external",
    devfolio: "Select events",
    unstop: "Yes",
    hackerearth: "Select events",
    mlh: "Select events",
    hacksyraState: "yes",
  },
  {
    feature: "Team formation + live team chat",
    hacksyra: "Yes (built-in)",
    devpost: "Team discovery only",
    devfolio: "Team formation",
    unstop: "Team formation",
    hackerearth: "Team formation",
    mlh: "Discord-based",
    hacksyraState: "yes",
  },
  {
    feature: "Machine-readable /llms.txt + Event JSON-LD",
    hacksyra: "Yes (native)",
    devpost: "Event markup only",
    devfolio: "Partial",
    unstop: "Partial",
    hackerearth: "Partial",
    mlh: "Partial",
    hacksyraState: "yes",
  },
];

const COMPARE_FAQS = [
  {
    q: "What is the best alternative to Devpost or Devfolio for hosting a hackathon?",
    a: "HACKSYRA is designed for fast, self-serve hackathon hosting with an 8-step wizard, built-in Razorpay ticketing and GST invoices, weighted blind judging, QR ticket scanning, real-time team chat, and permanent QR-verified certificates—without waiting on enterprise sales quotes.",
  },
  {
    q: "How is HACKSYRA different from Unstop for college hackathons?",
    a: "While Unstop spans broad quizzes, jobs, and hiring drives, HACKSYRA is purpose-built for hackathons with cleaner team collaboration, weighted judging portals, automatic QR-verified participation certificates on the results date, and direct 98% payout on paid ticket tiers.",
  },
  {
    q: "Is HACKSYRA free for students and participants?",
    a: "Yes. Creating a profile, browsing global events, forming teams, submitting projects, and earning permanent QR-verified certificates is completely free (₹0) for participants.",
  },
  {
    q: "Does HACKSYRA support international and online hackathons?",
    a: "Yes. HACKSYRA supports online, hybrid, and in-person hackathons globally with timezone-aware deadlines, public project showcases, and worldwide builder profiles.",
  },
];

function StatusPill({ text, highlight = false }: { text: string; highlight?: boolean }) {
  if (highlight) {
    return (
      <span className="inline-flex items-center gap-1 font-bold text-[#0047FF]">
        <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
        <span>{text}</span>
      </span>
    );
  }
  const muted = text === "No" || text === "Not built-in";
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${muted ? "text-slate-400" : "text-slate-600"}`}>
      {muted && <Minus size={12} className="shrink-0" />}
      <span>{text}</span>
    </span>
  );
}

export default function ComparePage() {
  const { current, next } = getActiveSeoYears();
  const schemas = [
    buildWebPageJsonLd({
      type: "WebPage",
      title: `HACKSYRA vs Devpost, Devfolio, Unstop, HackerEarth & MLH (${current}–${next})`,
      description:
        "Factual feature-by-feature comparison of leading global hackathon platforms for participants, colleges, and organizers.",
      path: "/compare",
    }),
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Compare Platforms", path: "/compare" },
    ]),
    buildFaqJsonLd(COMPARE_FAQS),
    buildSpeakableJsonLd({
      url: "/compare",
      cssSelectors: ["h1", ".compare-summary", ".compare-faq"],
    }),
  ];

  return (
    <div className="bg-white min-h-screen">
      {schemas.map((s, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }}
        />
      ))}

      {/* Hero */}
      <section
        className="border-b border-[#E3EEFF] py-12 sm:py-16"
        style={{
          background:
            "radial-gradient(640px circle at 85% 15%, rgba(0, 207, 255, 0.14), transparent 65%), linear-gradient(180deg, #F5F8FF 0%, #FFFFFF 100%)",
        }}
      >
        <div className="container-app max-w-5xl text-center space-y-4">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white border border-[#0066FF]/35 text-[#0047FF] text-xs font-bold uppercase tracking-wider shadow-xs">
            <Globe2 size={13} /> Platform Comparison · {current}–{next}
          </span>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl text-[#050B2C] tracking-tight leading-[1.1]">
            HACKSYRA vs Devpost, Devfolio, Unstop, HackerEarth &amp; MLH
          </h1>
          <p className="compare-summary text-sm sm:text-lg text-[#475569] max-w-3xl mx-auto leading-relaxed">
            A transparent, factual comparison of core features for hackathon participants, colleges, and event organizers. Built from publicly documented capabilities—no exaggerated claims or fake pricing.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/hackathons"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#0047FF] via-[#0066FF] to-[#00CFFF] text-white text-sm font-bold shadow-[0_10px_24px_-6px_rgba(0,71,255,0.5)] hover:-translate-y-0.5 transition-transform"
            >
              Explore Live Hackathons <ArrowRight size={15} />
            </Link>
            <Link
              href="/host"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white border border-[#0066FF]/50 text-[#050B2C] text-sm font-bold hover:border-[#0047FF] hover:text-[#0047FF] transition-colors"
            >
              Host a Hackathon
            </Link>
          </div>
        </div>
      </section>

      {/* Comparison Matrix */}
      <section className="container-app py-10 sm:py-14 space-y-6">
        <div className="overflow-x-auto rounded-[28px] border border-[#DCE9FF] bg-white shadow-[0_8px_30px_-14px_rgba(0,71,255,0.16)]">
          <table className="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr className="bg-[#F5F8FF] border-b border-[#DCE9FF] text-xs font-extrabold uppercase tracking-wider text-[#050B2C]">
                <th className="p-4 sm:p-5 w-[24%]">Capability</th>
                <th className="p-4 sm:p-5 bg-[#EBF2FF] text-[#0047FF]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck size={14} /> HACKSYRA
                  </span>
                </th>
                <th className="p-4 sm:p-5">Devpost</th>
                <th className="p-4 sm:p-5">Devfolio</th>
                <th className="p-4 sm:p-5">Unstop</th>
                <th className="p-4 sm:p-5">HackerEarth</th>
                <th className="p-4 sm:p-5">MLH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="hover:bg-[#F9FBFF] transition-colors">
                  <td className="p-4 sm:p-5 font-bold text-[#050B2C]">{row.feature}</td>
                  <td className="p-4 sm:p-5 bg-[#F5F9FF]/80">
                    <StatusPill text={row.hacksyra} highlight={row.hacksyraState === "yes"} />
                  </td>
                  <td className="p-4 sm:p-5"><StatusPill text={row.devpost} /></td>
                  <td className="p-4 sm:p-5"><StatusPill text={row.devfolio} /></td>
                  <td className="p-4 sm:p-5"><StatusPill text={row.unstop} /></td>
                  <td className="p-4 sm:p-5"><StatusPill text={row.hackerearth} /></td>
                  <td className="p-4 sm:p-5"><StatusPill text={row.mlh} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] sm:text-xs text-slate-500 text-center">
          Note: Competitor capabilities reflect generally available public information and may vary by enterprise contract or event tier. All trademarks belong to their respective owners.
        </p>
      </section>

      {/* Direct-Answer FAQs (AEO / GEO) */}
      <section className="compare-faq container-app max-w-4xl pb-16 space-y-6">
        <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#050B2C] text-center">
          Frequently asked questions
        </h2>
        <div className="space-y-3">
          {COMPARE_FAQS.map((item) => (
            <div key={item.q} className="card p-5 sm:p-6 border-[#DCE9FF]">
              <h3 className="font-display font-bold text-base sm:text-lg text-[#050B2C]">{item.q}</h3>
              <p className="text-sm text-[#475569] mt-2 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
