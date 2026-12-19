import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { HackathonDetailClient } from "@/components/hackathons/HackathonDetailClient";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import { toDate } from "@/lib/domain/dates";
import {
  buildBreadcrumbJsonLd,
  buildHackathonEventJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";
import type { Hackathon } from "@/types";

export const revalidate = 60;

async function loadPublicHackathon(slug: string): Promise<(Hackathon & { id: string }) | null> {
  if (!isAdminConfigured()) return null;
  try {
    const snap = await adminDb()
      .collection(COLLECTIONS.HACKATHONS)
      .where("slug", "==", slug)
      .where("isListed", "==", true)
      .limit(1)
      .get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { ...(doc.data() as Hackathon), id: doc.id };
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [h, slugOverride] = await Promise.all([
    loadPublicHackathon(slug),
    getSeoOverride("hackathon", slug),
  ]);

  if (!h) {
    return pageMetadata({
      title: slug.replace(/-/g, " "),
      description:
        "Explore live schedule, prizes, teams, judges, and registration on HACKSYRA — Global Innovation Platform.",
      path: `/hackathons/${slug}`,
      noIndex: Boolean(slugOverride?.noIndex),
    });
  }

  const override = (await getSeoOverride("hackathon", h.id)) ?? slugOverride;
  const defaultTitle = `${h.name} — ${h.mode === "offline" ? "In-Person" : h.mode === "hybrid" ? "Hybrid" : "Online"} Hackathon`;
  const defaultDesc = (
    h.summary ||
    h.tagline ||
    `Join ${h.name} hosted by ${h.organizerName || "Innovation Hacks"} (${h.mode}). Register, form your team, build, and win prizes on HACKSYRA.`
  ).slice(0, 160);

  return pageMetadata({
    title: override?.metaTitle || defaultTitle,
    description: override?.metaDescription || defaultDesc,
    path: override?.canonicalUrl || `/hackathons/${slug}`,
    image: override?.ogImage || h.coverImage || h.logoImage || undefined,
    noIndex: Boolean(override?.noIndex),
    keywords: Array.from(
      new Set([
        ...(override?.keywords ?? []),
        h.name,
        h.organizerName,
        ...(h.themes ?? []),
        ...(h.technologies ?? []),
        h.mode,
        h.city,
        h.country,
      ].filter((x): x is string => Boolean(x)))
    ),
  });
}

export default async function HackathonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const h = await loadPublicHackathon(slug);

  const hackTitle = h?.name || slug;
  const eventSchema = h ? buildHackathonEventJsonLd({ ...h, slug, name: hackTitle }) : null;
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Hackathons", path: "/hackathons" },
    { name: hackTitle, path: `/hackathons/${slug}` },
  ]);

  const startStr = h ? toDate(h.startDate)?.toUTCString() : undefined;
  const closeStr = h ? toDate(h.registrationCloseDate)?.toUTCString() : undefined;

  const ssrSnapshot = h ? (
    <article className="container-app py-8 space-y-4">
      <h1 className="font-display font-bold text-3xl text-slate-900">{h.name}</h1>
      {h.tagline && <p className="text-lg text-slate-600">{h.tagline}</p>}
      <p className="text-sm text-slate-600">
        Hosted by <strong>{h.organizerName || "Organizer"}</strong> · Mode: {h.mode}
        {h.city ? ` · ${h.city}` : ""}
        {startStr ? ` · Starts ${startStr}` : ""}
        {closeStr ? ` · Registration closes ${closeStr}` : ""}
      </p>
      {h.summary && <p className="text-slate-700 max-w-3xl leading-relaxed">{h.summary}</p>}
      <Link href={`/hackathons/${slug}/register`} className="btn-primary inline-flex">
        Register for {h.name}
      </Link>
    </article>
  ) : null;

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
      <div className="bg-white border-b border-slate-100">
        <div className="container-app py-2.5">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Hackathons", path: "/hackathons" },
              { name: hackTitle },
            ]}
          />
        </div>
      </div>
      {h && (
        <noscript>
          {ssrSnapshot}
        </noscript>
      )}
      <Suspense fallback={ssrSnapshot ?? <div className="container-app py-10 text-sm text-slate-500">Loading hackathon...</div>}>
        <HackathonDetailClient slug={slug} />
      </Suspense>
    </>
  );
}
