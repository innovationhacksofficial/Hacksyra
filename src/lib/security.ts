/**
 * Shared client/server security helpers: URL sanitization, CSV escaping, and safe path encoding.
 */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * Validates that a URL uses an allowed scheme (`https:`, `http:`, optional `mailto:`,
 * or safe same-origin relative path starting with single `/`).
 * Rejects `javascript:`, `data:`, `vbscript:`, protocol-relative `//`, `/\`, and control chars.
 */
export function safeUrl(
  raw: string | undefined | null,
  opts: { allowMailto?: boolean; allowRelative?: boolean } = {}
): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS.test(trimmed)) return undefined;

  if (opts.allowRelative && trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return undefined;
    try {
      const parsed = new URL(trimmed, "https://hacksyra.invalid");
      if (parsed.origin !== "https://hacksyra.invalid") return undefined;
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return undefined;
    }
  }

  try {
    const parsed = new URL(trimmed);
    const allowed = new Set(["https:", "http:"]);
    if (opts.allowMailto) allowed.add("mailto:");
    if (!allowed.has(parsed.protocol)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/** Strictly allows only `https://` or `http://` absolute URLs. */
export function safeHttpUrl(raw: string | undefined | null): string | undefined {
  return safeUrl(raw, { allowMailto: false, allowRelative: false });
}

/** Safe `href` for internal notification/CTA links (allows relative `/...` and `http(s):`). */
export function safeLinkHref(raw: string | undefined | null, fallback = "#"): string {
  return safeUrl(raw, { allowMailto: false, allowRelative: true }) ?? fallback;
}

/** Safe `href` for external user-supplied links (strictly `http(s):`, optional `mailto:`). */
export function safeExternalHref(
  raw: string | undefined | null,
  opts?: { allowMailto?: boolean }
): string | undefined {
  return safeUrl(raw, { allowMailto: opts?.allowMailto ?? false, allowRelative: false });
}

/**
 * RFC-4180 CSV cell encoder with spreadsheet formula-injection neutralization.
 * Prefixes values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote.
 */
export function csvCell(value: unknown): string {
  let str = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/** Safe download helper that always revokes the Blob URL. */
export function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Checks whether a hostname/URL points to a disallowed internal/private target (for SSRF defence). */
export function isSafeRemoteImageHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return (
      host === "res.cloudinary.com" ||
      host === "firebasestorage.googleapis.com" ||
      host === "lh3.googleusercontent.com" ||
      host === "avatars.githubusercontent.com" ||
      host === "images.unsplash.com"
    );
  } catch {
    return false;
  }
}
