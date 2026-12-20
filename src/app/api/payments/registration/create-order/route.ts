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
  currency: z.string().trim().max(6).optional(),
  answers: z
    .record(z.string().max(2000))
    .refine((obj) => Object.keys(obj).length <= 40, "Too many registration form answers.")
    .optional(),
  age: z.number().int().optional(),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 25, windowSec: 60, name: "reg-order" } },
  async ({ user, body }) => {
    return createOrRetryRegistration({
      uid: user!.uid,
      email: user!.email,
      emailVerified: Boolean(user!.emailVerified),
      name: user!.name,
      ...body,
    });
  }
);
