import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { HackathonsDiscovery } from "@/components/hackathons/HackathonsDiscovery";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import { CardSkeleton } from "@/components/ui";
import { DISCOVERY_HUBS } from "@/lib/content/discovery-hubs";
import {
  buildBreadcrumbJsonLd,
  buildItemListJsonLd,
  buildWebPageJsonLd,
  getActiveSeoYears,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { current, next } = getActiveSeoYears();
  const override = await getSeoOverride("page", "/hackathons");
  return pageMetadata({
    title: override?.metaTitle || `Upcoming Global Hackathons ${current} & ${next}`,
    description:
      override?.metaDescription ||
      "Explore live, upcoming, online, free, and hybrid global hackathons on HACKSYRA. Filter by AI, Web3, FinTech, student eligibility, and cash prize pools.",
    path: override?.canonicalUrl || "/hackathons",
    image: override?.ogImage || undefined,
    noIndex: Boolean(override?.noIndex),
    keywords: override?.keywords ?? [
      `hackathons ${current}`,
      `hackathons ${next}`,
      "upcoming hackathons",
      "online hackathons",
      "global hackathons",
      "AI hackathons",
    ],
  });
}

export default async function HackathonsPage() {
  const listed: Array<{ name: string; url: string; description?: string }> = [];
  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("isListed", "==", true)
        .select("name", "slug", "summary", "tagline")
        .limit(20)
        .get();
      for (const doc of snap.docs) {
        const d = doc.data() as { name?: string; slug?: string; summary?: string; tagline?: string };
        if (d.name && d.slug) {
          listed.push({ name: d.name, url: `/hackathons/${d.slug}`, description: d.summary || d.tagline || undefined });
        }
      }
    } catch {
      /* ignore */
    }
  }

  const schemas: unknown[] = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Discover Hackathons", path: "/hackathons" },
    ]),
    buildWebPageJsonLd({
      type: "CollectionPage",
      title: "Discover Global Hackathons",
      description: "Live and upcoming hackathons worldwide on HACKSYRA.",
      path: "/hackathons",
    }),
  ];
  if (listed.length > 0) {
    schemas.push(buildItemListJsonLd("Public Hackathons Directory", listed));
  }

  return (
    <>
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}
      <div className="container-app pt-5 pb-1">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Hackathons" }]} />
        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          {DISCOVERY_HUBS.slice(0, 8).map((hub) => (
            <Link
              key={hub.slug}
              href={`/hackathons/discover/${hub.slug}`}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-50 border border-slate-200 text-slate-700 hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8] transition-colors"
            >
              {hub.shortLabel}
            </Link>
          ))}
        </div>
      </div>
      <Suspense
        fallback={
          <div className="container-app py-10">
            <CardSkeleton label="Loading Hackathons..." />
          </div>
        }
      >
        <HackathonsDiscovery />
      </Suspense>
    </>
  );
}
