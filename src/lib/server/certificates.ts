import "server-only";
import { customAlphabet } from "nanoid";

const certSerialId = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 10);
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { publicEnv } from "@/lib/env";
import { toMillis } from "@/lib/domain/dates";
import { isLive } from "@/lib/domain/status";
import { notify } from "@/lib/server/notify";
import { audit } from "@/lib/server/audit";
import { escapeHtml } from "@/lib/email/layout";
import { generateCertificatePdfBytes, resolveOrganizerLogoBytes } from "@/lib/server/certificate-pdf";
import type { CertificateType, Hackathon } from "@/types";

export type CertificateRecipientTarget = {
  userId: string;
  name: string;
  type: CertificateType;
};

/**
 * Issues lightweight permanent verification records in `certificates/{serial}` without storing
 * binary PDF/image files in the database. Existing `(userId, type)` certificates for the same
 * hackathon are skipped idempotently using a single collection query + chunked batch writes.
 */
export async function issueCertificatesBatch(params: {
  hackathonId: string;
  hackathon: Pick<Hackathon, "name" | "organizerId" | "organizerName">;
  organizerFallbackName?: string;
  issuedAt?: Timestamp | FirebaseFirestore.FieldValue;
  targets: CertificateRecipientTarget[];
}): Promise<{ issued: number; serialByUserId: Map<string, string>; newlyIssuedSerialByUserId: Map<string, string> }> {
  const db = adminDb();
  const base = publicEnv.appUrl.replace(/\/$/, "");
  const year = new Date().getFullYear();
  const now = FieldValue.serverTimestamp();
  const issuedAt = params.issuedAt ?? now;
  const issuedBy = params.hackathon.organizerName || params.organizerFallbackName || "Innovation Hacks";

  const existingSnap = await db
    .collection(COLLECTIONS.CERTIFICATES)
    .where("hackathonId", "==", params.hackathonId)
    .select("userId", "type")
    .get();

  const existingKeys = new Set<string>();
  const serialByUserId = new Map<string, string>();
  for (const doc of existingSnap.docs) {
    const d = doc.data() as { userId?: string; type?: string };
    if (d.userId && d.type) {
      existingKeys.add(`${d.userId}:${d.type}`);
      if (!serialByUserId.has(d.userId)) serialByUserId.set(d.userId, doc.id);
    }
  }

  const toWrite: Array<{ serial: string; target: CertificateRecipientTarget }> = [];
  const newlyIssuedSerialByUserId = new Map<string, string>();
  for (const target of params.targets) {
    if (!target.userId) continue;
    const key = `${target.userId}:${target.type}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    const serial = `HS-${year}-${certSerialId()}`;
    serialByUserId.set(target.userId, serial);
    newlyIssuedSerialByUserId.set(target.userId, serial);
    toWrite.push({ serial, target });
  }

  for (let i = 0; i < toWrite.length; i += 400) {
    const chunk = toWrite.slice(i, i + 400);
    const batch = db.batch();
    for (const { serial, target } of chunk) {
      batch.set(db.collection(COLLECTIONS.CERTIFICATES).doc(serial), {
        id: serial,
        serialNumber: serial,
        hackathonId: params.hackathonId,
        hackathonName: params.hackathon.name,
        organizerId: params.hackathon.organizerId,
        userId: target.userId,
        recipientName: target.name || "Participant",
        type: target.type,
        issuedAt,
        issuedBy,
        verificationUrl: `${base}/verify/${serial}`,
        isRevoked: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
  }

  return { issued: toWrite.length, serialByUserId, newlyIssuedSerialByUserId };
}

/**
 * Automatically issues participation certificates and emails confirmed/checked-in participants
 * once a hackathon's Winners Announcement date & time (`resultsAnnouncementDate`) arrives.
 * Idempotent per `resultsAnnouncementDate` timestamp — never announces winners automatically.
 */
export async function triggerAutoParticipationCertificatesForHackathon(
  hackathonOrId: string | (Hackathon & { id?: string }),
  opts: { now?: number } = {}
): Promise<{ triggered: boolean; issued: number; notified: number }> {
  const db = adminDb();
  const now = opts.now ?? Date.now();
  const id = typeof hackathonOrId === "string" ? hackathonOrId : hackathonOrId.id;
  if (!id) return { triggered: false, issued: 0, notified: 0 };

  const h: Hackathon | null =
    typeof hackathonOrId === "string"
      ? await db
          .collection(COLLECTIONS.HACKATHONS)
          .doc(id)
          .get()
          .then((s) => (s.exists ? ({ ...(s.data() as Hackathon), id: s.id } as Hackathon) : null))
      : { ...hackathonOrId, id };

  if (!h?.name || !isLive(h.status)) {
    return { triggered: false, issued: 0, notified: 0 };
  }

  const resultsMs = toMillis(h.resultsAnnouncementDate);
  if (resultsMs == null || now < resultsMs) {
    return { triggered: false, issued: 0, notified: 0 };
  }

  const regsSnap = await db
    .collection(COLLECTIONS.REGISTRATIONS)
    .where("hackathonId", "==", id)
    .select("userId", "userName", "status")
    .get();

  const targetMap = new Map<string, CertificateRecipientTarget>();
  for (const d of regsSnap.docs) {
    const r = d.data() as { userId?: string; userName?: string; status?: string };
    if (!r.userId || !["confirmed", "checked_in"].includes(String(r.status ?? ""))) continue;
    targetMap.set(r.userId, {
      userId: r.userId,
      name: (r.userName || "").trim() || "Participant",
      type: "participation",
    });
  }

  const targets = Array.from(targetMap.values());
  if (targets.length === 0) {
    return { triggered: false, issued: 0, notified: 0 };
  }

  const logKey = `${id}_participation_certs_${resultsMs}`;
  const logRef = db.collection(COLLECTIONS.REMINDER_LOG).doc(logKey);
  const claimed = await db.runTransaction(async (tx) => {
    const s = await tx.get(logRef);
    if (s.exists) return false;
    tx.set(logRef, {
      hackathonId: id,
      event: "participation_certs_auto",
      resultsAnnouncementMs: resultsMs,
      sentAt: FieldValue.serverTimestamp(),
    });
    return true;
  });

  if (!claimed) {
    return { triggered: false, issued: 0, notified: 0 };
  }

  const issuedAtTs = Timestamp.fromMillis(resultsMs);
  const { issued, newlyIssuedSerialByUserId } = await issueCertificatesBatch({
    hackathonId: id,
    hackathon: h,
    issuedAt: issuedAtTs,
    targets,
  });

  const preloadedLogoBytes = await resolveOrganizerLogoBytes({ organizerId: h.organizerId }, h).catch(() => null);
  const rawApp = publicEnv.appUrl.replace(/\/$/, "");
  const baseApp =
    /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(rawApp) && process.env.EMAIL_USE_LOCALHOST !== "true"
      ? "https://hacksyra.innovationhacks.in"
      : rawApp;
  const issuedBy = h.organizerName || "Innovation Hacks";

  const recipientEntries = Array.from(newlyIssuedSerialByUserId.entries());
  for (let i = 0; i < recipientEntries.length; i += 10) {
    const chunk = recipientEntries.slice(i, i + 10);
    await Promise.allSettled(
      chunk.map(async ([uid, serial]) => {
        const recipientName = targetMap.get(uid)?.name || "Participant";
        const verificationUrl = `${baseApp}/verify/${serial}`;
        let pdfAttachment: { name: string; contentBase64: string } | null = null;
        try {
          const pdfBytes = await generateCertificatePdfBytes({
            cert: {
              serialNumber: serial,
              recipientName,
              hackathonId: id,
              hackathonName: h.name,
              organizerId: h.organizerId,
              type: "participation",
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
          console.error("[certificates] failed to generate auto-send PDF for", serial, err);
        }

        const safeName = escapeHtml(recipientName);
        const safeHack = escapeHtml(h.name);
        const safeSerial = escapeHtml(serial);
        return notify({
          userId: uid,
          type: "certificate_ready",
          title: `Your participation certificate for ${h.name} is ready!`,
          message: `Thank you for participating in ${h.name}! Your verified participation certificate (#${serial}) is attached to this email and available in My Certificates.`,
          linkUrl: `/verify/${serial}`,
          hackathonId: id,
          email: {
            force: true,
            subject: `Your Participation Certificate: ${h.name}`,
            replyTo: "support@innovationhacks.in",
            ...(pdfAttachment ? { attachments: [pdfAttachment] } : {}),
            layout: {
              bodyHtml:
                `<p>Hi <strong>${safeName}</strong>,</p>` +
                `<p>Thank you for participating in <strong>${safeHack}</strong>! Your personalized participation certificate (<strong>#${safeSerial}</strong>) is attached as a PDF to this email.</p>` +
                `<p>Anyone scanning the QR code on your certificate can instantly verify your name, hackathon name, and verified status.</p>`,
              cta: { label: "Verify Certificate", url: `/verify/${serial}` },
            },
          },
        });
      })
    );
  }

  if (issued > 0) {
    await audit({
      actorId: "cron",
      action: "certificates.auto_issued_on_results_date",
      resource: "certificates",
      resourceId: id,
      metadata: { issued, resultsAnnouncementMs: resultsMs },
    });
  }

  return { triggered: true, issued, notified: newlyIssuedSerialByUserId.size };
}

