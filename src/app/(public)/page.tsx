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
  buildItemListJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 120;

export const metadata: Metadata = pageMetadata({
  title: "HACKSYRA — Global Innovation Platform & Global 1st Hackathon Ecosystem",
  description:
    "Join the global innovation platform by Innovation Hacks. Discover live online & hybrid hackathons worldwide, team up with builders, submit AI & Web3 projects, compete for global prizes, and launch hackathons in minutes.",
  path: "/",
  keywords: [
    "global innovation platform",
    "global 1st hackathon",
    "top hackathon platform",
    "live hackathons",
    "international coding challenges",
  ],
});

const HOME_FAQS = [
  {
    q: "What is HACKSYRA by Innovation Hacks?",
    a: "HACKSYRA is a global innovation platform and hackathon ecosystem enabling students, developers, colleges, startups, and enterprises to discover, join, judge, and host hackathons worldwide in real time.",
  },
  {
    q: "How can organizers host a global hackathon on HACKSYRA?",
    a: "Anyone can build and publish a live hackathon across 8 guided steps—configuring registration tickets, 3D prize showcases, Brevo judge invitations, starter kit emails, and automated winner announcements.",
  },
  {
    q: "Is HACKSYRA free for students and builders?",
    a: "Yes. Creating a builder profile, forming teams, discovering open global hackathons, submitting projects, and earning verified certificates is completely free for participants.",
  },
];

export default async function HomePage() {
  const featuredList: Array<{ name: string; url: string; description?: string }> = [];
  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("isListed", "==", true)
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

  const schemas: unknown[] = [buildFaqJsonLd(HOME_FAQS)];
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
