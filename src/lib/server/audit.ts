import "server-only";
import type { NextRequest } from "next/server";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";

export type AuditInput = {
  actorId: string;
  actorEmail?: string;
  action: string; // e.g. "hackathon.approve", "payment.captured"
  resource: string; // e.g. "hackathons"
  resourceId?: string;
  changes?: Record<string, { before: unknown; after: unknown }>;
  status?: "success" | "failure";
  notes?: string;
  metadata?: Record<string, unknown>;
  req?: NextRequest;
};

function extractIp(req?: NextRequest): string | null {
  if (!req) return null;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = req.headers.get("x-forwarded-for")?.split(",");
  if (forwarded && forwarded.length > 0) {
    return forwarded[forwarded.length - 1]?.trim().slice(0, 64) || null;
  }
  return null;
}

function capMetadata(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  try {
    const serialized = JSON.stringify(meta);
    if (serialized.length <= 4096) return meta;
    return { _truncated: true, size: serialized.length };
  } catch {
    return { _unserializable: true };
  }
}

/** Writes an audit log entry. Never throws (audit failures must not break the action). */
export async function audit(input: AuditInput): Promise<void> {
  try {
    const { req, metadata, ...rest } = input;
    await adminDb()
      .collection(COLLECTIONS.AUDIT_LOGS)
      .add({
        ...rest,
        ...(metadata ? { metadata: capMetadata(metadata) } : {}),
        status: rest.status ?? "success",
        ipAddress: extractIp(req),
        userAgent: req?.headers.get("user-agent")?.slice(0, 256) ?? null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
  } catch (e) {
    console.error("[audit] failed to write audit log", input.action, e);
  }
}

