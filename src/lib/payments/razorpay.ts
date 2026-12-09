import "server-only";
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { isRazorpayServerConfigured, serverEnv } from "@/lib/env";
import { CURRENCY_MAP, convertInrPaiseToCurrency, normalizeCurrency, type SupportedCurrency } from "@/lib/payments/currencies";

let client: Razorpay | null = null;
let fxCache: { fetchedAt: number; inrPerUnit: Partial<Record<SupportedCurrency, number>> } | null = null;

export function razorpay(): Razorpay {
  if (!isRazorpayServerConfigured()) throw new Error("razorpay_not_configured");
  client ??= new Razorpay({ key_id: serverEnv.razorpayKeyId, key_secret: serverEnv.razorpayKeySecret });
  return client;
}

/**
 * Fetches live INR exchange rates (cached 30m in-memory across hot requests; 2s timeout + resilient fallback)
 * so international payers get fair conversion without adding latency at 100K RPS.
 */
export async function getLiveInrPerUnit(currency: SupportedCurrency): Promise<number> {
  if (currency === "INR") return 1;
  const now = Date.now();
  if (fxCache && now - fxCache.fetchedAt < 30 * 60_000 && fxCache.inrPerUnit[currency]) {
    return fxCache.inrPerUnit[currency]!;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch("https://open.er-api.com/v6/latest/INR", { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as { rates?: Record<string, number> };
      const rates = json.rates;
      if (rates) {
        const next: Partial<Record<SupportedCurrency, number>> = { INR: 1 };
        (Object.keys(CURRENCY_MAP) as SupportedCurrency[]).forEach((c) => {
          const perInr = rates[c];
          if (c !== "INR" && typeof perInr === "number" && perInr > 0) {
            next[c] = 1 / perInr;
          }
        });
        fxCache = { fetchedAt: now, inrPerUnit: next };
        if (next[currency]) return next[currency]!;
      }
    }
  } catch {
    /* fail open to static resilient rates */
  }
  return CURRENCY_MAP[currency].fallbackInrPerUnit;
}

/**
 * Creates a Razorpay order in the payer's selected global currency, automatically falling back to INR
 * if international multi-currency settlement is still pending activation on the merchant account.
 */
export async function createGlobalRazorpayOrder(params: {
  inrPaise: number;
  requestedCurrency?: string | null;
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: SupportedCurrency; fellBackToInr: boolean }> {
  const target = normalizeCurrency(params.requestedCurrency);
  const rate = await getLiveInrPerUnit(target);
  const { amountMinor } = convertInrPaiseToCurrency(params.inrPaise, target, rate);

  try {
    const order = await razorpay().orders.create({
      amount: amountMinor,
      currency: target,
      receipt: params.receipt,
      notes: { ...params.notes, requestedCurrency: target, baseInrPaise: String(params.inrPaise) },
    });
    return { id: order.id, amount: Number(order.amount ?? amountMinor), currency: target, fellBackToInr: false };
  } catch (err) {
    const desc = (err as { error?: { description?: string }; message?: string })?.error?.description ?? (err as Error)?.message ?? "";
    const isCurrencyRejection = target !== "INR" && /currency|international|support/i.test(desc);
    if (!isCurrencyRejection) throw err;

    const fallbackOrder = await razorpay().orders.create({
      amount: Math.max(100, Math.round(params.inrPaise)),
      currency: "INR",
      receipt: params.receipt,
      notes: { ...params.notes, requestedCurrency: target, fallbackCurrency: "INR" },
    });
    return {
      id: fallbackOrder.id,
      amount: Number(fallbackOrder.amount ?? params.inrPaise),
      currency: "INR",
      fellBackToInr: true,
    };
  }
}

/** Constant-time comparison of two hex strings. */
export function safeEqualHex(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export function hmacSha256Hex(secret: string, payload: string | Buffer): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret).
 * https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration/#verify-payment-signature
 */
export function verifyPaymentSignature(
  params: { orderId: string; paymentId: string; signature: string },
  secret: string = serverEnv.razorpayKeySecret
): boolean {
  if (!secret || !params.orderId || !params.paymentId || !params.signature) return false;
  const expected = hmacSha256Hex(secret, `${params.orderId}|${params.paymentId}`);
  return safeEqualHex(expected, params.signature);
}

/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret) in X-Razorpay-Signature. */
export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signature: string | null,
  secret: string = serverEnv.razorpayWebhookSecret
): boolean {
  if (!secret || !signature) return false;
  return safeEqualHex(hmacSha256Hex(secret, rawBody), signature);
}

/** HMAC-signed ticket QR payload: "<ticketId>.<sig16>" — verifiable at check-in without a DB secret per ticket. */
export function signTicket(ticketId: string, secret: string = serverEnv.ticketQrSecret): string {
  if (!secret) throw new Error("TICKET_QR_SECRET is not configured");
  return `${ticketId}.${hmacSha256Hex(secret, `ticket:${ticketId}`).slice(0, 32)}`;
}

export function verifyTicketCode(code: string, secret: string = serverEnv.ticketQrSecret): string | null {
  const [id, sig] = code.split(".");
  if (!id || !sig || !secret) return null;
  const expected = hmacSha256Hex(secret, `ticket:${id}`).slice(0, 32);
  return safeEqualHex(expected, sig) ? id : null;
}

