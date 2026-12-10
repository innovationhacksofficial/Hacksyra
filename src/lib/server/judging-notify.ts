import "server-only";
import { adminAuth, adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { sendEmail } from "@/lib/email/send";
import { judgingPeriodStartedEmail } from "@/lib/email/templates";
import { notify } from "@/lib/server/notify";
import type { Hackathon, JudgeInvite } from "@/types";

export const BREVO_JUDGING_REPLY_TO = "support@innovationhacks.in";

/**
 * Sends Brevo emails (with direct Judge Portal access link) & in-app notifications
 * to all assigned judges and organizers when a hackathon's judging window has started.
 * Idempotent per judgingStartDate timestamp unless `force` is true.
 */
export async function triggerJudgingStartedNotificationsForHackathon(
  hackathonOrId: string | (Hackathon & { id?: string }),
  opts: { force?: boolean; now?: number } = {}
): Promise<{
  triggered: boolean;
  totalJudges: number;
  emailSentCount: number;
  notifiedCount: number;
}> {
  const db = adminDb();
  const now = opts.now ?? Date.now();
  const id = typeof hackathonOrId === "string" ? hackathonOrId : hackathonOrId.id;
  if (!id) return { triggered: false, totalJudges: 0, emailSentCount: 0, notifiedCount: 0 };

  const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(id);
  const h: Hackathon =
    typeof hackathonOrId === "string"
      ? await hRef.get().then((s) => ({ ...(s.data() as Hackathon), id: s.id }))
      : { ...hackathonOrId, id };

  if (!h.name) return { triggered: false, totalJudges: 0, emailSentCount: 0, notifiedCount: 0 };

  const judgingStartMs = toMillis(h.judgingStartDate);
  const judgingEndMs = toMillis(h.judgingEndDate);

  if (!opts.force) {
    if (h.notifyJudgesOnJudgingStart === false) {
      return { triggered: false, totalJudges: 0, emailSentCount: 0, notifiedCount: 0 };
    }
    const windowStarted =
      (judgingStartMs != null && now >= judgingStartMs) || h.status === "judging";
    if (!windowStarted || (judgingEndMs && now > judgingEndMs + 7 * 86_400_000)) {
      return { triggered: false, totalJudges: 0, emailSentCount: 0, notifiedCount: 0 };
    }

    const logKey = `${id}_judging_started_${judgingStartMs ?? "manual"}`;
    const jLogRef = db.collection(COLLECTIONS.REMINDER_LOG).doc(logKey);
    const claimed = await db.runTransaction(async (tx) => {
      const s = await tx.get(jLogRef);
      if (s.exists) return false;
      tx.set(jLogRef, {
        hackathonId: id,
        event: "judging_started",
        judgingStartMs: judgingStartMs ?? now,
        sentAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (!claimed) {
      return { triggered: false, totalJudges: 0, emailSentCount: 0, notifiedCount: 0 };
    }
  }

  const tz = h.eventTimezone || "Asia/Kolkata";
  const jStartDt = toDate(h.judgingStartDate);
  const jEndDt = toDate(h.judgingEndDate);
  const judgingStartFormatted = jStartDt ? formatInZone(jStartDt, tz) : undefined;
  const judgingEndFormatted = jEndDt ? formatInZone(jEndDt, tz) : undefined;
  const judgePortalLink = `/judge?hackathonId=${encodeURIComponent(id)}`;

  const judgeRecipients = new Map<string, { name: string; uid?: string }>();
  for (const j of (h.judgeInvites ?? []) as JudgeInvite[]) {
    const email = j.email?.trim().toLowerCase();
    if (email) judgeRecipients.set(email, { name: j.name || "Judge", uid: j.uid });
  }
  const jSubSnap = await hRef.collection(SUB.JUDGES).limit(100).get();
  for (const jd of jSubSnap.docs) {
    const data = jd.data() as { email?: string; name?: string; uid?: string };
    const email = data.email?.trim().toLowerCase();
    if (email && !judgeRecipients.has(email)) {
      judgeRecipients.set(email, { name: data.name || "Judge", uid: data.uid });
    }
  }

  let emailSentCount = 0;
  let notifiedCount = 0;

  for (const [email, rec] of judgeRecipients.entries()) {
    const tmpl = judgingPeriodStartedEmail({
      recipientName: rec.name,
      recipientRole: "judge",
      hackathonId: id,
      hackathonName: h.name || "HACKSYRA Hackathon",
      judgingStartFormatted,
      judgingEndFormatted,
    });
    const mailRes = await sendEmail({
      to: email,
      subject: tmpl.subject,
      html: tmpl.html,
      replyTo: BREVO_JUDGING_REPLY_TO,
      tag: "judging_started",
    });
    if (mailRes.sent) emailSentCount += 1;

    let targetUid = rec.uid;
    if (!targetUid) {
      const authUser = await adminAuth().getUserByEmail(email).catch(() => null);
      targetUid = authUser?.uid;
    }
    if (targetUid) {
      await notify({
        userId: targetUid,
        type: "judge_invitation",
        title: `Judging has started: ${h.name || "Hackathon"}`,
        message: "Open the Judging Panel to view all project submissions and evaluate with 5-star criteria.",
        linkUrl: judgePortalLink,
        hackathonId: id,
      });
      notifiedCount += 1;
    }
  }

  // Also notify organizers/managers when triggered automatically
  if (!opts.force) {
    const managerIds = Array.from(new Set([h.organizerId, ...(h.coOrganizerIds ?? [])].filter(Boolean)));
    const managerRecipients = new Map<string, { name: string; uid?: string }>();
    for (const mUid of managerIds) {
      const uSnap = await db.collection(COLLECTIONS.USERS).doc(mUid).get();
      const u = uSnap.data() as { email?: string; displayName?: string } | undefined;
      const em = u?.email?.trim().toLowerCase();
      if (em) managerRecipients.set(em, { name: u?.displayName || h.organizerName || "Organizer", uid: mUid });
    }
    const contact = h.contactEmail?.trim().toLowerCase();
    if (contact && contact.includes("@") && !managerRecipients.has(contact)) {
      managerRecipients.set(contact, { name: h.organizerName || "Hackathon Manager" });
    }

    for (const [email, rec] of managerRecipients.entries()) {
      if (judgeRecipients.has(email)) continue;
      const tmpl = judgingPeriodStartedEmail({
        recipientName: rec.name,
        recipientRole: "manager",
        hackathonId: id,
        hackathonName: h.name,
        judgingStartFormatted,
        judgingEndFormatted,
      });
      await sendEmail({
        to: email,
        subject: tmpl.subject,
        html: tmpl.html,
        replyTo: BREVO_JUDGING_REPLY_TO,
        tag: "judging_started",
      });
      if (rec.uid) {
        await notify({
          userId: rec.uid,
          type: "system",
          title: `Judging period started: ${h.name}`,
          message: "Your assigned judges have been emailed direct access links to evaluate submissions.",
          linkUrl: `/organizer/judging?hackathonId=${encodeURIComponent(id)}`,
          hackathonId: id,
        });
      }
    }
  }

  return {
    triggered: true,
    totalJudges: judgeRecipients.size,
    emailSentCount,
    notifiedCount,
  };
}
