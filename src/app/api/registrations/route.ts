import { z } from "zod";
import { route } from "@/lib/server/api";
import { createOrRetryRegistration } from "@/lib/server/registrations";

export const maxDuration = 30;

const Body = z.object({
  hackathonId: z.string().min(4),
  tierId: z.string().optional(),
  couponCode: z.string().optional(),
  inviteCode: z.string().optional(),
  trackId: z.string().optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  college: z.string().trim().max(160).optional(),
  skills: z.array(z.string().trim().max(40)).max(15).optional(),
  portfolioUrl: z.string().trim().max(300).optional(),
  participationMode: z.enum(["solo", "team"]).optional(),
  currency: z.string().trim().max(6).optional(),
  answers: z.record(z.string()).optional(),
  age: z.number().int().optional(),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 25, windowSec: 60, name: "register" } },
  async ({ user, body }) => {
    return createOrRetryRegistration({
      uid: user!.uid,
      email: user!.email,
      name: body.fullName || user!.name,
      ...body,
    });
  }
);
