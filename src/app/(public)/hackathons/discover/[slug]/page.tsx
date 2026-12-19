import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Globe2, MapPin, Rocket, Trophy, Users } from "lucide-react";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import { DISCOVERY_HUBS, getAllDiscoveryHubSlugs, getDiscoveryHubBySlug } from "@/lib/content/discovery-hubs";
import { getHackathonPrizeSummary } from "@/lib/domain/money";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildItemListJsonLd,
  buildWebPageJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import type { Hackathon } from "@/types";

export const revalidate = 120;

export function generateStaticParams() {
  return getAllDiscoveryHubSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const hub = getDiscoveryHubBySlug(slug);
  if (!hub) {
    return pageMetadata({
      title: "Hackathons Hub",
      description: "Browse global hackathons on HACKSYRA.",
      path: `/hackathons/discover/${slug}`,
      noIndex: true,
    });
  }
  return pageMetadata({
    title: hub.title,
    description: hub.description,
    path: `/hackathons/discover/${hub.slug}`,
    keywords: hub.keywords,
  });
}

export default async function DiscoveryHubPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const hub = getDiscoveryHubBySlug(slug);
  if (!hub) notFound();

  let matched: Array<Hackathon & { id: string }> = [];
  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("isListed", "==", true)
        .limit(80)
        .get();
      matched = snap.docs
        .map((d) => ({ ...(d.data() as Hackathon), id: d.id }))
        .filter((h) => hub.match(h));
    } catch {
      matched = [];
    }
  }

  const schemas: unknown[] = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Hackathons", path: "/hackathons" },
      { name: hub.shortLabel, path: `/hackathons/discover/${hub.slug}` },
    ]),
    buildWebPageJsonLd({
      type: "CollectionPage",
      title: hub.title,
      description: hub.description,
      path: `/hackathons/discover/${hub.slug}`,
    }),
  ];
  if (hub.faqs.length > 0) schemas.push(buildFaqJsonLd(hub.faqs));
  if (matched.length > 0) {
    schemas.push(
      buildItemListJsonLd(
        hub.title,
        matched.slice(0, 20).map((h) => ({
          name: h.name,
          url: `/hackathons/${h.slug}`,
          description: h.summary || h.tagline || undefined,
        }))
      )
    );
  }

  const siblingHubs = DISCOVERY_HUBS.filter((x) => x.slug !== hub.slug && x.kind === hub.kind).slice(0, 6);

  return (
    <div className="container-app py-10 sm:py-14 space-y-10">
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}

      <div className="space-y-4 max-w-3xl">
        <Breadcrumbs
          items={[
            { name: "Home", path: "/" },
            { name: "Hackathons", path: "/hackathons" },
            { name: hub.shortLabel },
          ]}
        />
        <span className="section-tag">
          <Globe2 size={13} /> {hub.eyebrow}
        </span>
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900 leading-tight">
          {hub.title}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">{hub.intro}</p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/hackathons" className="btn-primary btn-sm rounded-full inline-flex items-center gap-1.5">
            Open Full Filter Directory <ArrowRight size={14} />
          </Link>
          <Link href="/host" className="btn-secondary btn-sm rounded-full inline-flex items-center gap-1.5">
            <Rocket size={14} /> Host a Hackathon (₹0)
          </Link>
        </div>
      </div>

      {matched.length === 0 ? (
        <div className="card p-8 text-center space-y-3">
          <p className="font-display font-bold text-lg text-slate-900">
            No live hackathons currently match {hub.shortLabel}
          </p>
          <p className="text-sm text-slate-600">
            Browse all active global hackathons or launch your own event for free in minutes.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <Link href="/hackathons" className="btn-primary btn-sm">Browse All Events</Link>
            <Link href="/host" className="btn-secondary btn-sm">Host an Event</Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {matched.map((h) => {
            const prize = getHackathonPrizeSummary(h);
            return (
              <Link
                key={h.id}
                href={`/hackathons/${h.slug}`}
                className="group card p-5 flex flex-col justify-between gap-4 hover:border-[#1565D8]/60 hover:shadow-md transition-all"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="badge-blue capitalize">{h.mode}</span>
                    <span className={h.isFree ? "text-emerald-700 font-bold" : "text-slate-700 font-semibold"}>
                      {h.isFree ? "Free Entry" : "Paid Entry"}
                    </span>
                  </div>
                  <h2 className="font-display font-bold text-lg text-slate-900 group-hover:text-[#1565D8] transition-colors line-clamp-2">
                    {h.name}
                  </h2>
                  {h.tagline && <p className="text-xs sm:text-sm text-slate-600 line-clamp-2">{h.tagline}</p>}
                </div>
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900 truncate">
                    <Trophy size={13} className="text-amber-500 shrink-0" />
                    <span className="truncate">{prize.listingText || "View Prizes"}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users size={13} className="text-slate-400" /> {h.registrationCount ?? 0}
                  </span>
                  {h.city && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} /> {h.city}
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {hub.faqs.length > 0 && (
        <section className="card p-6 sm:p-8 space-y-4">
          <h2 className="font-display font-bold text-xl text-slate-900">Frequently Asked Questions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hub.faqs.map((faq) => (
              <div key={faq.q} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1">
                <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">{faq.q}</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {siblingHubs.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display font-bold text-lg text-slate-900">Explore More Hubs</h2>
          <div className="flex flex-wrap gap-2">
            {siblingHubs.map((s) => (
              <Link
                key={s.slug}
                href={`/hackathons/discover/${s.slug}`}
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8] transition-colors"
              >
                {s.shortLabel}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
