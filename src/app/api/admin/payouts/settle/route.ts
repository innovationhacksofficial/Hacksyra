import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { formatMoney } from "@/lib/domain/money";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { route, Errors } from "@/lib/server/api";

const Body = z.object({
  organizerId: z.string().min(2),
  hackathonId: z.string().optional(),
  hackathonName: z.string().optional(),
  amountPaise: z.number().int().positive("Settlement amount must be greater than ₹0."),
  referenceNumber: z.string().trim().min(3, "Enter UTR / bank transfer reference."),
  note: z.string().trim().max(400).optional(),
});

export const POST = route<z.infer<typeof Body>>(
  { auth: ["admin", "super_admin"], body: Body, rateLimit: { limit: 30, windowSec: 60, name: "admin-payout-settle" } },
  async ({ user, body, req }) => {
    const db = adminDb();
    const orgSnap = await db.collection(COLLECTIONS.USERS).doc(body.organizerId).get();
    if (!orgSnap.exists) throw Errors.notFound("Organizer account not found.");

    const now = FieldValue.serverTimestamp();
    const settlementId = `settle_${nanoid(10)}`;
    const payoutRef = db.collection(COLLECTIONS.PAYOUTS).doc(body.organizerId);

    const record = {
      id: settlementId,
      hackathonId: body.hackathonId ?? null,
      hackathonName: body.hackathonName ?? null,
      amountPaise: body.amountPaise,
      referenceNumber: body.referenceNumber,
      note: body.note ?? "",
      settledBy: user!.uid,
      settledAt: Timestamp.now(),
    };

    await payoutRef.set(
      {
        organizerId: body.organizerId,
        settledInPaise: FieldValue.increment(body.amountPaise),
        lastSettledAt: now,
        lastSettlementRef: body.referenceNumber,
        settlementHistory: FieldValue.arrayUnion(record),
        updatedAt: now,
      },
      { merge: true }
    );

    if (body.hackathonId) {
      await db
        .collection(COLLECTIONS.HACKATHONS)
        .doc(body.hackathonId)
        .set(
          {
            payoutSettledInPaise: FieldValue.increment(body.amountPaise),
            lastPayoutRef: body.referenceNumber,
            lastPayoutSettledAt: now,
            updatedAt: now,
          },
          { merge: true }
        );
    }

    await audit({
      actorId: user!.uid,
      actorEmail: user!.email,
      action: "admin.payout_settled",
      resource: "payouts",
      resourceId: body.organizerId,
      metadata: {
        settlementId,
        hackathonId: body.hackathonId ?? null,
        amountPaise: body.amountPaise,
        referenceNumber: body.referenceNumber,
      },
      req,
    });

    const amountFormatted = formatMoney(body.amountPaise, "INR");
    const eventLabel = body.hackathonName ? ` for "${body.hackathonName}"` : "";

    await notify({
      userId: body.organizerId,
      type: "payment_success",
      title: `Payout Transferred: ${amountFormatted}${eventLabel}`,
      message: `HACKSYRA settled ${amountFormatted} to your registered bank account (Ref: ${body.referenceNumber}).`,
      linkUrl: "/organizer/payments",
      hackathonId: body.hackathonId,
      email: {
        subject: `Payout Transferred (${amountFormatted}) — ${body.hackathonName || "HACKSYRA"}`,
        replyTo: "support@innovationhacks.in",
      },
    });

    return { ok: true, settlementId, amountPaise: body.amountPaise };
  }
);
