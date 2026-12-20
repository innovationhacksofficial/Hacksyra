import type { UserRole } from "@/types";

export const ROLES: UserRole[] = [
  "participant",
  "organizer",
  "judge",
  "mentor",
  "sponsor_rep",
  "moderator",
  "admin",
  "super_admin",
];

export const ADMIN_ROLES: UserRole[] = ["admin", "super_admin"];

export function isAdminRole(role?: string | null): boolean {
  return role === "admin" || role === "super_admin";
}

export function normalizeRole(role: unknown): UserRole {
  return typeof role === "string" && (ROLES as string[]).includes(role) ? (role as UserRole) : "participant";
}

/** Where to send a user after login/signup when no safe same-origin `next` path is provided. */
export function homeForRole(role: UserRole | string | undefined | null): string {
  if (isAdminRole(role)) return "/admin";
  if (role === "organizer") return "/organizer";
  if (role === "judge") return "/judge";
  return "/";
}

/**
 * Computes the post-authentication destination.
 * Students/participants go directly to Home (`/`), organizers go to Organizer Console (`/organizer`),
 * judges go to `/judge`, and admins go to `/admin`.
 */
export function resolvePostSignInPath(
  role: UserRole | string | undefined | null,
  next: string | null | undefined,
  _isNewUser?: boolean
): string {
  const safe = safeNext(next);
  if (role === "super_admin") {
    return safe ?? "/admin";
  }
  if (isAdminRole(role)) {
    return safe && (safe === "/admin" || safe.startsWith("/admin/")) ? safe : "/admin";
  }
  if (role === "judge") {
    return safe ?? "/judge";
  }
  return safe ?? homeForRole(role);
}

export function safeNext(next: string | null | undefined): string | null {
  if (!next || typeof next !== "string") return null;
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  try {
    // only allow relative, same-origin paths
    if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
    const parsed = new URL(next, "https://hacksyra.invalid");
    if (parsed.origin !== "https://hacksyra.invalid") return null;
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (normalized.startsWith("/login") || normalized.startsWith("/signup")) return null;
    return normalized;
  } catch {
    return null;
  }
}

