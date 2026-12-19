import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckSquare, Clock, Compass, Gavel, QrCode, Rocket } from "lucide-react";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import { RESOURCE_ARTICLES, RESOURCE_CATEGORIES } from "@/lib/content/resources";
import {
  buildBreadcrumbJsonLd,
  buildItemListJsonLd,
  buildWebPageJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Hackathon Resources, Guides & Playbooks",
  description:
    "Step-by-step guides on winning hackathons, AI project ideas, college hackathon hosting, judging rubrics, team formation, sponsorships, and verified certificates on HACKSYRA.",
  path: "/resources",
  keywords: [
    "hackathon guides",
    "how to win a hackathon",
    "how to organize a college hackathon",
    "AI hackathon ideas",
    "hackathon judging criteria",
  ],
});

const PLAYBOOKS = [
  {
    icon: Rocket,
    title: "Organizer Launch Checklist",
    badge: "Organizers",
    points: [
      "Draft clear problem tracks, cash/non-cash prize breakdowns, and weighted rubrics totaling 100%.",
      "Set registration open/close, hackathon start/end, and submission deadlines chronologically in your event timezone.",
      "Publish directly from Step 8 at ₹0 listing cost — your event page goes live immediately.",
    ],
    ctaLabel: "Open Hackathon Wizard",
    href: "/organizer/create",
  },
  {
    icon: QrCode,
    title: "Day-Of Check-In & Announcements",
    badge: "Operations",
    points: [
      "Open Organizer Console → Participants → Scan / Check-In QR from any phone browser camera.",
      "Use Announcements to pin schedule updates and email all confirmed and waitlisted attendees in one click.",
      "Monitor waitlisted or approval-required registrations directly in the live table.",
    ],
    ctaLabel: "Organizer Console",
    href: "/organizer",
  },
  {
    icon: Gavel,
    title: "Judge Briefing & Rubric Scoring",
    badge: "Judges",
    points: [
      "Add judges by email under Judging & Winners — invited judges automatically receive Judge Portal access.",
      "Toggle Blind Judging when you want to mask team identities during initial evaluation.",
      "Publish winners manually to update podium rankings and automatically issue QR-verified certificates.",
    ],
    ctaLabel: "Judge Portal",
    href: "/judge",
  },
  {
    icon: CheckSquare,
    title: "Winning Submission Playbook",
    badge: "Builders",
    points: [
      "Register, form or join a team via invite code, and keep teammates aligned inside real-time Team Messages.",
      "Document your architecture, live demo link, GitHub repo, and 2-minute video walkthrough under My Projects.",
      "Submit at least 15 minutes before the cutoff — every submission records an immutable snapshot.",
    ],
    ctaLabel: "Build Your Project",
    href: "/dashboard/projects",
  },
];

export default function ResourcesPage() {
  const schemas = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Resources", path: "/resources" },
    ]),
    buildWebPageJsonLd({
      type: "CollectionPage",
      title: "HACKSYRA Resources & Guides",
      description: "Evergreen guides and playbooks for hackathon participants, organizers, colleges, and judges.",
      path: "/resources",
    }),
    buildItemListJsonLd(
      "Hackathon Guides & Tutorials",
      RESOURCE_ARTICLES.map((a) => ({
        name: a.title,
        url: `/resources/${a.slug}`,
        description: a.description,
      }))
    ),
  ];

  return (
    <div className="container-app py-10 sm:py-14 space-y-12 max-w-6xl">
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}

      <div className="space-y-4">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Resources" }]} />
        <div className="max-w-3xl space-y-3">
          <span className="section-tag">
            <BookOpen size={13} /> Playbooks &amp; Guides
          </span>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">
            Hackathon Resources for Builders, Colleges &amp; Organizers
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Practical, experience-backed guides to winning coding competitions, organizing zero-cost campus hackathons, designing fair judging rubrics, and building standout projects.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {RESOURCE_CATEGORIES.map((cat) => (
              <a
                key={cat}
                href={`#${cat.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-50 border border-slate-200 text-slate-700 hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8] transition-colors"
              >
                {cat}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Operational Playbooks */}
      <section className="space-y-4">
        <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900">Quick Playbooks</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {PLAYBOOKS.map((g) => {
            const Icon = g.icon;
            return (
              <div key={g.title} className="card p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center">
                      <Icon size={20} />
                    </div>
                    <span className="badge-blue">{g.badge}</span>
                  </div>
                  <h3 className="font-display font-bold text-lg sm:text-xl text-slate-900">{g.title}</h3>
                  <ul className="space-y-2 text-sm text-slate-600">
                    {g.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1565D8] mt-2 shrink-0" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href={g.href} className="btn-secondary btn-sm self-start">
                  {g.ctaLabel}
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* In-Depth SEO Articles Grouped by Category */}
      <section className="space-y-8">
        <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900">In-Depth Guides &amp; Tutorials</h2>
        {RESOURCE_CATEGORIES.map((category) => {
          const articles = RESOURCE_ARTICLES.filter((a) => a.category === category);
          if (articles.length === 0) return null;
          return (
            <div
              key={category}
              id={category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
              className="space-y-4 scroll-mt-24"
            >
              <h3 className="font-display font-bold text-lg text-slate-800 border-b border-slate-200 pb-2">
                {category}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {articles.map((article) => (
                  <Link
                    key={article.slug}
                    href={`/resources/${article.slug}`}
                    className="group card p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-[#1565D8]/60 hover:shadow-md transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="badge-blue">{article.category}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} /> {article.readingTime}
                        </span>
                      </div>
                      <h4 className="font-display font-bold text-base sm:text-lg text-slate-900 group-hover:text-[#1565D8] transition-colors">
                        {article.title}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{article.description}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1565D8]">
                      Read guide <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <div className="card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Compass size={22} className="text-[#1565D8] shrink-0" />
          <div>
            <p className="font-display font-bold text-base text-slate-900">Ready to jump in?</p>
            <p className="text-xs sm:text-sm text-slate-600">Explore active hackathons or ask our team any workflow question.</p>
          </div>
        </div>
        <div className="flex gap-2.5">
          <Link href="/hackathons" className="btn-primary btn-sm">
            Explore Hackathons
          </Link>
          <Link href="/help" className="btn-secondary btn-sm">
            FAQ
          </Link>
        </div>
      </div>
    </div>
  );
}
