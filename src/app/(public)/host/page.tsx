import type { Metadata } from "next";
import { HostClient } from "@/components/public/PublicViews";
import { buildBreadcrumbJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Host a Global Hackathon in Minutes",
  description:
    "Launch and manage your global hackathon on HACKSYRA with an 8-step builder, Razorpay global tickets, QR check-ins, weighted judging rubrics, and automated payouts.",
  path: "/host",
  keywords: [
    "host global hackathon",
    "hackathon organizer platform",
    "run online hackathon",
    "hackathon management software",
  ],
});

export default function HostPage() {
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Host a Hackathon", path: "/host" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs) }}
      />
      <HostClient />
    </>
  );
}
