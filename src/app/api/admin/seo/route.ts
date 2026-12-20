import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { safeUrl } from "@/lib/security";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { getGlobalSeoKeywords, getSiteUrl } from "@/lib/seo";
import {
  computeHackathonSeoScore,
  toSeoOverrideKey,
  type SeoOverride,
  type SeoRedirect,
} from "@/lib/server/seo";
import { RESOURCE_ARTICLES } from "@/lib/content/resources";
import { DISCOVERY_HUBS } from "@/lib/content/discovery-hubs";
import type { Hackathon } from "@/types";

const STATIC_AUDIT_PATHS = [
  { path: "/", label: "Home Page" },
  { path: "/hackathons", label: "Hackathons Directory" },
  { path: "/host", label: "Host a Hackathon" },
  { path: "/pricing", label: "Pricing & Payouts" },
  { path: "/about", label: "About HACKSYRA" },
  { path: "/resources", label: "Resources & Guides" },
  { path: "/help", label: "Help Center & FAQ" },
  { path: "/contact", label: "Contact" },
  { path: "/refunds", label: "Refund Policy" },
];

export const GET = route({ auth: ["admin", "super_admin"], rateLimit: { limit: 30, windowSec: 60, name: "admin-seo-get" } }, async () => {
  const db = adminDb();
  const [hackSnap, overrideSnap, redirectSnap, projSnap, profSnap] = await Promise.all([
    db.collection(COLLECTIONS.HACKATHONS).where("isListed", "==", true).limit(200).get(),
    db.collection(COLLECTIONS.SEO_OVERRIDES).limit(300).get(),
    db.collection(COLLECTIONS.SEO_REDIRECTS).limit(200).get(),
    db.collection(COLLECTIONS.PROJECTS).where("isPublic", "==", true).count().get().catch(() => null),
    db.collection(COLLECTIONS.USER_PROFILES).where("isPublic", "==", true).count().get().catch(() => null),
  ]);

  const overrides = overrideSnap.docs.map((d) => ({ ...(d.data() as SeoOverride), id: d.id }));
  const overrideMap = new Map<string, SeoOverride>();
  for (const o of overrides) overrideMap.set(o.id, o);

  const redirects = redirectSnap.docs.map((d) => ({ ...(d.data() as SeoRedirect), id: d.id }));

  const slugCounts = new Map<string, number>();
  const titleCounts = new Map<string, number>();

  const hackathons = hackSnap.docs.map((doc) => {
    const h = doc.data() as Hackathon;
    const ov = overrideMap.get(toSeoOverrideKey("hackathon", doc.id)) ?? overrideMap.get(toSeoOverrideKey("hackathon", h.slug || doc.id));
    const slug = (h.slug || "").trim();
    const title = (ov?.metaTitle || h.name || "").trim().toLowerCase();
    if (slug) slugCounts.set(slug, (slugCounts.get(slug) ?? 0) + 1);
    if (title) titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
    const auditRes = computeHackathonSeoScore(h, ov);
    return {
      id: doc.id,
      name: h.name || "Untitled",
      slug,
      status: h.status,
      mode: h.mode,
      organizerName: h.organizerName || "",
      summary: h.summary || h.tagline || "",
      coverImage: h.coverImage || h.logoImage || "",
      score: auditRes.score,
      missing: auditRes.missing,
      checks: auditRes.checks,
      override: ov ?? null,
    };
  });

  const duplicateSlugs = Array.from(slugCounts.entries()).filter(([, c]) => c > 1).map(([s]) => s);
  const duplicateTitles = Array.from(titleCounts.entries()).filter(([, c]) => c > 1).map(([t]) => t);

  const avgScore =
    hackathons.length > 0
      ? Math.round(hackathons.reduce((sum, h) => sum + h.score, 0) / hackathons.length)
      : 100;

  const staticPages = STATIC_AUDIT_PATHS.map((p) => ({
    ...p,
    override: overrideMap.get(toSeoOverrideKey("page", p.path)) ?? null,
  }));

  const sitemapCount =
    14 +
    DISCOVERY_HUBS.filter((h) => h.indexable !== false).length +
    RESOURCE_ARTICLES.length +
    hackathons.length +
    (projSnap?.data().count ?? 0) +
    (profSnap?.data().count ?? 0);

  return {
    siteUrl: getSiteUrl(),
    healthScore: avgScore,
    totalHackathons: hackathons.length,
    sitemapEstimate: sitemapCount,
    duplicateSlugs,
    duplicateTitles,
    missingMetadataCount: hackathons.filter((h) => h.score < 80).length,
    staticPages,
    hackathons: hackathons.sort((a, b) => a.score - b.score),
    redirects,
    keywords: getGlobalSeoKeywords(),
    analytics: {
      ga4: Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim()),
      gtm: Boolean(process.env.NEXT_PUBLIC_GTM_ID?.trim()),
      clarity: Boolean(process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID?.trim()),
      metaPixel: Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim()),
      gscVerification: Boolean(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()),
      bingVerification: Boolean(process.env.NEXT_PUBLIC_BING_VERIFICATION?.trim()),
      indexNow: Boolean(process.env.INDEXNOW_KEY?.trim()),
      aiTrainingAllowed: process.env.ALLOW_AI_TRAINING_CRAWLERS === "true",
    },
  };
});

