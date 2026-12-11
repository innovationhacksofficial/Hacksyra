"use client";

import { useMemo } from "react";
import { collection, doc, limit as firestoreLimit, query, where } from "firebase/firestore";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { toMillis, type DateLike } from "@/lib/domain/dates";
import { useLiveDoc, useLiveQuery, type LiveResult, type WithId } from "@/lib/data/live";
import type { Hackathon, Notification, PlatformSettings, PlatformStats } from "@/types";

export function sortByTime<T>(rows: T[] | undefined, pick: (row: T) => DateLike, dir: "asc" | "desc" = "desc"): T[] | undefined {
  if (!rows) return undefined;
  const mul = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => ((toMillis(pick(a)) ?? 0) - (toMillis(pick(b)) ?? 0)) * mul);
}

// ─────────────────────────────────────────────────────────────
// Hackathons
// ─────────────────────────────────────────────────────────────

export type ListedSort = "startDate" | "registrationCloseDate" | "createdAt" | "registrationCount" | "totalPrizeInPaise";

/**
 * Public, approved hackathons only (`isListed == true`, enforced by firestore.rules).
 * Uses a single-field query + client sort/limit so fresh Firebase projects work
 * immediately without needing manual composite indexes per sort field.
 */
export function useListedHackathons(
  opts: { sort?: ListedSort; direction?: "asc" | "desc"; limit?: number; featured?: boolean } = {}
): LiveResult<WithId<Hackathon>[]> {
  const {
    sort = "startDate",
    direction = sort === "startDate" || sort === "registrationCloseDate" ? "asc" : "desc",
    limit = 60,
    featured,
  } = opts;

  const res = useLiveQuery<Hackathon>(["hackathons", "listed-all", Math.max(limit, 80)], () =>
    query(collection(clientDb(), COLLECTIONS.HACKATHONS), where("isListed", "==", true), firestoreLimit(Math.max(limit, 80)))
  );

  const data = useMemo(() => {
    if (!res.data) return undefined;
    const filtered = featured ? res.data.filter((h) => h.isFeatured) : res.data;
    const mul = direction === "asc" ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => {
      if (sort === "registrationCount" || sort === "totalPrizeInPaise") {
        return (((a[sort] ?? 0) as number) - ((b[sort] ?? 0) as number)) * mul;
      }
      const ta = toMillis(a[sort] as DateLike) ?? (direction === "asc" ? Number.MAX_SAFE_INTEGER : 0);
      const tb = toMillis(b[sort] as DateLike) ?? (direction === "asc" ? Number.MAX_SAFE_INTEGER : 0);
      return (ta - tb) * mul;
    });
    return sorted.slice(0, limit);
  }, [res.data, featured, sort, direction, limit]);

  return { ...res, data };
}

/** Looks up via `slugs/{slug}` -> direct `doc` read (0 composite indexes) with fallback on listed hackathons. */
export function useHackathonBySlug(slug: string | null | undefined): LiveResult<WithId<Hackathon>[]> {
  const slugRefRes = useLiveDoc<{ hackathonId?: string }>(
    ["slug", slug ?? null],
    slug ? () => doc(clientDb(), COLLECTIONS.SLUGS, slug) : null
  );
  const directId = slugRefRes.data?.hackathonId;
  const directHack = useHackathon(directId);

  const shouldFallback = Boolean(slug && !slugRefRes.isLoading && !directId);
  const fallbackRes = useLiveQuery<Hackathon>(
    ["hackathons", "listed-slug-fallback", slug ?? null],
    shouldFallback ? () => query(collection(clientDb(), COLLECTIONS.HACKATHONS), where("isListed", "==", true)) : null
  );

  const data = useMemo(() => {
    if (directId) {
      if (directHack.isLoading) return undefined;
      return directHack.data ? [directHack.data] : [];
    }
    if (!shouldFallback) return undefined;
    if (fallbackRes.isLoading) return undefined;
    const match = (fallbackRes.data ?? []).find((h) => h.slug === slug);
    return match ? [match] : [];
  }, [directId, directHack.isLoading, directHack.data, shouldFallback, fallbackRes.isLoading, fallbackRes.data, slug]);

  return {
    data,
    isLoading: Boolean(slug) && data === undefined && !slugRefRes.error && !directHack.error && !fallbackRes.error,
    error: slugRefRes.error ?? directHack.error ?? fallbackRes.error ?? null,
    notConfigured: slugRefRes.notConfigured || directHack.notConfigured || fallbackRes.notConfigured,
  };
}

export function useHackathon(id: string | null | undefined) {
  return useLiveDoc<Hackathon>(["hackathon", id ?? null], id ? () => doc(clientDb(), COLLECTIONS.HACKATHONS, id) : null);
}

/** Organizer's own hackathons (all statuses, including co-organized events; all hackathons for super_admin). */
export function useMyHackathons(uid: string | null | undefined): LiveResult<WithId<Hackathon>[]> {
  const { role } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const res = useLiveQuery<Hackathon>(
    ["hackathons", "owner", uid ?? null],
    uid && !isSuperAdmin
      ? () => query(collection(clientDb(), COLLECTIONS.HACKATHONS), where("organizerId", "==", uid))
      : null
  );
  const coRes = useLiveQuery<Hackathon>(
    ["hackathons", "co-owner", uid ?? null],
    uid && !isSuperAdmin
      ? () => query(collection(clientDb(), COLLECTIONS.HACKATHONS), where("coOrganizerIds", "array-contains", uid))
      : null
  );
  const allAdminRes = useLiveQuery<Hackathon>(
    ["hackathons", "super-admin-all", uid ?? null],
    uid && isSuperAdmin ? () => query(collection(clientDb(), COLLECTIONS.HACKATHONS)) : null
  );
  const data = useMemo(() => {
    if (isSuperAdmin) return sortByTime(allAdminRes.data, (h) => h.updatedAt, "desc");
    const map = new Map<string, WithId<Hackathon>>();
    for (const h of res.data ?? []) map.set(h.id, h);
    for (const h of coRes.data ?? []) map.set(h.id, h);
    return sortByTime(Array.from(map.values()), (h) => h.updatedAt, "desc");
  }, [isSuperAdmin, allAdminRes.data, res.data, coRes.data]);
  const active = isSuperAdmin ? allAdminRes : res;
  return { ...active, data, error: isSuperAdmin ? allAdminRes.error : res.error ?? coRes.error };
}

// ─────────────────────────────────────────────────────────────
// Platform
// ─────────────────────────────────────────────────────────────

export const DEFAULT_LISTING_FEE_PAISE = 399_900;

export function usePlatformSettings() {
  return useLiveDoc<PlatformSettings>(["platformSettings"], () => doc(clientDb(), COLLECTIONS.PLATFORM_SETTINGS, DOCS.PLATFORM_SETTINGS));
}

export function usePlatformStats() {
  return useLiveDoc<PlatformStats>(["platformStats"], () => doc(clientDb(), COLLECTIONS.STATS, DOCS.PLATFORM_STATS));
}

// ─────────────────────────────────────────────────────────────
// Notifications
// ─────────────────────────────────────────────────────────────

export function useNotifications(uid: string | null | undefined, max = 50): LiveResult<WithId<Notification>[]> {
  const res = useLiveQuery<Notification>(
    ["notifications", uid ?? null],
    uid ? () => query(collection(clientDb(), COLLECTIONS.NOTIFICATIONS), where("userId", "==", uid)) : null
  );
  const data = useMemo(() => sortByTime(res.data, (n) => n.createdAt, "desc")?.slice(0, max), [res.data, max]);
  return { ...res, data };
}
