import "server-only";
import crypto from "node:crypto";
import { adminDb, FieldValue } from "@/lib/firebase/admin";

/**
 * Distributed Sharded Counter & Lock-Free Sequence Microservice Helpers
 *
 * Eliminates Firestore single-document write contention (~1 write/s limit per hot doc)
 * under 100K+ concurrent registrations, logins, and payments by spreading counter increments
 * across N independent shard sub-documents outside critical ACID payment transactions.
 */

export const DEFAULT_SHARD_COUNT = 32;

export function pickShardId(shardCount = DEFAULT_SHARD_COUNT): string {
  return `shard_${Math.floor(Math.random() * shardCount)}`;
}

/** Lock-free, collision-resistant invoice IDs (zero Firestore counter transaction bottleneck). */
export function generateInvoiceNumber(): string {
  const year = new Date().getUTCFullYear();
  const ts = Math.floor(Date.now() / 1000).toString(36).toUpperCase();
  const rnd = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `HS-${year}-${ts}-${rnd}`;
}

/**
 * Atomically increments a distributed shard counter outside critical transactions.
 * Failures are swallowed gracefully so metric/analytics latency never breaks user checkouts.
 */
export async function incrementShardedCounter(
  parentCollection: string,
  parentDocId: string,
  fields: Record<string, number>,
  shardCount = DEFAULT_SHARD_COUNT
): Promise<void> {
  try {
    const db = adminDb();
    const shardId = pickShardId(shardCount);
    const payload: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    for (const [k, v] of Object.entries(fields)) {
      if (Number.isFinite(v) && v !== 0) {
        payload[k] = FieldValue.increment(v);
      }
    }
    await db
      .collection(parentCollection)
      .doc(parentDocId)
      .collection("_shards")
      .doc(shardId)
      .set(payload, { merge: true });
  } catch (err) {
    console.warn(`[sharded-counter] deferred failure on ${parentCollection}/${parentDocId}:`, err);
  }
}

/** Aggregates a distributed counter's shards + parent base value cleanly for admin/stats reads. */
export async function readShardedCounterTotal(
  parentCollection: string,
  parentDocId: string,
  field: string
): Promise<number> {
  const db = adminDb();
  const parentRef = db.collection(parentCollection).doc(parentDocId);
  const [parentSnap, shardsSnap] = await Promise.all([
    parentRef.get(),
    parentRef.collection("_shards").get(),
  ]);
  let total = Number((parentSnap.data()?.[field] as number | undefined) ?? 0);
  shardsSnap.forEach((d) => {
    total += Number((d.data()?.[field] as number | undefined) ?? 0);
  });
  return total;
}

/**
 * Periodically rolls up distributed shard deltas into the parent summary doc (called by cron)
 * and resets consumed shards inside a batched write so hot docs remain contention-free during bursts.
 */
export async function rollupShardedCounterToParent(
  parentCollection: string,
  parentDocId: string,
  fields: string[]
): Promise<void> {
  const db = adminDb();
  const parentRef = db.collection(parentCollection).doc(parentDocId);
  const shardsQuery = parentRef.collection("_shards").limit(200);

  await db.runTransaction(async (tx) => {
    const shardsSnap = await tx.get(shardsQuery);
    if (shardsSnap.empty) return;

    const sums: Record<string, number> = {};
    for (const doc of shardsSnap.docs) {
      const data = doc.data();
      for (const f of fields) {
        const val = Number((data?.[f] as number | undefined) ?? 0);
        if (val !== 0) sums[f] = (sums[f] ?? 0) + val;
      }
    }

    const incPayload: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    let hasDelta = false;
    for (const [f, total] of Object.entries(sums)) {
      if (total !== 0) {
        incPayload[f] = FieldValue.increment(total);
        hasDelta = true;
      }
    }
    if (hasDelta) tx.set(parentRef, incPayload, { merge: true });
    for (const doc of shardsSnap.docs) {
      tx.delete(doc.ref);
    }
  });
}

// Per-instance guard preventing redundant expired-reservation sweeps on 100K hot registration spikes
let lastSweepAt = 0;
export function shouldRunProbabilisticSweep(intervalMs = 30_000): boolean {
  const now = Date.now();
  if (now - lastSweepAt < intervalMs) return false;
  lastSweepAt = now;
  return true;
}
