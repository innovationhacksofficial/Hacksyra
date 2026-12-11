import { z } from "zod";
import { adminAuth, adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, SUB } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { sendEmail } from "@/lib/email/send";
import { judgeAddedEmail, judgingPeriodStartedEmail } from "@/lib/email/templates";
import { route, Errors } from "@/lib/server/api";
import { notify } from "@/lib/server/notify";
import { BREVO_JUDGING_REPLY_TO, triggerJudgingStartedNotificationsForHackathon } from "@/lib/server/judging-notify";
import type { Hackathon, JudgingCriterion, JudgeInvite } from "@/types";

const Body = z.object({
  email: z.string().trim().optional(),
  username: z.string().trim().optional(),
  requestUid: z.string().trim().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().max(120).optional(),
  company: z.string().trim().max(120).optional(),
  linkedinUrl: z.string().trim().max(300).optional(),
  photoURL: z.string().trim().max(500).optional(),
  action: z.enum(["add", "remove", "assign_all", "decline_request", "notify_start"]).default("add"),
});

async function loadUserProfileMeta(db: FirebaseFirestore.Firestore, uid: string) {
  const [uSnap, pSnap] = await Promise.all([
    db.collection(COLLECTIONS.USERS).doc(uid).get().catch(() => null),
    db.collection(COLLECTIONS.USER_PROFILES).doc(uid).get().catch(() => null),
  ]);
  const u = (uSnap?.data() as {
    email?: string;
    displayName?: string;
    username?: string;
    photoURL?: string;
    organization?: string;
    linkedinUrl?: string;
  } | undefined) ?? {};
  const p = (pSnap?.data() as {
    photoURL?: string;
    organization?: string;
    headline?: string;
    socialLinks?: { platform: string; url: string }[];
  } | undefined) ?? {};
  return {
    email: u.email?.trim().toLowerCase(),
    name: u.displayName?.trim(),
    username: u.username?.trim().toLowerCase(),
    photoURL: u.photoURL || p.photoURL || undefined,
    company: u.organization?.trim() || p.organization?.trim() || p.headline?.trim() || undefined,
    linkedinUrl: u.linkedinUrl?.trim() || p.socialLinks?.find((s) => s.platform === "linkedin")?.url || undefined,
  };
}

export const GET = route<undefined, { id: string }>(
  { auth: "required" },
  async ({ user, params }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.id);
    const hSnap = await hRef.get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data()!;
    const coOrgs: string[] = Array.isArray(h.coOrganizerIds) ? h.coOrganizerIds : [];
    if (!isAdminRole(user!.role) && h.organizerId !== user!.uid && !coOrgs.includes(user!.uid)) {
      throw Errors.forbidden();
    }

    // Automatically fire once if judging window already started without cron
    void triggerJudgingStartedNotificationsForHackathon({ ...(h as Hackathon), id: params.id }).catch(() => {});

    const rawJudges = (h.judgeInvites as JudgeInvite[]) ?? [];
    const reqSnap = await hRef.collection(SUB.JUDGE_REQUESTS).limit(100).get();
    const rawRequests = reqSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as { uid?: string; email?: string; name?: string; expertise?: string; linkedinUrl?: string; note?: string; status?: string }),
    }));

    // Enrich missing photo/company/username from users & userProfiles so organizer console displays rich judge cards
    const uidSet = new Set<string>();
    rawJudges.forEach((j) => { if (j.uid) uidSet.add(j.uid); });
    rawRequests.forEach((r) => { if (r.uid) uidSet.add(r.uid); });

    const metaMap = new Map<string, Awaited<ReturnType<typeof loadUserProfileMeta>>>();
    await Promise.all(
      Array.from(uidSet).map(async (uid) => {
        metaMap.set(uid, await loadUserProfileMeta(db, uid));
      })
    );

    const judges = rawJudges.map((j) => {
      const m = j.uid ? metaMap.get(j.uid) : undefined;
      return {
        ...j,
        username: j.username || m?.username,
        photoURL: j.photoURL || m?.photoURL,
        company: j.company || j.title || m?.company,
        linkedinUrl: j.linkedinUrl || m?.linkedinUrl,
      };
    });

    const requests = rawRequests.map((r) => {
      const m = r.uid ? metaMap.get(r.uid) : undefined;
      return {
        ...r,
        username: m?.username,
        photoURL: m?.photoURL,
        company: m?.company || r.expertise,
      };
    });

    return { judges, requests };
  }
);

