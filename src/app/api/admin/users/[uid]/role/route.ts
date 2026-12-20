import { z } from "zod";
import { adminAuth } from "@/lib/firebase/admin";
import { canGrantRole } from "@/lib/domain/admin-logic";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";
import { cacheDel } from "@/lib/server/redis";
import { setUserRole } from "@/lib/server/users";
import { audit } from "@/lib/server/audit";
import { route, Errors } from "@/lib/server/api";
import type { UserRole } from "@/types";

const Body = z.object({
  role: z.enum(["participant", "organizer", "judge", "mentor", "sponsor_rep", "moderator", "admin", "super_admin"]),
});

export const POST = route<z.infer<typeof Body>, { uid: string }>(
  { auth: ["admin", "super_admin"], body: Body, rateLimit: { limit: 20, windowSec: 60, name: "admin-role" } },
  async ({ user, body, params, req }) => {
    if (!canGrantRole(user!.role, body.role as UserRole)) {
      throw Errors.forbidden("Only super_admin can grant admin or super_admin roles.");
    }
    if (params.uid === user!.uid && body.role !== user!.role) {
      throw Errors.badRequest("You cannot change your own role from here.");
    }
    const target = await adminAuth().getUser(params.uid).catch(() => null);
    if (!target) throw Errors.notFound("User not found.");
    const currentTargetRole = normalizeRole(target.customClaims?.role);
    if (isAdminRole(currentTargetRole) && user!.role !== "super_admin") {
      throw Errors.forbidden("Only super_admin can modify admin or super_admin accounts.");
    }
    await setUserRole(params.uid, body.role as UserRole);
    await adminAuth().revokeRefreshTokens(params.uid);
    await cacheDel(`ustate:${params.uid}`);
    await audit({ actorId: user!.uid, actorEmail: user!.email, action: "user.role_changed", resource: "users", resourceId: params.uid, metadata: { role: body.role }, req });
    return { ok: true, role: body.role };
  }
);

