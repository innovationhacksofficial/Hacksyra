/**
 * Sanitizes client- and server-facing error messages so raw vendor names, database errors,
 * SDK stack traces, index URLs, or internal configuration hints are never shown to users.
 */

const TECHNICAL_LEAK_RE =
  /firebase|firestore|firebaseerror|firebase-admin|firebase_admin|supabase|postgrest|pgrst\d+|postgres(?:ql)?|row[- ]level security|\brls\b|missing or insufficient permissions|permission[-_ ]denied|requires an index|failed[-_ ]precondition|resource[-_ ]exhausted|deadline[-_ ]exceeded|console\.firebase\.google\.com|\.env\.local|private_key|service_account|upstash|cloudinary|brevo|resend|econnrefused|enotfound|etimedout|syntaxerror:|typeerror:|referenceerror:|cannot read propert|undefined is not|is not a function|violates (?:foreign key|unique|check|not-null) constraint|syntax error at or near|\b(auth|storage|functions|firestore)\/[a-z0-9-]+|\bat\s+[a-zA-Z0-9_$.]+\s*\(/i;

const PERMISSION_RE =
  /permission[-_ ]denied|missing or insufficient permissions|insufficient permissions|row[- ]level security|unauthenticated|forbidden|not authorized/i;

const NETWORK_RE =
  /network[- ]request[- ]failed|failed to fetch|networkerror|load failed|offline|unavailable|econnrefused|enotfound|etimedout|deadline[-_ ]exceeded|timeout|timed out/i;

const QUOTA_RE =
  /resource[-_ ]exhausted|quota exceeded|too[-_ ]many[-_ ]requests|rate[-_ ]limit|429/i;

const INDEX_OR_BACKEND_RE =
  /requires an index|failed[-_ ]precondition|console\.firebase\.google\.com|internal error|postgrest|pgrst\d+|postgres|supabase|firebase|firestore/i;

function extractRaw(err: unknown): { code: string; message: string } {
  if (typeof err === "string") return { code: "", message: err };
  if (err && typeof err === "object") {
    const rec = err as { code?: unknown; message?: unknown };
    return {
      code: typeof rec.code === "string" ? rec.code : "",
      message: typeof rec.message === "string" ? rec.message : "",
    };
  }
  return { code: "", message: "" };
}

export function isTechnicalErrorMessage(input: unknown): boolean {
  const { code, message } = extractRaw(input);
  const combined = `${code} ${message}`.trim();
  if (!combined) return false;
  return TECHNICAL_LEAK_RE.test(combined);
}

export function friendlyErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again in a moment."
): string {
  const { code, message } = extractRaw(err);
  const combined = `${code} ${message}`.trim();
  if (!combined) return fallback;

  if (!isTechnicalErrorMessage(combined)) {
    return message.trim() || fallback;
  }

  if (PERMISSION_RE.test(combined)) {
    return "You don't have access to view or update this right now. Please sign in and try again.";
  }
  if (NETWORK_RE.test(combined)) {
    return "Connection issue. Please check your internet and try again.";
  }
  if (QUOTA_RE.test(combined)) {
    return "Too many requests right now. Please wait a moment and try again.";
  }
  if (INDEX_OR_BACKEND_RE.test(combined)) {
    return "We couldn't load this right now. Please refresh or try again shortly.";
  }

  return fallback;
}
