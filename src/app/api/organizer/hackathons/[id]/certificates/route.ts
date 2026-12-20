import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { isLive } from "@/lib/domain/status";
import { notify } from "@/lib/server/notify";
import { audit } from "@/lib/server/audit";
import { issueCertificatesBatch, type CertificateRecipientTarget } from "@/lib/server/certificates";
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

    const { issued, serialByUserId } = await issueCertificatesBatch({
      hackathonId: params.id,
      hackathon: h,
      organizerFallbackName: user!.name,
      issuedAt: h.resultsPublishedAt,
      targets: Array.from(targets.values()),
    });

    await Promise.allSettled(
      Array.from(targets.entries()).map(([uid, info]) => {
        const serial = serialByUserId.get(uid);
        if (!serial) return Promise.resolve();
        return notify({
          userId: uid,
          type: "certificate_ready",
          title: `Your certificate for ${h.name} is ready!`,
          message: `Certificate #${serial} (${info.type}) can now be downloaded from My Certificates.`,
          linkUrl: "/dashboard/certificates",
          hackathonId: params.id,
          email: { subject: `Certificate issued: ${h.name}` },
        });
      })
    );

    await audit({ actorId: user!.uid, action: "certificates.bulk_issued", resource: "certificates", resourceId: params.id, metadata: { issued, audience: body.audience }, req });
    return { ok: true, count: issued, issued, totalMatched: targets.size };
  }
);

