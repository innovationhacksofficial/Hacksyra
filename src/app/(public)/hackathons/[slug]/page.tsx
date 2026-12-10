import { Suspense } from "react";
import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { HackathonDetailClient } from "@/components/hackathons/HackathonDetailClient";
import { Skeleton } from "@/components/ui";
import {
  buildBreadcrumbJsonLd,
  buildHackathonEventJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import type { Hackathon } from "@/types";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const fallback = pageMetadata({
    title: slug,
    description: `Explore live schedule, prizes, teams, judges, and registration on HACKSYRA — Global Innovation Platform.`,
    path: `/hackathons/${slug}`,
  });

  if (!isAdminConfigured()) return fallback;
  try {
    const snap = await adminDb()
      .collection(COLLECTIONS.HACKATHONS)
      .where("slug", "==", slug)
      .where("isListed", "==", true)
      .limit(1)
      .get();
    if (snap.empty) return fallback;
    const h = snap.docs[0].data() as Hackathon;
    const desc =
      h.summary ||
      h.tagline ||
      `Join ${h.name} hosted by ${h.organizerName || "Innovation Hacks"} (${h.mode}). Register, form your team, build, and win prizes on HACKSYRA.`;

    return pageMetadata({
      title: `${h.name} — Global Hackathon`,
      description: desc.slice(0, 160),
      path: `/hackathons/${slug}`,
      image: h.coverImage || h.logoImage || undefined,
      keywords: [
        h.name,
        h.organizerName,
        ...(h.themes ?? []),
        ...(h.technologies ?? []),
        h.mode,
        h.city,
      ].filter((x): x is string => Boolean(x)),
    });
  } catch {
    return fallback;
  }
}

export default async function HackathonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let eventSchema: Record<string, unknown> | null = null;
  let hackTitle = slug;

  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("slug", "==", slug)
        .where("isListed", "==", true)
        .limit(1)
        .get();
      if (!snap.empty) {
        const h = snap.docs[0].data() as Hackathon;
        hackTitle = h.name || slug;
        eventSchema = buildHackathonEventJsonLd({ ...h, slug, name: hackTitle });
      }
    } catch {
      /* ignore */
    }
  }

  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Hackathons", path: "/hackathons" },
    { name: hackTitle, path: `/hackathons/${slug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs) }}
      />
      {eventSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(eventSchema) }}
        />
      )}
      <Suspense fallback={<div className="container-app py-10"><Skeleton className="h-96 rounded-2xl" /></div>}>
        <HackathonDetailClient slug={slug} />
      </Suspense>
    </>
  );
}
