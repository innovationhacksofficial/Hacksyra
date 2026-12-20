import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { publicEnv } from "@/lib/env";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";
import type { UserRole } from "@/types";

export const SESSION_COOKIE = "__session";
/** 14 days — the maximum Firebase allows for session cookies. */
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 14;

export type SessionUser = {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  role: UserRole;
  /** Token issued-at timestamp (ms) used for fast revocation checks against `tokensValidAfterTime`. */
  iatMs?: number;
};

export function sessionCookieOptions(
  maxAge = SESSION_MAX_AGE_SEC,
  secure = publicEnv.appUrl.startsWith("https://")
) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

/** Exchanges a fresh ID token (signed in < 5 min ago) for a session cookie value. */
export async function createSessionCookieFromIdToken(idToken: string): Promise<{ cookie: string; user: SessionUser }> {
  const decoded = await adminAuth().verifyIdToken(idToken, true);
  const authAgeSec = Date.now() / 1000 - decoded.auth_time;
  if (authAgeSec > 5 * 60) {
    const err = new Error("recent_login_required");
    (err as Error & { code?: string }).code = "recent_login_required";
    throw err;
  }
  const rec = await adminAuth().getUser(decoded.uid);
  if (rec.disabled) {
    const err = new Error("account_suspended");
    (err as Error & { code?: string }).code = "account_suspended";
    throw err;
  }
  const userSnap = await adminDb().collection(COLLECTIONS.USERS).doc(decoded.uid).get().catch(() => null);
  const userDoc = userSnap?.data() as { isBanned?: boolean; isActive?: boolean } | undefined;
  if (userDoc?.isBanned || userDoc?.isActive === false) {
    const err = new Error("account_suspended");
    (err as Error & { code?: string }).code = "account_suspended";
    throw err;
  }
  const cookie = await adminAuth().createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SEC * 1000 });
  return {
    cookie,
    user: {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: Boolean(decoded.email_verified),
      name: decoded.name as string | undefined,
      picture: decoded.picture,
      role: normalizeRole(rec.customClaims?.role ?? decoded.role),
      iatMs: typeof decoded.iat === "number" ? decoded.iat * 1000 : undefined,
    },
  };
}

/** Reads + verifies the session cookie (with revocation check). Returns null when signed out. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const value = jar.get(SESSION_COOKIE)?.value;
  if (!value) return null;
  try {
    const d = await adminAuth().verifySessionCookie(value, true);
    return {
      uid: d.uid,
      email: d.email,
      emailVerified: Boolean(d.email_verified),
      name: d.name as string | undefined,
      picture: d.picture,
      role: normalizeRole(d.role),
      iatMs: typeof d.iat === "number" ? d.iat * 1000 : undefined,
    };
  } catch {
    return null;
  }
}

/** For server components/layouts: redirect to /login when signed out. */
export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    const h = await headers();
    const next = nextPath ?? h.get("x-hacksyra-path") ?? "/dashboard";
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  return user;
}

/** Fresh role straight from Auth (custom claims), bypassing a possibly stale cookie. */
export async function freshRole(uid: string): Promise<UserRole> {
  const rec = await adminAuth().getUser(uid);
  return normalizeRole(rec.customClaims?.role);
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser("/admin");
  const role = await freshRole(user.uid);
  if (!isAdminRole(role)) redirect("/dashboard?denied=admin");
  return { ...user, role };
}

/** For non-admin user/organizer areas: keep plain admins in /admin, allow super_admin everywhere. */
export async function requireNonAdminUser(nextPath?: string): Promise<SessionUser> {
  const user = await requireUser(nextPath);
  const role = await freshRole(user.uid);
  if (role === "admin") redirect("/admin");
  return { ...user, role };
}

/** Restricted guard for /judge: only accounts with Judge role (or super_admin) may enter Judging Panel. */
export async function requireJudgeUser(nextPath = "/judge"): Promise<SessionUser> {
  const user = await requireUser(nextPath);
  const role = await freshRole(user.uid);
  if (role === "admin") redirect("/admin");
  if (role === "judge" || role === "super_admin") {
    return { ...user, role };
  }
  const db = adminDb();
  const snap = await db.collection(COLLECTIONS.USERS).doc(user.uid).get().catch(() => null);
  const docData = snap?.data() as { roles?: string[]; isBanned?: boolean; isActive?: boolean; email?: string } | undefined;
  if (docData?.isBanned || docData?.isActive === false) {
    redirect("/login?error=banned");
  }
  const hasJudgeRole = Boolean(docData?.roles?.includes("judge"));
  if (hasJudgeRole) {
    return { ...user, role: "judge" };
  }

  // Also allow users invited/assigned directly on any hackathon by UID or verified email
  const cleanEmail = user.emailVerified ? (user.email || docData?.email || "").trim().toLowerCase() : "";
  const [byUidSnap, byEmailSnap] = await Promise.all([
    db.collection(COLLECTIONS.HACKATHONS).where("judgeUids", "array-contains", user.uid).limit(1).get().catch(() => null),
    cleanEmail
      ? db.collection(COLLECTIONS.HACKATHONS).where("judgeEmails", "array-contains", cleanEmail).limit(1).get().catch(() => null)
      : Promise.resolve(null),
  ]);
  if ((byUidSnap && !byUidSnap.empty) || (byEmailSnap && !byEmailSnap.empty)) {
    return { ...user, role: "judge" };
  }

  redirect(role === "organizer" ? "/organizer?denied=judge" : "/dashboard?denied=judge");
}

