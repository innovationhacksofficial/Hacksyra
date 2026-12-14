/** Money helpers. Integer minor units (paise/cents for 2-decimal currencies; whole units for 0-decimal like JPY). */

export function formatMoney(minor: number, currency = "INR", opts: { compact?: boolean } = {}): string {
  const zeroDec = currency.toUpperCase() === "JPY";
  const major = zeroDec ? minor : minor / 100;
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: zeroDec || major % 1 === 0 ? 0 : 2,
      notation: opts.compact ? "compact" : "standard",
    }).format(major);
  } catch {
    return `${currency} ${zeroDec ? Math.round(major) : major.toFixed(2)}`;
  }
}

/** Format a major-unit amount (₹ prizes are stored in major units). */
export function formatMajor(major: number, currency = "INR", compact = false): string {
  return formatMoney(Math.round(major * 100), currency, { compact });
}

export type PrizeLike = {
  name?: string;
  rank?: number | null;
  type?: string;
  cashAmount?: number | null;
  currency?: string;
  description?: string;
  winnersCount?: number;
};

export type HackathonPrizeInput = {
  prizes?: PrizeLike[] | null;
  totalPrizeInPaise?: number | null;
  currency?: string | null;
  hasParticipationCertificates?: boolean | null;
};

export type HackathonPrizeSummary = {
  cashPaise: number;
  hasCash: boolean;
  hasNonCash: boolean;
  nonCashHighlight: string | null;
  extraNonCashCount: number;
  /** Short badge label (e.g. "₹2L", "Apple MacBook Pro", "Certificates"). null if none listed. */
  compactLabel: string | null;
  /** Full sidebar/header pool label (e.g. "₹2,00,000", "Apple MacBook Pro", "Verified Certs", "TBA"). */
  fullLabel: string;
  /** Listing row summary (e.g. "₹2L in prizes", "₹2L + Apple MacBook Pro", "Apple MacBook Pro + 1 more"). */
  listingText: string | null;
};

const GENERIC_PRIZE_TITLE_RE =
  /^(1st|2nd|3rd|4th|first|second|third|fourth)(\s+place)?(\s+(grand\s+)?(winner|prize|runner\s*-?\s*up))?$/i;
const PURE_MONEY_TEXT_RE =
  /^(?:₹|rs\.?|inr|\$|usd|eur|€|gbp|£)\s*[\d,]+(?:\.\d+)?\s*(?:k|l|lac|lakh|cr|crore)?(?:\s*(?:cash(?:\s+prize)?|prize(?:\s+money)?))?$/i;
const LEADING_MONEY_CLAUSE_RE =
  /^(?:(?:up\s*to|worth|win)\s+)?(?:₹|rs\.?|inr|\$|usd|eur|€|gbp|£)\s*[\d,]+(?:\.\d+)?\s*(?:k|l|lac|lakh|cr|crore)?\s*(?:cash(?:\s+prize)?|prize(?:\s+money)?)?(?:\s*(?:and|&|\+|with|,|-)\s*)?/i;