export const POST = route<z.infer<typeof Body>, { id: string }>(
  { auth: "required", body: Body, rateLimit: { limit: 30, windowSec: 60, name: "org-judges" } },
  async ({ user, body, params }) => {
    const db = adminDb();
    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(params.id);
    const hSnap = await hRef.get();
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data()!;
    const coOrgs: string[] = Array.isArray(h.coOrganizerIds) ? h.coOrganizerIds : [];
    if (!isAdminRole(user!.role) && h.organizerId !== user!.uid && !coOrgs.includes(user!.uid)) {
      throw Errors.forbidden();
    }

    // Automatically fire once if judging window already started without cron
    void triggerJudgingStartedNotificationsForHackathon({ ...(h as Hackathon), id: params.id }).catch(() => {});

    const now = FieldValue.serverTimestamp();
    const tz = (h.eventTimezone as string) || "Asia/Kolkata";
    const startDt = toDate(h.judgingStartDate);
    const endDt = toDate(h.judgingEndDate);
    const judgingStartFormatted = startDt ? formatInZone(startDt, tz) : undefined;
    const judgingEndFormatted = endDt ? formatInZone(endDt, tz) : undefined;
    const judgePortalLink = `/judge?hackathonId=${encodeURIComponent(params.id)}`;

    // 1. Trigger "Judging Started" emails & in-app notifications with direct hackathon judging link
    if (body.action === "notify_start") {
      const res = await triggerJudgingStartedNotificationsForHackathon(
        { ...(h as Hackathon), id: params.id },
        { force: true }
      );
      return {
        ok: true,
        totalJudges: res.totalJudges,
        notifiedCount: res.notifiedCount,
        emailSentCount: res.emailSentCount,
      };
    }

    // 2. Decline an incoming judge permission request
    if (body.action === "decline_request") {
      const targetReqId = body.requestUid;
      if (targetReqId) {
        await hRef.collection(SUB.JUDGE_REQUESTS).doc(targetReqId).set(
          { status: "declined", updatedAt: now },
          { merge: true }
        );
      } else if (body.email) {
        const lower = body.email.toLowerCase();
        const matches = await hRef.collection(SUB.JUDGE_REQUESTS).where("email", "==", lower).get();
        await Promise.all(
          matches.docs.map((d) => d.ref.set({ status: "declined", updatedAt: now }, { merge: true }))
        );
      }
      return { ok: true };
    }

    // Resolve judge by username OR email
    const rawEmailInput = (body.email ?? "").trim();
    const rawUsernameInput = (body.username ?? "").trim();
    const looksLikeUsername =
      Boolean(rawUsernameInput) || (Boolean(rawEmailInput) && (!rawEmailInput.includes("@") || rawEmailInput.startsWith("@")));

    let resolvedUid: string | null = null;
    let resolvedUsername: string | undefined;
    let resolvedEmail = rawEmailInput.toLowerCase();
    let profileMeta: Awaited<ReturnType<typeof loadUserProfileMeta>> | null = null;

    if (looksLikeUsername) {
      const cleanU = (rawUsernameInput || rawEmailInput).replace(/^@+/, "").toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(cleanU)) {
        throw Errors.badRequest("Enter a valid HACKSYRA @username (3–20 letters, numbers, or _) or email address.");
      }
      const uLock = await db.collection(COLLECTIONS.USERNAMES).doc(cleanU).get();
      if (!uLock.exists) {
        throw Errors.notFound(`No HACKSYRA user found with username @${cleanU}.`);
      }
      resolvedUid = (uLock.data() as { uid?: string })?.uid ?? null;
      if (!resolvedUid) throw Errors.notFound(`No HACKSYRA user found with username @${cleanU}.`);
      profileMeta = await loadUserProfileMeta(db, resolvedUid);
      if (!profileMeta.email) throw Errors.notFound(`Account @${cleanU} does not have an email configured.`);
      resolvedEmail = profileMeta.email;
      resolvedUsername = cleanU;
    } else {
      if (!resolvedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail)) {
        throw Errors.badRequest("Enter a valid HACKSYRA @username or email address.");
      }
    }

    const fbUser = resolvedUid
      ? await adminAuth().getUser(resolvedUid).catch(() => null)
      : await adminAuth().getUserByEmail(resolvedEmail).catch(() => null);
    if (fbUser && !profileMeta) {
      resolvedUid = fbUser.uid;
      profileMeta = await loadUserProfileMeta(db, fbUser.uid);
      resolvedUsername = profileMeta.username;
    }

    const judgeKey = fbUser?.uid ?? resolvedUid ?? resolvedEmail.replace(/[^a-z0-9]/g, "_");
    const jRef = hRef.collection(SUB.JUDGES).doc(judgeKey);

    if (body.action === "remove") {
      await jRef.delete();
      const filtered = ((h.judgeInvites as JudgeInvite[]) ?? []).filter((j) => j.email.toLowerCase() !== resolvedEmail);
      await hRef.update({
        judgeInvites: filtered,
        judgeEmails: filtered.map((j) => j.email.toLowerCase()),
        judgeUids: filtered.map((j) => j.uid).filter((v): v is string => Boolean(v)),
        updatedAt: now,
      });
      return { ok: true };
    }

    const displayName = body.name || profileMeta?.name || fbUser?.displayName || resolvedUsername || resolvedEmail.split("@")[0];
    const companyOrTitle = body.company || body.title || profileMeta?.company || undefined;
    const photoURL = body.photoURL || profileMeta?.photoURL || fbUser?.photoURL || undefined;
    const linkedinUrl = body.linkedinUrl || profileMeta?.linkedinUrl || undefined;
    const activeUid = fbUser?.uid ?? resolvedUid ?? null;

    await jRef.set({
      uid: activeUid,
      email: resolvedEmail,
      ...(resolvedUsername ? { username: resolvedUsername } : {}),
      name: displayName,
      ...(body.title ? { title: body.title } : {}),
      ...(companyOrTitle ? { company: companyOrTitle } : {}),
      ...(linkedinUrl ? { linkedinUrl } : {}),
      ...(photoURL ? { photoURL } : {}),
      hackathonId: params.id,
      status: activeUid ? "accepted" : "invited",
      addedBy: user!.uid,
      createdAt: now,
      updatedAt: now,
    });

    // If they had a pending judge permission request, mark it approved
    const resolvedReqUid = body.requestUid || activeUid;
    if (resolvedReqUid) {
      await hRef
        .collection(SUB.JUDGE_REQUESTS)
        .doc(resolvedReqUid)
        .set({ status: "approved", updatedAt: now }, { merge: true })
        .catch(() => {});
    }

    // Grant Judge Portal role access + assign submissions to newly added existing user
    if (activeUid) {
      await db
        .collection(COLLECTIONS.USERS)
        .doc(activeUid)
        .set({ roles: FieldValue.arrayUnion("judge") }, { merge: true })
        .catch(() => {});

      const subs = await db.collection(COLLECTIONS.SUBMISSIONS).where("hackathonId", "==", params.id).get();
      const batch = db.batch();
      subs.docs.forEach((d) => batch.update(d.ref, { judgeIds: FieldValue.arrayUnion(activeUid) }));
      if (!subs.empty) await batch.commit();

      await notify({
        userId: activeUid,
        type: "judge_invitation",
        title: `Approved as judge: ${h.name || "Hackathon"}`,
        message: "You have been added to the judging panel. You'll receive direct Judge Portal access once judging opens.",
        linkUrl: h.slug ? `/hackathons/${h.slug}` : "/",
        hackathonId: params.id,
      });
    }

    const criteria = (h.judgingCriteria as JudgingCriterion[] | undefined) ?? [];

    const emailTmpl = judgeAddedEmail({
      judgeName: displayName,
      hackathonId: params.id,
      hackathonName: (h.name as string) || "HACKSYRA Hackathon",
      organizerName: (h.organizerName as string) || "The organizer",
      company: companyOrTitle,
      judgingStartFormatted,
      judgingEndFormatted,
      criteriaNames: criteria.map((c) => c.name).filter(Boolean),
    });

    const emailRes = await sendEmail({
      to: resolvedEmail,
      subject: emailTmpl.subject,
      html: emailTmpl.html,
      replyTo: BREVO_JUDGING_REPLY_TO,
      tag: "judge_invitation",
    });

    // If judging is ALREADY active right now, also send the direct judging access email immediately
    const judgingStartMs = toMillis(h.judgingStartDate);
    const judgingEndMs = toMillis(h.judgingEndDate);
    const alreadyStarted =
      (judgingStartMs != null && Date.now() >= judgingStartMs) || h.status === "judging";
    if (alreadyStarted && (!judgingEndMs || Date.now() <= judgingEndMs + 7 * 86_400_000)) {
      const startTmpl = judgingPeriodStartedEmail({
        recipientName: displayName,
        recipientRole: "judge",
        hackathonId: params.id,
        hackathonName: (h.name as string) || "HACKSYRA Hackathon",
        judgingStartFormatted,
        judgingEndFormatted,
      });
      await sendEmail({
        to: resolvedEmail,
        subject: startTmpl.subject,
        html: startTmpl.html,
        replyTo: BREVO_JUDGING_REPLY_TO,
        tag: "judging_started",
      }).catch(() => {});
    }

    const invites = ((h.judgeInvites as JudgeInvite[]) ?? []).filter((j) => j.email.toLowerCase() !== resolvedEmail);
    const addedInvite: JudgeInvite = {
      email: resolvedEmail,
      ...(resolvedUsername ? { username: resolvedUsername } : {}),
      name: displayName,
      ...(companyOrTitle ? { company: companyOrTitle, title: companyOrTitle } : {}),
      ...(linkedinUrl ? { linkedinUrl } : {}),
      ...(photoURL ? { photoURL } : {}),
      status: activeUid ? "accepted" : "invited",
      ...(activeUid ? { uid: activeUid } : {}),
    };
    invites.push(addedInvite);

    await hRef.update({
      judgeInvites: invites,
      judgeEmails: invites.map((j) => j.email.toLowerCase()),
      judgeUids: invites.map((j) => j.uid).filter((v): v is string => Boolean(v)),
      updatedAt: now,
    });

    return {
      ok: true,
      uid: activeUid,
      judge: addedInvite,
      emailSent: emailRes.sent,
      emailReason: emailRes.reason ?? null,
    };
  }
);
