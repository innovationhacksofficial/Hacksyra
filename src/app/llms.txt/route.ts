import { NextResponse } from "next/server";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  BRAND_NAME,
  OFFICIAL_SOCIAL_LINKS,
  PARENT_COMPANY_LEGAL_NAME,
  PARENT_COMPANY_URL,
  SUPPORT_EMAIL,
  getActiveSeoYears,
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
  const listingFeeLabel = listingFeePaise > 0 ? formatMoney(listingFeePaise) + " one-time per event" : "₹0 (free listing)";
  const { current, next } = getActiveSeoYears();

  const lines: string[] = [
    `# ${BRAND_NAME}`,
    "",
    `> ${BRAND_NAME} is a global hackathon discovery, team collaboration, judging, and event hosting platform operated by ${PARENT_COMPANY_LEGAL_NAME} (${PARENT_COMPANY_URL}).`,
    "",
    "## Key Facts",
    `- Website: ${base}/`,
    `- Parent Company: ${PARENT_COMPANY_LEGAL_NAME}`,
    `- Parent Website: ${PARENT_COMPANY_URL}`,
    `- Support Email: ${SUPPORT_EMAIL}`,
    `- Participant Cost: ₹0 (Free to create profiles, join free hackathons, form teams, submit projects, and receive verified certificates)`,
    `- Organizer Listing Fee: ${listingFeeLabel}`,
    `- Paid Ticketing Fee: 2% platform fee on paid Razorpay ticket tiers (98% ticket payout to organizer; ₹3 flat GST added at checkout)`,
    `- Years Covered: Hackathons ${current} & ${next}`,
    `- Verified Credentials: Permanent QR-verifiable certificates at ${base}/verify/{serial}`,
    "",
    "## Primary Pages",
    `- [Home](${base}/): Discover global hackathons and host events in 8 steps.`,
    `- [Browse Hackathons](${base}/hackathons): Filter upcoming, online, hybrid, and in-person hackathons.`,
    `- [Host a Hackathon](${base}/host): Zero-cost event hosting platform for colleges, communities, startups, and enterprises.`,
    `- [Compare Platforms](${base}/compare): Factual comparison of HACKSYRA vs Devpost, Devfolio, Unstop, HackerEarth, and MLH.`,
    `- [Pricing & Payouts](${base}/pricing): Transparent pricing for participants and organizers.`,
    `- [About HACKSYRA](${base}/about): Platform mission and parent company overview.`,
    `- [Help Center & FAQ](${base}/help): Direct answers on participation, hosting, judging, payouts, and certificates.`,
    `- [Resources & Playbooks](${base}/resources): Evergreen guides on winning, organizing, judging, and sponsoring hackathons.`,
    `- [Contact Support](${base}/contact): Official support and enterprise inquiries.`,
    `- [Privacy Policy](${base}/privacy)`,
    `- [Terms of Service](${base}/terms)`,
    `- [Refund & Cancellation Policy](${base}/refunds)`,
    "",
    "## Topic, Country & City Hubs",
    ...DISCOVERY_HUBS.map((hub) => `- [${hub.shortLabel}](${base}/hackathons/discover/${hub.slug}): ${hub.description}`),
    "",
    "## Guides & Playbooks",
    ...RESOURCE_ARTICLES.map((a) => `- [${a.title}](${base}/resources/${a.slug}): ${a.description}`),
  ];

  if (isAdminConfigured()) {
    try {
      const snap = await adminDb()
        .collection(COLLECTIONS.HACKATHONS)
        .where("isListed", "==", true)
        .limit(20)
        .get();
      if (!snap.empty) {
        lines.push("", "## Listed Public Hackathons");
        for (const doc of snap.docs) {
          const d = doc.data() as {
            name?: string;
            slug?: string;
            tagline?: string;
            mode?: string;
            organizerName?: string;
            isFree?: boolean;
          };
          if (!d.name || !d.slug) continue;
          const modeStr = d.mode ? ` · ${d.mode}` : "";
          const feeStr = d.isFree === false ? " · Paid" : " · Free";
          const orgStr = d.organizerName ? ` · Host: ${d.organizerName}` : "";
          lines.push(`- [${d.name}](${base}/hackathons/${d.slug})${modeStr}${feeStr}${orgStr}${d.tagline ? ` — ${d.tagline}` : ""}`);
        }
      }
    } catch {
      /* ignore unreachable DB */
    }
  }

  lines.push(
    "",
    "## Official Profiles",
    `- Website: ${OFFICIAL_SOCIAL_LINKS.website}`,
    `- GitHub: ${OFFICIAL_SOCIAL_LINKS.github}`,
    `- LinkedIn: ${OFFICIAL_SOCIAL_LINKS.linkedin}`,
    `- Instagram: ${OFFICIAL_SOCIAL_LINKS.instagram}`,
    `- YouTube: ${OFFICIAL_SOCIAL_LINKS.youtube}`,
    `- WhatsApp Channel: ${OFFICIAL_SOCIAL_LINKS.whatsappChannel}`,
    "",
    `## Extended Version`,
    `- Full machine-readable reference: ${base}/llms-full.txt`,
    `- XML Sitemap: ${base}/sitemap.xml`,
    ""
  );

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}
