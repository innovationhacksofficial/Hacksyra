import type { MetadataRoute } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toDate } from "@/lib/domain/dates";
import { getSiteUrl } from "@/lib/seo";
import { RESOURCE_ARTICLES } from "@/lib/content/resources";
import { DISCOVERY_HUBS } from "@/lib/content/discovery-hubs";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();
  const now = new Date();

  const staticRoutes: Array<{ path: string; freq: "hourly" | "daily" | "weekly" | "monthly"; priority: number }> = [
    { path: "/", freq: "hourly", priority: 1.0 },
    { path: "/hackathons", freq: "hourly", priority: 0.95 },
    { path: "/host", freq: "daily", priority: 0.9 },
    { path: "/compare", freq: "weekly", priority: 0.9 },
    { path: "/projects", freq: "daily", priority: 0.85 },
    { path: "/builders", freq: "daily", priority: 0.8 },
    { path: "/leaderboard", freq: "daily", priority: 0.8 },
    { path: "/pricing", freq: "weekly", priority: 0.8 },
    { path: "/about", freq: "weekly", priority: 0.75 },
    { path: "/resources", freq: "weekly", priority: 0.85 },
    { path: "/help", freq: "weekly", priority: 0.75 },
    { path: "/contact", freq: "monthly", priority: 0.65 },
    { path: "/privacy", freq: "monthly", priority: 0.4 },
    { path: "/terms", freq: "monthly", priority: 0.4 },
    { path: "/refunds", freq: "monthly", priority: 0.45 },
  ];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((r) => ({
    url: `${base}${r.path}`,
    lastModified: now,
    changeFrequency: r.freq,
    priority: r.priority,
  }));

  // Global/topic/city discovery hubs
  for (const hub of DISCOVERY_HUBS) {
    if (hub.indexable === false) continue;
    entries.push({
      url: `${base}/hackathons/discover/${hub.slug}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: hub.kind === "topic" ? 0.85 : 0.75,
    });
  }

  // Evergreen resource guides & tutorials
  for (const article of RESOURCE_ARTICLES) {
    entries.push({
      url: `${base}/resources/${article.slug}`,
      lastModified: new Date(article.updatedAt),
      changeFrequency: "monthly",
      priority: 0.8,
    });
  }

  if (isAdminConfigured()) {
    try {
      const [hackSnap, projSnap, profSnap] = await Promise.all([
        adminDb()
          .collection(COLLECTIONS.HACKATHONS)
          .where("isListed", "==", true)
          .select("slug", "status", "updatedAt")
          .limit(500)
          .get(),
        adminDb()
          .collection(COLLECTIONS.PROJECTS)
          .where("isPublic", "==", true)
          .select("updatedAt")
          .limit(300)
          .get(),
        adminDb()
          .collection(COLLECTIONS.USER_PROFILES)
          .where("isPublic", "==", true)
          .select("username", "updatedAt")
          .limit(300)
          .get(),
      ]);

      // Public hackathons (including completed events for evergreen SEO value; exclude cancelled drafts)
      for (const doc of hackSnap.docs) {
        const d = doc.data() as { slug?: string; status?: string; updatedAt?: unknown };
        if (!d.slug) continue;
        const isCompleted = d.status === "completed" || d.status === "archived" || d.status === "results_announced";
        entries.push({
          url: `${base}/hackathons/${d.slug}`,
          lastModified: toDate(d.updatedAt as never) ?? now,
          changeFrequency: isCompleted ? "monthly" : "daily",
          priority: isCompleted ? 0.7 : 0.9,
        });
      }

      for (const doc of projSnap.docs) {
        const d = doc.data() as { updatedAt?: unknown };
        entries.push({
          url: `${base}/projects/${doc.id}`,
          lastModified: toDate(d.updatedAt as never) ?? now,
          changeFrequency: "weekly",
          priority: 0.65,
        });
      }

      for (const doc of profSnap.docs) {
        const d = doc.data() as { username?: string; updatedAt?: unknown };
        if (d.username) {
          entries.push({
            url: `${base}/u/${d.username}`,
            lastModified: toDate(d.updatedAt as never) ?? now,
            changeFrequency: "weekly",
            priority: 0.6,
          });
        }
      }
    } catch {
      /* ignore if DB unreachable during build */
    }
  }

  return entries;
}
