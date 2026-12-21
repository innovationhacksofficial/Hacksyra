import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import QRCode from "qrcode";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { toDate, type DateLike } from "@/lib/domain/dates";
import { publicEnv } from "@/lib/env";
import { isSafeRemoteImageHost } from "@/lib/security";
import type { Certificate, Hackathon, Organization } from "@/types";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const PUBLIC_DIR = path.resolve(process.cwd(), "public");

let cachedTemplateBytes: Uint8Array | null = null;

async function getTemplateBytes(): Promise<Uint8Array> {
  if (cachedTemplateBytes) return cachedTemplateBytes;
  const templatePath = path.join(process.cwd(), "public", "certificates", "participant-certs.jpeg");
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

function resolveBaseAppUrl(): string {
  const rawApp = publicEnv.appUrl.replace(/\/$/, "");
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(rawApp);
  return isLocalhost && process.env.EMAIL_USE_LOCALHOST !== "true"
    ? "https://hacksyra.innovationhacks.in"
    : rawApp;
}

async function resolveOrganizerLogoUrl(
  cert: Pick<Certificate, "organizerId">,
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

/**
 * Fetches organizer logo bytes once (PNG or JPEG) with SSRF/size/path-traversal guards
 * so batch certificate generation can reuse the bytes across all participants.
 */
export async function resolveOrganizerLogoBytes(
  cert: Pick<Certificate, "organizerId">,
  hackathon: Hackathon | null
): Promise<Uint8Array | null> {
  const rawUrl = await resolveOrganizerLogoUrl(cert, hackathon);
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
    return isPng || isJpg ? bytes : null;
  } catch {
    return null;
  }
}

async function embedLogoBytes(pdf: PDFDocument, bytes: Uint8Array | null): Promise<PDFImage | null> {
  if (!bytes || bytes.length < 12) return null;
  try {
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (isPng) return await pdf.embedPng(bytes);
    if (isJpg) return await pdf.embedJpg(bytes);
    return null;
  } catch {
    return null;
  }
}

export async function generateCertificatePdfBytes(params: {
  cert: Pick<
    Certificate,
    | "serialNumber"
    | "recipientName"
    | "hackathonId"
    | "hackathonName"
    | "organizerId"
    | "type"
    | "issuedBy"
    | "verificationUrl"
  > & { issuedAt?: DateLike };
  hackathon: Hackathon | null;
  preloadedLogoBytes?: Uint8Array | null;
}): Promise<Uint8Array> {
  const { cert, hackathon } = params;
  const logoBytes =
    params.preloadedLogoBytes !== undefined
      ? params.preloadedLogoBytes
      : await resolveOrganizerLogoBytes(cert, hackathon);

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([842, 595]); // A4 landscape matching participant-certs.jpeg aspect ratio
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

  const hackName = toWinAnsi(hackathon?.name || cert.hackathonName || "HACKSYRA Hackathon") || "HACKSYRA Hackathon";
  const organizerName = toWinAnsi(hackathon?.organizerName || cert.issuedBy || "Innovation Hacks") || "Innovation Hacks";

  // For non-participation credentials (winner, runner_up, finalist, etc.), adapt subtitle and body copy cleanly.
  if (cert.type !== "participation") {
    page.drawRectangle({
      x: 240,
      y: 336,
      width: 362,
      height: 28,
      color: rgb(1, 1, 1),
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

    // Cover pre-printed participation body lines with white before drawing custom honor copy.
    page.drawRectangle({
      x: 120,
      y: 183,
      width: 600,
      height: 54,
      color: rgb(1, 1, 1),
    });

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
  } else {
    // Keep pre-printed participation text (y = 187..231) intact and draw hackathon title cleanly below it.
    const hackSize = fitFontSize(hackName, timesBold, 13.5, 9.5, 270);
    const hackW = timesBold.widthOfTextAtSize(hackName, hackSize);
    page.drawText(hackName, {
      x: (width - hackW) / 2,
      y: 165,
      size: hackSize,
      font: timesBold,
      color: navy,
    });
  }

  // Participant Name centered above the template horizontal line (y ≈ 256)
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

  // Automatically fetched Organizer Logo in the pure-white top-right corner
  const orgLogo = await embedLogoBytes(pdf, logoBytes);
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

  // Bottom-Left: Winners Announcement Date right above the "Date" line (center x ≈ 163.2)
  const announcementDate =
    toDate(hackathon?.resultsPublishedAt ?? hackathon?.resultsAnnouncementDate ?? cert.issuedAt) ?? new Date();
  const formattedDate = announcementDate.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const dateW = timesBold.widthOfTextAtSize(formattedDate, 12.5);
  page.drawText(formattedDate, { x: 163.2 - dateW / 2, y: 121, size: 12.5, font: timesBold, color: navy });

  // Bottom-Center: Scannable QR Code Verification Card (clear of Date, HACKSYRA logo, and ribbon)
  const baseApp = resolveBaseAppUrl();
  const verifyUrl = cert.verificationUrl || `${baseApp}/verify/${cert.serialNumber}`;
  const qrBuf = await QRCode.toBuffer(verifyUrl, {
    type: "png",
    width: 240,
    margin: 1,
    color: { dark: "#0A1A3A", light: "#FFFFFF" },
  });
  const qrImg = await pdf.embedPng(qrBuf);

  const cardX = 286;
  const cardY = 78;
  const cardW = 264;
  const cardH = 72;
  page.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.78, 0.85, 0.96),
    borderWidth: 1,
  });
  page.drawImage(qrImg, { x: cardX + 8, y: cardY + 8, width: 56, height: 56 });

  const textX = cardX + 72;
  page.drawText("SCAN QR TO VERIFY", { x: textX, y: cardY + 55, size: 7.2, font: sansBold, color: blue });
  page.drawText(`ID: ${toWinAnsi(cert.serialNumber)}`, { x: textX, y: cardY + 44, size: 7.8, font: sansBold, color: navy });

  const displayUrl = toWinAnsi(verifyUrl.replace(/^https?:\/\//i, ""));
  const urlLines = wrapLines(displayUrl, sansRegular, 6.1, 184, 2);
  if (urlLines[0]) page.drawText(urlLines[0], { x: textX, y: cardY + 33, size: 6.1, font: sansRegular, color: muted });
  if (urlLines[1]) page.drawText(urlLines[1], { x: textX, y: cardY + 24, size: 6.1, font: sansRegular, color: muted });

  page.drawText("Verified Credential · HACKSYRA", { x: textX, y: cardY + 11, size: 6.8, font: sansBold, color: navy });

  // Subtle footer line kept well left of the bottom-right ribbon (x ≈ 473 at y = 42)
  page.drawText("Verified Certificate  |  Powered by HACKSYRA", {
    x: 44,
    y: 41,
    size: 6.4,
    font: sansRegular,
    color: muted,
  });

  return pdf.save();
}
