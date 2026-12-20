import "server-only";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { isRazorpayServerConfigured, serverEnv } from "@/lib/env";
import { generateInvoiceNumber, incrementShardedCounter } from "@/lib/server/sharded-counters";
import { runInBackground } from "@/lib/server/background";
import { createGlobalRazorpayOrder, razorpay, signTicket } from "@/lib/payments/razorpay";
import { normalizeCurrency } from "@/lib/payments/currencies";
import { Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { notify, notifyAdmins } from "@/lib/server/notify";
import { escapeHtml } from "@/lib/email/layout";
import { buildRegistrationCongratsEmail, buildStarterKitRegistrationEmail } from "@/lib/email/templates";
import { formatMoney } from "@/lib/domain/money";
import type { Hackathon, Organization } from "@/types";
import type { OrderDoc, PaymentDoc } from "@/types/commerce";

const DEFAULT_LISTING_FEE_PAISE = 0;
const RESERVATION_MS = 15 * 60_000;

export async function nextInvoiceNumber(): Promise<string> {
  return generateInvoiceNumber();
}

export async function getListingFeePaise(): Promise<number> {
  const snap = await adminDb().collection(COLLECTIONS.PLATFORM_SETTINGS).doc(DOCS.PLATFORM_SETTINGS).get();
  const v = snap.data()?.listingFeeInPaise;
  return typeof v === "number" && v >= 0 ? v : DEFAULT_LISTING_FEE_PAISE;
}

export async function createListingFeeOrder(params: {
  uid: string;
  email?: string;
  name?: string;
  hackathonId: string;
  currency?: string;
}) {
  const db = adminDb();
  const requestedCurrency = normalizeCurrency(params.currency);
  const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.hackathonId);
  const hSnap = await hRef.get();
  if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
  const h = hSnap.data()!;
  if (h.organizerId !== params.uid) throw Errors.forbidden("Only the hackathon organizer can pay the listing fee.");
  if (h.status !== "payment_pending") {
    throw Errors.conflict(`Listing fee order is only created when status is awaiting payment (currently "${h.status}").`);
  }

  const amount = await getListingFeePaise();
  if (amount === 0) {
    throw Errors.conflict("Listing fee is currently ₹0. Re-submit the hackathon to move straight to review.");
  }
  if (amount < 100) throw Errors.badRequest("Platform listing fee must be ₹0 or at least ₹1.");

  const idempotencyKey = `listing_${params.hackathonId}_${requestedCurrency}`;
  const existingSnap = await db
    .collection(COLLECTIONS.ORDERS)
    .where("idempotencyKey", "==", idempotencyKey)
    .where("status", "==", "pending")
    .limit(1)
    .get();

  if (!existingSnap.empty) {
    const o = existingSnap.docs[0].data() as OrderDoc;
    const expMs = o.expiresAt?.toMillis() ?? 0;
    if (expMs > Date.now() + 60_000 && o.currency === requestedCurrency) {
      return {
        orderId: existingSnap.docs[0].id,
        razorpayOrderId: o.razorpayOrderId!,
        amount: o.total,
        currency: o.currency,
        keyId: serverEnv.razorpayKeyId,
        devBypass: o.paymentProvider === "dev",
      };
    }
  }

  const rzpReady = isRazorpayServerConfigured();
  const devBypass = !rzpReady && serverEnv.paymentsDevBypass;
  if (!rzpReady && !devBypass) {
    throw Errors.notConfigured("Payments (Razorpay)");
  }

  const orderId = `ord_${nanoid(14)}`;
  const paymentId = `paydoc_${nanoid(14)}`;
  const orderNumber = `HS-${Date.now().toString(36).toUpperCase()}`;

  let rzpOrderId = `order_dev_${nanoid(12)}`;
  let chargeAmount = amount;
  let chargeCurrency: string = "INR";
  if (rzpReady) {
    const rzpOrder = await createGlobalRazorpayOrder({
      inrPaise: amount,
      requestedCurrency,
      receipt: orderId,
      notes: { kind: "listing_fee", hackathonId: params.hackathonId, orderId, uid: params.uid },
    });
    rzpOrderId = rzpOrder.id;
    chargeAmount = rzpOrder.amount;
    chargeCurrency = rzpOrder.currency;
  }

  const now = FieldValue.serverTimestamp();
  const expiresAt = Timestamp.fromMillis(Date.now() + 30 * 60_000);
  const batch = db.batch();

  batch.set(db.collection(COLLECTIONS.ORDERS).doc(orderId), {
    id: orderId,
    orderNumber,
    kind: "listing_fee",
    hackathonId: params.hackathonId,
    hackathonName: h.name,
    hackathonSlug: h.slug,
    userId: params.uid,
    userEmail: params.email ?? h.contactEmail,
    userName: params.name ?? h.organizerName,
    organizerId: params.uid,
    subtotal: chargeAmount,
    discountAmount: 0,
    total: chargeAmount,
    currency: chargeCurrency,
    baseInrPaise: amount,
    status: "pending",
    paymentProvider: devBypass ? "dev" : "razorpay",
    razorpayOrderId: rzpOrderId,
    idempotencyKey,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.collection(COLLECTIONS.PAYMENTS).doc(paymentId), {
    id: paymentId,
    orderId,
    kind: "listing_fee",
    hackathonId: params.hackathonId,
    userId: params.uid,
    organizerId: params.uid,
    provider: devBypass ? "dev" : "razorpay",
    providerOrderId: rzpOrderId,
    amount: chargeAmount,
    currency: chargeCurrency,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  });

  await batch.commit();

  return {
    orderId,
    razorpayOrderId: rzpOrderId,
    amount: chargeAmount,
    currency: chargeCurrency,
    keyId: rzpReady ? serverEnv.razorpayKeyId : "",
    devBypass,
  };
}

/**
 * Idempotently marks an order & payment captured and runs kind-specific side effects
 * (listing fee → pending_review; registration → confirmed + ticket + QR + counters + invoice).
 */
export async function finalizeCapturedPayment(params: {
  orderId?: string;
  providerOrderId?: string;
  providerPaymentId: string;
  method?: string;
  provider: "razorpay" | "dev";
  expectedAmount?: number;
  expectedCurrency?: string;
}): Promise<{ ok: true; alreadyProcessed: boolean; orderId: string; kind: string; hackathonId: string; ticketId?: string }> {
  const db = adminDb();

  let orderId = params.orderId;
  if (!orderId && params.providerOrderId) {
    const q = await db.collection(COLLECTIONS.ORDERS).where("razorpayOrderId", "==", params.providerOrderId).limit(1).get();
    if (q.empty) throw Errors.notFound("Order not found for Razorpay order ID.");
    orderId = q.docs[0].id;
  }
  if (!orderId) throw Errors.badRequest("Order identifier missing.");

  const orderRef = db.collection(COLLECTIONS.ORDERS).doc(orderId);
  const preOrderSnap = await orderRef.get();
  if (!preOrderSnap.exists) throw Errors.notFound("Order not found.");
  const preOrder = preOrderSnap.data() as OrderDoc;
  if (preOrder.status === "paid") {
    return { ok: true, alreadyProcessed: true, orderId, kind: preOrder.kind, hackathonId: preOrder.hackathonId };
  }
  const payQuery = await db.collection(COLLECTIONS.PAYMENTS).where("orderId", "==", orderId).limit(1).get();
  const payRef = payQuery.empty ? null : payQuery.docs[0].ref;
  const invNum = await nextInvoiceNumber();

  const txResult = await db.runTransaction(async (tx) => {
    const oSnap = await tx.get(orderRef);
    if (!oSnap.exists) throw Errors.notFound("Order not found.");
    const order = oSnap.data() as OrderDoc;

    if (order.status === "paid") {
      return {
        alreadyProcessed: true,
        order,
        ticketId: undefined as string | undefined,
      };
    }
    if (order.status === "refunded") {
      throw Errors.conflict("Order was already refunded.");
    }
    if (
      typeof params.expectedAmount === "number" &&
      params.expectedAmount !== Number(order.total)
    ) {
      throw Errors.badRequest("Webhook payment amount does not match order total.");
    }
    if (
      params.expectedCurrency &&
      params.expectedCurrency.toUpperCase() !== String(order.currency || "INR").toUpperCase()
    ) {
      throw Errors.badRequest("Webhook payment currency does not match order currency.");
    }

    // Read all conditional docs BEFORE performing any Firestore writes.
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(order.hackathonId);
    const tierRef = order.tierId ? db.collection(COLLECTIONS.TICKET_TIERS).doc(order.tierId) : null;
    const couponRef = order.couponId ? db.collection(COLLECTIONS.COUPONS).doc(order.couponId) : null;
    const regId = `${order.hackathonId}_${order.userId}`;
    const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(regId);
    const [hSnap, regSnap, tierSnap, couponSnap] = await Promise.all([
      order.kind === "listing_fee" ? tx.get(hRef) : Promise.resolve(null),
      order.kind !== "listing_fee" ? tx.get(regRef) : Promise.resolve(null),
      order.kind !== "listing_fee" && tierRef ? tx.get(tierRef) : Promise.resolve(null),
      order.kind !== "listing_fee" && couponRef ? tx.get(couponRef) : Promise.resolve(null),
    ]);

    const now = FieldValue.serverTimestamp();
    tx.update(orderRef, {
      status: "paid",
      paymentProvider: params.provider,
      razorpayPaymentId: params.providerPaymentId,
      paidAt: now,
      updatedAt: now,
    });

    if (payRef) {
      tx.update(payRef, {
        status: "captured",
        provider: params.provider,
        providerPaymentId: params.providerPaymentId,
        method: params.method ?? (params.provider === "dev" ? "dev" : "razorpay"),
        capturedAt: now,
        updatedAt: now,
      });
    }

    const invoiceId = `inv_${nanoid(12)}`;
    tx.set(db.collection(COLLECTIONS.INVOICES).doc(invoiceId), {
      id: invoiceId,
      invoiceNumber: invNum,
      orderId,
      paymentId: payRef?.id ?? params.providerPaymentId,
      userId: order.userId,
      hackathonId: order.hackathonId,
      kind: order.kind,
      amount: order.total,
      currency: order.currency,
      lineItems:
        order.kind === "listing_fee"
          ? [
              {
                description: `Hackathon listing fee — ${order.hackathonName ?? order.hackathonId}`,
                amount: order.total,
              },
            ]
          : [
              {
                description: `${order.tierName ?? "Ticket"} — ${order.hackathonName ?? order.hackathonId}`,
                amount: order.ticketAmount ?? order.subtotal,
              },
              ...((order.gstAmount ?? 0) > 0
                ? [{ description: "GST (₹3 flat platform tax)", amount: order.gstAmount! }]
                : []),
            ],
      billedTo: { name: order.userName ?? "User", email: order.userEmail ?? "" },
      createdAt: now,
      updatedAt: now,
    });

    let ticketId: string | undefined;
    let ticketNumber: string | undefined;

    if (order.kind === "listing_fee") {
      if (hSnap?.exists) {
        const h = hSnap.data()!;
        const updates: Record<string, unknown> = {
          listingFee: {
            amountInPaise: order.total,
            orderId,
            paymentId: params.providerPaymentId,
            paid: true,
            paidAt: now,
            provider: params.provider,
          },
          updatedAt: now,
        };
        if (h.status === "payment_pending" || h.status === "draft") {
          updates.status = "pending_review";
          updates["review.submittedAt"] = now;
        }
        tx.update(hRef, updates);
      }
    } else {
      // Registration payment (keep ONLY essential user/ticket/seat docs inside transaction; push global stats outside!)
      ticketId = `tkt_${nanoid(12)}`;
      ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}-${nanoid(4).toUpperCase()}`;
      let qrCode: string | null = null;
      try {
        if (serverEnv.ticketQrSecret) qrCode = signTicket(ticketId);
      } catch (e) {
        console.warn("[ticket] QR signing skipped:", e);
      }

      const hasFiniteTierCapacity = Boolean(tierSnap?.exists && tierSnap.data()?.capacity != null);
      if (tierRef && hasFiniteTierCapacity) {
        tx.update(tierRef, {
          sold: FieldValue.increment(1),
          ...(order.reservationId ? { reserved: FieldValue.increment(-1) } : {}),
          updatedAt: now,
        });
      }

      if (order.reservationId && hasFiniteTierCapacity) {
        tx.update(db.collection(COLLECTIONS.SEAT_RESERVATIONS).doc(order.reservationId), {
          status: "consumed",
          consumedAt: now,
        });
      }

      if (order.couponId && couponRef && couponSnap?.exists) {
        const cData = couponSnap.data() as { usageLimit?: number | null; usedCount?: number };
        if (cData.usageLimit != null && (cData.usedCount ?? 0) >= cData.usageLimit) {
          console.warn("[payments] coupon exceeded usageLimit on capture", order.couponId);
        }
        tx.update(couponRef, {
          usedCount: FieldValue.increment(1),
          updatedAt: now,
        });
        const redId = `${order.couponId}_${order.userId}`;
        tx.set(db.collection(COLLECTIONS.COUPON_REDEMPTIONS).doc(redId), {
          couponId: order.couponId,
          userId: order.userId,
          orderId,
          hackathonId: order.hackathonId,
          discountAmount: order.discountAmount,
          createdAt: now,
        });
      }

      tx.set(db.collection(COLLECTIONS.TICKETS).doc(ticketId), {
        id: ticketId,
        ticketNumber,
        orderId,
        registrationId: regId,
        hackathonId: order.hackathonId,
        hackathonName: order.hackathonName ?? "",
        hackathonSlug: order.hackathonSlug ?? "",
        organizerId: order.organizerId,
        userId: order.userId,
        attendeeName: order.userName ?? "",
        attendeeEmail: order.userEmail ?? "",
        tierId: order.tierId ?? null,
        tierName: order.tierName ?? "Standard",
        status: "active",
        qrCode,
        createdAt: now,
        updatedAt: now,
      });

      if (regSnap?.exists) {
        tx.update(regRef, {
          status: "confirmed",
          ticketId,
          orderId,
          statusHistory: FieldValue.arrayUnion({
            status: "confirmed",
            timestamp: Timestamp.now(),
            note: `Payment captured (${params.provider})`,
          }),
          updatedAt: now,
        });
      }
    }

    return { alreadyProcessed: false, order, ticketId, ticketNumber };
  });

  if (!txResult.alreadyProcessed) {
    const o = txResult.order as OrderDoc;
    const baseInrPaise = Number(o.baseInrPaise ?? o.total);
    const gstAmount = Number(o.gstAmount ?? 0);
    const ticketBasePaise = Math.max(0, baseInrPaise - gstAmount);
    const platformFeeAmount = Number(
      o.platformFeeAmount ?? (o.kind === "registration" && ticketBasePaise > 0 ? Math.round(ticketBasePaise * 0.02) : 0)
    );
    const organizerNetAmount = Number(
      o.organizerNetAmount ?? Math.max(0, ticketBasePaise - platformFeeAmount)
    );
    // Defer all sharded counters, organizer payout snapshots, audit, and email notifications
    // via Next.js after() so /api/payments/verify returns the confirmed ticket immediately.
    runInBackground("payment-capture-side-effects", async () => {
      await Promise.allSettled([
        audit({
          actorId: o.userId,
          actorEmail: o.userEmail,
          action: o.kind === "listing_fee" ? "payment.listing_fee_captured" : "payment.registration_captured",
          resource: "orders",
          resourceId: orderId,
          metadata: {
            amount: o.total,
            currency: o.currency,
            baseInrPaise,
            gstAmount,
            platformFeeAmount,
            organizerNetAmount,
            provider: params.provider,
            hackathonId: o.hackathonId,
          },
        }),
        o.kind === "listing_fee"
          ? incrementShardedCounter(COLLECTIONS.STATS, DOCS.PLATFORM_STATS, { listingFeeRevenueInPaise: baseInrPaise })
          : Promise.allSettled([
              incrementShardedCounter(COLLECTIONS.STATS, DOCS.PLATFORM_STATS, {
                totalRegistrations: 1,
                gstCollectedInPaise: gstAmount,
                innovationHacksFeeRevenueInPaise: platformFeeAmount,
              }),
              incrementShardedCounter(COLLECTIONS.HACKATHONS, o.hackathonId, { registrationCount: 1 }),
              incrementShardedCounter(COLLECTIONS.PAYOUTS, o.organizerId, {
                grossRevenueInPaise: baseInrPaise,
                gstCollectedInPaise: gstAmount,
                platformFeeInPaise: platformFeeAmount,
                netPayableInPaise: organizerNetAmount,
                ticketsSold: 1,
              }),
              // Finite capacity tiers already increment `sold` inside the transaction above.
              o.tierId && !(o.reservationId)
                ? incrementShardedCounter(COLLECTIONS.TICKET_TIERS, o.tierId, { sold: 1 })
                : Promise.resolve(),
              db
                .collection(COLLECTIONS.USERS)
                .doc(o.userId)
                .set({ hackathonsJoined: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true }),
            ]),
      ]);

      if (o.kind === "listing_fee") {
        await Promise.allSettled([
          notify({
            userId: o.userId,
            type: "payment_success",
            title: "Listing fee paid — submitted for review!",
            message: `${o.hackathonName ?? "Your hackathon"} is now in the admin review queue. We'll notify you as soon as it goes live.`,
            linkUrl: `/organizer/events`,
            hackathonId: o.hackathonId,
            email: {
              subject: `Receipt & submission confirmation: ${o.hackathonName}`,
              layout: {
                bodyHtml: `<p>Thanks! We received your listing fee of <strong>${escapeHtml(formatMoney(o.total, o.currency || "INR"))}</strong> (Order ${escapeHtml(o.orderNumber)}).</p><p><strong>${escapeHtml(o.hackathonName ?? "Your hackathon")}</strong> is now pending admin review and will go live right after approval.</p>`,
                cta: { label: "View your events", url: "/organizer/events" },
              },
            },
          }),
          notifyAdmins({
            type: "system",
            title: "New hackathon awaiting review",
            message: `${o.hackathonName ?? "A hackathon"} paid the ${formatMoney(o.total, o.currency || "INR")} listing fee and is ready for approval.`,
            linkUrl: `/admin/reviews/${o.hackathonId}`,
            hackathonId: o.hackathonId,
          }),
        ]);
      } else {
        const payoutDocRef = db.collection(COLLECTIONS.PAYOUTS).doc(o.organizerId);
        const [payoutSnap, hDocSnap] = await Promise.all([
          payoutDocRef.get(),
          db.collection(COLLECTIONS.HACKATHONS).doc(o.hackathonId).get(),
        ]);
        const hack = hDocSnap.exists ? (hDocSnap.data() as Hackathon) : null;

        // Only snapshot payoutDestination if missing on payouts/{organizerId} (avoids hot-doc write on every ticket)
        if (!payoutSnap.exists || !payoutSnap.data()?.payoutDestination) {
          const orgSnap = await db.collection(COLLECTIONS.ORGANIZATIONS).where("ownerId", "==", o.organizerId).limit(1).get();
          if (!orgSnap.empty) {
            const org = orgSnap.docs[0].data() as Organization;
            if (org.payoutDetails) {
              await payoutDocRef.set(
                {
                  organizerId: o.organizerId,
                  organizationId: org.id,
                  organizationName: org.name,
                  payoutDestination: {
                    accountHolderName: org.payoutDetails.accountHolderName || "",
                    bankName: org.payoutDetails.bankName || "",
                    ifscCode: org.payoutDetails.ifscCode || "",
                    phone: org.payoutDetails.phone || "",
                    email: org.payoutDetails.email || org.contactEmail || "",
                    upiId: org.payoutDetails.upiId || "",
                    razorpayAccountId: org.payoutDetails.razorpayAccountId || "",
                  },
                  updatedAt: FieldValue.serverTimestamp(),
                },
                { merge: true }
              );
            }
          }
        }

        const useCustomStarterKit =
          hack?.starterKitEmail?.enabled !== false &&
          Boolean(hack?.starterKitEmail?.subject?.trim() && hack?.starterKitEmail?.content?.trim());

        const congrats = useCustomStarterKit
          ? buildStarterKitRegistrationEmail({
              participantName: o.userName || "Builder",
              hackathonName: o.hackathonName || hack?.name || "Hackathon",
              hackathonSlug: o.hackathonSlug || hack?.slug || "",
              ticketNumber: txResult.ticketNumber,
              tierName: o.tierName || "Ticket",
              amountPaidPaise: o.total,
              currency: o.currency,
              orderNumber: o.orderNumber,
              status: "confirmed",
              starterKitSubject: hack!.starterKitEmail!.subject,
              starterKitContent: hack!.starterKitEmail!.content,
              whatsappUrl: hack?.whatsappUrl,
              discordUrl: hack?.discordUrl,
            })
          : buildRegistrationCongratsEmail({
              participantName: o.userName || "Builder",
              hackathonName: o.hackathonName || "Hackathon",
              hackathonSlug: o.hackathonSlug || "",
              ticketNumber: txResult.ticketNumber,
              tierName: o.tierName || "Ticket",
              amountPaidPaise: o.total,
              currency: o.currency,
              orderNumber: o.orderNumber,
              status: "confirmed",
            });

        await Promise.allSettled([
          notify({
            userId: o.userId,
            type: "registration_confirmed",
            title: congrats.title,
            message: `Congratulations! Payment of ${formatMoney(o.total, o.currency || "INR")} confirmed. Your QR pass is ready — next: form your team and watch live updates.`,
            linkUrl: o.hackathonSlug ? `/hackathons/${o.hackathonSlug}/register` : `/dashboard/tickets`,
            hackathonId: o.hackathonId,
            email: {
              subject: congrats.subject,
              ...(hack?.contactEmail ? { replyTo: hack.contactEmail } : {}),
              layout: {
                title: congrats.title,
                bodyHtml: congrats.bodyHtml,
                cta: congrats.cta,
              },
            },
          }),
          o.organizerId && o.organizerId !== o.userId
            ? notify({
                userId: o.organizerId,
                type: "payment_success",
                title: `New paid ticket (${formatMoney(o.total, o.currency || "INR")}) — ${o.hackathonName ?? "Hackathon"}`,
                message: `${o.userName || o.userEmail || "A builder"} paid ${formatMoney(o.total)} (${o.tierName ?? "Ticket"}). Recorded in your payout ledger.`,
                linkUrl: `/organizer/payments`,
                hackathonId: o.hackathonId,
              })
            : Promise.resolve(),
        ]);
      }
    });
  }

  return {
    ok: true,
    alreadyProcessed: txResult.alreadyProcessed,
    orderId,
    kind: txResult.order.kind,
    hackathonId: txResult.order.hackathonId,
    ticketId: txResult.ticketId,
  };
}