const WINNER_CERT_RE =
  /^(?:official\s+)?(?:winner(?:'?s)?|winning|merit|achievement|completion)\s+certificates?(?:\s+of\s+[a-z\s]+)?$/i;

/** Clean a raw prize perk fragment, stripping duplicate cash wording and normalizing certificate labels. */
export function normalizePrizePerkText(raw: string, stripCashPrefix: boolean): string {
  let clean = raw.trim();
  if (!clean) return "";
  if (stripCashPrefix) {
    if (PURE_MONEY_TEXT_RE.test(clean)) return "";
    clean = clean.replace(LEADING_MONEY_CLAUSE_RE, "").trim();
  }
  if (!clean) return "";
  if (WINNER_CERT_RE.test(clean)) return "Winning Certs";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Derive unified cash + non-cash prize display strings across cards, discovery rows, and detail sidebar. */
export function getHackathonPrizeSummary(h: HackathonPrizeInput): HackathonPrizeSummary {
  const currency = h.currency || "INR";
  const prizes = [...(h.prizes ?? [])].sort(
    (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
  );
  const computedValuePaise = prizes.reduce(
    (sum, p) =>
      sum +
      (Number(p.cashAmount) > 0
        ? Math.round(Number(p.cashAmount) * Math.max(1, Number(p.winnersCount) || 1) * 100)
        : 0),
    0
  );
  const cashPaise = computedValuePaise > 0 ? computedValuePaise : Math.max(0, h.totalPrizeInPaise ?? 0);
  const hasCash = cashPaise > 0;
  const hasCashTypePrize = prizes.some((p) => p.type === "cash") || (hasCash && prizes.length === 0);

  const seen = new Set<string>();
  const nonCashHighlights: string[] = [];
  const pushUnique = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    nonCashHighlights.push(clean);
  };

  for (const p of prizes) {
    const hasRowAmount = Number(p.cashAmount) > 0;
    const rawDesc = (p.description ?? "").trim();
    if (rawDesc) {
      for (const part of rawDesc.split(/\r?\n|\s*\+\s*|\s*\|\s*|\s+\band\b\s+/i)) {
        const cleaned = normalizePrizePerkText(part, hasRowAmount);
        if (cleaned) pushUnique(cleaned);
      }
    }
    const rawName = (p.name ?? "").trim();
    if (rawName && !GENERIC_PRIZE_TITLE_RE.test(rawName)) {
      if (p.type === "non_cash" || !hasRowAmount) {
        const cleanedName = normalizePrizePerkText(rawName, hasRowAmount);
        if (cleanedName) pushUnique(cleanedName);
      }
    }
  }

  const resolvedHighlight =
    nonCashHighlights[0] ?? (hasCash && hasCashTypePrize ? "Winning Certs" : null);
  const extraNonCashCount = Math.max(0, nonCashHighlights.length - 1);
  const hasNonCash =
    nonCashHighlights.length > 0 || prizes.some((p) => p.type === "non_cash");

  if (hasCash) {
    const compactCash = formatMajor(cashPaise / 100, currency, true);
    const fullCash = formatMajor(cashPaise / 100, currency, false);
    return {
      cashPaise,
      hasCash: true,
      hasNonCash,
      nonCashHighlight: resolvedHighlight,
      extraNonCashCount,
      compactLabel: compactCash,
      fullLabel: fullCash,
      listingText: resolvedHighlight ? `${compactCash} + ${resolvedHighlight}` : `${compactCash} in prizes`,
    };
  }

  if (resolvedHighlight) {
    return {
      cashPaise: 0,
      hasCash: false,
      hasNonCash: true,
      nonCashHighlight: resolvedHighlight,
      extraNonCashCount,
      compactLabel: resolvedHighlight,
      fullLabel: resolvedHighlight,
      listingText: extraNonCashCount > 0 ? `${resolvedHighlight} + ${extraNonCashCount} more` : resolvedHighlight,
    };
  }

  if (prizes.length > 0) {
    const fallback = h.hasParticipationCertificates ? "Certs & Goodies" : "Swag & Goodies";
    return {
      cashPaise: 0,
      hasCash: false,
      hasNonCash: true,
      nonCashHighlight: null,
      extraNonCashCount: 0,
      compactLabel: fallback,
      fullLabel: fallback,
      listingText: fallback,
    };
  }

  if (h.hasParticipationCertificates) {
    return {
      cashPaise: 0,
      hasCash: false,
      hasNonCash: false,
      nonCashHighlight: null,
      extraNonCashCount: 0,
      compactLabel: "Certificates",
      fullLabel: "Certificates",
      listingText: "Verified Certificates",
    };
  }

  return {
    cashPaise: 0,
    hasCash: false,
    hasNonCash: false,
    nonCashHighlight: null,
    extraNonCashCount: 0,
    compactLabel: null,
    fullLabel: "TBA",
    listingText: null,
  };
}

export type CouponLike = {
  type: "percentage" | "fixed";
  value: number; // percentage 0-100 or fixed minor units
  isActive: boolean;
  usageLimit?: number | null;
  usedCount: number;
  minOrderAmount?: number | null;
  validFrom?: number | null; // millis
  validUntil?: number | null; // millis
  applicableTierIds?: string[] | null;
};

export type CouponCheck =
  | { ok: true; discount: number; total: number }
  | { ok: false; reason: string };

/**
 * Pure coupon math + validity check. Discount never exceeds subtotal; result is integer paise.
 * Razorpay requires ≥ 100 paise, so a non-zero total below ₹1 is rounded up to ₹1;
 * a 100% coupon yields total 0 (registration confirmed without payment).
 */
export function applyCoupon(subtotal: number, coupon: CouponLike, ctx: { tierId?: string; now?: number } = {}): CouponCheck {
  const now = ctx.now ?? Date.now();
  if (!Number.isInteger(subtotal) || subtotal < 0) return { ok: false, reason: "Invalid amount." };
  if (!coupon.isActive) return { ok: false, reason: "This coupon is no longer active." };
  if (coupon.validFrom && now < coupon.validFrom) return { ok: false, reason: "This coupon isn't valid yet." };
  if (coupon.validUntil && now > coupon.validUntil) return { ok: false, reason: "This coupon has expired." };
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return { ok: false, reason: "This coupon has been fully redeemed." };
  if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) return { ok: false, reason: `Minimum order is ${formatMoney(coupon.minOrderAmount)}.` };
  if (coupon.applicableTierIds?.length && ctx.tierId && !coupon.applicableTierIds.includes(ctx.tierId)) {
    return { ok: false, reason: "This coupon doesn't apply to the selected ticket." };
  }

  let discount = 0;
  if (coupon.type === "percentage") {
    const pct = Math.min(100, Math.max(0, coupon.value));
    discount = Math.floor((subtotal * pct) / 100);
  } else {
    discount = Math.max(0, Math.floor(coupon.value));
  }
  discount = Math.min(discount, subtotal);
  let total = subtotal - discount;
  if (total > 0 && total < 100) {
    total = 100;
    discount = subtotal - total;
  }
  return { ok: true, discount, total };
}

