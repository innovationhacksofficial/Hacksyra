import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { enforceRateLimit, errorResponse, Errors } from "@/lib/server/api";
import { generateCertificatePdfBytes } from "@/lib/server/certificate-pdf";
import type { Certificate, Hackathon } from "@/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest, context: { params: Promise<{ serial: string }> }) {
  try {
    const rl = await enforceRateLimit(req, "cert-pdf", 30, 60);
    if (!rl.ok) return rl.response;

    const { serial } = await context.params;
    const cleanSerial = (serial || "").trim();
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(cleanSerial)) {
      throw Errors.badRequest("Invalid certificate serial.");
    }

    const db = adminDb();
    const snap = await db.collection(COLLECTIONS.CERTIFICATES).doc(cleanSerial).get();
    if (!snap.exists) {
      throw Errors.notFound("Certificate not found.");
    }
    const cert = snap.data() as Certificate;
    if (cert.isRevoked) {
      return NextResponse.json(
        { error: { code: "revoked", message: "This certificate has been revoked." } },
        { status: 410, headers: { ...rl.headers, "Cache-Control": "no-store" } }
      );
    }

    // Dynamically fetch the hackathon + organizer logo so certificates stay synced without storing blobs in DB.
    const hackSnap = cert.hackathonId
      ? await db.collection(COLLECTIONS.HACKATHONS).doc(cert.hackathonId).get().catch(() => null)
      : null;
    const hackathon = hackSnap?.exists ? (hackSnap.data() as Hackathon) : null;

    const bytes = await generateCertificatePdfBytes({ cert, hackathon });
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        ...rl.headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="HACKSYRA-${cert.serialNumber}.pdf"`,
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
