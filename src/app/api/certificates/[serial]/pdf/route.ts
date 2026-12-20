import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import QRCode from "qrcode";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toDate } from "@/lib/domain/dates";
import { publicEnv } from "@/lib/env";
import { enforceRateLimit, errorResponse, Errors } from "@/lib/server/api";
import type { Certificate, Hackathon, Organization } from "@/types";

export const runtime = "nodejs";

let cachedTemplateBytes: Uint8Array | null = null;

async function getTemplateBytes(): Promise<Uint8Array> {
  if (cachedTemplateBytes) return cachedTemplateBytes;
  const templatePath = path.join(process.cwd(), "public", "certificates", "participation-template.jpg");
  const bytes = await readFile(templatePath);
  cachedTemplateBytes = new Uint8Array(bytes);
  return cachedTemplateBytes;
}

/** pdf-lib standard fonts only support WinAnsi (Latin-1); strip/normalize unsupported glyphs safely. */
function toWinAnsi(input: string): string {
  return (input || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number, maxLines = 2): string[] {
  const words = toWinAnsi(text).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(" ");
        let trimmed = rest;
        while (trimmed.length > 3 && font.widthOfTextAtSize(`${trimmed}...`, size) > maxWidth) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lines.push(trimmed === rest ? rest : `${trimmed}...`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function fitFontSize(text: string, font: PDFFont, startSize: number, minSize: number, maxWidth: number): number {
  let size = startSize;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) {
    size -= 1;
  }
  return size;
}

async function resolveOrganizerLogoUrl(
  cert: Certificate,
  hackathon: Hackathon | null
): Promise<string | null> {
  const directOrg = (hackathon?.organizerPhotoURL || "").trim();
  if (directOrg) return directOrg;

  const db = adminDb();
  if (hackathon?.organizationId) {
    const orgSnap = await db.collection(COLLECTIONS.ORGANIZATIONS).doc(hackathon.organizationId).get().catch(() => null);
    const orgLogo = ((orgSnap?.data() as Organization | undefined)?.logo || "").trim();
    if (orgLogo) return orgLogo;
  }

  const orgUid = hackathon?.organizerId || cert.organizerId;
  if (orgUid) {
    const uSnap = await db.collection(COLLECTIONS.USERS).doc(orgUid).get().catch(() => null);
    const uPhoto = ((uSnap?.data() as { photoURL?: string } | undefined)?.photoURL || "").trim();
    if (uPhoto) return uPhoto;
  }

  const fallbackHackLogo = (hackathon?.logoImage || "").trim();
  return fallbackHackLogo || null;
}

import { isSafeRemoteImageHost } from "@/lib/security";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const PUBLIC_DIR = path.resolve(process.cwd(), "public");

async function embedOrganizerLogo(pdf: PDFDocument, rawUrl: string | null): Promise<PDFImage | null> {
  if (!rawUrl) return null;
  try {
    let bytes: Uint8Array;
    if (rawUrl.startsWith("/") && !rawUrl.startsWith("//")) {
      const localPath = path.resolve(PUBLIC_DIR, rawUrl.replace(/^\/+/, ""));
      if (!localPath.startsWith(PUBLIC_DIR + path.sep)) return null;
      const buf = await readFile(localPath);
      if (buf.length > MAX_LOGO_BYTES) return null;
      bytes = new Uint8Array(buf);
    } else if (/^https:\/\//i.test(rawUrl) && isSafeRemoteImageHost(rawUrl)) {
      let fetchUrl = rawUrl;
      if (fetchUrl.includes("res.cloudinary.com/") && fetchUrl.includes("/image/upload/")) {
        fetchUrl = fetchUrl.replace("/image/upload/", "/image/upload/f_png,w_240,c_limit/");
      }
      const res = await fetch(fetchUrl, { signal: AbortSignal.timeout(4000), redirect: "error" });
      if (!res.ok) return null;
      const contentLen = Number(res.headers.get("content-length") || "0");
      if (contentLen > MAX_LOGO_BYTES) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_LOGO_BYTES) return null;
      bytes = new Uint8Array(buf);
    } else {
      return null;
    }

    if (bytes.length < 12) return null;
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (isPng) return await pdf.embedPng(bytes);
    if (isJpg) return await pdf.embedJpg(bytes);
    return null;
  } catch {
    return null;
  }
}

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
    const logoUrl = await resolveOrganizerLogoUrl(cert, hackathon);

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([842, 595]); // A4 landscape matching certificate.jpeg aspect ratio
    const { width, height } = page.getSize();

    const [templateBytes, timesBold, timesRoman, sansBold, sansRegular] = await Promise.all([
      getTemplateBytes(),
      pdf.embedFont(StandardFonts.TimesRomanBold),
      pdf.embedFont(StandardFonts.TimesRoman),
      pdf.embedFont(StandardFonts.HelveticaBold),
      pdf.embedFont(StandardFonts.Helvetica),
    ]);

    const templateImg = await pdf.embedJpg(templateBytes);
    page.drawImage(templateImg, { x: 0, y: 0, width, height });

    const navy = rgb(0.039, 0.102, 0.227);
    const blue = rgb(0.082, 0.396, 0.847);
    const gold = rgb(0.65, 0.48, 0.12);
    const slate = rgb(0.118, 0.161, 0.231);
    const muted = rgb(0.35, 0.41, 0.51);

    // For non-participation credentials (winner, runner_up, finalist), adapt the subtitle smoothly.
    if (cert.type !== "participation") {
      page.drawRectangle({
        x: 240,
        y: 336,
        width: 362,
        height: 28,
        color: rgb(0.996, 0.996, 0.996),
      });
      const subMap: Record<string, string> = {
        winner: "O F   A C H I E V E M E N T",
        runner_up: "O F   E X C E L L E N C E",
        finalist: "O F   M E R I T",
        judge: "O F   A P P R E C I A T I O N",
        mentor: "O F   A P P R E C I A T I O N",
        organizer: "O F   L E A D E R S H I P",
      };
      const subtitle = subMap[cert.type] ?? "O F   A C H I E V E M E N T";
      const subWidth = timesBold.widthOfTextAtSize(subtitle, 13);
      const subX = (width - subWidth) / 2;
      page.drawText(subtitle, { x: subX, y: 344, size: 13, font: timesBold, color: gold });
      page.drawLine({ start: { x: 185, y: 348 }, end: { x: subX - 14, y: 348 }, thickness: 0.9, color: gold });
      page.drawLine({ start: { x: subX + subWidth + 14, y: 348 }, end: { x: 657, y: 348 }, thickness: 0.9, color: gold });
    }

    // Recipient Name centered above the template horizontal line (y ≈ 256)
    const recipientName = toWinAnsi(cert.recipientName || "Participant") || "Participant";
    const nameSize = fitFontSize(recipientName, timesBold, 34, 18, 540);
    const nameWidth = timesBold.widthOfTextAtSize(recipientName, nameSize);
    page.drawText(recipientName, {
      x: (width - nameWidth) / 2,
      y: 266,
      size: nameSize,
      font: timesBold,
      color: navy,
    });

    // Dynamic Hackathon & Organizer Recognition Copy (placed inside cleared middle band)
    const hackName = toWinAnsi(hackathon?.name || cert.hackathonName || "HACKSYRA Hackathon") || "HACKSYRA Hackathon";
    const organizerName = toWinAnsi(hackathon?.organizerName || cert.issuedBy || "Innovation Hacks") || "Innovation Hacks";

    const leadVerb =
      cert.type === "winner"
        ? "For achieving Winner honors in"
        : cert.type === "runner_up"
          ? "For achieving Runner-Up honors in"
          : cert.type === "finalist"
            ? "In recognition of selection as a Finalist in"
            : cert.type === "judge"
              ? "In appreciation of serving on the Judging Panel for"
              : cert.type === "mentor"
                ? "In appreciation of mentoring participants at"
                : "In recognition of active participation in";

    const line1Full = `${leadVerb} ${hackName}`;
    const wrappedLine1 = wrapLines(line1Full, timesRoman, 14, 610, 2);
    if (wrappedLine1.length === 1) {
      const w1 = timesRoman.widthOfTextAtSize(wrappedLine1[0], 14);
      page.drawText(wrappedLine1[0], { x: (width - w1) / 2, y: 222, size: 14, font: timesRoman, color: slate });
      const orgLine = `organized by ${organizerName}.`;
      const orgSize = fitFontSize(orgLine, timesBold, 14, 11, 610);
      const wOrg = timesBold.widthOfTextAtSize(orgLine, orgSize);
      page.drawText(orgLine, { x: (width - wOrg) / 2, y: 201, size: orgSize, font: timesBold, color: navy });
    } else {
      const w1 = timesRoman.widthOfTextAtSize(wrappedLine1[0], 13.5);
      const w2 = timesRoman.widthOfTextAtSize(wrappedLine1[1], 13.5);
      page.drawText(wrappedLine1[0], { x: (width - w1) / 2, y: 229, size: 13.5, font: timesRoman, color: slate });
      page.drawText(wrappedLine1[1], { x: (width - w2) / 2, y: 211, size: 13.5, font: timesRoman, color: slate });
      const orgLine = `organized by ${organizerName}.`;
      const orgSize = fitFontSize(orgLine, timesBold, 13.5, 11, 610);
      const wOrg = timesBold.widthOfTextAtSize(orgLine, orgSize);
      page.drawText(orgLine, { x: (width - wOrg) / 2, y: 192, size: orgSize, font: timesBold, color: navy });
    }

    // Automatically fetched Organizer Logo in the open top-right area inside the gold frame
    const orgLogo = await embedOrganizerLogo(pdf, logoUrl);
    if (orgLogo) {
      const boxX = 674;
      const boxY = 456;
      const boxW = 114;
      const boxH = 82;
      page.drawRectangle({
        x: boxX,
        y: boxY,
        width: boxW,
        height: boxH,
        color: rgb(1, 1, 1),
        borderColor: rgb(0.84, 0.89, 0.96),
        borderWidth: 1,
      });
      const dims = orgLogo.scaleToFit(94, 48);
      page.drawImage(orgLogo, {
        x: boxX + (boxW - dims.width) / 2,
        y: boxY + 24 + (48 - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      });
      const cap = toWinAnsi(organizerName).slice(0, 22);
      const capSize = fitFontSize(cap, sansBold, 7, 5.5, 104);
      const capW = sansBold.widthOfTextAtSize(cap, capSize);
      page.drawText(cap, {
        x: boxX + (boxW - capW) / 2,
        y: boxY + 9,
        size: capSize,
        font: sansBold,
        color: muted,
      });
    } else {
      const badgeW = 122;
      const badgeX = 666;
      const badgeY = 492;
      page.drawRectangle({
        x: badgeX,
        y: badgeY,
        width: badgeW,
        height: 44,
        color: rgb(0.97, 0.985, 1),
        borderColor: rgb(0.82, 0.88, 0.97),
        borderWidth: 1,
      });
      const orgLabel = "ORGANIZED BY";
      const lblW = sansBold.widthOfTextAtSize(orgLabel, 6.5);
      page.drawText(orgLabel, { x: badgeX + (badgeW - lblW) / 2, y: badgeY + 28, size: 6.5, font: sansBold, color: blue });
      const shortOrg = toWinAnsi(organizerName).slice(0, 24);
      const orgSize = fitFontSize(shortOrg, sansBold, 8.5, 6.5, 112);
      const orgW = sansBold.widthOfTextAtSize(shortOrg, orgSize);
      page.drawText(shortOrg, { x: badgeX + (badgeW - orgW) / 2, y: badgeY + 13, size: orgSize, font: sansBold, color: navy });
    }

    // Bottom-Left: Winners Announcement Date right above the "Date" line (y_line ≈ 114, center x ≈ 168)
    const announcementDate = toDate(hackathon?.resultsPublishedAt ?? cert.issuedAt) ?? new Date();
    const formattedDate = announcementDate.toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const dateW = timesBold.widthOfTextAtSize(formattedDate, 12.5);
    page.drawText(formattedDate, { x: 168 - dateW / 2, y: 121, size: 12.5, font: timesBold, color: navy });

    // Bottom-Center: Permanent Verification URL + Scannable QR Code (cleanly between Date and Powered by HACKSYRA)
    const baseApp = publicEnv.appUrl.replace(/\/$/, "");
    const verifyUrl = cert.verificationUrl || `${baseApp}/verify/${cert.serialNumber}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, {
      type: "png",
      width: 240,
      margin: 1,
      color: { dark: "#0A1A3A", light: "#FFFFFF" },
    });
    const qrImg = await pdf.embedPng(qrBuf);

    const cardX = 282;
    const cardY = 72;
    const cardW = 282;
    const cardH = 82;
    page.drawRectangle({
      x: cardX,
      y: cardY,
      width: cardW,
      height: cardH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.78, 0.85, 0.96),
      borderWidth: 1,
    });
    page.drawImage(qrImg, { x: cardX + 9, y: cardY + 9, width: 64, height: 64 });

    const textX = cardX + 82;
    page.drawText("SCAN QR TO VERIFY", { x: textX, y: cardY + 63, size: 7.5, font: sansBold, color: blue });
    page.drawText(`ID: ${toWinAnsi(cert.serialNumber)}`, { x: textX, y: cardY + 51, size: 8, font: sansBold, color: navy });

    const displayUrl = toWinAnsi(verifyUrl.replace(/^https?:\/\//i, ""));
    const urlLines = wrapLines(displayUrl, sansRegular, 6.4, 190, 2);
    if (urlLines[0]) page.drawText(urlLines[0], { x: textX, y: cardY + 39, size: 6.4, font: sansRegular, color: muted });
    if (urlLines[1]) page.drawText(urlLines[1], { x: textX, y: cardY + 30, size: 6.4, font: sansRegular, color: muted });

    page.drawText("Permanent Verified Certificate", { x: textX, y: cardY + 18, size: 7.2, font: sansBold, color: navy });
    page.drawText("Innovation Hacks Global Ecosystem Pvt. Ltd.", { x: textX, y: cardY + 8, size: 6.2, font: sansBold, color: blue });

    // Subtle Permanent Seal Footer line in clean bottom-left zone above gold frame (stays clear of ribbon)
    const footerSeal =
      "Permanent Verified Certificate by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED  |  Powered by HACKSYRA";
    page.drawText(footerSeal, {
      x: 44,
      y: 41,
      size: 6.4,
      font: sansRegular,
      color: muted,
    });

    const bytes = await pdf.save();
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
