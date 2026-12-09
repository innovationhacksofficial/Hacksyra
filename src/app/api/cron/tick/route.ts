import { NextResponse, type NextRequest } from "next/server";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS, SUB } from "@/lib/firebase/collections";
import { serverEnv } from "@/lib/env";
import { computeLiveStatus, LIVE_STATUSES } from "@/lib/domain/status";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { pickReminderWindow } from "@/lib/domain/reminders";
import { sendEmail } from "@/lib/email/send";
import { judgingPeriodStartedEmail } from "@/lib/email/templates";
import { releaseExpiredReservations } from "@/lib/server/registrations";
import { rollupShardedCounterToParent } from "@/lib/server/sharded-counters";
import { notify } from "@/lib/server/notify";
import { audit } from "@/lib/server/audit";
import type { Hackathon, JudgeInvite } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!serverEnv.cronSecret || auth !== `Bearer ${serverEnv.cronSecret}`) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Invalid cron secret." } }, { status: 401 });
  }

  const db = adminDb();
  const now = Date.now();
  const [releasedReservations] = await Promise.all([
    releaseExpiredReservations(50).catch(() => 0),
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
    const judgingStartMs = toMillis(h.judgingStartDate);
    const judgingEndMs = toMillis(h.judgingEndDate);
    if (
      h.notifyJudgesOnJudgingStart !== false &&
      judgingStartMs != null &&
      now >= judgingStartMs &&
      (!judgingEndMs || now <= judgingEndMs + 7 * 86_400_000)
    ) {
      const jLogRef = db.collection(COLLECTIONS.REMINDER_LOG).doc(`${doc.id}_judging_started_${judgingStartMs}`);
      const claimed = await db.runTransaction(async (tx) => {
        const s = await tx.get(jLogRef);
        if (s.exists) return false;
        tx.set(jLogRef, {
          hackathonId: doc.id,
          event: "judging_started",
          judgingStartMs,
          sentAt: FieldValue.serverTimestamp(),
        });
        return true;
      });

      if (claimed) {
        const tz = h.eventTimezone || "Asia/Kolkata";
        const jStartDt = toDate(h.judgingStartDate);
        const jEndDt = toDate(h.judgingEndDate);
        const judgingStartFormatted = jStartDt ? formatInZone(jStartDt, tz) : undefined;
        const judgingEndFormatted = jEndDt ? formatInZone(jEndDt, tz) : undefined;

        const judgeRecipients = new Map<string, { name: string; uid?: string }>();
        for (const j of (h.judgeInvites ?? []) as JudgeInvite[]) {
          const email = j.email?.trim().toLowerCase();
          if (email) judgeRecipients.set(email, { name: j.name || "Judge", uid: j.uid });
        }
        const jSubSnap = await doc.ref.collection(SUB.JUDGES).limit(100).get();
        for (const jd of jSubSnap.docs) {
          const data = jd.data() as { email?: string; name?: string; uid?: string };
          const email = data.email?.trim().toLowerCase();
          if (email && !judgeRecipients.has(email)) {
            judgeRecipients.set(email, { name: data.name || "Judge", uid: data.uid });
          }
        }

        const managerIds = Array.from(new Set([h.organizerId, ...(h.coOrganizerIds ?? [])].filter(Boolean)));
        const managerRecipients = new Map<string, { name: string; uid?: string }>();
        for (const uid of managerIds) {
          const uSnap = await db.collection(COLLECTIONS.USERS).doc(uid).get();
          const u = uSnap.data() as { email?: string; displayName?: string } | undefined;
          const email = u?.email?.trim().toLowerCase();
          if (email) managerRecipients.set(email, { name: u?.displayName || h.organizerName || "Organizer", uid });
        }
        const contact = h.contactEmail?.trim().toLowerCase();
        if (contact && contact.includes("@") && !managerRecipients.has(contact)) {
          managerRecipients.set(contact, { name: h.organizerName || "Hackathon Manager" });
        }

        for (const [email, rec] of judgeRecipients.entries()) {
          const tmpl = judgingPeriodStartedEmail({
            recipientName: rec.name,
            recipientRole: "judge",
            hackathonId: doc.id,
            hackathonName: h.name,
            judgingStartFormatted,
            judgingEndFormatted,
          });
          await sendEmail({ to: email, subject: tmpl.subject, html: tmpl.html, tag: "judging_started" });
          if (rec.uid) {
            await notify({
              userId: rec.uid,
              type: "judge_invitation",
              title: `Judging has started: ${h.name}`,
              message: "Open the Judging Panel to review project submissions and score each criterion.",
              linkUrl: `/judge?hackathonId=${encodeURIComponent(doc.id)}`,
              hackathonId: doc.id,
            });
          }
          judgingStartEmailsSent += 1;
        }

        for (const [email, rec] of managerRecipients.entries()) {
          if (judgeRecipients.has(email)) continue;
          const tmpl = judgingPeriodStartedEmail({
            recipientName: rec.name,
            recipientRole: "manager",
            hackathonId: doc.id,
            hackathonName: h.name,
            judgingStartFormatted,
            judgingEndFormatted,
          });
          await sendEmail({ to: email, subject: tmpl.subject, html: tmpl.html, tag: "judging_started" });
          if (rec.uid) {
            await notify({
              userId: rec.uid,
              type: "announcement",
              title: `Judging started & judges notified: ${h.name}`,
              message: `Sent judging period start notifications to ${judgeRecipients.size} judge(s).`,
              linkUrl: "/organizer/judging",
              hackathonId: doc.id,
            });
          }
          judgingStartEmailsSent += 1;
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    checked: liveSnap.size,
    releasedReservations,
    statusTransitions,
    remindersSent,
    judgingStartEmailsSent,
  });
}

