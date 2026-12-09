import { NextResponse } from "next/server";
import { isFirebaseClientConfigured, isRazorpayServerConfigured, isRealValue, serverEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — Edge load balancer & readiness probe.
 * Returns edge region, runtime health, and configured microservice integration readiness without exposing secrets.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "hacksyra-platform",
      region: process.env.VERCEL_REGION || "local",
      timestamp: new Date().toISOString(),
      subsystems: {
        auth: isFirebaseClientConfigured,
        payments: isRazorpayServerConfigured(),
        distributedRateLimit: isRealValue(serverEnv.upstashUrl) && isRealValue(serverEnv.upstashToken),
        email: isRealValue(serverEnv.brevoApiKey) || isRealValue(serverEnv.resendApiKey),
      },
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
