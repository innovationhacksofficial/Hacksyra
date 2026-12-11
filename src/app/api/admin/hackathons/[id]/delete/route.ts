import { z } from "zod";
import { route, Errors } from "@/lib/server/api";
import { deleteHackathon } from "@/lib/server/hackathon-review";

const Body = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: ["super_admin"], body: Body, rateLimit: { limit: 20, windowSec: 60, name: "admin-delete-hackathon" } },
  async ({ user, body, params }) => {
    if (user!.role !== "super_admin") {
      throw Errors.forbidden("Only super_admin can permanently delete a hackathon.");
    }
    return deleteHackathon(params.id, { uid: user!.uid, email: user!.email, role: user!.role }, body.reason);
  }
);

export const DELETE = route<undefined, { id: string }>(
  { auth: ["super_admin"], rateLimit: { limit: 20, windowSec: 60, name: "admin-delete-hackathon" } },
  async ({ user, params }) => {
    if (user!.role !== "super_admin") {
      throw Errors.forbidden("Only super_admin can permanently delete a hackathon.");
    }
    return deleteHackathon(params.id, { uid: user!.uid, email: user!.email, role: user!.role });
  }
);
