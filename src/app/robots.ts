import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

const PUBLIC_ALLOW = [
  "/",
  "/hackathons",
  "/projects",
  "/builders",
  "/leaderboard",
  "/compare",
  "/host",
  "/pricing",
  "/about",
  "/resources",
  "/help",
  "/contact",
  "/privacy",
  "/terms",
  "/refunds",
  "/u/",
  "/llms.txt",
  "/llms-full.txt",
];

const PRIVATE_DISALLOW = [
  "/api/",
  "/dashboard/",
  "/organizer/",
  "/admin/",
  "/judge/",
  "/onboarding",
  "/login",
  "/signup",
  "/forgot-password",
  "/verify-email",
  "/hackathons/*/register",
];

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  const allowAiTraining = process.env.ALLOW_AI_TRAINING_CRAWLERS === "true";

  return {
    rules: [
      {
        userAgent: "*",
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
      // Explicitly allow AI Search & Answer-Engine retrieval crawlers
      {
        userAgent: [
          "OAI-SearchBot",
          "ChatGPT-User",
          "PerplexityBot",
          "Perplexity-User",
          "Claude-SearchBot",
          "ClaudeBot",
          "MistralBot",
          "DuckAssistBot",
          "Applebot",
          "Applebot-Extended",
        ],
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
      // Separate policy for general AI model training crawlers (controlled via env var)
      {
        userAgent: ["GPTBot", "CCBot", "Google-Extended", "Bytespider"],
        ...(allowAiTraining
          ? { allow: PUBLIC_ALLOW, disallow: PRIVATE_DISALLOW }
          : { disallow: ["/"] }),
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