export async function markPaymentFailed(params: { providerOrderId?: string; orderId?: string; code?: string; message?: string }) {
  const db = adminDb();
  let orderId = params.orderId;
  if (!orderId && params.providerOrderId) {
    const q = await db.collection(COLLECTIONS.ORDERS).where("razorpayOrderId", "==", params.providerOrderId).limit(1).get();
    if (q.empty) return;
    orderId = q.docs[0].id;
  }
  if (!orderId) return;

  const orderSnap = await db.collection(COLLECTIONS.ORDERS).doc(orderId).get();
  const order = orderSnap.data() as OrderDoc | undefined;
  if (!order || order.status === "paid") return;

  const payQ = await db.collection(COLLECTIONS.PAYMENTS).where("orderId", "==", orderId).limit(1).get();
  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.update(orderSnap.ref, { status: "failed", updatedAt: now });
  if (!payQ.empty) {
    batch.update(payQ.docs[0].ref, {
      status: "failed",
      failureCode: params.code ?? "payment_failed",
      failureMessage: params.message ?? "Payment failed",
      updatedAt: now,
    });
  }
  await batch.commit();

  await notify({
    userId: order.userId,
    type: "payment_failed",
    title: "Payment could not be completed",
    message: params.message || "Your payment didn't go through. You can safely retry from Payments.",
    linkUrl: order.kind === "listing_fee" ? `/organizer/create?id=${order.hackathonId}` : `/hackathons/${order.hackathonSlug ?? ""}/register`,
    hackathonId: order.hackathonId,
    email: { subject: `Payment failed for ${order.hackathonName ?? "HACKSYRA"}` },
  });
}

