import type { Metadata } from "next";
import { toDate } from "@/lib/domain/dates";
import type { Hackathon } from "@/types";

export const DEFAULT_SITE_URL = "https://hacksyra.innovationhacks.in";
export const BRAND_NAME = "HACKSYRA";
export const PARENT_COMPANY_LEGAL_NAME = "INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED";
export const PARENT_COMPANY_SHORT = "Innovation Hacks";
export const PARENT_COMPANY_URL = "https://innovationhacks.in";
export const SUPPORT_EMAIL = "support@innovationhacks.in";

export const OFFICIAL_SOCIAL_LINKS = {
  website: PARENT_COMPANY_URL,
  github: "https://github.com/innovationhacksofficial",
  linkedin: "https://www.linkedin.com/company/innovation-hacks-global/",
  instagram: "https://www.instagram.com/innovationhacks.in/",
  youtube: "https://www.youtube.com/@innovation_hacks/",
  whatsappChannel: "https://www.whatsapp.com/channel/0029Vb8v6oNEAKWFnQ2SIl16",
} as const;

export function getActiveSeoYears(): { current: number; next: number } {
  const current = new Date().getUTCFullYear();
  return { current, next: current + 1 };
}

export function getSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(appUrl)) {
    return appUrl.replace(/\/$/, "");
  }
  return DEFAULT_SITE_URL;
}

export function getGlobalSeoKeywords(): string[] {
  const { current, next } = getActiveSeoYears();
  return [
    "HACKSYRA",
    "Innovation Hacks",
    PARENT_COMPANY_LEGAL_NAME,
    `hackathons ${current}`,
    `hackathons ${next}`,
    "upcoming hackathons",
    "online hackathons",
    "global hackathons",
    "hackathons in India",
    "international hackathons",
    "AI hackathons",
    "coding competitions",
    "student hackathons",
    "free hackathons",
    "hackathons with cash prizes",
    "hackathon registration platform",
    "hackathon hosting platform",
    "hackathon management software",
    "organize a hackathon",
    "hackathon platform for colleges",
    "virtual hackathon platform",
    "global innovation platform",
    "hackathon team finder",
    "verified hackathon certificates",
  ];
}

/** Backwards-compatible static export for modules referencing GLOBAL_SEO_KEYWORDS. */
export const GLOBAL_SEO_KEYWORDS: string[] = getGlobalSeoKeywords();

export function pageMetadata(opts: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  image?: string;
  noIndex?: boolean;
  noFollow?: boolean;
  ogType?: "website" | "article" | "profile";
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
}): Metadata {
  const base = getSiteUrl();
  const canonicalUrl = opts.path.startsWith("http")
    ? opts.path
    : `${base}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;
  const ogImage = opts.image
    ? opts.image.startsWith("http")
      ? opts.image
      : `${base}${opts.image.startsWith("/") ? opts.image : `/${opts.image}`}`
    : `${base}/opengraph-image`;

  const ogType = opts.ogType ?? "website";
  const openGraph: Metadata["openGraph"] =
    ogType === "article"
      ? {
          type: "article",
          locale: "en_US",
          alternateLocale: ["en_IN", "en_GB"],
          siteName: "HACKSYRA — Global Innovation Platform",
          title: opts.title,
          description: opts.description,
          url: canonicalUrl,
          ...(opts.publishedTime ? { publishedTime: opts.publishedTime } : {}),
          ...(opts.modifiedTime ? { modifiedTime: opts.modifiedTime } : {}),
          ...(opts.authors?.length ? { authors: opts.authors } : {}),
          images: [{ url: ogImage, width: 1200, height: 630, alt: opts.title }],
        }
      : {
          type: ogType,
          locale: "en_US",
          alternateLocale: ["en_IN", "en_GB"],
          siteName: "HACKSYRA — Global Innovation Platform",
          title: opts.title,
          description: opts.description,
          url: canonicalUrl,
          images: [{ url: ogImage, width: 1200, height: 630, alt: opts.title }],
        };

  return {
    title: opts.title,
    description: opts.description,
    keywords: Array.from(new Set([...(opts.keywords ?? []), ...getGlobalSeoKeywords()])),
    alternates: { canonical: canonicalUrl },
    ...(opts.noIndex
      ? { robots: { index: false, follow: opts.noFollow === false ? true : false } }
      : {}),
    openGraph,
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
    "@id": `${base}/#organization`,
    name: PARENT_COMPANY_SHORT,
    legalName: PARENT_COMPANY_LEGAL_NAME,
    alternateName: ["HACKSYRA", "Innovation Hacks Global Ecosystem", "Innovation Hacks Global Platform"],
    slogan: "Global Level's First Hackathon & Innovation Platform",
    url: PARENT_COMPANY_URL,
    logo: {
      "@type": "ImageObject",
      url: `${base}/logos/ih_logo.png`,
      width: 512,
      height: 512,
    },
    email: SUPPORT_EMAIL,
    areaServed: {
      "@type": "Place",
      name: "Worldwide",
    },
    knowsAbout: [
      "Global Hackathons",
      "Online Hackathons",
      "AI & Machine Learning Hackathons",
      "Student Coding Competitions",
      "Hackathon Hosting & Management Software",
      "QR-Verified Digital Certificates",
      "Weighted & Blind Judging Systems",
      "Razorpay Event Ticketing",
    ],
    description:
      "HACKSYRA, operated by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED, is a global level's first hackathon and innovation platform enabling students, developers, colleges, startups, and enterprises to discover, join, judge, and host hackathons worldwide.",
    contactPoint: {
      "@type": "ContactPoint",
      email: SUPPORT_EMAIL,
      contactType: "customer support",
      areaServed: "Worldwide",
      availableLanguage: ["English"],
    },
    sameAs: Object.values(OFFICIAL_SOCIAL_LINKS),
  };
}

