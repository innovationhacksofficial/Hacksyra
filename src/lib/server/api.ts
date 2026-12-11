import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";
import { cookies } from "next/headers";
import { adminAuth, AdminNotConfiguredError } from "@/lib/firebase/admin";
import { SESSION_COOKIE, type SessionUser } from "@/lib/auth/server";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";
import { rateLimit } from "@/lib/server/ratelimit";
import type { UserRole } from "@/types";

// ─────────────────────────────────────────────────────────────
// Errors — consistent shape: { error: { code, message, details? } }
// ─────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
  }
}

export const Errors = {
  badRequest: (message = "Invalid request.", details?: unknown) => new ApiError(400, "bad_request", message, details),
  unauthorized: (message = "Please sign in to continue.") => new ApiError(401, "unauthorized", message),
  forbidden: (message = "You don't have permission to do that.") => new ApiError(403, "forbidden", message),
  notFound: (message = "Not found.") => new ApiError(404, "not_found", message),
  conflict: (message: string, details?: unknown) => new ApiError(409, "conflict", message, details),
  gone: (message: string) => new ApiError(410, "deadline_passed", message),
  tooMany: () => new ApiError(429, "rate_limited", "Too many requests. Please slow down and try again shortly."),
  notConfigured: (service: string) =>
    new ApiError(503, "not_configured", `${service} is not configured on this server yet.`),
  internal: (message = "Something went wrong. Please try again.") => new ApiError(500, "internal", message),
};

export function createRequestId(): string {
  return `req_${crypto.randomBytes(6).toString("hex")}`;
}

export type RateLimitMeta = { limit: number; remaining: number; resetAt: number };

export function buildRateLimitHeaders(meta: RateLimitMeta, requestId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(meta.limit),
    "X-RateLimit-Remaining": String(meta.remaining),
    "X-RateLimit-Reset": String(Math.ceil(meta.resetAt / 1000)),
  };
  if (requestId) headers["X-Request-Id"] = requestId;
  return headers;
}

export async function enforceRateLimit(
  req: NextRequest,
  name: string,
  limit: number,
  windowSec: number,
  identifier?: string,
  requestId?: string
): Promise<
  | { ok: true; meta: RateLimitMeta; headers: Record<string, string> }
  | { ok: false; response: NextResponse }
> {
  const rid = requestId ?? createRequestId();
  const key = `${name}:${identifier ?? clientIp(req)}`;
  const r = await rateLimit(key, limit, windowSec);
  const meta: RateLimitMeta = { limit, remaining: r.remaining, resetAt: r.resetAt };
  const baseHeaders = buildRateLimitHeaders(meta, rid);

  if (!r.ok) {
    const retryAfterSec = Math.max(1, Math.ceil((r.resetAt - Date.now()) / 1000));
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            code: "rate_limited",
            message: "Too many requests. Please slow down and try again shortly.",
            requestId: rid,
          },
        },
        {
          status: 429,
          headers: { ...baseHeaders, "Retry-After": String(retryAfterSec) },
        }
      ),
    };
  }
  return { ok: true, meta, headers: baseHeaders };
}

export function errorResponse(err: unknown, requestId?: string): NextResponse {
  const rid = requestId ?? createRequestId();
  const resHeaders: Record<string, string> = { "X-Request-Id": rid };

  if (err instanceof ApiError) {
    if (err.status >= 500) {
      console.error(`[api:${rid}] ${err.code}:`, err.message);
    }
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
          ...(err.status >= 500 ? { requestId: rid } : {}),
        },
      },
      { status: err.status, headers: resHeaders }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: err.issues[0]?.message ?? "Invalid input.",
          details: err.flatten().fieldErrors,
        },
      },
      { status: 422, headers: resHeaders }
    );
  }
  if (err instanceof AdminNotConfiguredError) {
    console.error(`[api:${rid}] AdminNotConfiguredError:`, err.message);
    const safeMsg =
      process.env.NODE_ENV === "production"
        ? "Platform service is temporarily unavailable. Please try again shortly."
        : "Firebase Admin SDK is not configured on the server yet. Add FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY to .env.local.";
    return NextResponse.json(
      { error: { code: "not_configured", message: safeMsg, requestId: rid } },
      { status: 503, headers: resHeaders }
    );
  }
  console.error(`[api:${rid}] unhandled error:`, err);
  return NextResponse.json(
    {
      error: {
        code: "internal",
        message: "Something went wrong. Please try again.",
        requestId: rid,
      },
    },
    { status: 500, headers: resHeaders }
  );
}

// ─────────────────────────────────────────────────────────────
// Auth resolution: Bearer ID token (fresh claims) → session cookie
// ─────────────────────────────────────────────────────────────

