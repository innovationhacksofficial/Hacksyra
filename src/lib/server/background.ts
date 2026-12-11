import "server-only";
import { after } from "next/server";

/**
 * Schedules non-critical side effects (emails, analytics notifications, cache warmups)
 * after the HTTP response flushes to the client using Next.js `after()`, keeping
 * checkout & registration latency < 250ms while ensuring work still completes on Vercel serverless.
 */
export function runInBackground(label: string, task: () => Promise<unknown>): void {
  const run = async () => {
    try {
      await task();
    } catch (err) {
      console.warn(`[background] ${label} failed:`, err);
    }
  };

  try {
    after(run);
  } catch {
    // Fallback outside Next.js request scope (e.g. unit tests / scripts)
    void run();
  }
}
