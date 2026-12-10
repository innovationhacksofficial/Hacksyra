import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Global Hackathon Leaderboard & Winners",
  description:
    "Live global builder rankings on HACKSYRA scored by hackathon wins, judge evaluation ratings, shipped projects, and active event participation.",
  path: "/leaderboard",
  keywords: ["hackathon leaderboard", "top hackathon winners", "global developer rankings"],
});

export default function LeaderboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
