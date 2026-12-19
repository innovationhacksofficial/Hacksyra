import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import {
  PARENT_COMPANY_LEGAL_NAME,
  SUPPORT_EMAIL,
  buildBreadcrumbJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Refund & Cancellation Policy",
  description:
    "Clear refund, cancellation, and payout policies for participants and hackathon organizers on HACKSYRA by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED.",
  path: "/refunds",
});

export default function RefundsPage() {
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Refund & Cancellation Policy", path: "/refunds" },
  ]);

  return (
    <div className="container-app py-10 sm:py-14 max-w-3xl space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs) }} />
      <div className="space-y-2">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Refund Policy" }]} />
        <span className="section-tag">Legal</span>
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">
          Refund &amp; Cancellation Policy
        </h1>
        <p className="text-xs text-slate-500">
          Last updated: December 2026 · Operated by {PARENT_COMPANY_LEGAL_NAME}
        </p>
      </div>

      <div className="card p-6 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display font-bold text-lg text-slate-900">1. Free Hackathons &amp; Hosting</h2>
          <p>
            Free participant registrations and organizer event listings on HACKSYRA cost ₹0 and carry no billing charges or cancellation fees.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display font-bold text-lg text-slate-900">2. Paid Event Tickets (Razorpay)</h2>
          <p>
            Paid ticket refunds are governed by the organizer&apos;s published cancellation rules for that event. If an event is cancelled by the organizer or verified duplicate charges occur, refunds are initiated back to the original payment method via Razorpay within 5–7 business days.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display font-bold text-lg text-slate-900">3. Platform Fees &amp; Organizer Payouts</h2>
          <p>
            Paid tickets carry a ₹3 flat GST at checkout and a 2% platform fee deducted before organizer settlement (98% of ticket fee settles to the organizer after registration closes). Payment gateway processing fees are non-refundable once settled unless mandated by law.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display font-bold text-lg text-slate-900">4. How to Request a Refund</h2>
          <p>
            Email <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[#1565D8] font-semibold hover:underline">{SUPPORT_EMAIL}</a> or submit a ticket through{" "}
            <Link href="/contact" className="text-[#1565D8] font-semibold hover:underline">
              Contact Support
            </Link>{" "}
            with your order ID, registered email, and hackathon name.
          </p>
        </section>
      </div>
    </div>
  );
}
