"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { mapDoc } from "@/lib/data/live";
import { useAuth } from "./AuthProvider";

const PREFETCHED = new Set<string>();

/**
 * Lightweight background warmup:
 * - In production idle time, prefetches top 3 workspace entry routes without clogging dev compilation.
 * - Watches only the header notifications bell live so pages load rapidly without 15+ eager listeners.
 */
export function WorkspaceDataWarmup() {
  const { firebaseUser, isAdmin, loading } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const uid = firebaseUser?.uid;

  useEffect(() => {
    if (loading || process.env.NODE_ENV !== "production") return;
    const routes = uid
      ? isAdmin
        ? ["/admin"]
        : ["/hackathons", "/dashboard", "/organizer"]
      : ["/hackathons", "/projects", "/leaderboard"];

    const idleCb = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const run = () => {
      for (const href of routes) {
        if (!PREFETCHED.has(href)) {
          PREFETCHED.add(href);
          try {
            router.prefetch(href);
          } catch {
            /* ignore */
          }
        }
      }
    };

    if (typeof idleCb === "function") {
      const id = idleCb(run);
      return () => (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(run, 1200);
    return () => window.clearTimeout(timer);
  }, [loading, uid, isAdmin, router]);

  useEffect(() => {
    if (!uid || !firebaseReady()) return;
    const db = clientDb();
    try {
      return onSnapshot(
        query(collection(db, COLLECTIONS.NOTIFICATIONS), where("userId", "==", uid)),
        (snap) => {
          qc.setQueryData(
            ["live", "notifications", uid],
            snap.docs.map((d) => mapDoc(d))
          );
        },
        () => {
          /* NotificationBell handles individual states gracefully */
        }
      );
    } catch {
      return undefined;
    }
  }, [uid, qc]);

  return null;
}
