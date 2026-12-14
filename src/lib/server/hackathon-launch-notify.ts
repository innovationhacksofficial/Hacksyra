import "server-only";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { sendEmail } from "@/lib/email/send";
import { escapeHtml, renderEmail } from "@/lib/email/layout";
import { getHackathonPrizeSummary } from "@/lib/domain/money";

const INTEREST_SYNONYMS: Record<string, string[]> = {
  ai: ["ai", "ml", "machine", "learning", "llm", "genai", "deep", "nlp", "vision", "agent"],
  ml: ["ml", "ai", "machine", "learning", "data", "science"],
  web3: ["web3", "blockchain", "crypto", "defi", "solidity", "ethereum", "solana", "smart"],
  blockchain: ["blockchain", "web3", "crypto", "solidity"],
  fintech: ["fintech", "finance", "payments", "banking", "defi", "trading"],
  healthtech: ["healthtech", "health", "healthcare", "medtech", "medical", "bio", "biotech"],
  edtech: ["edtech", "education", "learning", "student", "students"],
  cybersecurity: ["cybersecurity", "security", "cyber", "infosec", "privacy", "ctf"],
  cloud: ["cloud", "devops", "aws", "gcp", "azure", "kubernetes", "docker", "infra"],
  devops: ["devops", "cloud", "cicd", "infra"],
  mobile: ["mobile", "android", "ios", "flutter", "react-native", "app"],
  iot: ["iot", "hardware", "robotics", "embedded", "arduino", "raspberry", "edge"],
  hardware: ["hardware", "iot", "robotics", "embedded"],
  design: ["design", "ui", "ux", "ui/ux", "figma", "product"],
  gaming: ["gaming", "game", "unity", "unreal", "3d", "ar", "vr", "xr"],
  sustainability: ["sustainability", "climate", "green", "clean", "cleantech", "energy", "esg"],
  web: ["web", "fullstack", "frontend", "backend", "react", "nextjs", "node", "saas"],
};

