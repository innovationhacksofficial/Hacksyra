import { Suspense } from "react";
import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { HackathonsDiscovery } from "@/components/hackathons/HackathonsDiscovery";
import { CardSkeleton } from "@/components/ui";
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
