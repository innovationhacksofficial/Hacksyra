import { applyCoupon, type CouponLike } from "@/lib/domain/money";

export const REGISTRATION_GST_PAISE = 300; // ₹3 flat GST on paid registration checkouts
export const INNOVATION_HACKS_FEE_RATE = 0.02; // 2% platform fee on paid ticket revenue; 98% settles to organizer

export type TierCapacityLike = {
  id: string;
  price: number;
  capacity?: number | null;
  sold?: number;
  reserved?: number;
  isActive?: boolean;
  saleStartDate?: number | null;
  saleEndDate?: number | null;
};

export type RegistrationFeeBreakdown = {
  ticketTotal: number;
  gstAmount: number;
  platformFeeAmount: number;
  organizerNetAmount: number;
  total: number;
};

/**
 * Computes itemized paid registration totals:
 * - Free or ₹0 tickets stay ₹0 (₹0 GST, ₹0 fee).
 * - Paid tickets add ₹3 GST (300 paise) -> overall registration total = ticketTotal + ₹3.
 * - 2% platform fee is deducted from ticketTotal for Innovation Hacks / HACKSYRA;
 *   98% of the registration ticket fee settles to the organizer.
 */
export function computeRegistrationFeeBreakdown(ticketTotalInrPaise: number): RegistrationFeeBreakdown {
  const safeTicket = Math.max(0, Math.round(ticketTotalInrPaise));
  if (safeTicket === 0) {
    return {
      ticketTotal: 0,
      gstAmount: 0,
      platformFeeAmount: 0,
      organizerNetAmount: 0,
      total: 0,
    };
  }
  const gstAmount = REGISTRATION_GST_PAISE;
  const total = safeTicket + gstAmount;
  const platformFeeAmount = Math.round(safeTicket * INNOVATION_HACKS_FEE_RATE);
  const organizerNetAmount = Math.max(0, safeTicket - platformFeeAmount);
  return {
    ticketTotal: safeTicket,
    gstAmount,
    platformFeeAmount,
    organizerNetAmount,
    total,
  };
}

export function canReserveSeat(tier: TierCapacityLike, now = Date.now()): { ok: boolean; reason?: string } {
  if (tier.isActive === false) return { ok: false, reason: "This ticket tier is not available." };
  if (tier.saleStartDate && now < tier.saleStartDate) return { ok: false, reason: "Ticket sales haven't opened yet." };
  if (tier.saleEndDate && now > tier.saleEndDate) return { ok: false, reason: "Ticket sales for this tier have ended." };
  if (tier.capacity != null && (tier.sold ?? 0) + (tier.reserved ?? 0) >= tier.capacity) {
    return { ok: false, reason: "This ticket tier is sold out." };
  }
  return { ok: true };
}

export function computeRegistrationPricing(
  tier: TierCapacityLike,
  coupon: (CouponLike & { id?: string; code?: string }) | null,
  now = Date.now()
):
  | ({
      ok: true;
      subtotal: number;
      discount: number;
    } & RegistrationFeeBreakdown)
  | { ok: false; reason: string } {
  const seat = canReserveSeat(tier, now);
  if (!seat.ok) return { ok: false, reason: seat.reason! };
  const subtotal = Math.max(0, Math.round(tier.price));
  let discount = 0;
  let ticketAfterCoupon = subtotal;
  if (coupon) {
    const res = applyCoupon(subtotal, coupon, { tierId: tier.id, now });
    if (!res.ok) return res;
    discount = res.discount;
    ticketAfterCoupon = res.total;
  }
  const breakdown = computeRegistrationFeeBreakdown(ticketAfterCoupon);
  return {
    ok: true,
    subtotal,
    discount,
    ...breakdown,
  };
}
