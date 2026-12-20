import { z } from "zod";
import { nanoid } from "nanoid";
import { adminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { COLLECTIONS, DOCS } from "@/lib/firebase/collections";
import { serverEnv } from "@/lib/env";
import { signTicket } from "@/lib/payments/razorpay";
import { toMillis } from "@/lib/domain/dates";
import { isLive } from "@/lib/domain/status";
import { route, Errors } from "@/lib/server/api";
import { notify } from "@/lib/server/notify";
import { runInBackground } from "@/lib/server/background";
import { incrementShardedCounter } from "@/lib/server/sharded-counters";
import type { Hackathon, Team } from "@/types";

const Body = z.object({
  inviteCode: z.string().trim().min(4).max(32).optional(),
  teamId: z.string().min(4).optional(),
});

export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 20, windowSec: 60, name: "team-join" } },
  async ({ user, body }) => {
    const db = adminDb();
    let teamId = body.teamId;

    if (!teamId && body.inviteCode) {
      const code = body.inviteCode.toUpperCase();
      // Fast O(1) lookup by invite code doc (zero collectionGroup index needed)
      const codeSnap = await db.collection(COLLECTIONS.TEAM_INVITE_CODES).doc(code).get();
      if (codeSnap.exists) {
        teamId = codeSnap.data()?.teamId as string | undefined;
      }
      if (!teamId) {
        // Fallback: check teamInvitations by single-field equality
        const invQ = await db.collection(COLLECTIONS.TEAM_INVITATIONS).where("inviteCode", "==", code).limit(1).get();
        if (!invQ.empty) teamId = invQ.docs[0].data().teamId as string | undefined;
      }
      if (!teamId) throw Errors.notFound("No team found with that invite code.");
    }
    if (!teamId) throw Errors.badRequest("Provide an invite code or team ID.");

    const teamRef = db.collection(COLLECTIONS.TEAMS).doc(teamId);
    const teamSnap = await teamRef.get();
    if (!teamSnap.exists) throw Errors.notFound("Team not found.");
    const team = teamSnap.data() as Team;

    if (team.memberIds.includes(user!.uid)) return { ok: true, teamId, alreadyMember: true };

    // If joining without inviteCode, team must be open/looking for members
    if (!body.inviteCode && !team.isLookingForMembers) {
      throw Errors.forbidden("This team requires an invite code to join.");
    }

    const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(team.hackathonId);
    const [hSnap, leaderRegSnap] = await Promise.all([
      hRef.get(),
      db.collection(COLLECTIONS.REGISTRATIONS).doc(`${team.hackathonId}_${team.captainId}`).get(),
    ]);
    if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
    const h = hSnap.data() as Hackathon;
    const teamDeadline = toMillis(h?.teamFormationDeadline ?? h?.submissionCloseDate);
    if (teamDeadline && Date.now() >= teamDeadline) {
      throw Errors.gone("Team formation deadline has passed.");
    }

    const regRef = db.collection(COLLECTIONS.REGISTRATIONS).doc(`${team.hackathonId}_${user!.uid}`);
    const regSnap = await regRef.get();
    const regStatus = regSnap.exists ? (regSnap.data()?.status as string | undefined) : undefined;
    const alreadyConfirmed = regSnap.exists && ["confirmed", "checked_in"].includes(regStatus ?? "");

    if (alreadyConfirmed && regSnap.data()?.teamId) {
      throw Errors.conflict("You already belong to a team in this hackathon.");
    }

    let autoRegisterUser: {
      displayName: string;
      email: string;
      college: string;
      skills: string[];
      portfolioUrl: string;
      ticketId: string;
      ticketNumber: string;
      qrCode: string | null;
    } | null = null;

    if (!alreadyConfirmed) {
      // Allow teammates invited by a registered Team Leader (via invite code / link) to join directly without registering first.
      if (!body.inviteCode) {
        throw Errors.forbidden("Register for this hackathon first before joining a team.");
      }
      if (!isLive(h.status)) {
        throw Errors.forbidden("This hackathon is not open for team joins.");
      }
      if (!h.isFree) {
        throw Errors.forbidden("This is a paid hackathon. Please complete your registration and payment before joining a team.");
      }
      if (h.requiresApproval) {
        throw Errors.forbidden("This hackathon requires organizer approval. Please submit your registration first.");
      }
      if (h.registrationCapacity != null && Number(h.registrationCount ?? 0) >= h.registrationCapacity) {
        throw Errors.conflict("This hackathon has reached full registration capacity.");
      }
      if (h.visibility && h.visibility !== "public") {
        throw Errors.forbidden("Please register directly using your event invite before joining a team.");
      }
      if (h.status === "registration_closed" || h.registrationMode === "application") {
        throw Errors.gone("Registration is closed or requires an approved application for this hackathon.");
      }
      const regOpenMs = (h.registrationOpenDate as { toMillis?: () => number } | undefined)?.toMillis?.();
      if (regOpenMs && Date.now() < regOpenMs) {
        throw Errors.conflict("Registration has not opened yet for this hackathon.");
      }
      const regCloseMs = (h.registrationCloseDate as { toMillis?: () => number } | undefined)?.toMillis?.();
      if (regCloseMs && Date.now() > regCloseMs) {
        throw Errors.gone("Registration has closed for this hackathon.");
      }
      const leaderStatus = leaderRegSnap.exists ? (leaderRegSnap.data()?.status as string | undefined) : undefined;
      if (!leaderRegSnap.exists || !["confirmed", "checked_in"].includes(leaderStatus ?? "")) {
        throw Errors.forbidden("Your team leader must complete hackathon registration before teammates can join via invite code.");
      }
      if (h.emailDomainRestrictions?.length) {
        if (!user!.emailVerified) {
          throw Errors.forbidden("Please verify your email address to join this domain-restricted hackathon.");
        }
        const email = (user!.email ?? "").toLowerCase();
        const domain = email.split("@")[1] ?? "";
        const ok = h.emailDomainRestrictions.some((d) => domain === d.toLowerCase().replace(/^@/, ""));
        if (!ok) {
          throw Errors.forbidden(`Only ${h.emailDomainRestrictions.join(", ")} email addresses are eligible.`);
        }
      }

      const userSnap = await db.collection(COLLECTIONS.USERS).doc(user!.uid).get();
      const userData = userSnap.data() ?? {};
      const ticketId = `tkt_${nanoid(12)}`;
      const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}-${nanoid(4).toUpperCase()}`;
      let qrCode: string | null = null;
      try {
        if (serverEnv.ticketQrSecret) qrCode = signTicket(ticketId);
      } catch {
        /* optional */
      }
      autoRegisterUser = {
        displayName: user!.name || (userData.displayName as string | undefined) || user!.email || "Builder",
        email: user!.email || (userData.email as string | undefined) || "",
        college: (userData.college as string | undefined) || "",
        skills: (userData.skills as string[] | undefined) ?? [],
        portfolioUrl: (userData.githubUrl as string | undefined) || "",
        ticketId,
        ticketNumber,
        qrCode,
      };
    }

    await db.runTransaction(async (tx) => {
      const hRef = db.collection(COLLECTIONS.HACKATHONS).doc(team.hackathonId);
      const [fresh, freshReg, freshH] = await Promise.all([
        tx.get(teamRef),
        tx.get(regRef),
        tx.get(hRef),
      ]);
      const t = fresh.data() as Team;
      if (t.status === "locked" || t.status === "dissolved") throw Errors.conflict(`Team is ${t.status}.`);
      if (t.memberIds.includes(user!.uid)) return;
      if (t.memberIds.length >= t.maxSize) throw Errors.conflict("This team is already full.");
      if (autoRegisterUser) {
        if (freshReg.exists && ["rejected", "cancelled", "banned"].includes(String(freshReg.data()?.status))) {
          throw Errors.forbidden("Your registration for this hackathon was declined or cancelled.");
        }
        const hData = freshH.data() as Hackathon | undefined;
        if (hData?.registrationCapacity != null && Number(hData.registrationCount ?? 0) >= hData.registrationCapacity) {
          throw Errors.conflict("This hackathon has reached full registration capacity.");
        }
      }

      const now = FieldValue.serverTimestamp();
      const nextMembers = [...t.memberIds, user!.uid];
      tx.update(teamRef, {
        memberIds: nextMembers,
        status: nextMembers.length >= t.maxSize ? "complete" : "forming",
        updatedAt: now,
      });

      if (autoRegisterUser) {
        const regId = `${t.hackathonId}_${user!.uid}`;
        tx.set(regRef, {
          id: regId,
          hackathonId: t.hackathonId,
          hackathonName: h.name,
          hackathonSlug: h.slug,
          organizerId: h.organizerId,
          userId: user!.uid,
          userName: autoRegisterUser.displayName,
          userEmail: autoRegisterUser.email,
          userPhone: "",
          college: autoRegisterUser.college,
          skills: autoRegisterUser.skills,
          portfolioUrl: autoRegisterUser.portfolioUrl,
          participationMode: "team",
          trackId: leaderRegSnap.data()?.trackId ?? null,
          trackName: leaderRegSnap.data()?.trackName ?? null,
          tierId: null,
          status: "confirmed",
          registrationType: "team_member",
          teamId,
          teamName: t.name,
          joinedViaInviteCode: body.inviteCode?.trim().toUpperCase() ?? null,
          ticketId: autoRegisterUser.ticketId,
          answers: {},
          statusHistory: [
            {
              status: "confirmed",
              timestamp: Timestamp.now(),
              note: `Joined team "${t.name}" via leader invite code`,
            },
          ],
          createdAt: now,
          updatedAt: now,
        });
        tx.set(db.collection(COLLECTIONS.TICKETS).doc(autoRegisterUser.ticketId), {
          id: autoRegisterUser.ticketId,
          ticketNumber: autoRegisterUser.ticketNumber,
          registrationId: regId,
          hackathonId: t.hackathonId,
          hackathonName: h.name,
          hackathonSlug: h.slug,
          organizerId: h.organizerId,
          userId: user!.uid,
          attendeeName: autoRegisterUser.displayName,
          attendeeEmail: autoRegisterUser.email,
          tierId: null,
          tierName: "Team Member Pass",
          status: "active",
          qrCode: autoRegisterUser.qrCode,
          createdAt: now,
          updatedAt: now,
        });
        if (h.registrationCapacity != null) {
          tx.update(hRef, { registrationCount: FieldValue.increment(1), updatedAt: now });
        }
        tx.set(
          db.collection(COLLECTIONS.USERS).doc(user!.uid),
          { hackathonsJoined: FieldValue.increment(1), updatedAt: now },
          { merge: true }
        );
      } else {
        tx.update(regRef, {
          teamId,
          teamName: t.name,
          participationMode: "team",
          registrationType: "team_member",
          updatedAt: now,
        });
      }

      if (t.projectId) {
        tx.update(db.collection(COLLECTIONS.PROJECTS).doc(t.projectId), {
          memberIds: FieldValue.arrayUnion(user!.uid),
          updatedAt: now,
        });
      }
    });

    // Mark matching pending team invitations accepted only for verified emails
    if (user!.email && user!.emailVerified) {
      const myInvs = await db
        .collection(COLLECTIONS.TEAM_INVITATIONS)
        .where("inviteeEmail", "==", user!.email.toLowerCase())
        .get()
        .catch(() => null);
      if (myInvs) {
        const batch = db.batch();
        let changed = 0;
        myInvs.docs.forEach((d) => {
          const data = d.data();
          if (data.teamId === teamId && data.status === "pending") {
            batch.update(d.ref, { status: "accepted", inviteeId: user!.uid, updatedAt: FieldValue.serverTimestamp() });
            changed++;
          }
        });
        if (changed > 0) await batch.commit().catch(() => {});
      }
    }

    if (autoRegisterUser) {
      const registeredInfo = autoRegisterUser;
      runInBackground("team-join-auto-registration-side-effects", async () => {
        const counterTasks: Promise<unknown>[] = [
          incrementShardedCounter(COLLECTIONS.STATS, DOCS.PLATFORM_STATS, { totalRegistrations: 1 }),
        ];
        if (h.registrationCapacity == null) {
          counterTasks.push(incrementShardedCounter(COLLECTIONS.HACKATHONS, team.hackathonId, { registrationCount: 1 }));
        }
        await Promise.allSettled([
          ...counterTasks,
          notify({
            userId: user!.uid,
            type: "registration_confirmed",
            title: `Joined team "${team.name}" in ${h.name}!`,
            message: `Your team member pass (${registeredInfo.ticketNumber}) is confirmed — no separate registration needed.`,
            linkUrl: `/hackathons/${h.slug}/register`,
            hackathonId: team.hackathonId,
          }),
        ]);
      });
    }

    await notify({
      userId: team.captainId,
      type: "team_accepted",
      title: `New teammate joined ${team.name}`,
      message: `${user!.name || user!.email} joined your team.`,
      linkUrl: `/hackathons/${h.slug}/register`,
      hackathonId: team.hackathonId,
    });

    return {
      ok: true,
      teamId,
      autoRegistered: Boolean(autoRegisterUser),
      hackathonId: team.hackathonId,
      hackathonSlug: h.slug,
    };
  }
);

