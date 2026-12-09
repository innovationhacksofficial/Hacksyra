/**
 * Worldwide Multi-Currency Support for Razorpay Global Checkout
 * Supports INR (UPI / NetBanking / Cards) + major global currencies (International Cards / Wallets).
 */

export const SUPPORTED_CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "SGD",
  "AED",
  "AUD",
  "CAD",
  "JPY",
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export type CurrencySpec = {
  code: SupportedCurrency;
  name: string;
  symbol: string;
  decimals: 0 | 2;
  /** Approximate fallback INR per 1 major unit when external FX API is unreachable or offline. */
  fallbackInrPerUnit: number;
};

export const CURRENCY_MAP: Record<SupportedCurrency, CurrencySpec> = {
  INR: { code: "INR", name: "Indian Rupee (UPI, Cards, NetBanking)", symbol: "₹", decimals: 2, fallbackInrPerUnit: 1 },
  USD: { code: "USD", name: "US Dollar (International Cards / PayPal)", symbol: "$", decimals: 2, fallbackInrPerUnit: 85.5 },
  EUR: { code: "EUR", name: "Euro (International Cards)", symbol: "€", decimals: 2, fallbackInrPerUnit: 92.5 },
  GBP: { code: "GBP", name: "British Pound (International Cards)", symbol: "£", decimals: 2, fallbackInrPerUnit: 108.5 },
  SGD: { code: "SGD", name: "Singapore Dollar (International Cards)", symbol: "S$", decimals: 2, fallbackInrPerUnit: 63.8 },
  AED: { code: "AED", name: "UAE Dirham (International Cards)", symbol: "AED", decimals: 2, fallbackInrPerUnit: 23.3 },
  AUD: { code: "AUD", name: "Australian Dollar (International Cards)", symbol: "A$", decimals: 2, fallbackInrPerUnit: 55.2 },
  CAD: { code: "CAD", name: "Canadian Dollar (International Cards)", symbol: "C$", decimals: 2, fallbackInrPerUnit: 61.0 },
  JPY: { code: "JPY", name: "Japanese Yen (International Cards)", symbol: "¥", decimals: 0, fallbackInrPerUnit: 0.56 },
};

export function normalizeCurrency(raw?: string | null): SupportedCurrency {
  const upper = (raw || "").trim().toUpperCase() as SupportedCurrency;
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(upper) ? upper : "INR";
}

export function isZeroDecimalCurrency(currency: string): boolean {
  return currency.toUpperCase() === "JPY";
}

/**
 * Converts base INR paise into minor units of the requested target currency.
 * Preserves ISO-4217 minor unit rules (0-decimal for JPY, 2-decimal for others)
 * and guarantees >= 100 minor units for any non-zero payment.
 */
export function convertInrPaiseToCurrency(
  inrPaise: number,
  targetCurrency: SupportedCurrency,
  inrPerUnitOverride?: number
): { amountMinor: number; currency: SupportedCurrency; inrPerUnit: number } {
  if (inrPaise <= 0 || targetCurrency === "INR") {
    return { amountMinor: Math.max(0, Math.round(inrPaise)), currency: "INR", inrPerUnit: 1 };
  }
  const spec = CURRENCY_MAP[targetCurrency];
  const inrMajor = inrPaise / 100;
  const rate = inrPerUnitOverride && inrPerUnitOverride > 0 ? inrPerUnitOverride : spec.fallbackInrPerUnit;
  const targetMajor = inrMajor / rate;
  const factor = spec.decimals === 0 ? 1 : 100;
  const rawMinor = Math.round(targetMajor * factor);
  const amountMinor = Math.max(spec.decimals === 0 ? 50 : 100, rawMinor);
  return { amountMinor, currency: targetCurrency, inrPerUnit: rate };
}
