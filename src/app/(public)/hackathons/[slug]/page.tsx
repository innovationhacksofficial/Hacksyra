import { Suspense } from "react";
import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { HackathonDetailClient } from "@/components/hackathons/HackathonDetailClient";
import { OrbLoader } from "@/components/ui";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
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
  const eventFaqs = h
    ? buildFaqJsonLd([
        {
          q: `Is ${h.name} free to join?`,
          a: h.isFree
            ? `Yes, ${h.name} is free to join (₹0 entry fee) for eligible participants.`
            : `${h.name} offers paid registration tickets processed securely via Razorpay checkout.`,
        },
        {
          q: `What format is ${h.name}?`,
          a:
            h.mode === "offline"
              ? `${h.name} is an in-person hackathon${h.city ? ` held in ${h.city}` : ""}.`
              : h.mode === "hybrid"
                ? `${h.name} is a hybrid hackathon supporting both online and in-person participation${h.city ? ` (${h.city})` : ""}.`
                : `${h.name} is an online hackathon open remotely from anywhere.`,
        },
        {
          q: `Who can participate in ${h.name}?`,
          a: h.studentsOnly
            ? `${h.name} is open to students and university builders meeting the event eligibility rules.`
            : `${h.name} welcomes developers, students, designers, and innovators worldwide.${h.allowSolo ? " Solo participants and teams are both welcome." : ""}`,
        },
        {
          q: `Does ${h.name} provide verified certificates?`,
          a: `Yes. Confirmed participants receive permanent QR-verifiable certificates from ${h.organizerName || "the organizer"} on HACKSYRA when official results are announced.`,
        },
      ])
    : null;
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
      {eventFaqs && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(eventFaqs) }}
        />
      )}
      <Suspense fallback={<OrbLoader fullScreen size="md" label="Loading Hackathon..." />}>
        <HackathonDetailClient slug={slug} />
      </Suspense>
    </>
  );
}
