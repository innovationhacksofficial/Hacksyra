"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  onIdTokenChanged,
  signOut as fbSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { clientAuth, clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";
import type { User, UserRole } from "@/types";

type AuthContextValue = {
  firebaseUser: FirebaseUser | null;
  /** Live users/{uid} document (null until created by /api/users/bootstrap). */
  user: (User & { id?: string }) | null;
  userLoaded: boolean;
  role: UserRole;
  isAdmin: boolean;
  loading: boolean;
  /** Firebase isn't configured in this environment (shows setup hints instead of crashing). */
  notConfigured: boolean;
  signOut: () => Promise<void>;
  /** Revokes all active sessions across devices and clears local state. */
  signOutEverywhere: () => Promise<void>;
  /** Force-refresh the ID token (picks up new custom claims) and re-sync the session cookie. */
  refreshClaims: () => Promise<UserRole>;
  /** Kept for backwards compatibility — the user doc is live, so this is a no-op refresh of claims. */
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  user: null,
  userLoaded: false,
  role: "participant",
  isAdmin: false,
  loading: true,
  notConfigured: false,
  signOut: async () => {},
  signOutEverywhere: async () => {},
  refreshClaims: async () => "participant",
  refreshUser: async () => {},
});

const AUTH_CHANNEL_NAME = "hacksyra_auth";

function broadcastAuthEvent(event: "sign_out") {
  try {
    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
      ch.postMessage({ type: event, at: Date.now() });
      ch.close();
    }
  } catch {
    /* ignore unsupported environments */
  }
}

/** Exchange the current ID token for an httpOnly session cookie. */
export async function createServerSession(fbUser: FirebaseUser, forceRefresh = false): Promise<boolean> {
  const idToken = await fbUser.getIdToken(forceRefresh);
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
    credentials: "same-origin",
  });
  return res.ok;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AuthContextValue["user"]>(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const [role, setRole] = useState<UserRole>("participant");
  const [loading, setLoading] = useState(true);
  const [notConfigured, setNotConfigured] = useState(false);
  const userUnsub = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!firebaseReady()) {
      setNotConfigured(true);
      setLoading(false);
      return;
    }
    const auth = clientAuth();
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      userUnsub.current?.();
      userUnsub.current = null;

      if (!fbUser) {
        setUser(null);
        setUserLoaded(true);
        setRole("participant");
        setLoading(false);
        return;
      }

      setUserLoaded(false);
      try {
        const token = await fbUser.getIdTokenResult();
        setRole(normalizeRole(token.claims.role));
      } catch {
        setRole("participant");
      }

      // Unblock UI immediately once Firebase Auth state is known instead of waiting
      // on Firestore WebChannel / IndexedDB initial snapshot round-trip.
      setLoading(false);

      userUnsub.current = onSnapshot(
        doc(clientDb(), COLLECTIONS.USERS, fbUser.uid),
        (snap) => {
          setUser(snap.exists() ? ({ id: snap.id, uid: snap.id, ...snap.data() } as AuthContextValue["user"]) : null);
          setUserLoaded(true);
          setLoading(false);
        },
        () => {
          setUserLoaded(true);
          setLoading(false);
        }
      );
    });
    return () => {
      unsub();
      userUnsub.current?.();
    };
  }, []);

  const queryClient = useQueryClient();
  const clearLocalSession = useCallback(async () => {
    if (firebaseReady()) await fbSignOut(clientAuth()).catch(() => {});
    queryClient.clear();
    setUser(null);
    setFirebaseUser(null);
    setRole("participant");
  }, [queryClient]);

  const performSignOut = useCallback(
    async (everywhere = false) => {
      try {
        await fetch(everywhere ? "/api/auth/session?everywhere=1" : "/api/auth/session", {
          method: "DELETE",
          credentials: "same-origin",
        });
      } catch {
        /* ignore network errors; local sign-out still happens */
      }
      await clearLocalSession();
      broadcastAuthEvent("sign_out");
    },
    [clearLocalSession]
  );

  const signOut = useCallback(() => performSignOut(false), [performSignOut]);
  const signOutEverywhere = useCallback(() => performSignOut(true), [performSignOut]);

  // Multi-tab sign-out sync: signing out in one tab immediately clears all other open tabs.
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev?.data?.type === "sign_out") {
          void clearLocalSession();
        }
      };
    } catch {
      /* ignore unsupported environments */
    }
    return () => {
      ch?.close();
    };
  }, [clearLocalSession]);

  // Silent server-session health check (outside /login and /signup): prevents half-logged-in
  // zombie state if the httpOnly cookie expired or was revoked from another device.
  const checkedSessionUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading || !firebaseUser) {
      checkedSessionUidRef.current = null;
      return;
    }
    if (typeof window === "undefined") return;
    const p = window.location.pathname;
    if (p.startsWith("/login") || p.startsWith("/signup") || p.startsWith("/verify-email")) return;
    if (checkedSessionUidRef.current === firebaseUser.uid) return;
    checkedSessionUidRef.current = firebaseUser.uid;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => null)) as { authenticated?: boolean } | null;
        if (data && data.authenticated === false && !cancelled) {
          await clearLocalSession();
        }
      } catch {
        /* ignore transient network errors */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loading, firebaseUser, clearLocalSession]);

  const refreshClaims = useCallback(async (): Promise<UserRole> => {
    if (!firebaseReady()) return "participant";
    const u = clientAuth().currentUser;
    if (!u) return "participant";
    const res = await u.getIdTokenResult(true);
    const r = normalizeRole(res.claims.role);
    setRole(r);
    return r;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      user,
      userLoaded,
      role,
      isAdmin: isAdminRole(role),
      loading,
      notConfigured,
      signOut,
      signOutEverywhere,
      refreshClaims,
      refreshUser: async () => {
        await refreshClaims();
      },
    }),
    [firebaseUser, user, userLoaded, role, loading, notConfigured, signOut, signOutEverywhere, refreshClaims]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
