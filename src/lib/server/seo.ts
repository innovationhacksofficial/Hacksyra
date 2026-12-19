import "server-only";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { Hackathon } from "@/types";

export type SeoOverride = {
  id: string; // e.g. "page:/" or "hackathon:<id>" or "hackathon:<slug>"
  entityType: "page" | "hackathon";
  path: string;
  metaTitle?: string;
  metaDescription?: string;
  ogImage?: string;
  canonicalUrl?: string;
  noIndex?: boolean;
  keywords?: string[];
  updatedAt?: unknown;
  updatedBy?: string;
};

export type SeoRedirect = {
  id: string;
  source: string;
  destination: string;
  permanent: boolean;
  note?: string;
  createdAt?: unknown;
  createdBy?: string;
};

/** Safe doc key from path or entity ID (Firestore doc IDs cannot contain '/'). */
export function toSeoOverrideKey(entityType: "page" | "hackathon", target: string): string {
  const safe = target.trim().replace(/^\/+/, "").replace(/\//g, "__") || "home";
  return `${entityType}_${safe}`.slice(0, 180);
}

export async function getSeoOverride(
  entityType: "page" | "hackathon",
  target: string
): Promise<SeoOverride | null> {
  if (!isAdminConfigured()) return null;
  try {
    const snap = await adminDb()
      .collection(COLLECTIONS.SEO_OVERRIDES)
      .doc(toSeoOverrideKey(entityType, target))
      .get();
    if (!snap.exists) return null;
    return snap.data() as SeoOverride;
  } catch {
    return null;
  }
}

export type SeoAuditCheck = {
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  note: string;
};

/**
 * Transparent 0–100 SEO health score for a single hackathon listing.
 * Criteria sum to exactly 100 points so admins see exactly what needs improvement.
 */
export function computeHackathonSeoScore(
  h: Partial<Hackathon>,
  override?: SeoOverride | null
): { score: number; missing: string[]; checks: SeoAuditCheck[] } {
  const title = (override?.metaTitle || h.name || "").trim();
  const desc = (override?.metaDescription || h.summary || h.tagline || "").trim();
  const hasImage = Boolean(override?.ogImage || h.coverImage || h.logoImage);
  const hasDates = Boolean(h.startDate && h.endDate && h.registrationCloseDate);
  const hasOrganizer = Boolean((h.organizerName || "").trim());
  const hasSlug = Boolean((h.slug || "").trim() && /^[a-z0-9-]+$/.test((h.slug || "").trim()));
  const hasBody = Boolean((h.description || "").trim().length >= 120);
  const hasTags = Boolean((h.themes?.length ?? 0) + (h.technologies?.length ?? 0) > 0);
  const hasPrizes = Boolean((h.prizes?.length ?? 0) > 0 || (h.totalPrizeInPaise ?? 0) > 0);

  const checks: SeoAuditCheck[] = [
    {
      label: "Title (10–70 chars)",
      passed: title.length >= 10 && title.length <= 70,
      points: title.length >= 10 && title.length <= 70 ? 15 : title.length >= 4 ? 8 : 0,
      maxPoints: 15,
      note: title ? `${title.length} chars` : "Missing title",
    },
    {
      label: "Meta description (50–160 chars)",
      passed: desc.length >= 50 && desc.length <= 165,
      points: desc.length >= 50 && desc.length <= 165 ? 20 : desc.length >= 20 ? 10 : 0,
      maxPoints: 20,
      note: desc ? `${desc.length} chars` : "Missing summary/tagline",
    },
    {
      label: "Social/OG image",
      passed: hasImage,
      points: hasImage ? 15 : 0,
      maxPoints: 15,
      note: hasImage ? "Present" : "Missing cover/logo image",
    },
    {
      label: "Clean URL slug",
      passed: hasSlug,
      points: hasSlug ? 10 : 0,
      maxPoints: 10,
      note: hasSlug ? `/${h.slug}` : "Slug missing or has invalid chars",
    },
    {
      label: "Event dates & deadline",
      passed: hasDates,
      points: hasDates ? 10 : 0,
      maxPoints: 10,
      note: hasDates ? "Complete" : "Missing start/end/close dates",
    },
    {
      label: "Organizer attribution",
      passed: hasOrganizer,
      points: hasOrganizer ? 10 : 0,
      maxPoints: 10,
      note: hasOrganizer ? h.organizerName! : "Missing organizer name",
    },
    {
      label: "Rich description (>=120 chars)",
      passed: hasBody,
      points: hasBody ? 10 : 0,
      maxPoints: 10,
      note: `${(h.description || "").trim().length} chars`,
    },
    {
      label: "Themes/technologies & prizes",
      passed: hasTags && hasPrizes,
      points: (hasTags ? 5 : 0) + (hasPrizes ? 5 : 0),
      maxPoints: 10,
      note: `${hasTags ? "Tags ✓" : "No tags"} · ${hasPrizes ? "Prizes ✓" : "No prizes"}`,
    },
  ];

  const score = checks.reduce((sum, c) => sum + c.points, 0);
  const missing = checks.filter((c) => !c.passed).map((c) => `${c.label} (${c.note})`);
  return { score, missing, checks };
}
