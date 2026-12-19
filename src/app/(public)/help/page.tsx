import type { Metadata } from "next";
import { HelpClient } from "@/components/public/PublicViews";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import { buildBreadcrumbJsonLd, buildFaqJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";

export async function generateMetadata(): Promise<Metadata> {
  const override = await getSeoOverride("page", "/help");
  return pageMetadata({
    title: override?.metaTitle || "Help Center & FAQ — Hackathons, Hosting & Certificates",
    description:
      override?.metaDescription ||
      "Direct answers to common questions on participating, hosting free hackathons, Razorpay payouts, judging rubrics, and QR-verified certificates on HACKSYRA.",
    path: override?.canonicalUrl || "/help",
    image: override?.ogImage || undefined,
    noIndex: Boolean(override?.noIndex),
  });
}

const HELP_FAQS = [
  {
    q: "What is HACKSYRA?",
    a: "HACKSYRA is a global hackathon discovery, team collaboration, judging, and event hosting platform operated by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED.",
  },
  {
    q: "How do I participate in a hackathon?",
    a: "Create a free account, browse live events on /hackathons, register solo or with a team, submit your project before the submission deadline, and access your verified certificate after winners are announced.",
  },
  {
    q: "Where can I find upcoming online hackathons?",
    a: "Browse /hackathons with the Online filter or visit /hackathons/discover/online-hackathons to view active virtual events worldwide.",
  },
  {
    q: "How can I organize a hackathon?",
    a: "Open /host and use the 8-step autosaved wizard covering basics, rules, location, timeline, judging panel, prizes, starter kit emails, and publish settings. Events go live immediately at ₹0 listing cost.",
  },
  {
    q: "Can colleges host hackathons on HACKSYRA?",
    a: "Yes. Colleges, student clubs, and faculty coordinators can host online, hybrid, or in-person hackathons with zero listing fees, QR check-in passes, weighted rubrics, and verifiable certificates.",
  },
  {
    q: "How do hackathon prizes and payouts work?",
    a: "Free hackathons have zero fees. For paid tickets processed via Razorpay, ₹3 flat GST is added at checkout and a 2% platform fee applies—settling 98% of ticket revenue to the organizer.",
  },
  {
    q: "Can beginners participate in hackathons?",
    a: "Yes. Many events welcome beginners and solo participants. Teams benefit from designers, researchers, writers, and developers alike.",
  },
  {
    q: "How do hackathon certificates work?",
    a: "When winners are announced, HACKSYRA automatically issues permanent lightweight verification records for confirmed/checked-in participants and winners. Recipients download PDFs dynamically with a QR code pointing to /verify/[serial].",
  },
  {
    q: "How do judges score projects without bias?",
    a: "Organizers configure weighted rubrics totaling 100% and can enable Blind Judging to hide team names and member details during evaluation.",
  },
];

export default function HelpPage() {
  const schemas = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Help Center", path: "/help" },
    ]),
    buildFaqJsonLd(HELP_FAQS),
  ];

  return (
    <>
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}
      <div className="container-app pt-6">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Help Center & FAQ" }]} />
      </div>
      <HelpClient />
    </>
  );
}
