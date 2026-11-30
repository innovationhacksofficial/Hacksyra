import { z } from "zod";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { ensureOrganizerRole } from "@/lib/server/users";
import { escapeHtml } from "@/lib/email/layout";
import { route, Errors } from "@/lib/server/api";

const Body = z.object({
  status: z.enum(["verified", "rejected", "more_info_required", "suspended"]),
  note: z.string().trim().max(500).optional(),
});

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: ["admin", "super_admin"], body: Body, rateLimit: { limit: 30, windowSec: 60, name: "admin-org" } },
  async ({ user, body, params, req }) => {
    const ref = adminDb().collection(COLLECTIONS.ORGANIZATIONS).doc(params.id);
    const snap = await ref.get();
    if (!snap.exists) throw Errors.notFound("Organization not found.");
    const org = snap.data()!;

    const now = FieldValue.serverTimestamp();
    await ref.update({
      verificationStatus: body.status,
      ...(body.status === "verified" ? { verifiedAt: now } : {}),
      verificationNote: body.note ?? null,
      updatedAt: now,
    });

    if (body.status === "verified") {
      await ensureOrganizerRole(org.ownerId);
    }

    await audit({ actorId: user!.uid, actorEmail: user!.email, action: `organization.${body.status}`, resource: "organizations", resourceId: params.id, notes: body.note, req });

    const isVerified = body.status === "verified";
    await notify({
      userId: org.ownerId,
      type: "system",
      title: isVerified
        ? `🎉 Organizer Approved: ${org.name}`
        : `Organization verification: ${body.status.replace(/_/g, " ")}`,
      message: isVerified
        ? "Your one-time organizer verification is approved! You can now create and launch hackathons anytime."
        : body.note || `Your organization "${org.name}" is now marked ${body.status}.`,
      linkUrl: isVerified ? "/organizer/create" : "/organizer/settings",
      email: {
        subject: isVerified
          ? `🎉 Congratulations! "${org.name}" is verified on HACKSYRA`
          : `Organizer verification update: ${org.name}`,
        layout: isVerified
          ? {
              bodyHtml: `<p>Congratulations! Your organizer profile <strong>${escapeHtml(org.name)}</strong> has been verified by the HACKSYRA admin team.</p><p>You will not be asked for organizer verification again — you can now create and publish hackathons anytime from your Organizer Console.</p>`,
              cta: { label: "Create Your First Hackathon", url: "/organizer/create" },
            }
          : undefined,
      },
    });
    return { ok: true, status: body.status };
  }
);

