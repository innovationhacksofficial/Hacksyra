import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { enforceRateLimit } from "@/lib/server/api";
import { getRedis } from "@/lib/server/redis";

export const dynamic = "force-dynamic";

type ProbeResult = { ok: boolean; latencyMs: number };

async function withTimeout<T>(promise: Promise<T>, timeoutMs = 2500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probeFirestore(): Promise<ProbeResult> {
  const start = Date.now();
  try {
    await withTimeout(adminDb().collection(COLLECTIONS.STATS).doc(DOCS.PLATFORM_STATS).get());
    return { ok: true, latencyMs: Date.now() - start };
  } catch {
    return { ok: false, latencyMs: Date.now() - start };
  }
}

async function probeRedis(): Promise<ProbeResult & { configured: boolean }> {
  const redis = getRedis();
  if (!redis) return { configured: false, ok: false, latencyMs: 0 };
  const start = Date.now();
  try {
    const pong = await withTimeout(redis.ping());
    return { configured: true, ok: pong === "PONG" || Boolean(pong), latencyMs: Date.now() - start };
  } catch {
    return { configured: true, ok: false, latencyMs: Date.now() - start };
  }
}

/**
 * GET /api/health — Edge load balancer & readiness probe.
 * Pass `?deep=1` for live database & distributed Redis connectivity + latency probes without exposing secrets.
 */
export async function GET(req: NextRequest) {
  const deep = req.nextUrl.searchParams.get("deep") === "1";
  const rl = await enforceRateLimit(req, deep ? "health-deep" : "health", deep ? 30 : 120, 60);
  if (!rl.ok) return rl.response;

  if (!deep) {
    return NextResponse.json(
      {
        status: "ok",
        service: "hacksyra-platform",
        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          ...rl.headers,
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  }

  const [dbProbe, redisProbe] = await Promise.all([probeFirestore(), probeRedis()]);
  const degraded = !dbProbe.ok || (redisProbe.configured && !redisProbe.ok);

  return NextResponse.json(
    {
      status: degraded ? "degraded" : "ok",
      service: "hacksyra-platform",
      timestamp: new Date().toISOString(),
      checks: {
        database: { ok: dbProbe.ok },
        redis: { ok: redisProbe.configured ? redisProbe.ok : true },
      },
    },
    {
      status: degraded ? 503 : 200,
      headers: {
        ...rl.headers,
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
