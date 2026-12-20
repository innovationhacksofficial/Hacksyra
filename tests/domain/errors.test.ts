import { describe, it, expect } from "vitest";
import { friendlyErrorMessage, isTechnicalErrorMessage } from "@/lib/errors";

describe("friendlyErrorMessage", () => {
  it("hides Firebase / Firestore permission errors", () => {
    const out = friendlyErrorMessage({
      code: "permission-denied",
      message: "FirebaseError: Missing or insufficient permissions.",
    });
    expect(out).not.toMatch(/firebase|firestore|permission-denied/i);
    expect(out).toMatch(/access/i);
  });

  it("hides Firestore index URLs", () => {
    const out = friendlyErrorMessage(
      "The query requires an index. You can create it here: https://console.firebase.google.com/v1/r/project/demo/firestore/indexes"
    );
    expect(out).not.toMatch(/firebase|firestore|index|console\./i);
    expect(out).toMatch(/try again|couldn't load/i);
  });

  it("hides Supabase / Postgres / RLS errors", () => {
    expect(isTechnicalErrorMessage("PostgREST PGRST116: row-level security violation")).toBe(true);
    const out = friendlyErrorMessage("Supabase error: violates unique constraint on users_email_key");
    expect(out).not.toMatch(/supabase|postgres|constraint|pgrst/i);
  });

  it("hides raw Firebase Auth SDK strings and Admin env hints", () => {
    const authOut = friendlyErrorMessage("Firebase: Error (auth/invalid-api-key).");
    expect(authOut).not.toMatch(/firebase|auth\//i);

    const envOut = friendlyErrorMessage(
      "Firebase Admin SDK is not configured. Add FIREBASE_ADMIN_PRIVATE_KEY to .env.local."
    );
    expect(envOut).not.toMatch(/firebase|\.env|private_key/i);
  });

  it("maps network and quota errors to friendly text", () => {
    expect(friendlyErrorMessage("TypeError: Failed to fetch")).toMatch(/connection/i);
    expect(friendlyErrorMessage({ code: "resource-exhausted", message: "Quota exceeded" })).toMatch(/too many/i);
  });

  it("preserves clean user-facing business messages", () => {
    expect(friendlyErrorMessage("Incorrect email or password.")).toBe("Incorrect email or password.");
    expect(friendlyErrorMessage(new Error("That username is already taken."))).toBe("That username is already taken.");
  });
});
