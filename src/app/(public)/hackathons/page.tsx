import { Suspense } from "react";
import type { Metadata } from "next";
import { HackathonsDiscovery } from "@/components/hackathons/HackathonsDiscovery";
import { CardSkeleton } from "@/components/ui";
import { buildBreadcrumbJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Discover Global Hackathons",
  description:
    "Explore live, upcoming, online, and hybrid global hackathons on HACKSYRA — the global innovation platform. Filter by AI, Web3, FinTech, Open Innovation, and prize pools.",
  path: "/hackathons",
  keywords: [
    "discover global hackathons",
    "online hackathons 2026",
    "live coding competitions",
    "AI hackathons",
    "Web3 hackathons",
  ],
});

export default function HackathonsPage() {
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Discover Hackathons", path: "/hackathons" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs) }}
      />
      <Suspense
        fallback={
          <div className="container-app py-10 grid grid-cols-1 md:grid-cols-3 gap-5">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        }
      >
        <HackathonsDiscovery />
      </Suspense>
    </>
  );
}
