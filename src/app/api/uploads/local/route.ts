import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { enforceRateLimit, errorResponse, Errors, resolveUser } from "@/lib/server/api";

const UPLOAD_ROOT = path.resolve(process.cwd(), "public", "uploads");
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]);

function isDisabledInProd(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}

function detectImageFormat(bytes: Buffer): { ext: string; mime: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: ".png", mime: "image/png" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: ".jpg", mime: "image/jpeg" };
  }
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return { ext: ".gif", mime: "image/gif" };
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: ".webp", mime: "image/webp" };
  }
  return null;
}

function sanitizeRelativePath(raw: string): string {
  const cleaned = raw
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.trim().replace(/[^a-zA-Z0-9._-]/g, "_"))
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .join("/");
  if (!cleaned) throw Errors.badRequest("Invalid upload path.");
  return cleaned;
}

function resolveContainedPath(relPath: string): string {
  const target = path.resolve(UPLOAD_ROOT, relPath);
  if (target !== UPLOAD_ROOT && !target.startsWith(UPLOAD_ROOT + path.sep)) {
    throw Errors.badRequest("Invalid upload path.");
  }
  return target;
}

function checkSameOrigin(req: NextRequest) {
  if (req.headers.get("authorization")?.startsWith("Bearer ")) return;
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    throw Errors.forbidden("Cross-origin request blocked.");
  }
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw Errors.forbidden("Cross-origin request blocked.");
  } catch {
    throw Errors.forbidden("Cross-origin request blocked.");
  }
}

export async function POST(req: NextRequest) {
  try {
    if (isDisabledInProd()) {
      throw Errors.notConfigured("Local file upload is disabled in production; configure Cloudinary.");
    }
    checkSameOrigin(req);

    const user = await resolveUser(req);
    if (!user) throw Errors.unauthorized();

    const rl = await enforceRateLimit(req, "upload-local-post", 20, 60, user.uid);
    if (!rl.ok) return rl.response;

    const cl = Number(req.headers.get("content-length") || "0");
    if (cl > MAX_BYTES + 1024 * 1024) {
      throw Errors.badRequest("File exceeds maximum allowed size of 8 MB.");
    }

    const form = await req.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      throw Errors.badRequest("Missing file.");
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw Errors.badRequest("File must be between 1 byte and 8 MB.");
    }
    if (!ALLOWED_MIME.has(file.type)) {
      throw Errors.badRequest("Unsupported file type. Use JPG, PNG, GIF, or WebP.");
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = detectImageFormat(bytes);
    if (!detected) {
      throw Errors.badRequest("File contents do not match a supported image format.");
    }

    // Generate server-controlled filename & extension so attackers cannot write .html/.svg or overwrite files.
    const safeRel = `users/${user.uid}/${Date.now()}_${crypto.randomBytes(6).toString("hex")}${detected.ext}`;
    const fullPath = resolveContainedPath(safeRel);
    try {
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, bytes, { flag: "wx" });
    } catch {
      throw Errors.notConfigured("Local file upload is unavailable; configure Cloudinary.");
    }

    return NextResponse.json(
      {
        url: `/api/uploads/local?path=${encodeURIComponent(safeRel)}`,
        path: safeRel,
      },
      { headers: { ...rl.headers, "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    if (isDisabledInProd()) {
      return NextResponse.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
    }
    const rl = await enforceRateLimit(req, "upload-local-get", 120, 60);
    if (!rl.ok) return rl.response;

    const rawPath = req.nextUrl.searchParams.get("path") || "";
    const safeRel = sanitizeRelativePath(rawPath);
    const fullPath = resolveContainedPath(safeRel);
    const data = await fs.readFile(fullPath);

    const detected = detectImageFormat(data);
    if (!detected) {
      return NextResponse.json({ error: { code: "forbidden", message: "Unsupported asset." } }, { status: 403 });
    }

    return new NextResponse(data, {
      status: 200,
      headers: {
        ...rl.headers,
        "Content-Type": detected.mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: { code: "not_found", message: "File not found." } }, { status: 404 });
  }
}