export function buildWebsiteJsonLd() {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: "HACKSYRA — Global Innovation & Hackathon Platform",
    alternateName: BRAND_NAME,
    url: base,
    publisher: { "@id": `${base}/#organization` },
    inLanguage: "en",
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
    "@type": "SoftwareApplication",
    "@id": `${base}/#app`,
    name: BRAND_NAME,
    url: base,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    featureList: [
      "8-step autosaved hackathon creation wizard",
      "Free & Razorpay-powered paid registration ticketing with GST invoices",
      "15-minute seat reservations and coupon code management",
      "Team formation, invite codes, and real-time team chat",
      "Weighted & blind judging rubrics with conflict-of-interest checks",
      "QR ticket generation and phone-camera check-in scanner",
      "Automatic participation certificates on results date with QR verification",
      "Live leaderboards, public project galleries, and verified builder profiles",
      "AI-readable /llms.txt, /llms-full.txt, and Schema.org Event structured data",
    ],
    description:
      "Global hackathon management and discovery platform with an 8-step event builder, free or Razorpay-powered registrations, team matching, judging rubrics, winner announcements, and permanent QR-verified certificates.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "INR",
      description: "Free for participants. See /pricing for organizer listing fees.",
    },
    publisher: { "@id": `${base}/#organization` },
  };
}

export function buildHowToJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  steps: Array<{ name: string; text: string }>;
}) {
  const base = getSiteUrl();
  const url = opts.path.startsWith("http")
    ? opts.path
    : `${base}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: opts.name,
    description: opts.description,
    url,
    step: opts.steps.map((s, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      name: s.name,
      text: s.text,
    })),
  };
}

export function buildSpeakableJsonLd(opts: {
  url: string;
  cssSelectors: string[];
}) {
  const base = getSiteUrl();
  const fullUrl = opts.url.startsWith("http")
    ? opts.url
    : `${base}${opts.url.startsWith("/") ? opts.url : `/${opts.url}`}`;
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    url: fullUrl,
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: opts.cssSelectors,
    },
  };
}

export function buildWebPageJsonLd(opts: {
  type?: "WebPage" | "AboutPage" | "ContactPage" | "CollectionPage";
  title: string;
  description: string;
  path: string;
  dateModified?: string;
}) {
  const base = getSiteUrl();
  const url = opts.path.startsWith("http")
    ? opts.path
    : `${base}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;
  return {
    "@context": "https://schema.org",
    "@type": opts.type ?? "WebPage",
    name: opts.title,
    description: opts.description,
    url,
    isPartOf: { "@id": `${base}/#website` },
    about: { "@id": `${base}/#organization` },
    ...(opts.dateModified ? { dateModified: opts.dateModified } : {}),
  };
}

export function buildArticleJsonLd(opts: {
  type?: "Article" | "BlogPosting";
  title: string;
  description: string;
  path: string;
  authorName: string;
  publishedAt: string;
  updatedAt: string;
  keywords?: string[];
  image?: string;
}) {
  const base = getSiteUrl();
  const url = opts.path.startsWith("http")
    ? opts.path
    : `${base}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;
  const image = opts.image
    ? opts.image.startsWith("http")
      ? opts.image
      : `${base}${opts.image}`
    : `${base}/opengraph-image`;
  return {
    "@context": "https://schema.org",
    "@type": opts.type ?? "BlogPosting",
    headline: opts.title,
    description: opts.description,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    image: [image],
    datePublished: opts.publishedAt,
    dateModified: opts.updatedAt,
    author: {
      "@type": "Organization",
      name: opts.authorName,
      url: PARENT_COMPANY_URL,
    },
    publisher: { "@id": `${base}/#organization` },
    ...(opts.keywords?.length ? { keywords: opts.keywords.join(", ") } : {}),
    inLanguage: "en",
  };
}

