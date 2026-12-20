import "server-only";
import { getSiteUrl } from "@/lib/seo";

/**
 * Notifies IndexNow-compatible search engines (Bing, Yandex, Naver, Seznam)
 * whenever public hackathon URLs are published or updated. Safe no-op when
 * `INDEXNOW_KEY` is not configured.
 */
export async function pingIndexNow(paths: string[]): Promise<{ sent: boolean; status?: number; count: number }> {
  const key = process.env.INDEXNOW_KEY?.trim();
  if (!key || paths.length === 0) return { sent: false, count: 0 };

  const base = getSiteUrl();
  const host = new URL(base).host;
  const urlList = Array.from(
    new Set(
      paths
        .filter(Boolean)
        .map((p) => (p.startsWith("http") ? p : `${base}${p.startsWith("/") ? p : `/${p}`}`))
        .filter((candidate) => {
          try {
            return new URL(candidate).host === host;
          } catch {
            return false;
          }
        })
    )
  ).slice(0, 1000);

  if (urlList.length === 0) return { sent: false, count: 0 };

  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${base}/${key}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(5000),
    });
    return { sent: res.ok, status: res.status, count: urlList.length };
  } catch {
    return { sent: false, count: urlList.length };
  }
}
