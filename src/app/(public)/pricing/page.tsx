import type { Metadata } from "next";
import { PricingClient } from "@/components/public/PublicViews";
import { buildBreadcrumbJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Pricing & Transparent Organizer Payouts",
  description:
    "100% free for students and builders. Free Mode hosting with ₹0 fee, or Paid Razorpay tickets with ₹3 flat GST and 2% platform fee (98% ticket payout to organizers).",
  path: "/pricing",
  keywords: ["hackathon platform pricing", "free hackathon hosting", "organizer ticket payouts"],
});

export default function PricingPage() {
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Pricing", path: "/pricing" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs) }}
      />
      <PricingClient />
    </>
  );
}
