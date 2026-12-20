import { z } from "zod";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isRealValue, publicEnv } from "@/lib/env";
import { Errors, enforceRateLimit, route } from "@/lib/server/api";

const Body = z.object({
  identifier: z.string().trim().min(2).max(120),
  password: z.string().min(1).max(256),
});

/**
 * POST /api/auth/resolve-identifier
 * Authenticates a username + password server-side and returns a Firebase custom token
 * without ever disclosing the account's email address or whether the username exists.
 */
export const POST = route(
  { auth: "none", body: Body, rateLimit: { limit: 15, windowSec: 60, name: "resolve-identifier" } },
  async ({ body, req }) => {
    const raw = body.identifier.trim();
    const invalidCreds = () => Errors.unauthorized("Invalid username or password.");

    // Direct email should sign in directly via Firebase client SDK.
    if (raw.includes("@") && !raw.startsWith("@") && raw.includes(".")) {
      throw Errors.badRequest("Use email sign-in directly.");
    }

    const username = raw.replace(/^@+/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      throw invalidCreds();
    }

    // Secondary per-username rate limit to block distributed credential stuffing across IPs.
    const userRl = await enforceRateLimit(req, "resolve-identifier-user", 10, 900, username);
    if (!userRl.ok) return userRl.response;

    const db = adminDb();
    const lock = await db.collection(COLLECTIONS.USERNAMES).doc(username).get();
    if (!lock.exists) {
      throw invalidCreds();
    }

    const uid = (lock.data() as { uid?: string })?.uid;
    if (!uid) throw invalidCreds();

    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const email = (userDoc.data() as { email?: string } | undefined)?.email?.trim().toLowerCase();
    if (!email) throw invalidCreds();

    const apiKey = publicEnv.firebase.apiKey;
    if (!isRealValue(apiKey) && !publicEnv.useEmulators) {
      throw Errors.notConfigured("Firebase Auth");
    }

    const authEndpoint = publicEnv.useEmulators
      ? `http://${publicEnv.emulatorHost}:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey || "demo-key")}`
      : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey!)}`;

    const verifyRes = await fetch(authEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: body.password, returnSecureToken: false }),
      signal: AbortSignal.timeout(8000),
    });

    if (!verifyRes.ok) {
      throw invalidCreds();
    }

    const verified = (await verifyRes.json().catch(() => null)) as { localId?: string } | null;
    if (!verified?.localId || verified.localId !== uid) {
      throw invalidCreds();
    }

    const rec = await adminAuth().getUser(uid);
    if (rec.disabled) {
      throw Errors.forbidden("Your account has been suspended.");
    }

    const customToken = await adminAuth().createCustomToken(uid);
    return { customToken };
  }
);
