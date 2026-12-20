import { z } from "zod";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { route, Errors } from "@/lib/server/api";

const Body = z.object({
  targetId: z.string().min(4),
  targetType: z.enum(["user", "organizer"]).default("user"),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 40, windowSec: 60, name: "follows" } },
  async ({ user, body }) => {
    if (body.targetId === user!.uid) throw Errors.badRequest("You can't follow yourself.");
    const db = adminDb();
    const fId = `${user!.uid}_${body.targetId}`;
    const fRef = db.collection(COLLECTIONS.FOLLOWS).doc(fId);

    const following = await db.runTransaction(async (tx) => {
      const meRef = db.collection(COLLECTIONS.USERS).doc(user!.uid);
      const targetRef = db.collection(COLLECTIONS.USERS).doc(body.targetId);
      const [snap, meSnap, targetSnap] = await Promise.all([
        tx.get(fRef),
        tx.get(meRef),
        tx.get(targetRef),
      ]);
      if (!targetSnap.exists) throw Errors.notFound("User not found.");
      const now = FieldValue.serverTimestamp();
      if (snap.exists) {
        tx.delete(fRef);
        const curFollowing = Number(meSnap.data()?.followingCount ?? 0);
        const curFollowers = Number(targetSnap.data()?.followersCount ?? 0);
        tx.set(meRef, { followingCount: Math.max(0, curFollowing - 1), updatedAt: now }, { merge: true });
        tx.update(targetRef, { followersCount: Math.max(0, curFollowers - 1), updatedAt: now });
        return false;
      } else {
        tx.set(fRef, { id: fId, followerId: user!.uid, targetId: body.targetId, targetType: body.targetType, createdAt: now });
        tx.set(meRef, { followingCount: FieldValue.increment(1), updatedAt: now }, { merge: true });
        tx.update(targetRef, { followersCount: FieldValue.increment(1), updatedAt: now });
        return true;
      }
    });

    return { following };
  }
);

