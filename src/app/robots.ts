import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/hackathons",
          "/projects",
          "/builders",
          "/leaderboard",
          "/host",
          "/pricing",
          "/about",
          "/resources",
          "/help",
          "/contact",
          "/u/",
        ],
        disallow: [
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
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
