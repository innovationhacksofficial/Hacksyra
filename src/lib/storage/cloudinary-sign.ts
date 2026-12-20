import crypto from "node:crypto";

const SAFE_SEGMENT = /[^a-zA-Z0-9_-]+/g;

export const CLOUDINARY_DEFAULT_FOLDER = "HACKSYRA";

function cleanSegment(seg: string): string {
  return seg.replace(SAFE_SEGMENT, "_").replace(/^_+|_+$/g, "").slice(0, 60);
}

/**
 * Generates a collision-free Cloudinary `publicId` strictly scoped to the verified caller `uid`
 * (or a server-verified owner prefix such as `hackathons/<hid>`).
 */
export function parseCloudinaryPath(
  rawPath: string,
  uid: string,
  assetFolder = CLOUDINARY_DEFAULT_FOLDER,
  opts?: { verifiedPrefix?: string }
): { assetFolder: string; publicId: string } {
  const rawParts = rawPath
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s && s !== "." && s !== "..");

  const filePart = rawParts.pop() || `upload_${Date.now()}`;
  const withoutExt = filePart.replace(/\.[a-zA-Z0-9]{1,8}$/, "");
  const cleanFile = cleanSegment(withoutExt) || `upload_${Date.now()}`;
  const safeUid = cleanSegment(uid) || "user";

  const prefix = opts?.verifiedPrefix
    ? opts.verifiedPrefix.split("/").map(cleanSegment).filter(Boolean).join("_")
    : `users_${safeUid}`;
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
