import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { Errors, route } from "@/lib/server/api";

export const GET = route<undefined, { id: string }>(
  { auth: "required", rateLimit: { limit: 60, windowSec: 60, name: "judge-lookup" } },
  async ({ user, params, req }) => {
    const db = adminDb();
    const hSnap = await db.collection(COLLECTIONS.HACKATHONS).doc(params.id).get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data()!;
    const coOrgs: string[] = Array.isArray(h.coOrganizerIds) ? h.coOrganizerIds : [];
    if (!isAdminRole(user!.role) && h.organizerId !== user!.uid && !coOrgs.includes(user!.uid)) {
      throw Errors.forbidden();
    }

    const raw = (req.nextUrl.searchParams.get("q") ?? "").trim().replace(/^@+/, "").toLowerCase();
    if (!raw) return { users: [] };

    const results = new Map<
      string,
      { uid: string; username: string; name: string; email: string; photoURL?: string; company?: string; linkedinUrl?: string }
    >();

    // Prefix search on usernames
    const endKey = `${raw}\uf8ff`;
    const snap = await db
      .collection(COLLECTIONS.USERS)
      .where("username", ">=", raw)
      .where("username", "<=", endKey)
      .limit(8)
      .get()
      .catch(() => null);

    const matchedDocs = snap?.docs ?? [];
    if (matchedDocs.length === 0) {
      // Exact lock lookup fallback
      const lock = await db.collection(COLLECTIONS.USERNAMES).doc(raw).get();
      if (lock.exists) {
        const uid = (lock.data() as { uid?: string })?.uid;
        if (uid) {
          const uDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
          if (uDoc.exists) matchedDocs.push(uDoc as never);
        }
      }
    }

    await Promise.all(
      matchedDocs.map(async (d) => {
        const u = d.data() as {
          uid?: string;
          username?: string;
          displayName?: string;
          email?: string;
          photoURL?: string;
          organization?: string;
          linkedinUrl?: string;
        };
        const uid = d.id;
        if (!u.email) return;
        let company = u.organization?.trim() || "";
        let photoURL = u.photoURL || undefined;
        let linkedinUrl = u.linkedinUrl || undefined;
        if (!company || !photoURL) {
          const pDoc = await db.collection(COLLECTIONS.USER_PROFILES).doc(uid).get().catch(() => null);
          if (pDoc?.exists) {
            const p = pDoc.data() as { organization?: string; headline?: string; photoURL?: string; socialLinks?: { platform: string; url: string }[] };
            company = company || p.organization?.trim() || p.headline?.trim() || "";
            photoURL = photoURL || p.photoURL || undefined;
            if (!linkedinUrl) linkedinUrl = p.socialLinks?.find((s) => s.platform === "linkedin")?.url;
          }
        }
        results.set(uid, {
          uid,
          username: u.username || raw,
          name: u.displayName || u.username || u.email.split("@")[0],
          email: u.email,
          photoURL,
          company: company || undefined,
          linkedinUrl,
        });
      })
    );

    return { users: Array.from(results.values()) };
  }
);
