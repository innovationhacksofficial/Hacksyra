import { z } from "zod";
import { route } from "@/lib/server/api";
import { pingIndexNow } from "@/lib/server/indexnow";

const Body = z.object({
  paths: z.array(z.string().min(1)).min(1).max(200),
});

export const POST = route<z.infer<typeof Body>>(
  { auth: ["admin", "super_admin"], body: Body, rateLimit: { limit: 10, windowSec: 60, name: "indexnow-ping" } },
  async ({ body }) => {
    const result = await pingIndexNow(body.paths);
    return {
      configured: Boolean(process.env.INDEXNOW_KEY?.trim()),
      ...result,
    };
  }
);
