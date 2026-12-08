"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { collection, doc, limit, onSnapshot, query, where, type DocumentData, type Query } from "firebase/firestore";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { mapDoc } from "@/lib/data/live";
import { AREA_NAV, PUBLIC_NAV } from "@/components/layout/nav-config";
import { useAuth } from "./AuthProvider";

const PREFETCHED = new Set<string>();

/**
 * Warms Next.js routes AND live Firestore query caches immediately upon sign-in
 * so switching between Participant / Organizer / Judge tabs renders with zero delay.
 */
export function WorkspaceDataWarmup() {
  const { firebaseUser, user, isAdmin, loading } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();

  const uid = firebaseUser?.uid;
  const email = (user?.email || firebaseUser?.email || "").trim().toLowerCase();

  // 1. Eagerly prefetch routes right after auth state settles (or for public browsing)
  useEffect(() => {
    if (loading) return;
    const routes = new Set<string>(PUBLIC_NAV.map((i) => i.href));
    if (uid) {
      if (isAdmin) {
        AREA_NAV.admin.forEach((i) => routes.add(i.href));
      } else {
        AREA_NAV.participant.forEach((i) => routes.add(i.href));
        AREA_NAV.organizer.forEach((i) => routes.add(i.href));
        AREA_NAV.judge.forEach((i) => routes.add(i.href));
      }
    }

    const timer = window.setTimeout(() => {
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
    }, 50);
    return () => window.clearTimeout(timer);
  }, [loading, uid, isAdmin, router]);

  // 2. Keep core Firestore collections mirrored in TanStack Query cache right from login
  useEffect(() => {
    if (!uid || !firebaseReady()) return;
    const db = clientDb();
    const unsubs: (() => void)[] = [];

    const watchList = (build: () => Query<DocumentData>, keys: readonly unknown[][]) => {
      try {
        const unsub = onSnapshot(
          build(),
          (snap) => {
            const mapped = snap.docs.map((d) => mapDoc(d));
            for (const k of keys) {
              qc.setQueryData(["live", ...k], mapped);
            }
          },
          () => {
            /* individual pages handle surfacing any permission errors */
          }
        );
        unsubs.push(unsub);
      } catch {
        /* ignore */
      }
    };

    // Public listed hackathons & notifications (used across public & dashboard)
    watchList(
      () => query(collection(db, COLLECTIONS.HACKATHONS), where("isListed", "==", true)),
      [["hackathons", "listed-all"]]
    );
    watchList(
      () => query(collection(db, COLLECTIONS.NOTIFICATIONS), where("userId", "==", uid)),
      [["notifications", uid]]
    );

    if (!isAdmin) {
      // Participant workspace caches
      watchList(
        () => query(collection(db, COLLECTIONS.REGISTRATIONS), where("userId", "==", uid)),
        [
          ["dash-regs", uid],
          ["my-regs", uid],
          ["sub-regs", uid],
          ["my-regs-for-teams", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.TEAMS), where("memberIds", "array-contains", uid)),
        [
          ["dash-teams", uid],
          ["my-teams", uid],
          ["chat-teams", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.PROJECTS), where("memberIds", "array-contains", uid)),
        [
          ["dash-projects", uid],
          ["my-projects", uid],
          ["sub-projects", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.SUBMISSIONS), where("memberIds", "array-contains", uid)),
        [
          ["dash-subs", uid],
          ["my-submissions", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.CERTIFICATES), where("userId", "==", uid)),
        [
          ["dash-certs", uid],
          ["my-certs", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.ORDERS), where("userId", "==", uid)),
        [["orders", "user", uid]]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.TICKETS), where("userId", "==", uid)),
        [["tickets", "user", uid]]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.BOOKMARKS), where("userId", "==", uid)),
        [
          ["my-bookmarks", uid],
          ["bookmarks", uid],
        ]
      );
      if (email) {
        watchList(
          () => query(collection(db, COLLECTIONS.TEAM_INVITATIONS), where("inviteeEmail", "==", email)),
          [["my-invites", email]]
        );
      }

      // Organizer workspace caches
      watchList(
        () => query(collection(db, COLLECTIONS.HACKATHONS), where("organizerId", "==", uid)),
        [["hackathons", "owner", uid]]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.ORGANIZATIONS), where("ownerId", "==", uid), limit(1)),
        [
          ["my-org", uid],
          ["payments-org", uid],
          ["wizard-org", uid],
          ["step8-org", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.REGISTRATIONS), where("organizerId", "==", uid)),
        [
          ["org-overview-regs", uid],
          ["org-participants", uid],
          ["analytics-regs", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.ORDERS), where("organizerId", "==", uid)),
        [
          ["org-overview-orders", uid],
          ["orders", "organizer", uid],
          ["analytics-orders", uid],
        ]
      );
      watchList(
        () => query(collection(db, COLLECTIONS.SUBMISSIONS), where("organizerId", "==", uid)),
        [
          ["org-overview-subs", uid],
          ["org-submissions", uid],
          ["analytics-subs", uid],
        ]
      );

      // Single-doc caches
      unsubs.push(
        onSnapshot(
          doc(db, COLLECTIONS.USER_PROFILES, uid),
          (snap) => qc.setQueryData(["live-doc", "settings-profile", uid], snap.exists() ? mapDoc(snap) : null),
          () => {}
        )
      );
      unsubs.push(
        onSnapshot(
          doc(db, COLLECTIONS.PAYOUTS, uid),
          (snap) => qc.setQueryData(["live-doc", "payout-summary", uid], snap.exists() ? mapDoc(snap) : null),
          () => {}
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [uid, email, isAdmin, qc]);

  return null;
}
