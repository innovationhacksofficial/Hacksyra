import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { sendEmail } from "@/lib/email/send";
import { renderEmail } from "@/lib/email/layout";
import { renderStarterKitContentHtml } from "@/lib/email/templates";
import { route, Errors } from "@/lib/server/api";
import type { Hackathon } from "@/types";

const Body = z.object({
  toEmail: z.string().trim().email("Enter a valid recipient email address."),
  subject: z.string().trim().min(1, "Starter kit subject is required.").max(200),
  content: z.string().trim().min(1, "Starter kit content is required.").max(25000),
  hackathonName: z.string().trim().max(150).optional(),
  replyTo: z.string().trim().email().optional().or(z.literal("")),
});

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "starter-kit-test" } },
  async ({ user, body, params }) => {
    const db = adminDb();
    const hSnap = await db.collection(COLLECTIONS.HACKATHONS).doc(params.id).get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon;

    const owns =
      h.organizerId === user!.uid ||
      (h.coOrganizerIds ?? []).includes(user!.uid) ||
      isAdminRole(user!.role);
    if (!owns) throw Errors.forbidden("Only the organizer can send a Starter Kit test email.");

    // Prevent email relay/phishing: non-admins may only send test emails to their own verified account email.
    if (!isAdminRole(user!.role)) {
      const target = body.toEmail.trim().toLowerCase();
      const ownEmail = (user!.email || "").trim().toLowerCase();
      if (!ownEmail || target !== ownEmail) {
        throw Errors.forbidden("Test emails can only be sent to your own signed-in account email.");
      }
    }

    const eventName = body.hackathonName?.trim() || h.name?.trim() || "HACKSYRA Hackathon";
    const fullSubject = body.subject.toLowerCase().includes(eventName.toLowerCase())
      ? `[TEST] ${body.subject}`
      : `[TEST] ${eventName} — ${body.subject}`;

    const bodyHtml = renderStarterKitContentHtml(body.content, {
      hackathonName: eventName,
      participantName: user!.name || "Innovator",
      whatsappUrl: h.whatsappUrl,
      discordUrl: h.discordUrl,
    });

    const html = renderEmail({
      preheader: `Starter Kit preview for ${eventName}`,
      title: `${eventName} — Starter Kit`,
      bodyHtml,
      cta: h.slug
        ? { label: "Open QR Pass & Hackathon Home", url: `/hackathons/${h.slug}/register` }
        : { label: "Open HACKSYRA", url: "/hackathons" },
    });

    const res = await sendEmail({
      to: body.toEmail,
      subject: fullSubject,
      html,
      replyTo: body.replyTo?.trim() || h.contactEmail || user!.email || undefined,
      tag: "starter_kit_test",
    });

    if (!res.sent) {
      throw Errors.badRequest(
        res.reason === "no_email_provider_configured"
          ? "Email delivery is temporarily unavailable. Please try again later."
          : "Could not send test email."
      );
    }

    return { ok: true, provider: res.provider, sentTo: body.toEmail };
  }
);
