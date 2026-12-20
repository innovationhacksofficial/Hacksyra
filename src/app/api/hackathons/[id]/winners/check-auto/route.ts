import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { computeLiveStatus, isLive } from "@/lib/domain/status";
import { triggerAutoParticipationCertificatesForHackathon } from "@/lib/server/certificates";
import { route } from "@/lib/server/api";
import type { Hackathon } from "@/types";

export const POST = route<undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 20, windowSec: 60, name: "check-auto-winners" } },
  async ({ params }) => {
    const now = Date.now();
    let participationCertsIssued = 0;

    // Ensure persisted hackathon status stays synced with timeline dates when cron isn't running.
    // Winners themselves are only published manually by the organizer.
    // Participation certificates are automatically issued once the Winners Announcement date & time arrives.
    try {
      const hRef = adminDb().collection(COLLECTIONS.HACKATHONS).doc(params.id);
      const hSnap = await hRef.get();
      if (hSnap.exists) {
        const h = hSnap.data() as Hackathon;
        if (isLive(h.status)) {
          const expected = computeLiveStatus(h, now);
          if (expected !== h.status) {
            await hRef.update({ status: expected, updatedAt: FieldValue.serverTimestamp() });
          }
          const certRes = await triggerAutoParticipationCertificatesForHackathon(
            { ...h, id: hSnap.id },
            { now }
          ).catch(() => ({ triggered: false, issued: 0, notified: 0 }));
          participationCertsIssued = certRes.issued;
        }
      }
    } catch {
      /* ignore non-critical status sync error */
    }

    return {
      announced: false,
      count: 0,
      reason: "manual_announcement_only",
      participationCertsIssued,
    };
  }
);
