import type { Metadata } from "next";
import { HelpClient } from "@/components/public/PublicViews";
import { buildBreadcrumbJsonLd, buildFaqJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Help Center & FAQ",
  description:
    "Answers for hackathon builders, organizers, and judges on HACKSYRA — tickets, QR check-ins, team invites, scoring rubrics, and payouts.",
  path: "/help",
});

const HELP_FAQS = [
  {
    q: "How does hackathon hosting work on HACKSYRA?",
    a: "Organizers build a hackathon across 8 autosaved steps—covering dates, rules, prizes, judging rubrics, starter kit emails, and ticket pricing—and launch live immediately.",
  },
  {
    q: "How do participant tickets and QR check-ins work?",
    a: "Confirmed registrants receive a tamper-proof QR ticket in their Dashboard under Tickets. Organizers scan it inside Organizer Console → Participants.",
  },
  {
    q: "How do judges score projects without bias?",
    a: "Organizers set weighted rubrics totaling 100% and can enable Blind Judging to hide team names and member details during evaluation.",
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
      <HelpClient />
    </>
  );
}