/**
 * Automatically issues permanent participation / winner certificates for ALL confirmed & checked-in
 * participants (and any winning team members) whenever winners are announced for a hackathon.
 */
export async function issueCertificatesOnWinnerAnnouncement(params: {
  hackathonId: string;
  hackathon: Pick<Hackathon, "name" | "organizerId" | "organizerName">;
  winnerUserIds: Set<string>;
  organizerFallbackName?: string;
  announcedAt?: Timestamp;
}): Promise<{ issued: number; serialByUserId: Map<string, string> }> {
  const db = adminDb();
  const regsSnap = await db
    .collection(COLLECTIONS.REGISTRATIONS)
    .where("hackathonId", "==", params.hackathonId)
    .select("userId", "userName", "status")
    .get();

  const targetMap = new Map<string, CertificateRecipientTarget>();
  for (const d of regsSnap.docs) {
    const r = d.data() as { userId?: string; userName?: string; status?: string };
    if (!r.userId || !["confirmed", "checked_in"].includes(String(r.status ?? ""))) continue;
    targetMap.set(r.userId, {
      userId: r.userId,
      name: (r.userName || "").trim() || "Participant",
      type: params.winnerUserIds.has(r.userId) ? "winner" : "participation",
    });
  }

  // Ensure winning team members without a direct registration row also receive their winner certificate.
  const missingWinners = Array.from(params.winnerUserIds).filter((uid) => uid && !targetMap.has(uid));
  for (let i = 0; i < missingWinners.length; i += 100) {
    const refs = missingWinners.slice(i, i + 100).map((uid) => db.collection(COLLECTIONS.USERS).doc(uid));
    const userSnaps = await db.getAll(...refs);
    for (const uSnap of userSnaps) {
      const displayName = (uSnap.data() as { displayName?: string } | undefined)?.displayName;
      targetMap.set(uSnap.id, {
        userId: uSnap.id,
        name: (displayName || "").trim() || "Participant",
        type: "winner",
      });
    }
  }

  return issueCertificatesBatch({
    hackathonId: params.hackathonId,
    hackathon: params.hackathon,
    organizerFallbackName: params.organizerFallbackName,
    issuedAt: params.announcedAt ?? Timestamp.now(),
    targets: Array.from(targetMap.values()),
  });
}
