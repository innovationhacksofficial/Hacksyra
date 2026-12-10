import type { Metadata } from "next";
import { ContactClient } from "@/components/public/PublicViews";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Contact HACKSYRA & Innovation Hacks",
  description:
    "Reach the HACKSYRA & Innovation Hacks team for global hackathon hosting support, enterprise sponsorships, and partnerships.",
  path: "/contact",
});

export default function ContactPage() {
  return <ContactClient />;
}
