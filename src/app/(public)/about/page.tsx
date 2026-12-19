import type { Metadata } from "next";
import { AboutClient } from "@/components/public/PublicViews";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import {
  buildBreadcrumbJsonLd,
  buildWebPageJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";

export async function generateMetadata(): Promise<Metadata> {
  const override = await getSeoOverride("page", "/about");
  return pageMetadata({
    title: override?.metaTitle || "About HACKSYRA — Innovation Hacks Global Ecosystem",
    description:
      override?.metaDescription ||
      "HACKSYRA, operated by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED, connects students, developers, colleges, startups, and enterprises through live hackathons worldwide.",
    path: override?.canonicalUrl || "/about",
    image: override?.ogImage || undefined,
    noIndex: Boolean(override?.noIndex),
    keywords: override?.keywords ?? [
      "about HACKSYRA",
      "INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED",
      "global innovation platform",
    ],
  });
}

export default function AboutPage() {
  const schemas = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "About", path: "/about" },
    ]),
    buildWebPageJsonLd({
      type: "AboutPage",
      title: "About HACKSYRA",
      description:
        "Learn about HACKSYRA and its parent company INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED.",
      path: "/about",
    }),
  ];

  return (
    <>
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}
      <div className="container-app pt-6">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "About" }]} />
      </div>
      <AboutClient />
    </>
  );
}
