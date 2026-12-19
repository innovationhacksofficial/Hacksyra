import type { Metadata } from "next";
import { ContactClient } from "@/components/public/PublicViews";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import {
  buildBreadcrumbJsonLd,
  buildWebPageJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import { getSeoOverride } from "@/lib/server/seo";

export async function generateMetadata(): Promise<Metadata> {
  const override = await getSeoOverride("page", "/contact");
  return pageMetadata({
    title: override?.metaTitle || "Contact HACKSYRA & Innovation Hacks",
    description:
      override?.metaDescription ||
      "Reach HACKSYRA (INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED) for hackathon hosting support, university partnerships, sponsorships, and billing inquiries.",
    path: override?.canonicalUrl || "/contact",
    image: override?.ogImage || undefined,
    noIndex: Boolean(override?.noIndex),
  });
}

export default function ContactPage() {
  const schemas = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Contact", path: "/contact" },
    ]),
    buildWebPageJsonLd({
      type: "ContactPage",
      title: "Contact HACKSYRA & Innovation Hacks",
      description: "Official support and partnership contact page for HACKSYRA.",
      path: "/contact",
    }),
  ];

  return (
    <>
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}
      <div className="container-app pt-6">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Contact" }]} />
      </div>
      <ContactClient />
    </>
  );
}
