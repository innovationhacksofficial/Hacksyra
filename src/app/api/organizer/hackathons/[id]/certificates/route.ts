import { z } from "zod";
import { adminDb, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { publicEnv } from "@/lib/env";
import { isAdminRole } from "@/lib/auth/roles";
import { isLive } from "@/lib/domain/status";
import { notify } from "@/lib/server/notify";
import { audit } from "@/lib/server/audit";
import { escapeHtml } from "@/lib/email/layout";
import { issueCertificatesBatch, type CertificateRecipientTarget } from "@/lib/server/certificates";
import { generateCertificatePdfBytes, resolveOrganizerLogoBytes } from "@/lib/server/certificate-pdf";
import { route, Errors } from "@/lib/server/api";
import type { CertificateType, Hackathon } from "@/types";

const Body = z.object({
  audience: z.enum(["all_confirmed", "checked_in", "submitted", "winners"]).default("all_confirmed"),
  type: z.enum(["participation", "finalist", "winner", "runner_up", "judge", "mentor", "organizer"]).default("participation"),
});

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 10, windowSec: 60, name: "org-certs" } },
  async ({ user, body, params, req }) => {
    const db = adminDb();
    const hSnap = await db.collection(COLLECTIONS.HACKATHONS).doc(params.id).get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon;
    if (!isAdminRole(user!.role) && h.organizerId !== user!.uid && !(h.coOrganizerIds ?? []).includes(user!.uid)) {
      throw Errors.forbidden();
    }
    if (!isLive(h.status) && h.status !== "results_announced" && h.status !== "completed") {
      throw Errors.conflict("Certificates can only be issued for a live or completed hackathon.");
    }
    if ((body.type === "winner" || body.type === "runner_up") && !h.resultsPublished) {
      throw Errors.conflict("Publish winners before issuing winner certificates.");
    }

    const targets = new Map<string, CertificateRecipientTarget>();

    if (body.audience === "submitted" || body.audience === "winners") {
      const subs = await db.collection(COLLECTIONS.SUBMISSIONS).where("hackathonId", "==", params.id).get();
      for (const d of subs.docs) {
        const s = d.data();
        if (s.status === "withdrawn" || s.status === "draft") continue;
        if (body.audience === "winners" && s.status !== "winner") continue;
        for (const uid of (s.memberIds as string[]) ?? []) {
          const uSnap = await db.collection(COLLECTIONS.USERS).doc(uid).get();
          targets.set(uid, {
            userId: uid,
            name: (uSnap.data()?.displayName as string) || "Participant",
            type: body.audience === "winners" ? "winner" : body.type,
          });
        }
      }
    } else {
      const statuses = body.audience === "checked_in" ? ["checked_in"] : ["confirmed", "checked_in"];
      const regs = await db.collection(COLLECTIONS.REGISTRATIONS).where("hackathonId", "==", params.id).get();
      for (const d of regs.docs) {
        const r = d.data();
        if (!statuses.includes(String(r.status ?? ""))) continue;
        targets.set(r.userId, { userId: r.userId, name: r.userName || "Participant", type: body.type });
      }
    }

    const issuedAtTs = h.resultsPublishedAt ?? Timestamp.now();
    const { issued, serialByUserId } = await issueCertificatesBatch({
      hackathonId: params.id,
      hackathon: h,
      organizerFallbackName: user!.name,
      issuedAt: issuedAtTs,
      targets: Array.from(targets.values()),
    });

    const preloadedLogoBytes = await resolveOrganizerLogoBytes({ organizerId: h.organizerId }, h).catch(() => null);
    const rawApp = publicEnv.appUrl.replace(/\/$/, "");
    const baseApp =
      /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(rawApp) && process.env.EMAIL_USE_LOCALHOST !== "true"
        ? "https://hacksyra.innovationhacks.in"
        : rawApp;
    const issuedBy = h.organizerName || user!.name || "Innovation Hacks";

    const targetEntries = Array.from(targets.entries());
    for (let i = 0; i < targetEntries.length; i += 10) {
      const chunk = targetEntries.slice(i, i + 10);
      await Promise.allSettled(
        chunk.map(async ([uid, info]) => {
          const serial = serialByUserId.get(uid);
          if (!serial) return;
          const verificationUrl = `${baseApp}/verify/${serial}`;
          let pdfAttachment: { name: string; contentBase64: string } | null = null;
          try {
            const pdfBytes = await generateCertificatePdfBytes({
              cert: {
                serialNumber: serial,
                recipientName: info.name || "Participant",
                hackathonId: params.id,
                hackathonName: h.name,
                organizerId: h.organizerId,
                type: info.type,
                issuedAt: issuedAtTs,
                issuedBy,
                verificationUrl,
              },
              hackathon: h,
              preloadedLogoBytes,
            });
            pdfAttachment = {
              name: `HACKSYRA-${serial}.pdf`,
              contentBase64: Buffer.from(pdfBytes).toString("base64"),
            };
          } catch (err) {
            console.error("[certificates] failed to generate bulk-send PDF for", serial, err);
          }

          const safeName = escapeHtml(info.name || "Participant");
          const safeHack = escapeHtml(h.name);
          const safeSerial = escapeHtml(serial);
          const safeType = escapeHtml(info.type.replace(/_/g, " "));
          return notify({
            userId: uid,
            type: "certificate_ready",
            title: `Your certificate for ${h.name} is ready!`,
            message: `Certificate #${serial} (${info.type}) is attached to this email and available in My Certificates.`,
            linkUrl: `/verify/${serial}`,
            hackathonId: params.id,
            email: {
              force: true,
              subject: `Certificate issued: ${h.name}`,
              replyTo: "support@innovationhacks.in",
              ...(pdfAttachment ? { attachments: [pdfAttachment] } : {}),
              layout: {
                bodyHtml:
                  `<p>Hi <strong>${safeName}</strong>,</p>` +
                  `<p>Your personalized <strong>${safeType}</strong> certificate for <strong>${safeHack}</strong> (<strong>#${safeSerial}</strong>) is attached as a PDF to this email.</p>` +
                  `<p>Anyone scanning the QR code on your certificate can instantly verify your name, hackathon name, and verified status.</p>`,
                cta: { label: "Verify Certificate", url: `/verify/${serial}` },
              },
            },
          });
        })
      );
    }

    await audit({ actorId: user!.uid, action: "certificates.bulk_issued", resource: "certificates", resourceId: params.id, metadata: { issued, audience: body.audience }, req });
    return { ok: true, count: issued, issued, totalMatched: targets.size };
  }
);

