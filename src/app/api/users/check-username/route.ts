import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { route } from "@/lib/server/api";

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export function normalizeUsernameInput(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export const GET = route(
  { auth: "none", rateLimit: { limit: 60, windowSec: 60, name: "check-username" } },
  async ({ req }) => {
    const raw = req.nextUrl.searchParams.get("username") ?? "";
    const username = normalizeUsernameInput(raw);
    if (!USERNAME_RE.test(username)) {
      return {
        username,
        valid: false,
        available: false,
        reason: "Use 3–20 lowercase letters, numbers, or underscores.",
      };
    }

    const lock = await adminDb().collection(COLLECTIONS.USERNAMES).doc(username).get();
    return {
      username,
      valid: true,
      available: !lock.exists,
      reason: lock.exists ? "That username is already taken." : null,
    };
  }
);
