import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { computeLiveStatus, isLive } from "@/lib/domain/status";
import { route } from "@/lib/server/api";
import { autoAnnounceWinnersIfReady } from "@/lib/server/auto-announce-winners";
import type { Hackathon } from "@/types";

export const POST = route<undefined, { id: string }>(
  { auth: "none", rateLimit: { limit: 30, windowSec: 60, name: "check-auto-winners" } },
  async ({ params }) => {
    const now = Date.now();
    const res = await autoAnnounceWinnersIfReady(params.id, now);

    // Ensure persisted hackathon status stays synced with timeline dates when cron isn't running
    if (!res.announced) {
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
          }
        }
      } catch {
        /* ignore non-critical status sync error */
      }
    }

    return res;
  }
);
