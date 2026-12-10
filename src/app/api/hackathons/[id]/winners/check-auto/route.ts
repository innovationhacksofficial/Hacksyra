import { route } from "@/lib/server/api";
import { autoAnnounceWinnersIfReady } from "@/lib/server/auto-announce-winners";

export const POST = route<undefined, { id: string }>(
  { auth: "none", rateLimit: { limit: 20, windowSec: 60, name: "check-auto-winners" } },
  async ({ params }) => {
    const res = await autoAnnounceWinnersIfReady(params.id);
    return res;
  }
);
