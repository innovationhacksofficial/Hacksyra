import "server-only";
import { nanoid } from "nanoid";
import { adminAuth, adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { isRazorpayServerConfigured, serverEnv } from "@/lib/env";
import { createGlobalRazorpayOrder, signTicket, verifyTicketCode } from "@/lib/payments/razorpay";
import { normalizeCurrency } from "@/lib/payments/currencies";
import { incrementShardedCounter, shouldRunProbabilisticSweep } from "@/lib/server/sharded-counters";
import { runInBackground } from "@/lib/server/background";
import { computeRegistrationPricing } from "@/lib/payments/pricing";
import { isLive, isRegistrationOpenAt } from "@/lib/domain/status";
import { toMillis } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/money";
import { Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { buildRegistrationCongratsEmail, buildStarterKitRegistrationEmail } from "@/lib/email/templates";
import { RESERVATION_MS, refundPayment } from "@/lib/server/payments";
import type { Hackathon, RegistrationQuestion } from "@/types";
import type { OrderDoc } from "@/types/commerce";

/** Releases expired seat reservations and expires their pending orders + registrations. */
export async function releaseExpiredReservations(max = 25): Promise<number> {
  const db = adminDb();
  const nowTs = Timestamp.now();
  const snap = await db
    .collection(COLLECTIONS.SEAT_RESERVATIONS)
    .where("status", "==", "active")
    .where("expiresAt", "<=", nowTs)
    .limit(max)
    .get();

  let released = 0;
  for (const doc of snap.docs) {
    const r = doc.data() as { hackathonId: string; userId: string; tierId?: string; orderId?: string };
    await db.runTransaction(async (tx) => {
      // ALL reads MUST execute before ANY writes in Firestore transactions.
      const tierRef = r.tierId ? db.collection(COLLECTIONS.TICKET_TIERS).doc(r.tierId) : null;
      const orderRef = r.orderId ? db.collection(COLLECTIONS.ORDERS).doc(r.orderId) : null;
      const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${r.hackathonId}_${r.userId}`);
      const [fresh, tierSnap, orderSnap, regSnap] = await Promise.all([
        tx.get(doc.ref),
        tierRef ? tx.get(tierRef) : Promise.resolve(null),
        orderRef ? tx.get(orderRef) : Promise.resolve(null),
        tx.get(regRef),
      ]);
      if (!fresh.exists || fresh.data()?.status !== "active") return;
      const now = FieldValue.serverTimestamp();
      tx.update(doc.ref, { status: "expired", expiredAt: now });
      if (tierRef && tierSnap?.exists) {
        tx.update(tierRef, {
          reserved: FieldValue.increment(-1),
          updatedAt: now,
        });
      }
      if (orderRef && orderSnap?.exists) {
        tx.update(orderRef, { status: "expired", updatedAt: now });
      }
      if (regSnap.exists && regSnap.data()?.status === "awaiting_payment") {
        tx.update(regRef, {
          status: "cancelled",
          cancellationReason: "Reservation expired before payment",
          cancelledAt: now,
          updatedAt: now,
        });
      }
      released += 1;
    });
  }
  return released;
}

export async function createOrRetryRegistration(params: {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  hackathonId: string;
  tierId?: string;
  couponCode?: string;
  inviteCode?: string;
  trackId?: string;
  fullName?: string;
  phone?: string;
  college?: string;
  skills?: string[];
  portfolioUrl?: string;
  participationMode?: "solo" | "team";
  currency?: string;
  answers?: Record<string, string>;
  age?: number;
}) {
  // Non-blocking periodic reservation sweep so 100K concurrent checkouts never block on Firestore cleanup queries
  if (shouldRunProbabilisticSweep(30_000)) {
    void releaseExpiredReservations(10).catch(() => {});
  }

  const db = adminDb();
  const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.hackathonId);
  const hSnap = await hRef.get();
  if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
  const h = hSnap.data() as Hackathon;

  // Visibility + live status check
  if (!isLive(h.status)) throw Errors.forbidden("This hackathon is not open for registration.");
  if (h.visibility === "private") throw Errors.forbidden("This hackathon is private.");
  if (h.visibility === "invite_only") {
    const accessSnap = await hRef.collection("private").doc("access").get();
    const expected = String(accessSnap.data()?.inviteCode ?? h.inviteCode ?? "").trim();
    const provided = (params.inviteCode ?? "").trim();
    if (!expected || !provided || expected.length !== provided.length) {
      throw Errors.forbidden("A valid invite code is required to register for this hackathon.");
    }
    const { timingSafeEqual } = await import("node:crypto");
    if (!timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
      throw Errors.forbidden("A valid invite code is required to register for this hackathon.");
    }
  }

  // Strict server-side deadline check
  if (!isRegistrationOpenAt(h)) {
    throw Errors.gone("Registration has closed for this hackathon.");
  }

  // Eligibility checks
  if (h.emailDomainRestrictions?.length) {
    if (!params.emailVerified) {
      throw Errors.forbidden("Please verify your email address to register for this domain-restricted hackathon.");
    }
    const email = (params.email ?? "").toLowerCase();
    const domain = email.split("@")[1] ?? "";
    const ok = h.emailDomainRestrictions.some((d) => domain === d.toLowerCase().replace(/^@/, ""));
    if (!ok) {
      throw Errors.forbidden(`Only ${h.emailDomainRestrictions.join(", ")} email addresses are eligible.`);
    }
  }
  if (h.minAge && params.age != null && params.age < h.minAge) {
    throw Errors.forbidden(`You must be at least ${h.minAge} years old to participate.`);
  }

  // Required custom questions
  const answers = params.answers ?? {};
  for (const q of (h.registrationQuestions ?? []) as RegistrationQuestion[]) {
    if (q.required && !String(answers[q.id] ?? "").trim()) {
      throw Errors.badRequest(`Please answer required question: "${q.label}".`);
    }
  }

  const regId = `${params.hackathonId}_${params.uid}`;
  const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(regId);
  const existingReg = await regRef.get();
  if (existingReg.exists) {
    const st = existingReg.data()?.status;
    if (st === "confirmed" || st === "checked_in" || st === "pending_approval" || st === "waitlisted") {
      throw Errors.conflict("You are already registered for this hackathon.", { status: st });
    }
    // If awaiting_payment, allow retrying existing order if still pending
    if (st === "awaiting_payment" && existingReg.data()?.orderId) {
      const oSnap = await db.collection(COLLECTIONS.ORDERS).doc(existingReg.data()!.orderId).get();
      if (oSnap.exists) {
        const o = oSnap.data() as OrderDoc;
        if (o.status === "pending" && (o.expiresAt?.toMillis() ?? 0) > Date.now() + 60_000) {
          return {
            requiresPayment: true,
            orderId: o.id,
            razorpayOrderId: o.razorpayOrderId!,
            amount: o.total,
            currency: o.currency,
            keyId: isRazorpayServerConfigured() ? serverEnv.razorpayKeyId : "",
            devBypass: o.paymentProvider === "dev",
            status: "awaiting_payment",
          };
        }
      }
    }
  }

  const userSnap = await db.collection(COLLECTIONS.USERS).doc(params.uid).get();
  const userName = params.fullName?.trim() || params.name || userSnap.data()?.displayName || params.email || "Builder";
  const userEmail = params.email || userSnap.data()?.email || "";
  const userPhone = params.phone?.trim() || "";
  const college = params.college?.trim() || (userSnap.data()?.college as string | undefined) || "";
  const skills = params.skills?.length ? params.skills : ((userSnap.data()?.skills as string[] | undefined) ?? []);
  const portfolioUrl = params.portfolioUrl?.trim() || (userSnap.data()?.githubUrl as string | undefined) || "";
  const participationMode = params.participationMode ?? "solo";
  const selectedTrack = params.trackId ? (h.tracks ?? []).find((t) => t.id === params.trackId) : undefined;
  const trackName = selectedTrack?.name ?? null;

  // Determine tier & pricing
  let tierData: Record<string, unknown> | null = null;
  if (!h.isFree) {
    if (!params.tierId) throw Errors.badRequest("Select a ticket tier to register.");
    const tSnap = await db.collection(COLLECTIONS.TICKET_TIERS).doc(params.tierId).get();
    if (!tSnap.exists || tSnap.data()?.hackathonId !== params.hackathonId) {
      throw Errors.notFound("Selected ticket tier not found.");
    }
    tierData = tSnap.data()!;
  } else if (params.tierId) {
    const tSnap = await db.collection(COLLECTIONS.TICKET_TIERS).doc(params.tierId).get();
    if (tSnap.exists && tSnap.data()?.hackathonId === params.hackathonId) tierData = tSnap.data()!;
  }

  // Validate coupon if provided
  let couponDoc: (Record<string, unknown> & { id: string }) | null = null;
  if (params.couponCode?.trim()) {
    const code = params.couponCode.trim().toUpperCase();
    const cQ = await db
      .collection(COLLECTIONS.COUPONS)
      .where("hackathonId", "==", params.hackathonId)
      .where("code", "==", code)
      .limit(1)
      .get();
    if (cQ.empty) throw Errors.badRequest("Invalid coupon code.");
    couponDoc = { id: cQ.docs[0].id, ...cQ.docs[0].data() };
  }

  const priceCheck = tierData
    ? computeRegistrationPricing(
        {
          id: String(tierData.id ?? params.tierId),
          price: Number(tierData.price ?? 0),
          capacity: tierData.capacity as number | undefined,
          sold: Number(tierData.sold ?? 0),
          reserved: Number(tierData.reserved ?? 0),
          isActive: tierData.isActive !== false,
          saleStartDate: toMillis(tierData.saleStartDate as never),
          saleEndDate: toMillis(tierData.saleEndDate as never),
        },
        couponDoc
          ? {
              id: couponDoc.id,
              code: String(couponDoc.code),
              type: couponDoc.type as "percentage" | "fixed",
              value: Number(couponDoc.value),
              isActive: couponDoc.isActive !== false,
              usageLimit: couponDoc.usageLimit as number | undefined,
              usedCount: Number(couponDoc.usedCount ?? 0),
              minOrderAmount: couponDoc.minOrderAmount as number | undefined,
              validFrom: toMillis(couponDoc.validFrom as never),
              validUntil: toMillis(couponDoc.validUntil as never),
              applicableTierIds: couponDoc.applicableTierIds as string[] | undefined,
            }
          : null
      )
    : {
        ok: true as const,
        subtotal: 0,
        discount: 0,
        ticketTotal: 0,
        gstAmount: 0,
        platformFeeAmount: 0,
        organizerNetAmount: 0,
        total: 0,
      };

  if (!priceCheck.ok) throw Errors.badRequest(priceCheck.reason);

  // ── FREE OR 100%-COUPON PATH ──
  if (priceCheck.total === 0) {
    const ticketId = `tkt_${nanoid(12)}`;
    const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}-${nanoid(4).toUpperCase()}`;
    let qrCode: string | null = null;
    try {
      if (serverEnv.ticketQrSecret) qrCode = signTicket(ticketId);
    } catch {
      /* optional */
    }

    const hasFiniteHackCap = h.registrationCapacity != null;
    const hasFiniteTierCap = Boolean(tierData && params.tierId && tierData.capacity != null);

    const finalStatus = await db.runTransaction(async (tx) => {
      let regStatus: "confirmed" | "pending_approval" | "waitlisted" = h.requiresApproval ? "pending_approval" : "confirmed";

      if (hasFiniteHackCap) {
        const freshH = await tx.get(hRef);
        const hd = freshH.data() as Hackathon;
        const cap = hd.registrationCapacity;
        const count = hd.registrationCount ?? 0;
        if (cap != null && count >= cap) {
          if (hd.hasWaitlist) regStatus = "waitlisted";
          else throw Errors.conflict("This hackathon has reached capacity.");
        }
      }

      if (hasFiniteTierCap && params.tierId) {
        const tierRef = db.collection(COLLECTIONS.TICKET_TIERS).doc(params.tierId);
        const tFresh = await tx.get(tierRef);
        const td = tFresh.data()!;
        if (td.capacity != null && (td.sold ?? 0) + (td.reserved ?? 0) >= td.capacity) {
          throw Errors.conflict("This ticket tier is sold out.");
        }
        tx.update(tierRef, { sold: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      }

      const now = FieldValue.serverTimestamp();
      tx.set(regRef, {
        id: regId,
        hackathonId: params.hackathonId,
        hackathonName: h.name,
        hackathonSlug: h.slug,
        organizerId: h.organizerId,
        userId: params.uid,
        userName,
        userEmail,
        userPhone,
        college,
        skills,
        portfolioUrl,
        participationMode,
        trackId: params.trackId ?? null,
        trackName,
        tierId: params.tierId ?? null,
        status: regStatus,
        registrationType: "individual",
        ticketId: regStatus === "confirmed" ? ticketId : null,
        answers,
        statusHistory: [{ status: regStatus, timestamp: Timestamp.now(), note: couponDoc ? `100% coupon ${couponDoc.code}` : "Free registration" }],
        createdAt: now,
        updatedAt: now,
      });

      if (regStatus === "confirmed") {
        tx.set(db.collection(COLLECTIONS.TICKETS).doc(ticketId), {
          id: ticketId,
          ticketNumber,
          registrationId: regId,
          hackathonId: params.hackathonId,
          hackathonName: h.name,
          hackathonSlug: h.slug,
          organizerId: h.organizerId,
          userId: params.uid,
          attendeeName: userName,
          attendeeEmail: userEmail,
          tierId: params.tierId ?? null,
          tierName: String(tierData?.name ?? "Free Pass"),
          status: "active",
          qrCode,
          createdAt: now,
          updatedAt: now,
        });
        // Track registrationCount outside tx via sharded counters unless a finite hackathon cap needs live count accuracy
        if (hasFiniteHackCap) {
          tx.update(hRef, { registrationCount: FieldValue.increment(1), updatedAt: now });
        }
        tx.set(
          db.collection(COLLECTIONS.USERS).doc(params.uid),
          {
            hackathonsJoined: FieldValue.increment(1),
            ...(college ? { college } : {}),
            updatedAt: now,
          },
          { merge: true }
        );
      }
      if (couponDoc) {
        tx.update(db.collection(COLLECTIONS.COUPONS).doc(couponDoc.id), { usedCount: FieldValue.increment(1), updatedAt: now });
      }
      return regStatus;
    });

    const useCustomStarterKit =
      finalStatus === "confirmed" &&
      h.starterKitEmail?.enabled !== false &&
      Boolean(h.starterKitEmail?.subject?.trim() && h.starterKitEmail?.content?.trim());

    const emailContent = useCustomStarterKit
      ? buildStarterKitRegistrationEmail({
          participantName: userName,
          hackathonName: h.name,
          hackathonSlug: h.slug,
          ticketNumber: ticketNumber,
          tierName: String(tierData?.name ?? "Free Pass"),
          amountPaidPaise: 0,
          currency: h.currency || "INR",
          trackName: trackName ?? undefined,
          status: finalStatus,
          starterKitSubject: h.starterKitEmail!.subject,
          starterKitContent: h.starterKitEmail!.content,
          whatsappUrl: h.whatsappUrl,
          discordUrl: h.discordUrl,
        })
      : buildRegistrationCongratsEmail({
          participantName: userName,
          hackathonName: h.name,
          hackathonSlug: h.slug,
          ticketNumber: finalStatus === "confirmed" ? ticketNumber : undefined,
          tierName: String(tierData?.name ?? "Free Pass"),
          amountPaidPaise: 0,
          currency: h.currency || "INR",
          trackName: trackName ?? undefined,
          status: finalStatus,
        });

    // Non-blocking background dispatch keeps free registration response < 250ms under bursts
    runInBackground("free-registration-side-effects", async () => {
      const counterTasks: Promise<unknown>[] = [];
      if (finalStatus === "confirmed") {
        counterTasks.push(incrementShardedCounter(COLLECTIONS.STATS, DOCS.PLATFORM_STATS, { totalRegistrations: 1 }));
        if (!hasFiniteHackCap) {
          counterTasks.push(incrementShardedCounter(COLLECTIONS.HACKATHONS, params.hackathonId, { registrationCount: 1 }));
        }
        if (params.tierId && !hasFiniteTierCap) {
          counterTasks.push(incrementShardedCounter(COLLECTIONS.TICKET_TIERS, params.tierId, { sold: 1 }));
        }
      }
      await Promise.allSettled([
        ...counterTasks,
        notify({
          userId: params.uid,
          type: "registration_confirmed",
          title: emailContent.title,
          message:
            finalStatus === "confirmed"
              ? `Congratulations! Your QR ticket (${ticketNumber}) is ready. Next: form or invite your team and check live updates.`
              : finalStatus === "waitlisted"
                ? "Capacity is full — we'll notify you if a spot opens."
                : "The organizer will review your application shortly.",
          linkUrl: `/hackathons/${h.slug}/register`,
          hackathonId: params.hackathonId,
          email: {
            subject: emailContent.subject,
            ...(h.contactEmail ? { replyTo: h.contactEmail } : {}),
            layout: {
              title: emailContent.title,
              bodyHtml: emailContent.bodyHtml,
              cta: emailContent.cta,
            },
          },
        }),
        h.organizerId && h.organizerId !== params.uid
          ? notify({
              userId: h.organizerId,
              type: "system",
              title: `New participant registered for ${h.name}`,
              message: `${userName} (${userEmail}${college ? ` · ${college}` : ""}) joined as ${participationMode}.`,
              linkUrl: `/organizer/participants?hackathonId=${params.hackathonId}`,
              hackathonId: params.hackathonId,
            })
          : Promise.resolve(),
        audit({
          actorId: params.uid,
          actorEmail: userEmail,
          action: "registration.created",
          resource: "registrations",
          resourceId: regId,
          metadata: { status: finalStatus, free: true },
        }),
      ]);
    });

    return {
      requiresPayment: false,
      status: finalStatus,
      registrationId: regId,
      ticketId: finalStatus === "confirmed" ? ticketId : undefined,
    };
  }

  // ── PAID PATH: RESERVE SEAT + RAZORPAY GLOBAL ORDER ──
  const requestedCurrency = normalizeCurrency(params.currency);
  const rzpReady = isRazorpayServerConfigured();
  const devBypass = !rzpReady && serverEnv.paymentsDevBypass;
  if (!rzpReady && !devBypass) throw Errors.notConfigured("Payments (Razorpay)");

  const orderId = `ord_${nanoid(14)}`;
  const paymentId = `paydoc_${nanoid(14)}`;
  const reservationId = `res_${nanoid(12)}`;
  const orderNumber = `HS-${Date.now().toString(36).toUpperCase()}`;

  let rzpOrderId = `order_dev_${nanoid(12)}`;
  let chargeAmount = priceCheck.total;
  let chargeCurrency: string = "INR";
  if (rzpReady) {
    const rzpOrder = await createGlobalRazorpayOrder({
      inrPaise: priceCheck.total,
      requestedCurrency,
      receipt: orderId,
      notes: { kind: "registration", hackathonId: params.hackathonId, tierId: params.tierId!, orderId, uid: params.uid },
    });
    rzpOrderId = rzpOrder.id;
    chargeAmount = rzpOrder.amount;
    chargeCurrency = rzpOrder.currency;
  }

  const tierRef = db.collection(COLLECTIONS.TICKET_TIERS).doc(params.tierId!);
  const hasFiniteTierCapacity = tierData?.capacity != null;

  await db.runTransaction(async (tx) => {
    const td = tierData!;
    if (hasFiniteTierCapacity) {
      const tSnap = await tx.get(tierRef);
      const tFresh = tSnap.data()!;
      if (tFresh.capacity != null && (tFresh.sold ?? 0) + (tFresh.reserved ?? 0) >= tFresh.capacity) {
        throw Errors.conflict("This ticket tier just sold out.");
      }
      tx.update(tierRef, { reserved: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      tx.set(db.collection(COLLECTIONS.SEAT_RESERVATIONS).doc(reservationId), {
        id: reservationId,
        hackathonId: params.hackathonId,
        tierId: params.tierId,
        userId: params.uid,
        orderId,
        status: "active",
        expiresAt: Timestamp.fromMillis(Date.now() + RESERVATION_MS),
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    const now = FieldValue.serverTimestamp();
    const expiresAt = Timestamp.fromMillis(Date.now() + RESERVATION_MS);

    tx.set(regRef, {
      id: regId,
      hackathonId: params.hackathonId,
      hackathonName: h.name,
      hackathonSlug: h.slug,
      organizerId: h.organizerId,
      userId: params.uid,
      userName,
      userEmail,
      userPhone,
      college,
      skills,
      portfolioUrl,
      participationMode,
      trackId: params.trackId ?? null,
      trackName,
      tierId: params.tierId,
      orderId,
      status: "awaiting_payment",
      registrationType: "individual",
      answers,
      statusHistory: [{ status: "awaiting_payment", timestamp: Timestamp.now(), note: "Seat reserved for 15 minutes" }],
      createdAt: now,
      updatedAt: now,
    });

    tx.set(db.collection(COLLECTIONS.ORDERS).doc(orderId), {
      id: orderId,
      orderNumber,
      kind: "registration",
      hackathonId: params.hackathonId,
      hackathonName: h.name,
      hackathonSlug: h.slug,
      userId: params.uid,
      userEmail,
      userName,
      organizerId: h.organizerId,
      tierId: params.tierId,
      tierName: String(td.name ?? "Ticket"),
      reservationId,
      couponCode: couponDoc ? String(couponDoc.code) : undefined,
      couponId: couponDoc?.id,
      subtotal: priceCheck.subtotal,
      discountAmount: priceCheck.discount,
      ticketAmount: priceCheck.ticketTotal,
      gstAmount: priceCheck.gstAmount,
      platformFeeAmount: priceCheck.platformFeeAmount,
      organizerNetAmount: priceCheck.organizerNetAmount,
      total: chargeAmount,
      currency: chargeCurrency,
      baseInrPaise: priceCheck.total,
      status: "pending",
      paymentProvider: devBypass ? "dev" : "razorpay",
      razorpayOrderId: rzpOrderId,
      idempotencyKey: `reg_${params.hackathonId}_${params.uid}_${Date.now()}`,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    tx.set(db.collection(COLLECTIONS.PAYMENTS).doc(paymentId), {
      id: paymentId,
      orderId,
      kind: "registration",
      hackathonId: params.hackathonId,
      userId: params.uid,
      organizerId: h.organizerId,
      provider: devBypass ? "dev" : "razorpay",
      providerOrderId: rzpOrderId,
      amount: chargeAmount,
      currency: chargeCurrency,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
  });

    return {
      requiresPayment: true,
      orderId,
      razorpayOrderId: rzpOrderId,
      amount: chargeAmount,
      discount: priceCheck.discount,
      subtotal: priceCheck.subtotal,
      ticketAmount: priceCheck.ticketTotal,
      gstAmount: priceCheck.gstAmount,
      platformFeeAmount: priceCheck.platformFeeAmount,
      currency: chargeCurrency,
      keyId: rzpReady ? serverEnv.razorpayKeyId : "",
      devBypass,
      status: "awaiting_payment",
    };
}

export async function cancelRegistration(params: { registrationId: string; uid: string; email?: string; reason?: string }) {
  const db = adminDb();
  const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(params.registrationId);

  const pre = await db.runTransaction(async (tx) => {
    const regSnap = await tx.get(regRef);
    if (!regSnap.exists) throw Errors.notFound("Registration not found.");
    const reg = regSnap.data()!;
    if (reg.userId !== params.uid) throw Errors.forbidden();
    if (["cancelled", "refunded", "rejected", "checked_in"].includes(String(reg.status))) {
      throw Errors.conflict(`Registration in status "${reg.status}" cannot be self-cancelled.`);
    }
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(reg.hackathonId);
    const hSnap = await tx.get(hRef);
    const h = hSnap.data() as Hackathon | undefined;
    const startMs = toMillis(h?.startDate);
    if (startMs && Date.now() >= startMs) {
      throw Errors.gone("Registrations can't be cancelled after the hackathon starts.");
    }
    const wasConfirmed = reg.status === "confirmed";
    const now = FieldValue.serverTimestamp();
    tx.update(regRef, {
      status: "cancelled",
      cancellationReason: params.reason || "Cancelled by participant",
      cancelledAt: now,
      statusHistory: FieldValue.arrayUnion({ status: "cancelled", timestamp: Timestamp.now(), actorId: params.uid }),
      updatedAt: now,
    });
    if (reg.ticketId) {
      tx.update(db.collection(COLLECTIONS.TICKETS).doc(reg.ticketId), { status: "cancelled", updatedAt: now });
    }
    if (wasConfirmed && hSnap.exists) {
      const curCount = Number((h as { registrationCount?: number } | undefined)?.registrationCount ?? 0);
      tx.update(hRef, { registrationCount: Math.max(0, curCount - 1), updatedAt: now });
    }
    return { orderId: reg.orderId as string | undefined };
  });

  // Refund only the caller's own captured registration payment if one exists
  if (pre.orderId) {
    const payQ = await db
      .collection(COLLECTIONS.PAYMENTS)
      .where("orderId", "==", pre.orderId)
      .where("status", "==", "captured")
      .limit(1)
      .get();
    if (!payQ.empty) {
      const pay = payQ.docs[0].data() as { kind?: string; userId?: string };
      if (pay.kind === "registration" && pay.userId === params.uid) {
        await refundPayment({
          paymentId: payQ.docs[0].id,
          actorId: params.uid,
          actorEmail: params.email,
          isAdmin: true,
          reason: params.reason || "Participant cancelled before event start",
        });
      }
    }
  }

  await audit({ actorId: params.uid, actorEmail: params.email, action: "registration.cancelled", resource: "registrations", resourceId: params.registrationId });
  return { ok: true };
}

export async function decideRegistration(params: {
  registrationId: string;
  actorId: string;
  actorEmail?: string;
  isAdmin: boolean;
  decision: "approve" | "reject";
  reason?: string;
}) {
  const db = adminDb();
  const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(params.registrationId);

  const txOut = await db.runTransaction(async (tx) => {
    const regSnap = await tx.get(regRef);
    if (!regSnap.exists) throw Errors.notFound("Registration not found.");
    const reg = regSnap.data()!;
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(reg.hackathonId);
    const hSnap = await tx.get(hRef);
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon;

    const isOwner = h.organizerId === params.actorId || (h.coOrganizerIds ?? []).includes(params.actorId);
    if (!params.isAdmin && !isOwner) throw Errors.forbidden();

    const curStatus = String(reg.status);
    if (params.decision === "reject") {
      if (!["pending_approval", "waitlisted"].includes(curStatus)) {
        throw Errors.conflict(`Cannot reject registration in status "${curStatus}".`);
      }
      const now = FieldValue.serverTimestamp();
      tx.update(regRef, {
        status: "rejected",
        rejectionReason: params.reason ?? "Application not selected",
        statusHistory: FieldValue.arrayUnion({ status: "rejected", timestamp: Timestamp.now(), actorId: params.actorId, note: params.reason }),
        updatedAt: now,
      });
      return { status: "rejected" as const, reg, h, ticketId: undefined as string | undefined };
    }

    if (!["pending_approval", "waitlisted"].includes(curStatus)) {
      throw Errors.conflict(`Cannot approve registration in status "${curStatus}".`);
    }
    if (h.registrationCapacity != null && Number(h.registrationCount ?? 0) >= h.registrationCapacity) {
      throw Errors.conflict("Hackathon has reached full registration capacity.");
    }

    const ticketId = reg.ticketId || `tkt_${nanoid(12)}`;
    let qrCode: string | null = null;
    try {
      if (serverEnv.ticketQrSecret) qrCode = signTicket(ticketId);
    } catch {
      /* optional */
    }
    const now = FieldValue.serverTimestamp();
    tx.update(regRef, {
      status: "confirmed",
      ticketId,
      approvedBy: params.actorId,
      approvedAt: now,
      statusHistory: FieldValue.arrayUnion({ status: "confirmed", timestamp: Timestamp.now(), actorId: params.actorId }),
      updatedAt: now,
    });
    tx.set(db.collection(COLLECTIONS.TICKETS).doc(ticketId), {
      id: ticketId,
      ticketNumber: `TKT-${Date.now().toString(36).toUpperCase()}-${nanoid(4).toUpperCase()}`,
      registrationId: regRef.id,
      hackathonId: h.id,
      hackathonName: h.name,
      hackathonSlug: h.slug,
      organizerId: h.organizerId,
      userId: reg.userId,
      attendeeName: reg.userName ?? "",
      attendeeEmail: reg.userEmail ?? "",
      tierName: "Approved Pass",
      status: "active",
      qrCode,
      createdAt: now,
      updatedAt: now,
    });
    tx.update(hRef, { registrationCount: FieldValue.increment(1), updatedAt: now });
    return { status: "confirmed" as const, reg, h, ticketId };
  });

  if (txOut.status === "rejected") {
    await notify({
      userId: txOut.reg.userId,
      type: "event_update",
      title: `Application update for ${txOut.h.name}`,
      message: params.reason ? `Your registration wasn't approved: ${params.reason}` : "Your registration application wasn't selected.",
      linkUrl: `/hackathons/${txOut.h.slug}`,
      hackathonId: txOut.h.id,
      email: { subject: `Application update: ${txOut.h.name}` },
    });
    return { status: "rejected" };
  }

  await notify({
    userId: txOut.reg.userId,
    type: "registration_confirmed",
    title: `Approved for ${txOut.h.name}!`,
    message: "Your registration is confirmed and your QR ticket is ready.",
    linkUrl: "/dashboard/tickets",
    hackathonId: txOut.h.id,
    email: { subject: `You're in: ${txOut.h.name}` },
  });
  return { status: "confirmed", ticketId: txOut.ticketId };
}

export async function checkInTicketByCode(params: { code: string; actorId: string; isAdmin: boolean }) {
  const db = adminDb();
  let ticketId = verifyTicketCode(params.code.trim());

  if (!ticketId) {
    const byNum = await db.collection(COLLECTIONS.TICKETS).where("ticketNumber", "==", params.code.trim().toUpperCase()).limit(1).get();
    if (!byNum.empty) ticketId = byNum.docs[0].id;
  }
  if (!ticketId) throw Errors.badRequest("Invalid or unrecognized ticket QR code.");

  const tRef = db.collection(COLLECTIONS.TICKETS).doc(ticketId);
  const res = await db.runTransaction(async (tx) => {
    const tSnap = await tx.get(tRef);
    if (!tSnap.exists) throw Errors.notFound("Ticket not found.");
    const ticket = tSnap.data()!;
    const hSnap = await tx.get(db.collection(COLLECTIONS.HACKATHONS).doc(ticket.hackathonId));
    const h = hSnap.data() as Hackathon | undefined;
    const isOwner = ticket.organizerId === params.actorId || Boolean(h?.coOrganizerIds?.includes(params.actorId));
    if (!params.isAdmin && !isOwner) {
      throw Errors.forbidden("You can only check in attendees for your own hackathon.");
    }
    if (ticket.status === "cancelled" || ticket.status === "refunded") {
      throw Errors.conflict(`This ticket is ${ticket.status}.`);
    }
    if (ticket.status === "used") {
      return { ok: true, alreadyCheckedIn: true, attendeeName: ticket.attendeeName, ticketNumber: ticket.ticketNumber };
    }
    const now = FieldValue.serverTimestamp();
    tx.update(tRef, { status: "used", checkedInAt: now, checkedInBy: params.actorId, updatedAt: now });
    tx.update(db.collection(COLLECTIONS.REGISTRATIONS).doc(ticket.registrationId), {
      status: "checked_in",
      checkedInAt: now,
      checkedInBy: params.actorId,
      statusHistory: FieldValue.arrayUnion({ status: "checked_in", timestamp: Timestamp.now(), actorId: params.actorId }),
      updatedAt: now,
    });
    return { ok: true, alreadyCheckedIn: false, attendeeName: ticket.attendeeName, ticketNumber: ticket.ticketNumber, amountCheck: formatMoney(0) };
  });

  if (!res.alreadyCheckedIn) {
    await audit({ actorId: params.actorId, action: "ticket.checked_in", resource: "tickets", resourceId: ticketId });
  }
  return res;
}

export async function isOrganizerRole(uid: string): Promise<boolean> {
  const rec = await adminAuth().getUser(uid);
  return ["organizer", "admin", "super_admin"].includes(String(rec.customClaims?.role ?? ""));
}

