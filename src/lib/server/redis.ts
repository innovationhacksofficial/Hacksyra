import "server-only";
import { Redis } from "@upstash/redis";
import { isRealValue, serverEnv } from "@/lib/env";

let cachedClient: Redis | null | undefined;
const inFlightCache = new Map<string, Promise<unknown>>();
const localFallbackCache = new Map<string, { value: unknown; expiresAt: number }>();

/**
 * Shared singleton Upstash Redis client (HTTP-based, zero connection-pool limits on serverless).
 */
export function getRedis(): Redis | null {
  if (cachedClient !== undefined) return cachedClient;
  if (!isRealValue(serverEnv.upstashUrl) || !isRealValue(serverEnv.upstashToken)) {
    cachedClient = null;
    return null;
  }
  cachedClient = new Redis({ url: serverEnv.upstashUrl, token: serverEnv.upstashToken });
  return cachedClient;
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const local = localFallbackCache.get(key);
  if (local && local.expiresAt > Date.now()) {
    return local.value as T;
  }
  const redis = getRedis();
  if (!redis) return null;
  try {
    const val = await redis.get<T>(key);
    if (val != null) {
      localFallbackCache.set(key, { value: val, expiresAt: Date.now() + 15_000 });
      return val;
    }
    return null;
  } catch {
    return null;
  }
}

export async function cacheSetJson<T>(key: string, value: T, ttlSec: number): Promise<void> {
  localFallbackCache.set(key, { value, expiresAt: Date.now() + Math.min(ttlSec, 30) * 1000 });
  if (localFallbackCache.size > 500) {
    const firstKey = localFallbackCache.keys().next().value;
    if (firstKey) localFallbackCache.delete(firstKey);
  }
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(key, value, { ex: ttlSec });
  } catch {
    /* non-critical cache write failure */
  }
}

export async function cacheDel(key: string): Promise<void> {
  localFallbackCache.delete(key);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.del(key);
  } catch {
    /* non-critical */
  }
}

/**
 * Coalesces concurrent cache misses (thundering-herd protection) onto a single compute call
 * and caches the computed result in both Upstash Redis and short-lived in-instance memory.
 */
export async function getOrComputeCached<T>(
  key: string,
  ttlSec: number,
  compute: () => Promise<T>
): Promise<{ data: T; hit: boolean }> {
  const existing = await cacheGetJson<T>(key);
  if (existing != null) {
    return { data: existing, hit: true };
  }

  let pending = inFlightCache.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = (async () => {
      try {
        const result = await compute();
        await cacheSetJson(key, result, ttlSec);
        return result;
      } finally {
        inFlightCache.delete(key);
      }
    })();
    inFlightCache.set(key, pending);
  }
  const data = await pending;
  return { data, hit: false };
}
