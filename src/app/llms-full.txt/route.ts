import { NextResponse } from "next/server";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toDate } from "@/lib/domain/dates";
import {
  BRAND_NAME,
  OFFICIAL_SOCIAL_LINKS,
  PARENT_COMPANY_LEGAL_NAME,
  PARENT_COMPANY_URL,
  SUPPORT_EMAIL,
  getSiteUrl,
} from "@/lib/seo";
import { getListingFeePaise } from "@/lib/server/payments";
import { formatMoney } from "@/lib/domain/money";
import { RESOURCE_ARTICLES } from "@/lib/content/resources";
import { DISCOVERY_HUBS } from "@/lib/content/discovery-hubs";

export const revalidate = 1800;

export async function GET() {
  const base = getSiteUrl();
  const listingFeePaise = await getListingFeePaise().catch(() => 0);
  const listingFeeSentence = listingFeePaise > 0 ? "A one-time listing fee of " + formatMoney(listingFeePaise) + " applies per event." : "Listing is currently free (₹0).";
  const sections: string[] = [
    `# ${BRAND_NAME} — Complete Machine-Readable Reference`,
    "",
    `Operated by: ${PARENT_COMPANY_LEGAL_NAME}`,
    `Official Company Website: ${PARENT_COMPANY_URL}`,
    `Platform URL: ${base}/`,
    `Support Contact: ${SUPPORT_EMAIL}`,
    "",
    "## Frequently Asked Questions (Direct Answers)",
    "",
    "### What is HACKSYRA?",
    `HACKSYRA is a global hackathon discovery, team collaboration, project showcase, judging, and event hosting platform operated by ${PARENT_COMPANY_LEGAL_NAME}.`,
    "",
    "### How do I participate in a hackathon on HACKSYRA?",
    `Create a free account at ${base}/signup, browse open events at ${base}/hackathons, click Register Now (solo or team), submit your project while the submission window is open, and receive verifiable certificates after winners are announced.`,
    "",
    "### How can I organize a hackathon?",
    `Visit ${base}/host and launch an event across 8 autosaved steps: Basics, Details & Rules, Location, Dates & Timeline, Judging Panel, Prizes & Sponsors, Starter Kit email, and Publish. ${listingFeeSentence}`,
    "",
    "### Can colleges and universities host hackathons on HACKSYRA?",
    "Yes. Colleges, student clubs, faculty coordinators, startups, and enterprises can host online, hybrid, or in-person hackathons with QR check-in tickets, weighted rubrics, and automated verifiable certificates.",
    "",
    "### How do hackathon prizes and payouts work?",
    "Organizers publish cash and non-cash prizes with optional estimated worth. For paid registration tiers processed via Razorpay, a ₹3 flat GST is added at checkout and a 2% platform fee applies (98% ticket revenue settles to the organizer).",
    "",
    "### Can beginners participate in hackathons?",
    "Yes. Many hackathons welcome beginners and solo participants. Teams benefit from designers, researchers, writers, and developers alike.",
    "",
    "### How do HACKSYRA verified certificates work?",
    `When an organizer publishes official winners, HACKSYRA issues permanent lightweight verification records for confirmed/checked-in participants and winners. Certificates generate PDFs dynamically with the participant name, organizer logo, announcement date, and a QR code linking to ${base}/verify/{serial}.`,
    "",
    "## Discovery Hubs",
    ...DISCOVERY_HUBS.map((h) => `- ${h.title} (${base}/hackathons/discover/${h.slug}): ${h.description}`),
    "",
    "## Platform Comparison (HACKSYRA vs Alternatives)",
    `Full comparison table: ${base}/compare`,
    "- Alternatives covered: Devpost, Devfolio, Unstop, HackerEarth, and MLH.",
    "- Differentiators: 8-step self-serve wizard (no sales call), built-in Razorpay ticketing with GST invoices and 98% ticket payout, weighted blind judging, phone-camera QR check-in scanner, real-time team chat, automatic QR-verified participation certificates on results date, and native /llms.txt + Event/FAQ/HowTo Schema.org markup.",
    "",
    "## Educational Guides & Tutorials",
    ...RESOURCE_ARTICLES.map((a) => [
      `### ${a.title}`,
      `URL: ${base}/resources/${a.slug}`,
      `Updated: ${a.updatedAt} | Category: ${a.category}`,
      a.intro,
      "",
    ].join("\n")),
  ];

  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("isListed", "==", true)
        .limit(50)
        .get();
      if (!snap.empty) {
        sections.push("## Public Hackathons Directory");
        for (const doc of snap.docs) {
          const d = doc.data() as {
            name?: string;
            slug?: string;
            summary?: string;
            tagline?: string;
            mode?: string;
            city?: string;
            country?: string;
            status?: string;
            organizerName?: string;
            startDate?: unknown;
            endDate?: unknown;
            registrationCloseDate?: unknown;
            isFree?: boolean;
          };
          if (!d.name || !d.slug) continue;
          sections.push(
            `### ${d.name}`,
            `URL: ${base}/hackathons/${d.slug}`,
            `Organizer: ${d.organizerName || "Organizer"} | Mode: ${d.mode || "online"}${d.city ? ` (${d.city})` : ""} | Status: ${d.status || "live"} | Entry: ${d.isFree === false ? "Paid" : "Free"}`,
            `Start: ${toDate(d.startDate as never)?.toISOString() || "TBA"} | End: ${toDate(d.endDate as never)?.toISOString() || "TBA"} | Reg Close: ${toDate(d.registrationCloseDate as never)?.toISOString() || "TBA"}`,
            d.summary || d.tagline || "",
            ""
          );
        }
      }
    } catch {
      /* ignore unreachable DB */
    }
  }

  sections.push(
    "## Verified External Profiles",
    ...Object.entries(OFFICIAL_SOCIAL_LINKS).map(([k, v]) => `- ${k}: ${v}`),
    ""
  );

  return new NextResponse(sections.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}
