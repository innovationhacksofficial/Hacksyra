import type { MetadataRoute } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toDate } from "@/lib/domain/dates";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();
  const now = new Date();
  const staticRoutes: Array<{ path: string; freq: "hourly" | "daily" | "weekly" | "monthly"; priority: number }> = [
    { path: "/", freq: "hourly", priority: 1.0 },
    { path: "/hackathons", freq: "hourly", priority: 0.95 },
    { path: "/host", freq: "daily", priority: 0.9 },
    { path: "/projects", freq: "daily", priority: 0.85 },
    { path: "/builders", freq: "daily", priority: 0.85 },
    { path: "/leaderboard", freq: "daily", priority: 0.85 },
    { path: "/pricing", freq: "weekly", priority: 0.8 },
    { path: "/about", freq: "weekly", priority: 0.75 },
    { path: "/resources", freq: "weekly", priority: 0.75 },
    { path: "/help", freq: "weekly", priority: 0.7 },
    { path: "/contact", freq: "monthly", priority: 0.65 },
    { path: "/privacy", freq: "monthly", priority: 0.4 },
    { path: "/terms", freq: "monthly", priority: 0.4 },
  ];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((r) => ({
    url: `${base}${r.path}`,
    lastModified: now,
    changeFrequency: r.freq,
    priority: r.priority,
  }));

  if (isAdminConfigured()) {
    try {
      const [hackSnap, profSnap] = await Promise.all([
        adminDb()
          .collection(COLLECTIONS.HACKATHONS)
          .where("isListed", "==", true)
          .limit(300)
          .get(),
        adminDb()
          .collection(COLLECTIONS.USER_PROFILES)
          .where("isPublic", "==", true)
          .limit(300)
          .get(),
      ]);

      for (const doc of hackSnap.docs) {
        const d = doc.data() as { slug?: string; updatedAt?: unknown };
        if (d.slug) {
          entries.push({
            url: `${base}/hackathons/${d.slug}`,
            lastModified: toDate(d.updatedAt as never) ?? now,
            changeFrequency: "daily",
            priority: 0.9,
          });
        }
      }

      for (const doc of profSnap.docs) {
        const d = doc.data() as { username?: string; updatedAt?: unknown };
        if (d.username) {
          entries.push({
            url: `${base}/u/${d.username}`,
            lastModified: toDate(d.updatedAt as never) ?? now,
            changeFrequency: "weekly",
            priority: 0.65,
          });
        }
      }
    } catch {
      /* ignore if DB unreachable at build */
    }
  }

  return entries;
}
