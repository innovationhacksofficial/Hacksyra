"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { api } from "@/lib/api-client";
import { EDITABLE_STATUSES, isLive } from "@/lib/domain/status";
import { useHackathon } from "@/lib/data/hooks";
import type { Hackathon } from "@/types";
import type { WithId } from "@/lib/data/live";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

function serializeTimestamps(v: unknown): unknown {
  if (v === null || v === undefined) return v;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const obj = v as { toDate?: () => Date };
    if (typeof obj.toDate === "function") return obj.toDate().toISOString();
    if (Array.isArray(v)) return v.map(serializeTimestamps);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) out[k] = serializeTimestamps(val);
    return out;
  }
  return v;
}

/**
 * Loads a hackathon draft live via onSnapshot and stages local edits cleanly
 * so typing never drops characters; persists explicitly on "Save & Continue"
 * (or immediate action clicks).
 */
export function useHackathonDraft(hackathonId: string | null) {
  const { data: rawDraft, isLoading, error } = useHackathon(hackathonId);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [localPatch, setLocalPatch] = useState<Record<string, unknown>>({});
  const pendingRef = useRef<Record<string, unknown>>({});

  const liveMode = Boolean(rawDraft && isLive(rawDraft.status));

  const draft = useMemo(() => {
    if (!rawDraft) return rawDraft;
    if (Object.keys(localPatch).length === 0) return rawDraft;
    return { ...rawDraft, ...localPatch } as WithId<Hackathon>;
  }, [rawDraft, localPatch]);

  const flush = useCallback(async (): Promise<{ ok: boolean; slug?: string }> => {
    const fallbackSlug = (pendingRef.current.slug as string | undefined) || rawDraft?.slug;
    if (!hackathonId || !firebaseReady()) return { ok: false, slug: fallbackSlug };
    const payload = pendingRef.current;
    const flushedKeys = Object.keys(payload);
    if (flushedKeys.length === 0) return { ok: true, slug: fallbackSlug };
    pendingRef.current = {};
    setSaveState("saving");
    try {
      const canClientEdit = !rawDraft || EDITABLE_STATUSES.includes(rawDraft.status);
      let resolvedSlug = fallbackSlug;
      if (canClientEdit) {
        await updateDoc(doc(clientDb(), COLLECTIONS.HACKATHONS, hackathonId), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        const res = await api<{ slug?: string }>(`/api/hackathons/${hackathonId}/edit`, {
          method: "POST",
          body: { patch: serializeTimestamps(payload) },
        });
        if (res.slug) resolvedSlug = res.slug;
      }
      // Preserve any new edits typed while the network save was in flight.
      setLocalPatch((prev) => {
        const remainingPending = pendingRef.current;
        if (Object.keys(remainingPending).length === 0) return {};
        const next: Record<string, unknown> = {};
        for (const k of Object.keys(remainingPending)) {
          if (k in prev) next[k] = prev[k];
        }
        return next;
      });
      if (Object.keys(pendingRef.current).length > 0) {
        setSaveState("dirty");
      } else {
        setSaveState("saved");
        setLastSavedAt(new Date());
      }
      return { ok: true, slug: resolvedSlug };
    } catch {
      pendingRef.current = { ...payload, ...pendingRef.current };
      setSaveState("error");
      return { ok: false, slug: fallbackSlug };
    }
  }, [hackathonId, rawDraft]);

  const queuePatch = useCallback(
    (patch: Partial<Hackathon> & Record<string, unknown>, immediate = false) => {
      pendingRef.current = { ...pendingRef.current, ...patch };
      setLocalPatch((prev) => ({ ...prev, ...patch }));

      if (immediate) {
        void flush();
      } else {
        // Hold typed edits locally until the user clicks "Save & Continue" / Save.
        setSaveState("dirty");
      }
    },
    [flush]
  );

  return { draft, isLoading, error, saveState, liveMode, lastSavedAt, queuePatch, flush };
}
