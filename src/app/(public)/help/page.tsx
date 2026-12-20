import type { Metadata } from "next";
import { HelpClient } from "@/components/public/PublicViews";
import { buildBreadcrumbJsonLd, buildFaqJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";
import { HELP_FAQS } from "@/lib/content/help-faqs";

export const revalidate = 1800;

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
