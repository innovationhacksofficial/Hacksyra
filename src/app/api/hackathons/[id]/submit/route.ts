import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { validateAllWizardSteps } from "@/lib/domain/hackathon-schema";
import { nextStatusOnApprove } from "@/lib/domain/admin-logic";
import { buildSearchKeywords, slugify } from "@/lib/domain/slug";
import { isLive } from "@/lib/domain/status";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { broadcastHackathonLaunchNotifications } from "@/lib/server/hackathon-launch-notify";
import { pingIndexNow } from "@/lib/server/indexnow";
import { notify } from "@/lib/server/notify";
import type { HackathonPricingDraft, HackathonVisibility } from "@/types";

export const POST = route<{ id: string } extends never ? never : undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 15, windowSec: 60, name: "hackathon-submit" } },
  async ({ user, params, req }) => {
    const hid = params.id;
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(hid);
    const hSnap = await hRef.get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon draft not found.");
    const h = hSnap.data()!;

    if (h.organizerId !== user!.uid && user!.role !== "admin" && user!.role !== "super_admin") {
      throw Errors.forbidden("Only the organizer can submit this hackathon.");
    }

    const allowedFrom = ["draft", "payment_pending", "more_info_required"];
    if (!allowedFrom.includes(h.status)) {
      throw Errors.conflict(`Hackathon cannot be published from status "${h.status}".`);
    }

    // Check platform listing fee — only allow free instant publish when fee is ₹0 or already paid.
    const settingsSnap = await db.collection(COLLECTIONS.PLATFORM_SETTINGS).doc(DOCS.PLATFORM_SETTINGS).get();
    const feeRequiredPaise = Number(settingsSnap.data()?.listingFeeInPaise ?? 0);
    const feeSatisfied = feeRequiredPaise <= 0 || Boolean(h.listingFee?.paid);
    if (!feeSatisfied && user!.role !== "admin" && user!.role !== "super_admin") {
      await hRef.update({ status: "payment_pending", updatedAt: FieldValue.serverTimestamp() });
      return { status: "payment_pending", isListed: false, slug: slugify(String(h.slug)), paymentRequired: true, listingFeeInPaise: feeRequiredPaise };
    }

    // Re-validate every step server-side
    const stepIssues = validateAllWizardSteps(h, { requireFutureDates: true });
    if (stepIssues.length > 0) {
      throw Errors.badRequest(stepIssues[0].errors[0] || "Please finish all required steps.", { steps: stepIssues });
    }

    const desiredSlug = slugify(String(h.slug));
    const pricing: HackathonPricingDraft = h.pricingDraft ?? { isFree: true, currency: "INR", tiers: [], coupons: [] };
    const totalPrizeInPaise = ((h.prizes as { type?: string; cashAmount?: number; winnersCount?: number }[]) ?? []).reduce(
      (sum, p) =>
        sum + (Number(p.cashAmount) > 0 ? Math.round(Number(p.cashAmount) * Math.max(1, Number(p.winnersCount) || 1) * 100) : 0),
      0
    );
    const lowestTicketPriceInPaise = pricing.isFree
      ? 0
      : Math.min(...(pricing.tiers.length ? pricing.tiers.map((t) => t.price) : [0]));

    const { status: nextStatus, isListed } = nextStatusOnApprove({
      ...h,
      visibility: (h.visibility as HackathonVisibility | undefined) ?? "public",
    });
    const wasLive = isLive(h.status);

    const searchKeywords = buildSearchKeywords(
      h.name,
      h.tagline,
      h.category,
      h.city,
      h.themes ?? [],
      h.technologies ?? []
    );

    // Reserve slug atomically & write tiers/coupons cleanly (ALL reads before ALL writes!)
    await db.runTransaction(async (tx) => {
      const slugRef = db.collection(COLLECTIONS.SLUGS).doc(desiredSlug);
      const oldSlug = h.reservedSlug as string | undefined;
      const oldRef = oldSlug && oldSlug !== desiredSlug ? db.collection(COLLECTIONS.SLUGS).doc(oldSlug) : null;

      const [freshHSnap, slugSnap, oldSnap, prevTiers, prevCoupons] = await Promise.all([
        tx.get(hRef),
        tx.get(slugRef),
        oldRef ? tx.get(oldRef) : Promise.resolve(null),
        tx.get(db.collection(COLLECTIONS.TICKET_TIERS).where("hackathonId", "==", hid)),
        tx.get(db.collection(COLLECTIONS.COUPONS).where("hackathonId", "==", hid)),
      ]);
      const freshStatus = String(freshHSnap.data()?.status ?? h.status);
      if (!allowedFrom.includes(freshStatus)) {
        throw Errors.conflict(`Hackathon cannot be published from status "${freshStatus}".`);
      }

      if (slugSnap.exists && slugSnap.data()?.hackathonId !== hid) {
        throw Errors.conflict("That URL slug was just claimed by another hackathon. Choose a different slug in Step 1.");
      }
      if (oldRef && oldSnap?.exists && oldSnap.data()?.hackathonId === hid) {
        tx.delete(oldRef);
      }
      tx.set(slugRef, { hackathonId: hid, updatedAt: FieldValue.serverTimestamp() });

      const now = FieldValue.serverTimestamp();
      const prevTierById = new Map(prevTiers.docs.map((d) => [d.id, d.data()]));
      const prevCouponById = new Map(prevCoupons.docs.map((d) => [d.id, d.data()]));
      const nextTierIds = new Set<string>();
      const nextCouponIds = new Set<string>();

      if (!pricing.isFree) {
        pricing.tiers.forEach((t, idx) => {
          // Only reuse client-supplied tier ID if it already belongs to THIS hackathon.
          const tid = t.id && prevTierById.has(t.id) ? t.id : `tier_${nanoid(10)}`;
          nextTierIds.add(tid);
          const existingTier = prevTierById.get(tid);
          tx.set(db.collection(COLLECTIONS.TICKET_TIERS).doc(tid), {
            id: tid,
            hackathonId: hid,
            organizerId: h.organizerId,
            name: t.name,
            description: t.description ?? "",
            type: t.type ?? "standard",
            price: t.price,
            currency: pricing.currency || "INR",
            capacity: t.capacity ?? null,
            sold: Number(existingTier?.sold ?? 0),
            reserved: Number(existingTier?.reserved ?? 0),
            saleStartDate: t.saleStartDate ? Timestamp.fromDate(new Date(t.saleStartDate)) : null,
            saleEndDate: t.saleEndDate ? Timestamp.fromDate(new Date(t.saleEndDate)) : null,
            perPersonLimit: t.perPersonLimit ?? 1,
            isActive: true,
            isPublic: true,
            order: idx,
            createdAt: existingTier?.createdAt ?? now,
            updatedAt: now,
          });
        });
      }
      prevTiers.docs.forEach((d) => {
        if (!nextTierIds.has(d.id)) tx.delete(d.ref);
      });

      // Materialize coupons in server-only collection; clear coupons from public hackathon doc
      for (const c of pricing.coupons ?? []) {
        // Only reuse client-supplied coupon ID if it already belongs to THIS hackathon.
        const cid = c.id && prevCouponById.has(c.id) ? c.id : `cpn_${nanoid(10)}`;
        nextCouponIds.add(cid);
        const existingCoupon = prevCouponById.get(cid);
        tx.set(db.collection(COLLECTIONS.COUPONS).doc(cid), {
          id: cid,
          hackathonId: hid,
          organizerId: h.organizerId,
          code: c.code.trim().toUpperCase(),
          type: c.type,
          value: c.value,
          currency: "INR",
          usageLimit: c.usageLimit ?? null,
          usedCount: Number(existingCoupon?.usedCount ?? 0),
          perUserLimit: 1,
          validUntil: c.validUntil ? Timestamp.fromDate(new Date(c.validUntil)) : null,
          isActive: true,
          createdBy: user!.uid,
          createdAt: existingCoupon?.createdAt ?? now,
          updatedAt: now,
        });
      }
      prevCoupons.docs.forEach((d) => {
        if (!nextCouponIds.has(d.id)) tx.delete(d.ref);
      });

      // Move inviteCode into server-only private subcollection so public hackathon reads never leak it.
      const cleanInviteCode = typeof h.inviteCode === "string" ? h.inviteCode.trim() : "";
      if (cleanInviteCode) {
        tx.set(
          hRef.collection("private").doc("access"),
          { inviteCode: cleanInviteCode, updatedAt: now },
          { merge: true }
        );
      }

      tx.update(hRef, {
        slug: desiredSlug,
        reservedSlug: desiredSlug,
        inviteCode: FieldValue.delete(),
        isFree: pricing.isFree,
        currency: pricing.currency || "INR",
        totalPrizeInPaise,
        lowestTicketPriceInPaise,
        searchKeywords,
        status: nextStatus,
        isListed,
        publicationDate: h.publicationDate ?? now,
        approvedBy: user!.uid,
        approvedAt: now,
        completionPercentage: 100,
        completedSteps: [1, 2, 3, 4, 5, 6, 7, 8],
        "pricingDraft.coupons": [],
        listingFee: h.listingFee?.paid
          ? h.listingFee
          : { amountInPaise: 0, paid: true, paidAt: now, provider: "dev" },
        updatedAt: now,
      });

      if (!wasLive && isListed) {
        tx.set(
          db.collection(COLLECTIONS.STATS).doc(DOCS.PLATFORM_STATS),
          {
            liveHackathons: FieldValue.increment(1),
            totalHackathons: FieldValue.increment(1),
            totalPrizePoolInPaise: FieldValue.increment(totalPrizeInPaise),
            updatedAt: now,
          },
          { merge: true }
        );
      }
    });

    await audit({
      actorId: user!.uid,
      actorEmail: user!.email,
      action: "hackathon.published_live",
      resource: "hackathons",
      resourceId: hid,
      metadata: { nextStatus, isListed },
      req,
    });

    await notify({
      userId: h.organizerId as string,
      type: "announcement",
      title: `Your hackathon "${h.name}" is now live!`,
      message: isListed
        ? "Published directly on HACKSYRA and open for registrations."
        : "Your hackathon is live via direct link.",
      linkUrl: `/hackathons/${desiredSlug}`,
      hackathonId: hid,
    });

    if (isListed) {
      void broadcastHackathonLaunchNotifications(hid).catch((err) => {
        console.error("[hackathon/submit] launch broadcast failed", err);
      });
      void pingIndexNow([`/hackathons/${desiredSlug}`, "/hackathons", "/sitemap.xml"]).catch(() => {});
    }

    return { status: nextStatus, isListed, slug: desiredSlug };
  }
);