export async function refundPayment(params: {
  paymentId: string;
  actorId: string;
  actorEmail?: string;
  isAdmin: boolean;
  amountInPaise?: number;
  reason: string;
}) {
  const db = adminDb();
  const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(params.paymentId);

  // Atomically lock payment status inside a transaction BEFORE calling Razorpay to prevent double refunds.
  const locked = await db.runTransaction(async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) throw Errors.notFound("Payment not found.");
    const payment = paySnap.data() as PaymentDoc;

    // Organizers may NEVER self-refund their own platform listing fee.
    if (payment.kind === "listing_fee" && !params.isAdmin) {
      throw Errors.forbidden("Listing fee refunds can only be issued by platform admins.");
    }
    if (!params.isAdmin && payment.organizerId !== params.actorId) {
      throw Errors.forbidden("Only the event organizer or an admin can issue a refund.");
    }
    if (payment.status !== "captured") {
      throw Errors.conflict(`Cannot refund payment in status "${payment.status}".`);
    }
    const refundAmount = params.amountInPaise ?? payment.amount;
    if (refundAmount <= 0 || refundAmount > payment.amount) {
      throw Errors.badRequest("Invalid refund amount.");
    }
    tx.update(payRef, { status: "refund_pending", updatedAt: FieldValue.serverTimestamp() });
    return { payment, refundAmount };
  });

  const { payment, refundAmount } = locked;
  const isFullRefund = refundAmount >= payment.amount;

  let providerRefundId = `rfnd_dev_${nanoid(12)}`;
  // Only revert to "captured" for explicit pre-call validation errors (never on ambiguous network timeouts).
  if (payment.provider === "razorpay") {
    if (!isRazorpayServerConfigured()) {
      await payRef.update({ status: "captured", updatedAt: FieldValue.serverTimestamp() }).catch(() => {});
      throw Errors.notConfigured("Razorpay");
    }
    if (!payment.providerPaymentId) {
      await payRef.update({ status: "captured", updatedAt: FieldValue.serverTimestamp() }).catch(() => {});
      throw Errors.badRequest("Razorpay payment ID missing.");
    }
    const r = await razorpay().payments.refund(payment.providerPaymentId, {
      amount: refundAmount,
      notes: { reason: params.reason, orderId: payment.orderId },
    });
    providerRefundId = r.id;
  }

  const refundId = `rfnd_${nanoid(12)}`;
  const now = FieldValue.serverTimestamp();
  const isDev = payment.provider === "dev";

  const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${payment.hackathonId}_${payment.userId}`);
  const orderRef = db.collection(COLLECTIONS.ORDERS).doc(payment.orderId);
  const [regSnap, orderSnap, tQ] = await Promise.all([
    isDev && isFullRefund && payment.kind === "registration" ? regRef.get() : Promise.resolve(null),
    orderRef.get(),
    isDev && isFullRefund && payment.kind === "registration"
      ? db.collection(COLLECTIONS.TICKETS).where("orderId", "==", payment.orderId).limit(5).get()
      : Promise.resolve(null),
  ]);

  const batch = db.batch();
  batch.set(db.collection(COLLECTIONS.REFUNDS).doc(refundId), {
    id: refundId,
    paymentId: params.paymentId,
    orderId: payment.orderId,
    hackathonId: payment.hackathonId,
    userId: payment.userId,
    organizerId: payment.organizerId,
    provider: payment.provider,
    providerRefundId,
    amount: refundAmount,
    currency: payment.currency,
    reason: params.reason,
    isPartial: !isFullRefund,
    status: isDev ? "processed" : "pending",
    initiatedBy: params.actorId,
    createdAt: now,
    updatedAt: now,
  });

  batch.update(payRef, {
    status: isDev ? (isFullRefund ? "refunded" : "partially_refunded") : "refund_pending",
    updatedAt: now,
  });
  if (isDev && isFullRefund) {
    if (orderSnap.exists) {
      batch.update(orderRef, { status: "refunded", updatedAt: now });
    }
    if (payment.kind === "registration") {
      if (regSnap?.exists) {
        batch.update(regRef, {
          status: "refunded",
          statusHistory: FieldValue.arrayUnion({ status: "refunded", timestamp: Timestamp.now(), note: params.reason, actorId: params.actorId }),
          updatedAt: now,
        });
      }
      tQ?.docs.forEach((d) => batch.update(d.ref, { status: "refunded", updatedAt: now }));
    }
  }
  await batch.commit();

  // Reverse payout/stats counters on full registration refunds.
  if (isDev && isFullRefund && payment.kind === "registration" && orderSnap.exists) {
    await reverseOrderCounters(db, orderSnap.data() as OrderDoc, refundAmount);
  }

  await audit({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: "payment.refund_initiated",
    resource: "payments",
    resourceId: params.paymentId,
    notes: params.reason,
    metadata: { refundId, amount: refundAmount, isPartial: !isFullRefund, provider: payment.provider },
  });

  await notify({
    userId: payment.userId,
    type: "refund_processed",
    title: isDev ? "Refund completed" : "Refund initiated",
    message: `A refund of ${formatMoney(refundAmount, payment.currency || "INR")} has been ${isDev ? "processed" : "initiated"} (${params.reason}).`,
    linkUrl: "/dashboard/payments",
    hackathonId: payment.hackathonId,
    email: { subject: `Refund update (${formatMoney(refundAmount, payment.currency || "INR")})` },
  });

  return { refundId, status: isDev ? "processed" : "pending", providerRefundId, isPartial: !isFullRefund };
}

async function reverseOrderCounters(db: FirebaseFirestore.Firestore, o: OrderDoc, refundAmount: number) {
  const baseInrPaise = o.baseInrPaise ?? o.ticketAmount ?? o.subtotal ?? 0;
  const gstAmount = o.gstAmount ?? 0;
  const platformFeeAmount = o.platformFeeAmount ?? 0;
  const organizerNetAmount = o.organizerNetAmount ?? Math.max(0, baseInrPaise - platformFeeAmount);
  await Promise.allSettled([
    incrementShardedCounter(COLLECTIONS.STATS, DOCS.PLATFORM_STATS, {
      totalRegistrations: -1,
      gstCollectedInPaise: -gstAmount,
      innovationHacksFeeRevenueInPaise: -platformFeeAmount,
    }),
    incrementShardedCounter(COLLECTIONS.HACKATHONS, o.hackathonId, { registrationCount: -1 }),
    incrementShardedCounter(COLLECTIONS.PAYOUTS, o.organizerId, {
      grossRevenueInPaise: -baseInrPaise,
      gstCollectedInPaise: -gstAmount,
      platformFeeInPaise: -platformFeeAmount,
      netPayableInPaise: -organizerNetAmount,
      ticketsSold: -1,
    }),
    o.tierId ? incrementShardedCounter(COLLECTIONS.TICKET_TIERS, o.tierId, { sold: -1 }) : Promise.resolve(),
    db.collection(COLLECTIONS.USERS).doc(o.userId).set({ hackathonsJoined: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() }, { merge: true }),
    refundAmount ? Promise.resolve() : Promise.resolve(),
  ]);
}

export async function finalizeWebhookRefund(providerPaymentId: string, webhookRefundAmount?: number) {
  const db = adminDb();
  const pQ = await db.collection(COLLECTIONS.PAYMENTS).where("providerPaymentId", "==", providerPaymentId).limit(1).get();
  if (pQ.empty) return;
  const pSnap = pQ.docs[0];
  const payment = pSnap.data() as PaymentDoc;
  if (payment.status === "refunded") return;

  const orderRef = db.collection(COLLECTIONS.ORDERS).doc(payment.orderId);
  const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${payment.hackathonId}_${payment.userId}`);
  const [rQ, orderSnap, regSnap, tQ] = await Promise.all([
    db.collection(COLLECTIONS.REFUNDS).where("paymentId", "==", pSnap.id).get(),
    orderRef.get(),
    payment.kind === "registration" ? regRef.get() : Promise.resolve(null),
    payment.kind === "registration"
      ? db.collection(COLLECTIONS.TICKETS).where("orderId", "==", payment.orderId).limit(5).get()
      : Promise.resolve(null),
  ]);

  const recordedTotal = rQ.docs.reduce((sum, d) => sum + Number(d.data()?.amount || 0), 0);
  const totalRefunded = Math.max(recordedTotal, typeof webhookRefundAmount === "number" ? webhookRefundAmount : 0);
  // Require positive refunded amount matching/exceeding payment.amount; never treat 0 as a full refund.
  const isFullRefund = totalRefunded > 0 && totalRefunded >= payment.amount;

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.update(pSnap.ref, { status: isFullRefund ? "refunded" : "partially_refunded", updatedAt: now });
  if (isFullRefund && orderSnap.exists) {
    batch.update(orderRef, { status: "refunded", updatedAt: now });
  }
  rQ.docs.forEach((d) => batch.update(d.ref, { status: "processed", updatedAt: now }));
  if (isFullRefund && payment.kind === "listing_fee" && payment.hackathonId) {
    batch.update(db.collection(COLLECTIONS.HACKATHONS).doc(payment.hackathonId), {
      "listingFee.paid": false,
      "listingFee.refundedAt": now,
      updatedAt: now,
    });
  }
  if (isFullRefund && payment.kind === "registration") {
    if (regSnap?.exists) {
      batch.update(regRef, {
        status: "refunded",
        statusHistory: FieldValue.arrayUnion({ status: "refunded", timestamp: Timestamp.now(), note: "Webhook refund.processed" }),
        updatedAt: now,
      });
    }
    tQ?.docs.forEach((d) => batch.update(d.ref, { status: "refunded", updatedAt: now }));
  }
  await batch.commit();

  if (isFullRefund && payment.kind === "registration" && orderSnap.exists) {
    await reverseOrderCounters(db, orderSnap.data() as OrderDoc, payment.amount);
  }
}

export { RESERVATION_MS };

