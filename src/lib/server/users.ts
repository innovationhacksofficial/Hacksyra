import "server-only";
import { adminAuth, adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";
import { serverEnv } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { welcomeEmail } from "@/lib/email/templates";
import { notify } from "@/lib/server/notify";
import { Errors } from "@/lib/server/api";
import type { AccountType, Hackathon, JudgeInvite, UserRole } from "@/types";

export function sanitizeUsername(raw: string): string {
  const base = raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/@.*$/, "")
    .replace(/[^a-z0-9_]+/g, "")
    .slice(0, 20);
  return base.length >= 3 ? base : `builder${base}`;
}

/** Sets the role custom claim and mirrors it into users/{uid}.roles (for admin queries). */
export async function setUserRole(uid: string, role: UserRole): Promise<void> {
  const rec = await adminAuth().getUser(uid);
  await adminAuth().setCustomUserClaims(uid, { ...(rec.customClaims ?? {}), role });
  const roles = isAdminRole(role) ? [role] : Array.from(new Set(["participant", role]));
  await adminDb()
    .collection(COLLECTIONS.USERS)
    .doc(uid)
    .set({ roles, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  if (isAdminRole(role)) {
    await adminDb()
      .collection(COLLECTIONS.USER_PROFILES)
      .doc(uid)
      .set({ isPublic: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
}

/** Grants "organizer" if the user is still a plain participant (never downgrades admins). */
export async function ensureOrganizerRole(uid: string): Promise<void> {
  const rec = await adminAuth().getUser(uid);
  const current = normalizeRole(rec.customClaims?.role);
  if (current === "participant") await setUserRole(uid, "organizer");
}

/**
 * Idempotently creates users/{uid}, userProfiles/{uid} and a unique usernames/{username} lock.
 * Applies ADMIN_EMAILS bootstrap (verified emails only). Returns the resulting role.
 */
export async function bootstrapUser(params: {
  uid: string;
  requestedRole?: "participant" | "organizer" | "judge";
  userType?: AccountType;
  displayName?: string;
  username?: string;
}): Promise<{ role: UserRole; created: boolean; username: string }> {
  const db = adminDb();
  const auth = adminAuth();
  const rec = await auth.getUser(params.uid);
  const email = (rec.email ?? "").toLowerCase();
  const displayName = (params.displayName || rec.displayName || email.split("@")[0] || "Builder").slice(0, 80);

  let role = normalizeRole(rec.customClaims?.role);
  const isBootstrapAdmin = email && rec.emailVerified && serverEnv.adminEmails.includes(email);
  if (isBootstrapAdmin && role !== "super_admin") role = "super_admin";
  else if (!rec.customClaims?.role) {
    // Never allow self-assigning privileged "judge" role during signup; judge access is granted via invite or admin.
    role = params.requestedRole === "organizer" ? "organizer" : "participant";
  }

  const adminAccount = isAdminRole(role);
  const roles: UserRole[] = adminAccount
    ? [role]
    : role === "judge"
      ? ["judge"]
      : Array.from(new Set(["participant", role]));
  const explicitUserType = adminAccount || params.userType === "judge" ? undefined : params.userType;
  const defaultUserType: AccountType | undefined = adminAccount
    ? undefined
    : explicitUserType ?? (role === "organizer" ? "organizer" : "student");

  const userRef = db.collection(COLLECTIONS.USERS).doc(params.uid);
  const profileRef = db.collection(COLLECTIONS.USER_PROFILES).doc(params.uid);
  const requestedUsername = params.username?.trim().replace(/^@+/, "").toLowerCase();
  if (requestedUsername && !/^[a-z0-9_]{3,20}$/.test(requestedUsername)) {
    throw Errors.badRequest("Username must be 3–20 characters using lowercase letters, numbers, or underscores.");
  }
  const base = sanitizeUsername(displayName || email);

  const result = await db.runTransaction(async (tx) => {
    const existing = await tx.get(userRef);
    if (existing.exists) {
      const data = existing.data() as { username?: string; userType?: AccountType; roles?: UserRole[] };
      const existingRoles = Array.isArray(data.roles) && data.roles.length > 0 ? data.roles : roles;
      const preservedRoles = adminAccount ? [role] : existingRoles;
      const nextUserType = adminAccount ? undefined : data.userType ?? explicitUserType ?? defaultUserType;
      tx.set(
        userRef,
        {
          roles: preservedRoles,
          ...(adminAccount ? { onboardingComplete: true } : nextUserType ? { userType: nextUserType } : {}),
          lastActiveAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      if (adminAccount) {
        tx.set(profileRef, { isPublic: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      } else if (nextUserType) {
        tx.set(profileRef, { userType: nextUserType, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      return { created: false, username: data.username ?? base };
    }

    // Reserve explicit unique username when provided, or find a free one
    let username = requestedUsername || base;
    if (requestedUsername) {
      const lock = await tx.get(db.collection(COLLECTIONS.USERNAMES).doc(requestedUsername));
      if (lock.exists) {
        throw Errors.conflict(`@${requestedUsername} is already taken. Please choose a unique username.`);
      }
      username = requestedUsername;
    } else {
      for (let i = 0; i < 6; i++) {
        const candidate = i === 0 ? base : `${base}${Math.floor(1000 + Math.random() * 9000)}`;
        const lock = await tx.get(db.collection(COLLECTIONS.USERNAMES).doc(candidate));
        if (!lock.exists) {
          username = candidate;
          break;
        }
        if (i === 5) username = `${base}${Date.now().toString(36)}`;
      }
    }

    const now = FieldValue.serverTimestamp();
    tx.set(db.collection(COLLECTIONS.USERNAMES).doc(username), { uid: params.uid, createdAt: now });
    tx.set(userRef, {
      uid: params.uid,
      email,
      displayName,
      username,
      photoURL: rec.photoURL ?? null,
      emailVerified: rec.emailVerified,
      roles,
      ...(defaultUserType ? { userType: defaultUserType } : {}),
      skills: [],
      interests: [],
      languages: [],
      portfolioLinks: [],
      onboardingComplete: adminAccount,
      isActive: true,
      isBanned: false,
      lookingForTeam: false,
      followersCount: 0,
      followingCount: 0,
      hackathonsJoined: 0,
      projectsPublished: 0,
      notificationPrefs: { email: true, reminders: true, marketing: false },
      createdAt: now,
      updatedAt: now,
      lastActiveAt: now,
    });
    tx.set(profileRef, {
      uid: params.uid,
      username,
      displayName,
      photoURL: rec.photoURL ?? null,
      ...(defaultUserType ? { userType: defaultUserType } : {}),
      skills: [],
      technologies: [],
      interests: [],
      socialLinks: [],
      featuredProjects: [],
      hackathonsJoined: 0,
      projectsPublished: 0,
      achievements: [],
      visibility: { email: "private", country: "public", college: "public", skills: "public" },
      isPublic: !adminAccount,
      lookingForTeam: false,
      updatedAt: now,
    });
    tx.set(
      db.collection(COLLECTIONS.STATS).doc(DOCS.PLATFORM_STATS),
      { users: FieldValue.increment(1), updatedAt: now },
      { merge: true }
    );
    return { created: true, username };
  });

  if (normalizeRole(rec.customClaims?.role) !== role || !rec.customClaims?.role) {
    await auth.setCustomUserClaims(params.uid, { ...(rec.customClaims ?? {}), role });
  }

  if (result.created && email) {
    const mail = welcomeEmail({ name: displayName, role, username: result.username });
    void sendEmail({ to: email, subject: mail.subject, html: mail.html, tag: "welcome" });

    // Only auto-claim pending judge invites when the user's email address is verified.
    const invitedSnap = rec.emailVerified
      ? await db.collection(COLLECTIONS.HACKATHONS).where("judgeEmails", "array-contains", email).get().catch(() => null)
      : null;
    if (invitedSnap && !invitedSnap.empty) {
      for (const hDoc of invitedSnap.docs) {
        const hData = hDoc.data() as Hackathon;
        const updatedInvites: JudgeInvite[] = (hData.judgeInvites ?? []).map((j) =>
          j.email?.trim().toLowerCase() === email ? { ...j, uid: params.uid, status: "accepted" } : j
        );
        await hDoc.ref
          .update({
            judgeInvites: updatedInvites,
            judgeUids: FieldValue.arrayUnion(params.uid),
          })
          .catch(() => {});
        await notify({
          userId: params.uid,
          type: "judge_invitation",
          title: `You've been invited as a judge for ${hData.name || "a hackathon"}`,
          message: "Open the Judge Portal to view submissions and start judging.",
          linkUrl: `/judge?hackathonId=${encodeURIComponent(hDoc.id)}`,
          hackathonId: hDoc.id,
        }).catch(() => {});
      }
    }
  }

  return { role, ...result };
}