export function buildPersonJsonLd(opts: {
  name: string;
  username: string;
  bio?: string;
  image?: string;
  sameAs?: string[];
}) {
  const base = getSiteUrl();
  const url = `${base}/u/${opts.username}`;
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: opts.name,
    alternateName: `@${opts.username}`,
    url,
    ...(opts.bio ? { description: opts.bio } : {}),
    ...(opts.image ? { image: opts.image } : {}),
    ...(opts.sameAs?.length ? { sameAs: opts.sameAs } : {}),
  };
}

export function buildVideoObjectJsonLd(opts: {
  name: string;
  description: string;
  thumbnailUrl?: string;
  embedUrl: string;
  uploadDate?: string;
}) {
  const base = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: opts.name,
    description: opts.description,
    thumbnailUrl: [opts.thumbnailUrl || `${base}/opengraph-image`],
    embedUrl: opts.embedUrl,
    ...(opts.uploadDate ? { uploadDate: opts.uploadDate } : {}),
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
  const regClose = toDate(h.registrationCloseDate)?.toISOString();
  const regOpen = toDate(h.registrationOpenDate)?.toISOString();

  const attendanceMode =
    h.mode === "offline"
      ? "https://schema.org/OfflineEventAttendanceMode"
      : h.mode === "hybrid"
        ? "https://schema.org/MixedEventAttendanceMode"
        : "https://schema.org/OnlineEventAttendanceMode";

  const status =
    h.status === "cancelled"
      ? "https://schema.org/EventCancelled"
      : String(h.status) === "postponed"
        ? "https://schema.org/EventPostponed"
        : "https://schema.org/EventScheduled";

  const physicalPlace = {
    "@type": "Place",
    name: h.venueName || h.city || "Event Venue",
    address: {
      "@type": "PostalAddress",
      ...(h.city ? { addressLocality: h.city } : {}),
      addressCountry: h.country || "IN",
    },
  };
  const virtualPlace = {
    "@type": "VirtualLocation",
    url,
  };
  const location =
    h.mode === "offline"
      ? physicalPlace
      : h.mode === "hybrid"
        ? [physicalPlace, virtualPlace]
        : virtualPlace;

  const lowestMajor =
    h.isFree || !h.lowestTicketPriceInPaise
      ? 0
      : Math.round((h.lowestTicketPriceInPaise / 100) * 100) / 100;

  const isClosed =
    h.status === "registration_closed" ||
    h.status === "judging" ||
    h.status === "results_announced" ||
    h.status === "completed" ||
    h.status === "archived" ||
    h.status === "cancelled";

  const schemaTypes = h.studentsOnly ? ["Event", "EducationEvent"] : "Event";

  return {
    "@context": "https://schema.org",
    "@type": schemaTypes,
    name: h.name,
    description:
      h.summary ||
      h.tagline ||
      `${h.name} — Hackathon hosted on HACKSYRA by ${h.organizerName || PARENT_COMPANY_SHORT}.`,
    url,
    inLanguage: "en",
    keywords: Array.from(
      new Set([h.category, ...(h.themes ?? []), ...(h.technologies ?? [])].filter(Boolean))
    ).join(", "),
    audience: {
      "@type": "Audience",
      audienceType: h.studentsOnly
        ? "Students & University Developers"
        : "Developers, Students, Designers & Innovators Worldwide",
    },
    ...(start ? { startDate: start } : {}),
    ...(end ? { endDate: end } : {}),
    eventStatus: status,
    eventAttendanceMode: attendanceMode,
    location,
    isAccessibleForFree: Boolean(h.isFree || lowestMajor === 0),
    ...(h.registrationCapacity && h.registrationCapacity > 0
      ? { maximumAttendeeCapacity: h.registrationCapacity }
      : {}),
    image: [h.coverImage || h.logoImage || `${base}/opengraph-image`],
    organizer: {
      "@type": "Organization",
      name: h.organizerName || PARENT_COMPANY_SHORT,
      url,
      ...(h.organizerPhotoURL ? { logo: h.organizerPhotoURL } : {}),
    },
    offers: {
      "@type": "Offer",
      url: `${url}/register`,
      price: String(lowestMajor),
      priceCurrency: h.currency || "INR",
      ...(regOpen ? { validFrom: regOpen } : {}),
      ...(regClose ? { validThrough: regClose } : {}),
      availability: isClosed
        ? "https://schema.org/SoldOut"
        : "https://schema.org/InStock",
    },
  };
}
