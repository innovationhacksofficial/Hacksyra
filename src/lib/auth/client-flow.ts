"use client";

import type { User as FirebaseUser } from "firebase/auth";
import { createServerSession } from "@/components/providers/AuthProvider";
import { isAdminRole, homeForRole, normalizeRole, resolvePostSignInPath, safeNext } from "@/lib/auth/roles";
import type { AccountType, UserRole } from "@/types";

/**
 * Runs after ANY successful Firebase sign-in/sign-up:
 *  1. ensures users/{uid} + profile exist (server bootstrap, sets role claim)
 *  2. refreshes the ID token so it carries the claim
 *  3. exchanges it for an httpOnly session cookie (used by middleware)
 * Returns the role and where to navigate next. Throws on failure — callers must
 * show the error and NOT navigate.
 */
export async function completeSignIn(
  fbUser: FirebaseUser,
  opts: {
    requestedRole?: "participant" | "organizer" | "judge";
    userType?: AccountType;
    loginView?: "student" | "user" | "organizer" | "judge";
    displayName?: string;
    username?: string;
    next?: string | null;
  } = {}
): Promise<{ role: UserRole; redirectTo: string; isNewUser: boolean; onboardingComplete?: boolean }> {
  const token = await fbUser.getIdToken();
  const res = await fetch("/api/users/bootstrap", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      role: opts.requestedRole,
      userType: opts.userType,
      displayName: opts.displayName,
      username: opts.username,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { role?: string; created?: boolean; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message ?? "We couldn't finish setting up your account. Please try again.");

  const ok = await createServerSession(fbUser, true);
  if (!ok) throw new Error("We couldn't start your session. Please try signing in again.");

  const role = normalizeRole(json.role);
  const isNewUser = Boolean(json.created);
  const safe = safeNext(opts.next);
  // Admins always go directly to /admin (never onboarding or user workspaces).
  let redirectTo = resolvePostSignInPath(role, safe, isNewUser);
  const workspaceOnlyNext =
    !safe ||
    safe === "/dashboard" ||
    safe === "/organizer" ||
    safe.startsWith("/organizer/") ||
    safe === "/judge" ||
    safe.startsWith("/judge/") ||
    safe === "/admin" ||
    safe.startsWith("/admin/");

  if (!isAdminRole(role) && opts.loginView) {
    if (opts.loginView === "student" && workspaceOnlyNext) {
      redirectTo = "/";
    } else if (opts.loginView === "organizer" && (!safe || safe === "/dashboard" || safe === "/organizer")) {
      redirectTo = "/organizer";
    } else if (opts.loginView === "judge" && (!safe || safe === "/dashboard" || safe === "/judge")) {
      redirectTo = role === "judge" ? "/judge" : `${homeForRole(role)}?denied=judge`;
    }
  }
  return { role, redirectTo, isNewUser };
}

const MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/wrong-password": "Incorrect email or password.",
  "auth/user-not-found": "Incorrect email or password.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/user-disabled": "This account has been disabled. Contact support if you think this is a mistake.",
  "auth/too-many-requests": "Too many attempts. Please wait a minute and try again.",
  "auth/email-already-in-use": "An account with this email already exists. Try logging in instead.",
  "auth/weak-password": "Please choose a stronger password (at least 8 characters).",
  "auth/password-does-not-meet-requirements":
    "Password must meet complexity rules (8+ chars with uppercase, lowercase, number, and symbol).",
  "auth/admin-restricted-operation": "Account registration is currently restricted.",
  "auth/missing-email": "Please enter your email address.",
  "auth/popup-closed-by-user": "The sign-in window was closed before finishing.",
  "auth/cancelled-popup-request": "The sign-in window was closed before finishing.",
  "auth/popup-blocked": "Your browser blocked the sign-in popup. Allow popups and try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "auth/account-exists-with-different-credential": "An account already exists with this email using a different sign-in method.",
  "auth/operation-not-allowed": "This sign-in method isn't enabled yet.",
  "auth/missing-password": "Please enter your password.",
};

export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (err instanceof Error && err.message && !err.message.startsWith("Firebase:")) return err.message;
  return "Something went wrong. Please try again.";
}

