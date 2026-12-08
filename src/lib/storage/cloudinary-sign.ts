import crypto from "node:crypto";

const SAFE_SEGMENT = /[^a-zA-Z0-9_-]+/g;

export const CLOUDINARY_DEFAULT_FOLDER = "GIFT NOTE";

function cleanSegment(seg: string): string {
  return seg.replace(SAFE_SEGMENT, "_").replace(/^_+|_+$/g, "").slice(0, 60);
}

/**
 * Normalizes a storage path like `users/u1/avatar-123.png` so every upload is
 * stored directly inside the Cloudinary `GIFT NOTE` asset folder with a clean,
 * collision-free `publicId`.
 */
export function parseCloudinaryPath(
  rawPath: string,
  uid: string,
  assetFolder = CLOUDINARY_DEFAULT_FOLDER
): { assetFolder: string; publicId: string } {
  const rawParts = rawPath
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s && s !== "." && s !== "..");

  const filePart = rawParts.pop() || `upload_${Date.now()}`;
  const withoutExt = filePart.replace(/\.[a-zA-Z0-9]{1,8}$/, "");
  const cleanFile = cleanSegment(withoutExt) || `upload_${Date.now()}`;
  const cleanFolders = rawParts.map(cleanSegment).filter(Boolean);
  const safeUid = cleanSegment(uid) || "user";

  const prefix = cleanFolders.length > 0 ? cleanFolders.join("_") : `users_${safeUid}`;
  const publicId = `${prefix}_${cleanFile}`.slice(0, 160);

  return {
    assetFolder: assetFolder.trim() || CLOUDINARY_DEFAULT_FOLDER,
    publicId,
  };
}

/**
 * Generates a Cloudinary Upload API SHA-1 signature for sorted non-empty parameters.
 */
export function signCloudinaryParams(
  params: Record<string, string | number | undefined | null>,
  apiSecret: string
): string {
  const toSign = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && String(v).length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  return crypto.createHash("sha1").update(`${toSign}${apiSecret}`).digest("hex");
}