const OverrideBody = z.object({
  entityType: z.enum(["page", "hackathon"]),
  target: z.string().min(1).max(160),
  path: z.string().min(1).max(240),
  metaTitle: z.string().trim().max(120).optional(),
  metaDescription: z.string().trim().max(260).optional(),
  ogImage: z.string().trim().max(500).optional(),
  canonicalUrl: z.string().trim().max(500).optional(),
  noIndex: z.boolean().optional(),
  keywords: z.array(z.string().trim().max(60)).max(25).optional(),
});

export const PUT = route<z.infer<typeof OverrideBody>>(
  { auth: ["admin", "super_admin"], body: OverrideBody, rateLimit: { limit: 30, windowSec: 60, name: "admin-seo-put" } },
  async ({ user, body, req }) => {
    if (body.ogImage && !safeUrl(body.ogImage, { allowRelative: true })) {
      throw Errors.badRequest("OG image must be an https:// URL or relative /path.");
    }
    if (body.canonicalUrl && !safeUrl(body.canonicalUrl, { allowRelative: true })) {
      throw Errors.badRequest("Canonical URL must be an https:// URL or relative /path.");
    }
    const id = toSeoOverrideKey(body.entityType, body.target);
    const db = adminDb();
    await db.collection(COLLECTIONS.SEO_OVERRIDES).doc(id).set(
      {
        id,
        entityType: body.entityType,
        path: body.path,
        metaTitle: body.metaTitle || "",
        metaDescription: body.metaDescription || "",
        ogImage: body.ogImage || "",
        canonicalUrl: body.canonicalUrl || "",
        noIndex: Boolean(body.noIndex),
        keywords: body.keywords ?? [],
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: user!.uid,
      },
      { merge: true }
    );
    await audit({
      actorId: user!.uid,
      action: "seo.override_saved",
      resource: "seoOverrides",
      resourceId: id,
      metadata: { path: body.path, noIndex: Boolean(body.noIndex) },
      req,
    });
    return { ok: true, id };
  }
);

const RedirectBody = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    source: z.string().trim().min(1).max(200),
    destination: z.string().trim().min(1).max(300),
    permanent: z.boolean().default(true),
    note: z.string().trim().max(200).optional(),
  }),
  z.object({
    action: z.literal("delete"),
    id: z.string().min(4).max(80),
  }),
]);

export const POST = route<z.infer<typeof RedirectBody>>(
  { auth: ["admin", "super_admin"], body: RedirectBody, rateLimit: { limit: 20, windowSec: 60, name: "admin-seo-redirect" } },
  async ({ user, body, req }) => {
    const db = adminDb();
    if (body.action === "delete") {
      await db.collection(COLLECTIONS.SEO_REDIRECTS).doc(body.id).delete();
      await audit({ actorId: user!.uid, action: "seo.redirect_deleted", resource: "seoRedirects", resourceId: body.id, req });
      return { ok: true };
    }
    if (
      !body.source.startsWith("/") ||
      body.source.startsWith("//") ||
      !safeUrl(body.destination, { allowRelative: true })
    ) {
      throw Errors.badRequest("Source must start with single / and destination must be a valid URL or /path.");
    }
    if (body.source === body.destination) {
      throw Errors.badRequest("Redirect source and destination cannot be identical.");
    }
    const id = `red_${nanoid(10)}`;
    await db.collection(COLLECTIONS.SEO_REDIRECTS).doc(id).set({
      id,
      source: body.source,
      destination: body.destination,
      permanent: body.permanent,
      note: body.note || "",
      createdAt: FieldValue.serverTimestamp(),
      createdBy: user!.uid,
    });
    await audit({ actorId: user!.uid, action: "seo.redirect_added", resource: "seoRedirects", resourceId: id, req });
    return { ok: true, id };
  }
);
