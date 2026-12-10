import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Hackathon Projects Showcase",
  description:
    "Explore AI, Web3, Cloud, FinTech, and open-source hackathon project submissions built by global teams on HACKSYRA.",
  path: "/projects",
  keywords: ["hackathon projects", "AI hackathon submissions", "student coding projects"],
});

export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
