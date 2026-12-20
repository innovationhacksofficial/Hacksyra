import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { enforceRateLimit, errorResponse, Errors, resolveUser } from "@/lib/server/api";
import type { Project, SubmissionWithMeta } from "@/types";

export async function GET(req: NextRequest, context: { params: Promise<{ username: string }> }) {
  try {
    const rl = await enforceRateLimit(req, "profile-projects", 60, 60);
    if (!rl.ok) return rl.response;
    const { username } = await context.params;
    const clean = (username || "").trim().toLowerCase();
    if (!clean) throw Errors.badRequest("Username is required.");

    const db = adminDb();
    let uid: string | null = null;
    const profSnap = await db
      .collection(COLLECTIONS.USER_PROFILES)
      .where("username", "==", clean)
      .limit(1)
      .get();
    if (!profSnap.empty) {
      uid = profSnap.docs[0].id;
    } else {
      const userSnap = await db
        .collection(COLLECTIONS.USERS)
        .where("username", "==", clean)
        .limit(1)
        .get();
      if (!userSnap.empty) uid = userSnap.docs[0].id;
    }
    if (!uid) throw Errors.notFound("Profile not found.");

    const isPublicProfile = profSnap.empty
      ? true
      : (profSnap.docs[0].data() as { isPublic?: boolean })?.isPublic !== false;

    const viewer = await resolveUser(req).catch(() => null);
    const isSelf = viewer?.uid === uid;
    const isAdmin = Boolean(viewer && isAdminRole(viewer.role));

    if (!isPublicProfile && !isSelf && !isAdmin) {
      return NextResponse.json(
        { projects: [], certificates: [] },
        { headers: { ...rl.headers, "Cache-Control": "private, no-store" } }
      );
    }

    // Resolve public certificates (safe display fields only, zero PII) since collection list is restricted in rules.
    const certSnap = await db
      .collection(COLLECTIONS.CERTIFICATES)
      .where("userId", "==", uid)
      .limit(50)
      .get();
    const certificates = certSnap.docs
      .map((d) => {
        const c = d.data() as {
          id?: string;
          serialNumber?: string;
          hackathonName?: string;
          type?: string;
          issuedAt?: { toDate?: () => Date };
          isRevoked?: boolean;
        };
        if (c.isRevoked) return null;
        return {
          id: c.id || d.id,
          serialNumber: c.serialNumber || d.id,
          hackathonName: c.hackathonName || "Hackathon",
          type: c.type || "participation",
          issuedAtIso: c.issuedAt?.toDate ? c.issuedAt.toDate().toISOString() : undefined,
        };
      })
      .filter(Boolean);

    // Submitted projects are private to the submitter (and platform admins); organizers view entries via Submissions.
    if (!isSelf && !isAdmin) {
      return NextResponse.json(
        { projects: [], certificates },
        { headers: { ...rl.headers, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } }
      );
    }

    const [projSnap, subSnap] = await Promise.all([
      db.collection(COLLECTIONS.PROJECTS).where("memberIds", "array-contains", uid).limit(100).get(),
      db.collection(COLLECTIONS.SUBMISSIONS).where("memberIds", "array-contains", uid).limit(100).get(),
    ]);

    const subsByProject = new Map<string, SubmissionWithMeta[]>();
    subSnap.docs.forEach((d) => {
      const s = d.data() as SubmissionWithMeta;
      if (s.status === "withdrawn" || s.status === "draft") return;
      const list = subsByProject.get(s.projectId) ?? [];
      list.push(s);
      subsByProject.set(s.projectId, list);
    });

    const projects = projSnap.docs
      .map((d) => d.data() as Project)
      .filter((p) => !p.deletedAt)
      .map((p) => {
        const subs = subsByProject.get(p.id) ?? [];
        const updatedMs = (p.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return {
          id: p.id,
          title: p.title,
          tagline: p.tagline ?? "",
          technologies: p.technologies ?? [],
          demoVideoUrl: p.demoVideoUrl ?? "",
          repositoryUrl: p.repositoryUrl ?? "",
          liveUrl: p.liveUrl ?? "",
          status: p.status,
          isSubmitted: subs.length > 0,
          hackathons: subs.map((s) => ({
            hackathonId: s.hackathonId,
            hackathonName: s.hackathonName || "Hackathon",
            hackathonSlug: s.hackathonSlug,
            status: s.status,
          })),
          updatedMs,
        };
      })
      .sort((a, b) => b.updatedMs - a.updatedMs);

    return NextResponse.json(
      { projects, certificates },
      { headers: { ...rl.headers, "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    return errorResponse(err);
  }
}
