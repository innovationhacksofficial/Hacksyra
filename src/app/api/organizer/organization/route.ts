import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { slugify } from "@/lib/domain/slug";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { notifyAdmins } from "@/lib/server/notify";
import { ensureOrganizerRole } from "@/lib/server/users";

const PayoutDetailsSchema = z
  .object({
    payoutMode: z.enum(["free", "paid"]).optional(),
    phone: z.string().trim().max(24).optional().or(z.literal("")),
    email: z.string().trim().email().optional().or(z.literal("")),
    accountHolderName: z.string().trim().max(120).optional().or(z.literal("")),
    bankName: z.string().trim().max(120).optional().or(z.literal("")),
    accountNumber: z.string().trim().max(40).optional().or(z.literal("")),
    ifscCode: z.string().trim().max(20).optional().or(z.literal("")),
    upiId: z.string().trim().max(120).optional().or(z.literal("")),
    upiQrUrl: z.string().trim().url().optional().or(z.literal("")),
    razorpayAccountId: z.string().trim().max(80).optional().or(z.literal("")),
  })
  .optional();

const Body = z.object({
  name: z.string().trim().min(2).max(100),
  type: z.enum(["college", "university", "company", "startup", "community", "nonprofit", "individual"]),
  website: z.string().trim().url().optional().or(z.literal("")),
  contactEmail: z.string().trim().email(),
  country: z.string().trim().min(2).max(60),
  description: z.string().trim().max(1000).optional(),
  payoutDetails: PayoutDetailsSchema,
  submitForVerification: z.boolean().optional(),
});

function cleanPayoutDetails(raw?: z.infer<typeof PayoutDetailsSchema>) {
  if (!raw) return {};
  return {
    payoutMode: raw.payoutMode ?? "free",
    phone: raw.phone?.trim() || "",
    email: raw.email?.trim() || "",
    accountHolderName: raw.accountHolderName?.trim() || "",
    bankName: raw.bankName?.trim() || "",
    accountNumber: raw.accountNumber?.trim() || "",
    ifscCode: raw.ifscCode?.trim().toUpperCase() || "",
    upiId: raw.upiId?.trim() || "",
    upiQrUrl: raw.upiQrUrl?.trim() || "",
    razorpayAccountId: raw.razorpayAccountId?.trim() || "",
  };
}

/** POST /api/organizer/organization — creates or updates the user's primary organization & optionally submits one-time verification. */
export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "org-upsert" } },
  async ({ user, body, req }) => {
    const db = adminDb();
    const existing = await db.collection(COLLECTIONS.ORGANIZATIONS).where("ownerId", "==", user!.uid).limit(1).get();
    const now = FieldValue.serverTimestamp();
    const payoutDetails = cleanPayoutDetails(body.payoutDetails);

    if (payoutDetails.payoutMode === "paid") {
      const hasBank = Boolean(
        payoutDetails.accountHolderName &&
          payoutDetails.bankName &&
          payoutDetails.accountNumber &&
          (payoutDetails.phone || payoutDetails.ifscCode)
      );
      const hasUpi = Boolean(payoutDetails.upiId);
      if (!hasBank && !hasUpi) {
        throw Errors.badRequest("Paid mode requires your Bank Account details (Account Holder Name, Bank Name, Account Number, IFSC Code, Phone Number & Email ID).");
      }
    }

    await ensureOrganizerRole(user!.uid);

    if (existing.empty) {
      const id = `org_${nanoid(12)}`;
      const slug = `${slugify(body.name) || "org"}-${nanoid(4).toLowerCase()}`;
      const status = body.submitForVerification ? "pending" : "unverified";
      await db.collection(COLLECTIONS.ORGANIZATIONS).doc(id).set({
        id,
        name: body.name,
        slug,
        type: body.type,
        website: body.website || null,
        contactEmail: body.contactEmail,
        country: body.country,
        description: body.description || "",
        payoutDetails,
        socialLinks: [],
        ownerId: user!.uid,
        memberIds: [user!.uid],
        verificationStatus: status,
        verificationNote: null,
        isActive: true,
        hackathonsHosted: 0,
        createdAt: now,
        updatedAt: now,
      });
      await audit({ actorId: user!.uid, action: "organization.created", resource: "organizations", resourceId: id, req });
      if (status === "pending") {
        await notifyAdmins({
          type: "system",
          title: "New Organizer Verification Request",
          message: `${body.name} (${body.contactEmail}) submitted one-time organizer & payout details for approval.`,
          linkUrl: "/admin/organizations",
        });
      }
      return { id, verificationStatus: status };
    }

    const ref = existing.docs[0].ref;
    const prev = existing.docs[0].data();
    const nextStatus =
      body.submitForVerification && prev.verificationStatus !== "verified"
        ? "pending"
        : prev.verificationStatus;

    if (prev.verificationStatus === "suspended") {
      throw Errors.forbidden("This organization is currently suspended.");
    }

    await ref.update({
      name: body.name,
      type: body.type,
      website: body.website || null,
      contactEmail: body.contactEmail,
      country: body.country,
      description: body.description || "",
      payoutDetails: { ...(prev.payoutDetails ?? {}), ...payoutDetails },
      verificationStatus: nextStatus,
      ...(nextStatus === "pending" ? { verificationNote: null } : {}),
      updatedAt: now,
    });
    await audit({ actorId: user!.uid, action: "organization.updated", resource: "organizations", resourceId: ref.id, req });
    if (body.submitForVerification && prev.verificationStatus !== "pending" && nextStatus === "pending") {
      await notifyAdmins({
        type: "system",
        title: "Organizer Verification Requested",
        message: `${body.name} (${body.contactEmail}) submitted organizer & payout details for approval.`,
        linkUrl: "/admin/organizations",
      });
    }
    return { id: ref.id, verificationStatus: nextStatus };
  }
);
