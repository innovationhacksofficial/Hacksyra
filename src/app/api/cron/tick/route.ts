import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { serverEnv } from "@/lib/env";
import { computeLiveStatus, LIVE_STATUSES } from "@/lib/domain/status";
import { toMillis } from "@/lib/domain/dates";
import { pickReminderWindow } from "@/lib/domain/reminders";
import { releaseExpiredReservations } from "@/lib/server/registrations";
import { rollupShardedCounterToParent } from "@/lib/server/sharded-counters";
import { triggerJudgingStartedNotificationsForHackathon } from "@/lib/server/judging-notify";
import { triggerAutoParticipationCertificatesForHackathon } from "@/lib/server/certificates";
import { cleanupExpiredPostWinnerData } from "@/lib/server/retention-cleanup";
import { notify } from "@/lib/server/notify";
import { audit } from "@/lib/server/audit";
import { createRequestId, enforceRateLimit, errorResponse } from "@/lib/server/api";
import type { Hackathon } from "@/types";

export const dynamic = "force-dynamic";

function safeSecretEqual(candidate: string | null | undefined, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate.trim());
  const b = Buffer.from(expected.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isAuthorizedCron(req: NextRequest): boolean {
  const expected = serverEnv.cronSecret.trim();
  if (!expected) return false;

  const auth = req.headers.get("authorization") ?? "";
  const bearerMatch = auth.match(/^Bearer\s+(.+)$/i);
  if (safeSecretEqual(bearerMatch?.[1], expected)) return true;

  if (safeSecretEqual(req.headers.get("x-cron-secret"), expected)) return true;

  const tokenParam = req.nextUrl.searchParams.get("token") ?? req.nextUrl.searchParams.get("secret");
  return safeSecretEqual(tokenParam, expected);
}

export async function GET(req: NextRequest) {
  const requestId = createRequestId();
  try {
    const rl = await enforceRateLimit(req, "cron-tick", 30, 60, undefined, requestId);
    if (!rl.ok) return rl.response;

    if (!isAuthorizedCron(req)) {
      return NextResponse.json(
        { error: { code: "unauthorized", message: "Invalid cron secret.", requestId } },
        { status: 401, headers: { "X-Request-Id": requestId } }
      );
    }

  const db = adminDb();
  const now = Date.now();
  const [releasedReservations, retentionPurged] = await Promise.all([
    releaseExpiredReservations(50).catch(() => 0),
    cleanupExpiredPostWinnerData(now).catch(() => ({
      hackathonsPurged: 0,
      deletedRegistrations: 0,
      deletedSubmissions: 0,
      deletedSnapshots: 0,
    })),
    rollupShardedCounterToParent(COLLECTIONS.STATS, DOCS.PLATFORM_STATS, [
      "totalRegistrations",
      "listingFeeRevenueInPaise",
      "gstCollectedInPaise",
      "innovationHacksFeeRevenueInPaise",
    ]).catch(() => {}),
  ]);

  const liveSnap = await db
    .collection(COLLECTIONS.HACKATHONS)
    .where("status", "in", LIVE_STATUSES)
    .limit(200)
    .get();

  let statusTransitions = 0;
  let remindersSent = 0;
  let judgingStartEmailsSent = 0;
  let autoParticipationCertsIssued = 0;

  for (const doc of liveSnap.docs) {
    const h = doc.data() as Hackathon;
    const expected = computeLiveStatus(h, now);

    if (expected !== h.status) {
      await doc.ref.update({ status: expected, updatedAt: FieldValue.serverTimestamp() });
      if (expected === "completed" && h.isListed) {
        await db
          .collection(COLLECTIONS.STATS)
          .doc(DOCS.PLATFORM_STATS)
          .set({ liveHackathons: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      await audit({
        actorId: "cron",
        action: "hackathon.status_auto_transition",
        resource: "hackathons",
        resourceId: doc.id,
        changes: { status: { before: h.status, after: expected } },
      });
      statusTransitions += 1;
    }

    // Deadline reminders: registrationCloseDate, startDate, submissionCloseDate
    const checks: { event: string; label: string; targetMs: number | null }[] = [
      { event: "reg_close", label: "Registration closes", targetMs: toMillis(h.registrationCloseDate) },
      { event: "start", label: "Hackathon begins", targetMs: toMillis(h.startDate) },
      { event: "sub_close", label: "Submissions close", targetMs: toMillis(h.submissionCloseDate) },
    ];

    for (const c of checks) {
      const win = pickReminderWindow(c.targetMs, now);
      if (!win) continue;
      const logId = `${doc.id}_${c.event}_${win.kind}`;
      const logRef = db.collection(COLLECTIONS.REMINDER_LOG).doc(logId);
      const created = await db.runTransaction(async (tx) => {
        const s = await tx.get(logRef);
        if (s.exists) return false;
        tx.set(logRef, { hackathonId: doc.id, event: c.event, window: win.kind, sentAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (!created) continue;

      const regsSnap = await db
        .collection(COLLECTIONS.REGISTRATIONS)
        .where("hackathonId", "==", doc.id)
        .where("status", "in", ["confirmed", "checked_in"])
        .limit(500)
        .get();

      for (const r of regsSnap.docs) {
        const uid = (r.data() as { userId: string }).userId;
        await notify({
          userId: uid,
          type: "deadline_reminder",
          title: `Reminder: ${c.label} in ${win.label} — ${h.name}`,
          message: `${c.label} soon for ${h.name}. Make sure your team and project are ready.`,
          linkUrl: `/hackathons/${h.slug}`,
          hackathonId: doc.id,
          email: { subject: `Reminder (${win.label}): ${h.name}` },
        });
        remindersSent += 1;
      }
    }

    // Automated Brevo email trigger when judging period starts (default ON)
    const jRes = await triggerJudgingStartedNotificationsForHackathon({ ...h, id: doc.id }, { now });
    judgingStartEmailsSent += jRes.emailSentCount;

    // Automated participation certificates on Winners Announcement date & time
    // (Winners themselves remain strictly manual / organizer-only.)
    const pRes = await triggerAutoParticipationCertificatesForHackathon(
      { ...h, id: doc.id },
      { now }
    ).catch(() => ({ triggered: false, issued: 0, notified: 0 }));
    autoParticipationCertsIssued += pRes.issued;
  }

  // Roll up sharded hackathon registration counters and organizer payout ledgers in parallel
  const orgIds = Array.from(
    new Set(
      liveSnap.docs
        .map((d) => (d.data() as Hackathon).organizerId)
        .filter((v): v is string => Boolean(v))
    )
  );
  await Promise.allSettled([
    ...liveSnap.docs.map((d) =>
      rollupShardedCounterToParent(COLLECTIONS.HACKATHONS, d.id, ["registrationCount"])
    ),
    ...orgIds.map((orgId) =>
      rollupShardedCounterToParent(COLLECTIONS.PAYOUTS, orgId, [
        "grossRevenueInPaise",
        "gstCollectedInPaise",
        "platformFeeInPaise",
        "netPayableInPaise",
        "ticketsSold",
      ])
    ),
  ]);

    return NextResponse.json(
      {
        ok: true,
        requestId,
        checked: liveSnap.size,
        releasedReservations,
        statusTransitions,
        remindersSent,
        judgingStartEmailsSent,
        autoParticipationCertsIssued,
        autoAnnouncedHackathons: 0,
        retentionPurged,
      },
      { headers: rl.headers }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

