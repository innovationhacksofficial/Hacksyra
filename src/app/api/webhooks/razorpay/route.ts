import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { verifyWebhookSignature } from "@/lib/payments/razorpay";
import { serverEnv } from "@/lib/env";
import { enforceRateLimit, errorResponse } from "@/lib/server/api";
import { finalizeCapturedPayment, finalizeWebhookRefund, markPaymentFailed } from "@/lib/server/payments";

export const maxDuration = 60;
export const dynamic = "force-dynamic";
const MAX_WEBHOOK_BYTES = 262_144;

export async function POST(req: NextRequest) {
  try {
    const rl = await enforceRateLimit(req, "webhook-razorpay", 300, 60);
    if (!rl.ok) return rl.response;

    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BYTES) {
      return NextResponse.json({ error: { code: "payload_too_large", message: "Webhook payload too large." } }, { status: 413 });
    }
    const signature = req.headers.get("x-razorpay-signature");

    if (!serverEnv.razorpayWebhookSecret) {
      const msg = process.env.NODE_ENV === "production" ? "Payment webhook unavailable." : "Webhook secret not set.";
      return NextResponse.json({ error: { code: "not_configured", message: msg } }, { status: 503 });
    }
    if (!verifyWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ error: { code: "invalid_signature", message: "Invalid webhook signature." } }, { status: 400 });
    }

  let payload: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; method?: string; amount?: number; currency?: string; error_code?: string; error_description?: string } };
      order?: { entity?: { id?: string; amount?: number; currency?: string } };
      refund?: { entity?: { payment_id?: string; amount?: number } };
    };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: { code: "bad_json", message: "Invalid JSON" } }, { status: 400 });
  }

  const eventId =
    req.headers.get("x-razorpay-event-id") ||
    crypto.createHash("sha256").update(rawBody).digest("hex").slice(0, 32);
  const eventName = payload.event ?? "unknown";

  const db = adminDb();
  const evRef = db.collection(COLLECTIONS.WEBHOOK_EVENTS).doc(eventId);
  const already = await db.runTransaction(async (tx) => {
    const snap = await tx.get(evRef);
    if (snap.exists) {
      const status = snap.data()?.status;
      if (status === "processed" || status === "processing") {
        return true;
      }
      // Allow retrying previously failed events.
      tx.update(evRef, {
        status: "processing",
        retryCount: FieldValue.increment(1),
        lastAttemptAt: FieldValue.serverTimestamp(),
      });
      return false;
    }
    tx.set(evRef, {
      id: eventId,
      event: eventName,
      receivedAt: FieldValue.serverTimestamp(),
      status: "processing",
      retryCount: 0,
    });
    return false;
  });
  if (already) {
    return NextResponse.json({ ok: true, deduped: true }, { headers: rl.headers });
  }

  try {
    const payEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;
    if ((eventName === "payment.captured" || eventName === "order.paid") && payEntity?.id && (payEntity?.order_id || orderEntity?.id)) {
      await finalizeCapturedPayment({
        providerOrderId: payEntity.order_id || orderEntity!.id,
        providerPaymentId: payEntity.id,
        method: payEntity.method,
        provider: "razorpay",
        expectedAmount: typeof payEntity.amount === "number" ? payEntity.amount : orderEntity?.amount,
        expectedCurrency: payEntity.currency || orderEntity?.currency,
      });
    } else if (eventName === "payment.failed" && payEntity?.order_id) {
      await markPaymentFailed({
        providerOrderId: payEntity.order_id,
        code: payEntity.error_code,
        message: payEntity.error_description,
      });
    } else if (eventName === "refund.processed") {
      const pid = payload.payload?.refund?.entity?.payment_id || payEntity?.id;
      const refundAmt = payload.payload?.refund?.entity?.amount;
      if (pid) await finalizeWebhookRefund(pid, typeof refundAmt === "number" ? refundAmt : undefined);
    }

    await evRef.update({ status: "processed", processedAt: FieldValue.serverTimestamp() });
    return NextResponse.json({ ok: true }, { headers: rl.headers });
  } catch (err) {
    await evRef.update({ status: "failed", error: err instanceof Error ? err.message : "error" }).catch(() => {});
    console.error("[webhook:razorpay]", err);
    return NextResponse.json({ error: { code: "webhook_error", message: "Processing failed." } }, { status: 500 });
  }
  } catch (outerErr) {
    return errorResponse(outerErr);
  }
}

