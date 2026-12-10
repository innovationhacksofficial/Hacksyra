import type { Metadata } from "next";
import { AboutClient } from "@/components/public/PublicViews";
import { buildBreadcrumbJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "About HACKSYRA — Global Innovation Platform",
  description:
    "HACKSYRA by Innovation Hacks is the global 1st hackathon & innovation platform uniting live event hosting, team matching, transparent judging, and verified builder portfolios.",
  path: "/about",
  keywords: ["about HACKSYRA", "Innovation Hacks ecosystem", "global innovation platform"],
});

export default function AboutPage() {
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "About", path: "/about" },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs) }}
      />
      <AboutClient />
    </>
  );
}
