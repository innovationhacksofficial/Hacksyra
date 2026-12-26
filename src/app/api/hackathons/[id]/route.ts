import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { isUntitledDraftHackathon } from "@/lib/domain/status";
import { route, Errors } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import type { Hackathon } from "@/types";

/** DELETE /api/hackathons/[id] — deletes a single unpublished, untitled draft hackathon. */
export const DELETE = route<undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 60, windowSec: 60, name: "hackathon-draft-delete" } },
  async ({ user, params, req }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.id);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(hRef);
      if (!snap.exists) throw Errors.notFound("Hackathon draft not found.");
      const h = snap.data() as Hackathon & { reservedSlug?: string };

      const owns =
        h.organizerId === user!.uid ||
        (h.coOrganizerIds ?? []).includes(user!.uid) ||
        isAdminRole(user!.role);
      if (!owns) throw Errors.forbidden();

      if (!isUntitledDraftHackathon(h)) {
        throw Errors.conflict("Only untitled draft hackathons can be deleted.");
      }

      const slugKeys = Array.from(
        new Set([h.slug, h.reservedSlug].filter((v): v is string => Boolean(v && v.trim())))
      );
      const slugRefs = slugKeys.map((slugKey) => db.collection(COLLECTIONS.SLUGS).doc(slugKey));
      const slugSnaps = await Promise.all(slugRefs.map((ref) => tx.get(ref)));

      slugSnaps.forEach((slugSnap, idx) => {
        if (slugSnap.exists && slugSnap.data()?.hackathonId === params.id) {
          tx.delete(slugRefs[idx]);
        }
      });

      tx.delete(hRef);
    });

    await hRef.collection("private").doc("access").delete().catch(() => {});
    await audit({
      actorId: user!.uid,
      actorEmail: user!.email,
      action: "hackathon.draft_deleted",
      resource: "hackathons",
      resourceId: params.id,
      req,
    });

    return { ok: true, deletedId: params.id };
  }
);
