"use client";

export type AnalyticsEventName =
  | "hackathon_view"
  | "registration_click"
  | "registration_complete"
  | "organizer_signup"
  | "hackathon_published"
  | "payment_success"
  | "social_share"
  | "cta_click";

type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

const CONSENT_KEY = "hacksyra_analytics_consent";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    clarity?: (...args: unknown[]) => void;
  }
}

export function getAnalyticsConsent(): "granted" | "denied" | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(CONSENT_KEY);
    return val === "granted" || val === "denied" ? val : null;
  } catch {
    return null;
  }
}

export function setAnalyticsConsent(value: "granted" | "denied") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* ignore storage restrictions */
  }
}

/** Strips any accidental email/phone/PII keys before sending analytics events. */
function sanitizeProps(props?: AnalyticsProps): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!props) return out;
  const blocked = /email|phone|mobile|password|token|secret|name|address|card|upi|ifsc|account/i;
  for (const [k, v] of Object.entries(props)) {
    if (blocked.test(k)) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = typeof v === "string" ? v.slice(0, 120) : v;
    }
  }
  return out;
}

export function trackEvent(name: AnalyticsEventName, props?: AnalyticsProps) {
  if (typeof window === "undefined") return;
  if (getAnalyticsConsent() !== "granted") return;

  const clean = sanitizeProps(props);
  try {
    window.gtag?.("event", name, clean);
    window.dataLayer?.push({ event: name, ...clean });
    if (name === "registration_complete" || name === "payment_success") {
      window.fbq?.("track", name === "payment_success" ? "Purchase" : "CompleteRegistration", clean);
    } else if (name === "social_share" || name === "hackathon_view") {
      window.fbq?.("trackCustom", name, clean);
    }
  } catch {
    /* analytics must never break UX */
  }
}

export function trackSocialShare(channel: string, targetPath: string) {
  trackEvent("social_share", { channel, target_path: targetPath });
}