export async function resolveUser(req: NextRequest): Promise<SessionUser | null> {
  const authz = req.headers.get("authorization");
  if (authz?.startsWith("Bearer ")) {
    try {
      // Fast local RS256 verification (checkRevoked = false) prevents 100K RPS outbound auth network bottlenecks.
      const d = await adminAuth().verifyIdToken(authz.slice(7), false);
      return {
        uid: d.uid,
        email: d.email,
        emailVerified: Boolean(d.email_verified),
        name: d.name as string | undefined,
        picture: d.picture,
        role: normalizeRole(d.role),
      };
    } catch (e) {
      if (e instanceof AdminNotConfiguredError) throw e;
      return null;
    }
  }
  const jar = await cookies();
  const c = jar.get(SESSION_COOKIE)?.value;
  if (!c) return null;
  try {
    const d = await adminAuth().verifySessionCookie(c, false);
    return {
      uid: d.uid,
      email: d.email,
      emailVerified: Boolean(d.email_verified),
      name: d.name as string | undefined,
      picture: d.picture,
      role: normalizeRole(d.role),
    };
  } catch (e) {
    if (e instanceof AdminNotConfiguredError) throw e;
    return null;
  }
}

export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

/** Basic CSRF defence for cookie-authenticated state-changing requests. */
function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  if (req.headers.get("authorization")?.startsWith("Bearer ")) return; // token auth isn't ambient
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw Errors.forbidden("Cross-origin request blocked.");
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw Errors.forbidden("Cross-origin request blocked.");
  }
}

// ─────────────────────────────────────────────────────────────
// Route wrapper
// ─────────────────────────────────────────────────────────────

type AuthMode = "none" | "optional" | "required" | UserRole[];

export type RouteCtx<B, P> = {
  req: NextRequest;
  user: SessionUser | null;
  body: B;
  params: P;
  ip: string;
};

type Options<B> = {
  auth?: AuthMode;
  body?: ZodType<B, ZodTypeDef, unknown>;
  /** e.g. { limit: 10, windowSec: 60 }. Defaults to baseline 90 req / 60s; pass `false` to disable. */
  rateLimit?: { limit: number; windowSec: number; name?: string } | false;
  /** Skip same-origin check (webhooks, cron). */
  skipOriginCheck?: boolean;
};

export function route<B = undefined, P = Record<string, string>>(
  opts: Options<B>,
  fn: (ctx: RouteCtx<B, P>) => Promise<unknown>
) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    const requestId = req.headers.get("x-request-id")?.trim() || createRequestId();
    try {
      if (!opts.skipOriginCheck) assertSameOrigin(req);
      const ip = clientIp(req);
      const mode = opts.auth ?? "required";

      let user: SessionUser | null = null;
      if (mode !== "none") {
        user = await resolveUser(req);
        if (!user && mode !== "optional") throw Errors.unauthorized();
        if (user && Array.isArray(mode)) {
          // role-gated: always use fresh claims
          const rec = await adminAuth().getUser(user.uid);
          const role = normalizeRole(rec.customClaims?.role);
          user = { ...user, role };
          const allowed = mode.includes(role) || (isAdminRole(role) && mode.some((m) => isAdminRole(m)));
          if (!allowed) throw Errors.forbidden();
        }
      }

      let rlHeaders: Record<string, string> = { "X-Request-Id": requestId };
      if (opts.rateLimit !== false) {
        const cfg = opts.rateLimit ?? { limit: 90, windowSec: 60, name: req.nextUrl.pathname };
        const rl = await enforceRateLimit(
          req,
          cfg.name ?? req.nextUrl.pathname,
          cfg.limit,
          cfg.windowSec,
          user?.uid ?? ip,
          requestId
        );
        if (!rl.ok) return rl.response;
        rlHeaders = rl.headers;
      }

      let body = undefined as B;
      if (opts.body) {
        let json: unknown = {};
        if (req.method !== "GET") {
          try {
            json = await req.json();
          } catch {
            throw Errors.badRequest("Request body must be valid JSON.");
          }
        } else {
          json = Object.fromEntries(req.nextUrl.searchParams.entries());
        }
        body = opts.body.parse(json);
      }

      const params = (await context?.params) ?? ({} as P);
      const result = await fn({ req, user, body, params, ip });
      if (result instanceof Response) {
        try {
          for (const [hk, hv] of Object.entries(rlHeaders)) {
            if (!result.headers.has(hk)) result.headers.set(hk, hv);
          }
        } catch {
          /* immutable response headers */
        }
        return result;
      }
      return NextResponse.json(result ?? { ok: true }, { headers: rlHeaders });
    } catch (err) {
      return errorResponse(err, requestId);
    }
  };
}

