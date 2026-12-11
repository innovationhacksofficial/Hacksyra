import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { enforceRateLimit, errorResponse, Errors, resolveUser } from "@/lib/server/api";

const UPLOAD_ROOT = path.resolve(process.cwd(), "public", "uploads");
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Map<string, string>([
  ["image/jpeg", "image/jpeg"],
  ["image/jpg", "image/jpeg"],
  ["image/png", "image/png"],
  ["image/gif", "image/gif"],
  ["image/webp", "image/webp"],
]);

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

export async function POST(req: NextRequest) {
  try {
    const user = await resolveUser(req);
    if (!user) throw Errors.unauthorized();

    const rl = await enforceRateLimit(req, "upload-local-post", 20, 60, user.uid);
    if (!rl.ok) return rl.response;

    const form = await req.formData();
    const file = form.get("file");
    const rawPath = String(form.get("path") || "");

    if (!(file instanceof File)) {
      throw Errors.badRequest("Missing file.");
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw Errors.badRequest("File must be between 1 byte and 8 MB.");
    }
    if (!ALLOWED_MIME.has(file.type)) {
      throw Errors.badRequest("Unsupported file type. Use JPG, PNG, GIF, or WebP.");
    }

    const candidate = sanitizeRelativePath(rawPath || `users/${user.uid}/${Date.now()}_${file.name}`);
    const safeRel = candidate.startsWith(`users/${user.uid}/`) ? candidate : `users/${user.uid}/${candidate}`;
    const fullPath = resolveContainedPath(safeRel);
    try {
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      const bytes = Buffer.from(await file.arrayBuffer());
      await fs.writeFile(fullPath, bytes);
    } catch {
      throw Errors.notConfigured("Local file upload is unavailable on read-only cloud storage; configure Cloudinary.");
    }

    return NextResponse.json(
      {
        url: `/api/uploads/local?path=${encodeURIComponent(safeRel)}`,
        path: safeRel,
      },
      { headers: rl.headers }
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const rl = await enforceRateLimit(req, "upload-local-get", 120, 60);
    if (!rl.ok) return rl.response;

    const rawPath = req.nextUrl.searchParams.get("path") || "";
    const safeRel = sanitizeRelativePath(rawPath);
    const fullPath = resolveContainedPath(safeRel);
    const data = await fs.readFile(fullPath);

    const ext = path.extname(fullPath).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".gif"
          ? "image/gif"
          : ext === ".webp"
            ? "image/webp"
            : "image/jpeg";

    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: { code: "not_found", message: "File not found." } }, { status: 404 });
  }
}
