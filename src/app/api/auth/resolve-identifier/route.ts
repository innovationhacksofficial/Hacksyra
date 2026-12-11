import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { Errors, route } from "@/lib/server/api";

const Body = z.object({
  identifier: z.string().trim().min(2).max(120),
});

export const POST = route(
  { auth: "none", body: Body, rateLimit: { limit: 300, windowSec: 60, name: "resolve-identifier" } },
  async ({ body }) => {
    const raw = body.identifier.trim();
    // Direct email login
    if (raw.includes("@") && !raw.startsWith("@") && raw.includes(".")) {
      return { email: raw.toLowerCase(), matchedBy: "email" as const };
    }

    const username = raw.replace(/^@+/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      throw Errors.badRequest("Enter a valid email address or HACKSYRA username.");
    }

    const db = adminDb();
    const lock = await db.collection(COLLECTIONS.USERNAMES).doc(username).get();
    if (!lock.exists) {
      throw Errors.notFound(`No HACKSYRA account found for @${username}.`);
    }

    const uid = (lock.data() as { uid?: string })?.uid;
    if (!uid) throw Errors.notFound(`No HACKSYRA account found for @${username}.`);

    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const email = (userDoc.data() as { email?: string } | undefined)?.email?.trim().toLowerCase();
    if (!email) throw Errors.notFound(`No email associated with @${username}.`);

    return { email, username, matchedBy: "username" as const };
  }
);
