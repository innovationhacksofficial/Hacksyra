import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Global Builders & Students Directory",
  description:
    "Discover developers, designers, AI builders, students looking for teams, and hackathon organizers across India and the world on HACKSYRA.",
  path: "/builders",
  keywords: ["hackathon builders", "find hackathon teammates", "developer directory", "student innovators"],
});

export default function BuildersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
