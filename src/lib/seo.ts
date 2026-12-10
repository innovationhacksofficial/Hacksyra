import type { Metadata } from "next";
import { toDate } from "@/lib/domain/dates";
import type { Hackathon } from "@/types";

export const DEFAULT_SITE_URL = "https://hacksyra.innovationhacks.in";

export function getSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(appUrl)) {
    return appUrl.replace(/\/$/, "");
  }
  return DEFAULT_SITE_URL;
}

export const GLOBAL_SEO_KEYWORDS: string[] = [
  "global innovation platform",
  "global 1st hackathon",
  "global hackathon platform",
  "HACKSYRA",
  "Innovation Hacks",
  "world hackathon platform",
  "international hackathons",
  "online hackathons worldwide",
  "host global hackathon",
  "virtual coding competitions",
  "hybrid hackathons",
  "AI hackathon platform",
  "Web3 hackathon platform",
  "student hackathons",
  "college hackathons India global",
  "developer innovation challenges",
  "hackathon team finder",
  "hackathon project showcase",
  "real-time hackathon judging",
  "hackathon certificates",
];

export function pageMetadata(opts: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  image?: string;
  noIndex?: boolean;
}): Metadata {
  const base = getSiteUrl();
  const canonicalUrl = opts.path.startsWith("http")
    ? opts.path
    : `${base}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;
  const ogImage = opts.image
    ? opts.image.startsWith("http")
      ? opts.image
      : `${base}${opts.image}`
    : `${base}/opengraph-image`;

  return {
    title: opts.title,
    description: opts.description,
    keywords: Array.from(new Set([...(opts.keywords ?? []), ...GLOBAL_SEO_KEYWORDS])),
    alternates: { canonical: canonicalUrl },
    ...(opts.noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: "HACKSYRA — Global Innovation Platform",
      title: opts.title,
      description: opts.description,
      url: canonicalUrl,
      images: [{ url: ogImage, width: 1200, height: 630, alt: opts.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: opts.title,
      description: opts.description,
      images: [ogImage],
    },
  };
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildOrganizationJsonLd() {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Innovation Hacks",
    alternateName: ["HACKSYRA", "Innovation Hacks Global Platform"],
    url: base,
    logo: `${base}/logos/ih_logo.png`,
    email: "support@innovationhacks.in",
    description:
      "Innovation Hacks (HACKSYRA) is the global innovation platform and global 1st hackathon ecosystem for discovering, building, judging, and hosting hackathons worldwide.",
    contactPoint: {
      "@type": "ContactPoint",
      email: "support@innovationhacks.in",
      contactType: "customer support",
      availableLanguage: ["English"],
    },
    sameAs: ["https://innovationhacks.in", "https://github.com/innovationhacksofficial"],
  };
}

export function buildWebsiteJsonLd() {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "HACKSYRA — Global Innovation & 1st Hackathon Platform",
    alternateName: "HACKSYRA",
    url: base,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${base}/hackathons?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildSoftwareAppJsonLd() {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "HACKSYRA",
    url: base,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Any",
    description:
      "Global innovation platform and real-time hackathon ecosystem with 8-step event hosting, team matching, project showcases, judge scoring, automated winner announcements, and verified certificates.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "INR",
    },
    publisher: {
      "@type": "Organization",
      name: "Innovation Hacks",
    },
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.path.startsWith("http") ? item.path : `${base}${item.path}`,
    })),
  };
}

export function buildFaqJsonLd(items: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function buildItemListJsonLd(
  name: string,
  items: Array<{ name: string; url: string; description?: string }>
) {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      url: item.url.startsWith("http") ? item.url : `${base}${item.url}`,
      name: item.name,
      ...(item.description ? { description: item.description } : {}),
    })),
  };
}

export function buildHackathonEventJsonLd(h: Partial<Hackathon> & { slug: string; name: string }) {
  const base = getSiteUrl();
  const url = `${base}/hackathons/${h.slug}`;
  const start = toDate(h.startDate)?.toISOString();
  const end = toDate(h.endDate)?.toISOString();
  const mode =
    h.mode === "offline"
      ? "https://schema.org/OfflineEventAttendanceMode"
      : h.mode === "hybrid"
        ? "https://schema.org/MixedEventAttendanceMode"
        : "https://schema.org/OnlineEventAttendanceMode";

  const status =
    h.status === "cancelled"
      ? "https://schema.org/EventCancelled"
      : "https://schema.org/EventScheduled";

  const location =
    h.mode === "offline"
      ? {
          "@type": "Place",
          name: h.venueName || h.city || "Event Venue",
          address: {
            "@type": "PostalAddress",
            addressLocality: h.city || "Global",
            addressCountry: h.country || "IN",
          },
        }
      : {
          "@type": "VirtualLocation",
          url,
        };

  const lowestMajor =
    h.isFree || !h.lowestTicketPriceInPaise
      ? 0
      : Math.round((h.lowestTicketPriceInPaise / 100) * 100) / 100;

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: h.name,
    description: h.summary || h.tagline || `${h.name} — Global hackathon hosted on HACKSYRA by Innovation Hacks.`,
    url,
    ...(start ? { startDate: start } : {}),
    ...(end ? { endDate: end } : {}),
    eventStatus: status,
    eventAttendanceMode: mode,
    location,
    image: [h.coverImage || h.logoImage || `${base}/opengraph-image`],
    organizer: {
      "@type": "Organization",
      name: h.organizerName || "Innovation Hacks Organizer",
      url,
    },
    offers: {
      "@type": "Offer",
      url: `${url}/register`,
      price: String(lowestMajor),
      priceCurrency: h.currency || "INR",
      availability:
        h.status === "registration_closed" || h.status === "completed"
          ? "https://schema.org/SoldOut"
          : "https://schema.org/InStock",
    },
  };
}