function tokenizeText(values: Array<string | undefined | null>): Set<string> {
  const tokens = new Set<string>();
  for (const val of values) {
    if (!val) continue;
    const raw = String(val).toLowerCase().trim();
    if (!raw) continue;
    tokens.add(raw);
    for (const part of raw.split(/[^a-z0-9+#]+/i)) {
      const cleaned = part.trim();
      if (cleaned.length >= 2) tokens.add(cleaned);
    }
  }
  return tokens;
}

function findMatchingInterests(userInterests: string[], hackTokens: Set<string>): string[] {
  const matched: string[] = [];
  for (const interest of userInterests) {
    const clean = String(interest || "").trim();
    if (!clean) continue;
    const interestTokens = tokenizeText([clean]);
    let hit = false;
    for (const tok of interestTokens) {
      if (hackTokens.has(tok)) {
        hit = true;
        break;
      }
      const synonyms = INTEREST_SYNONYMS[tok];
      if (synonyms && synonyms.some((s) => hackTokens.has(s))) {
        hit = true;
        break;
      }
    }
    if (hit) matched.push(clean);
  }
  return matched;
}

async function runInChunks<T>(items: T[], chunkSize: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    await Promise.allSettled(slice.map(fn));
  }
}

/**
 * Broadcasts Brevo emails & in-app notifications when a hackathon becomes live (`isListed: true`):
 * 1. To users following the host/organizer (`COLLECTIONS.FOLLOWS`).
 * 2. To students whose profile `interests` match the hackathon's category, themes, or technologies.
 * Idempotent per hackathon via `REMINDER_LOG/{hackathonId}_launch_broadcast`.
 */
export async function broadcastHackathonLaunchNotifications(hackathonId: string): Promise<{
  skipped?: boolean;
  followersNotified: number;
  studentsRecommended: number;
}> {
  const db = adminDb();
  const hackSnap = await db.collection(COLLECTIONS.HACKATHONS).doc(hackathonId).get();
  if (!hackSnap.exists) return { skipped: true, followersNotified: 0, studentsRecommended: 0 };

  const h = hackSnap.data() as Record<string, unknown>;
  if (h.isListed !== true || (h.status !== "published" && h.status !== "ongoing")) {
    return { skipped: true, followersNotified: 0, studentsRecommended: 0 };
  }

  const logRef = db.collection(COLLECTIONS.REMINDER_LOG).doc(`${hackathonId}_launch_broadcast`);
  const acquired = await db.runTransaction(async (tx) => {
    const existing = await tx.get(logRef);
    if (existing.exists) return false;
    tx.set(logRef, {
      hackathonId,
      type: "launch_broadcast",
      sentAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
  if (!acquired) return { skipped: true, followersNotified: 0, studentsRecommended: 0 };

  const organizerId = String(h.organizerId || "");
  const hostName = String(h.organizerName || "Host on HACKSYRA").trim();
  const hackName = String(h.name || "New Hackathon").trim();
  const tagline = String(h.tagline || "").trim();
  const slug = String(h.slug || hackathonId).trim();
  const linkUrl = `/hackathons/${slug}`;
  const modeLabel = String(h.mode || "online");
  const cityLabel = h.city ? ` (${String(h.city)})` : "";
  const computedPrize = getHackathonPrizeSummary({
    prizes: Array.isArray(h.prizes) ? (h.prizes as Record<string, unknown>[]) : undefined,
    totalPrizeInPaise: typeof h.totalPrizeInPaise === "number" ? h.totalPrizeInPaise : undefined,
    currency: typeof h.currency === "string" ? h.currency : undefined,
    hasParticipationCertificates: Boolean(h.hasParticipationCertificates),
  });
  const prizeDisplay = String(
    h.totalPrizeDisplay ||
      (computedPrize.hasCash && computedPrize.nonCashHighlight
        ? `${computedPrize.fullLabel} + ${computedPrize.nonCashHighlight}`
        : computedPrize.fullLabel !== "TBA"
          ? computedPrize.fullLabel
          : "Exciting Prizes")
  );
  const feeLabel = h.isFree === true ? "Free Entry" : "Paid Entry";

  const themes = Array.isArray(h.themes) ? (h.themes as string[]) : [];
  const technologies = Array.isArray(h.technologies) ? (h.technologies as string[]) : [];
  const searchKeywords = Array.isArray(h.searchKeywords) ? (h.searchKeywords as string[]) : [];
  const hackTokens = tokenizeText([
    String(h.category || ""),
    ...themes,
    ...technologies,
    ...searchKeywords,
    hackName,
    tagline,
  ]);

  const seenUserIds = new Set<string>();
  const seenEmails = new Set<string>();
  if (organizerId) seenUserIds.add(organizerId);

  let followersNotified = 0;
  let studentsRecommended = 0;

  // 1. Followers of this organizer
  if (organizerId) {
    const followsSnap = await db.collection(COLLECTIONS.FOLLOWS).where("targetId", "==", organizerId).get();
    const followerIds = Array.from(
      new Set(
        followsSnap.docs
          .map((d) => String((d.data() as { followerId?: string }).followerId || ""))
          .filter((uid) => uid && !seenUserIds.has(uid)),
      ),
    );

    const userDocs: FirebaseFirestore.DocumentSnapshot[] = [];
    for (let i = 0; i < followerIds.length; i += 100) {
      const refs = followerIds.slice(i, i + 100).map((uid) => db.collection(COLLECTIONS.USERS).doc(uid));
      if (refs.length) userDocs.push(...(await db.getAll(...refs)));
    }

    await runInChunks(userDocs, 10, async (doc) => {
      if (!doc.exists) return;
      const u = doc.data() as {
        email?: string;
        displayName?: string;
        notificationPrefs?: { email?: boolean };
      };
      const uid = doc.id;
      const email = String(u.email || "").trim();
      seenUserIds.add(uid);
      if (email) seenEmails.add(email.toLowerCase());

      await db
        .collection(COLLECTIONS.NOTIFICATIONS)
        .add({
          userId: uid,
          type: "announcement",
          title: `${hostName} launched a new hackathon: ${hackName}`,
          message: `You follow ${hostName}. "${hackName}" (${modeLabel}${cityLabel}) is now open on HACKSYRA!`,
          linkUrl,
          hackathonId,
          metadata: { source: "followed_host", organizerId },
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});

      if (!email || u.notificationPrefs?.email === false) return;

      const html = renderEmail({
        preheader: `${hostName} just launched ${hackName} on HACKSYRA`,
        title: `${hostName} is hosting "${hackName}"`,
        bodyHtml: `<p>Hi ${escapeHtml(u.displayName || "Builder")},</p>
          <p><strong>${escapeHtml(hostName)}</strong> — an organizer you follow on HACKSYRA — just published a new hackathon!</p>
          ${tagline ? `<p style="color:#475569;font-style:italic;">"${escapeHtml(tagline)}"</p>` : ""}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;background:#F8FBFF;border:1px solid #DCE9FF;border-radius:12px;">
            <tr><td style="padding:14px 16px;font-size:14px;line-height:1.7;color:#1E293B;">
              <strong>Format:</strong> ${escapeHtml(modeLabel)}${escapeHtml(cityLabel)}<br>
              <strong>Prize Pool:</strong> ${escapeHtml(prizeDisplay)}<br>
              <strong>Entry:</strong> ${escapeHtml(feeLabel)}
            </td></tr>
          </table>
          <p>Reserve your spot early before seats fill up.</p>`,
        cta: { label: "View Hackathon & Register", url: linkUrl },
        footerNote: `You're receiving this update because you follow ${hostName} on HACKSYRA.`,
      });

      const res = await sendEmail({
        to: email,
        subject: `New Hackathon from ${hostName}: ${hackName}`,
        replyTo: "support@innovationhacks.in",
        tag: "followed_host_hackathon",
        html,
      });
      if (res.sent) followersNotified += 1;
    });
  }

  // 2. Student interest-based recommendations
  const usersSnap = await db.collection(COLLECTIONS.USERS).limit(2000).get();
  const candidates: Array<{
    uid: string;
    email: string;
    displayName: string;
    matchedInterests: string[];
  }> = [];

  for (const doc of usersSnap.docs) {
    const uid = doc.id;
    if (seenUserIds.has(uid)) continue;
    const u = doc.data() as {
      email?: string;
      displayName?: string;
      userType?: string;
      roles?: string[];
      interests?: string[];
      notificationPrefs?: { email?: boolean };
    };

    const email = String(u.email || "").trim();
    if (!email || seenEmails.has(email.toLowerCase())) continue;
    if (u.notificationPrefs?.email === false) continue;

    const roles = Array.isArray(u.roles) ? u.roles : [];
    const isStudent = u.userType === "student" || u.userType === "user" || roles.includes("participant");
    if (!isStudent) continue;

    const interests = Array.isArray(u.interests) ? u.interests : [];
    if (!interests.length) continue;

    const matchedInterests = findMatchingInterests(interests, hackTokens);
    if (!matchedInterests.length) continue;

    seenUserIds.add(uid);
    seenEmails.add(email.toLowerCase());
    candidates.push({
      uid,
      email,
      displayName: String(u.displayName || "Builder").trim(),
      matchedInterests: matchedInterests.slice(0, 3),
    });
  }

  await runInChunks(candidates, 10, async (c) => {
    const interestText = c.matchedInterests.join(", ");
    await db
      .collection(COLLECTIONS.NOTIFICATIONS)
      .add({
        userId: c.uid,
        type: "announcement",
        title: `Recommended for you: ${hackName}`,
        message: `Matches your interests (${interestText}) · ${prizeDisplay} prize pool.`,
        linkUrl,
        hackathonId,
        metadata: { source: "interest_recommendation", interests: interestText },
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => {});

    const html = renderEmail({
      preheader: `Recommended hackathon matching your interest in ${interestText}`,
      title: `Recommended Hackathon: ${hackName}`,
      bodyHtml: `<p>Hi ${escapeHtml(c.displayName)},</p>
        <p>Based on your interests in <strong>${escapeHtml(interestText)}</strong>, we think you'll love this new hackathon on HACKSYRA:</p>
        ${tagline ? `<p style="color:#475569;font-style:italic;">"${escapeHtml(tagline)}"</p>` : ""}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;background:#F8FBFF;border:1px solid #DCE9FF;border-radius:12px;">
          <tr><td style="padding:14px 16px;font-size:14px;line-height:1.7;color:#1E293B;">
            <strong>Hosted by:</strong> ${escapeHtml(hostName)}<br>
            <strong>Format:</strong> ${escapeHtml(modeLabel)}${escapeHtml(cityLabel)}<br>
            <strong>Prize Pool:</strong> ${escapeHtml(prizeDisplay)}<br>
            <strong>Entry:</strong> ${escapeHtml(feeLabel)}
          </td></tr>
        </table>
        <p>Explore the tracks, prizes, and timeline to team up and start building.</p>`,
      cta: { label: "Explore Hackathon", url: linkUrl },
      footerNote: "You're receiving this recommendation based on your HACKSYRA profile interests.",
    });

    const res = await sendEmail({
      to: c.email,
      subject: `Recommended for You (${interestText}): ${hackName}`,
      replyTo: "support@innovationhacks.in",
      tag: "student_interest_recommendation",
      html,
    });
    if (res.sent) studentsRecommended += 1;
  });

  await logRef
    .set(
      {
        hackathonId,
        type: "launch_broadcast",
        followersNotified,
        studentsRecommended,
        completedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
    .catch(() => {});

  return { followersNotified, studentsRecommended };
}
