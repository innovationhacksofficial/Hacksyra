import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { HomeHero } from "@/components/home/HomeHero";
import { LiveHackathonSections } from "@/components/home/LiveHackathonSections";
import { HowHostingWorks } from "@/components/home/HowHostingWorks";
import {
  OrganizersMarquee,
  LiveTestimonials,
  FaqAndFinalCta,
} from "@/components/home/HomeSections";
import {
  buildFaqJsonLd,
  buildHowToJsonLd,
  buildItemListJsonLd,
  buildSpeakableJsonLd,
  buildWebPageJsonLd,
  getActiveSeoYears,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";

export const revalidate = 120;

export async function generateMetadata(): Promise<Metadata> {
  const { current, next } = getActiveSeoYears();
  const override = await getSeoOverride("page", "/");
  return pageMetadata({
    title:
      override?.metaTitle ||
      `HACKSYRA — Global Level's First Hackathon Platform (${current} & ${next}) | Discover, Build & Host`,
    description:
      override?.metaDescription ||
      "HACKSYRA by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED is a global level's first hackathon platform. Discover online & global hackathons, build in teams, showcase projects, earn QR-verified certificates, and host events in minutes.",
    path: override?.canonicalUrl || "/",
    image: override?.ogImage || undefined,
    noIndex: Boolean(override?.noIndex),
    keywords: override?.keywords ?? [
      `hackathons ${current}`,
      `hackathons ${next}`,
      "upcoming hackathons",
      "online hackathons",
      "global hackathons",
      "hackathon hosting platform",
    ],
  });
}

const HOME_FAQS = [
  {
    q: "What is HACKSYRA?",
    a: "HACKSYRA is a global hackathon discovery, team collaboration, judging, and event hosting platform operated by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED.",
  },
  {
    q: "How do I participate in a hackathon on HACKSYRA?",
    a: "Create a free account, browse upcoming hackathons on /hackathons, register solo or with a team, submit your project while the submission window is open, and receive verified certificates after winners are announced.",
  },
  {
    q: "How can I organize a hackathon?",
    a: "Anyone can build and publish a live hackathon across 8 autosaved steps—covering dates, rules, prizes, judging panels, starter kit emails, and free or Razorpay-powered tickets.",
  },
  {
    q: "Can colleges host hackathons on HACKSYRA?",
    a: "Yes. Colleges, universities, student clubs, startups, and enterprises can host online, hybrid, or in-person hackathons with QR check-in passes, weighted rubrics, and automated verifiable certificates.",
  },
  {
    q: "Is HACKSYRA free for students and beginners?",
    a: "Yes. Creating a builder profile, discovering free hackathons, forming teams, submitting projects, and earning permanent QR-verified certificates is completely free.",
  },
  {
    q: "How do hackathon prizes and payouts work?",
    a: "Organizers display cash and non-cash prize totals transparently. Paid registration tickets use Razorpay checkout with a ₹3 flat GST and 2% platform fee (98% ticket payout to the organizer).",
  },
];

export default async function HomePage() {
  const featuredList: Array<{ name: string; url: string; description?: string }> = [];
  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("isListed", "==", true)
        .select("name", "slug", "summary", "tagline")
        .limit(12)
        .get();
      for (const d of snap.docs) {
        const data = d.data() as { name?: string; slug?: string; summary?: string; tagline?: string };
        if (data.name && data.slug) {
          featuredList.push({
            name: data.name,
            url: `/hackathons/${data.slug}`,
            description: data.summary || data.tagline || undefined,
          });
        }
      }
    } catch {
      /* ignore SSR DB fetch failure */
    }
  }

  const schemas: unknown[] = [
    buildWebPageJsonLd({
      type: "WebPage",
      title: "HACKSYRA — Global Level's First Hackathon Platform",
      description:
        "Discover upcoming online and hybrid hackathons worldwide, team up with builders, earn QR-verified certificates, and host hackathons in minutes.",
      path: "/",
    }),
    buildFaqJsonLd(HOME_FAQS),
    buildHowToJsonLd({
      name: "How to Host a Hackathon on HACKSYRA",
      description:
        "Launch a free or paid online, hybrid, or in-person hackathon in minutes using HACKSYRA's 8-step wizard.",
      path: "/host",
      steps: [
        { name: "Create your event", text: "Configure basics, rules, schedules, starter kit emails, and custom registration questions in the 8-step autosaved wizard." },
        { name: "Add prizes & judges", text: "Set up prize slots, weighted judging rubrics totaling 100%, and invite judges with instant email onboarding." },
        { name: "Publish & reach builders", text: "Launch live to notify followers and enable QR tickets, team formation, and real-time team chat." },
        { name: "Run judging & payouts", text: "Evaluate submissions, publish official winners manually, auto-issue QR-verified certificates, and settle 98% of paid ticket revenue." },
      ],
    }),
    buildSpeakableJsonLd({
      url: "/",
      cssSelectors: ["h1", "section p"],
    }),
  ];
  if (featuredList.length > 0) {
    schemas.push(buildItemListJsonLd("Live Global Hackathons on HACKSYRA", featuredList));
  }

  return (
    <div className="bg-white">
      {schemas.map((schema, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
        />
      ))}
      <HomeHero />
      <OrganizersMarquee />
      <div className="cv-auto"><LiveHackathonSections /></div>
      <div className="cv-auto"><HowHostingWorks /></div>
      <div className="cv-auto"><LiveTestimonials /></div>
      <div className="cv-auto"><FaqAndFinalCta /></div>
    </div>
  );
}
