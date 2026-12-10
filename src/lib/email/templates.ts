import { renderEmail, escapeHtml } from "./layout";
import { formatMoney } from "@/lib/domain/money";

export function welcomeEmail(opts: { name: string; role: string; username: string }) {
  const isOrganizer = opts.role === "organizer";
  return {
    subject: "Welcome to HACKSYRA — You're in!",
    html: renderEmail({
      preheader: `Your @${opts.username} builder profile is live on HACKSYRA.`,
      title: `Welcome aboard, ${opts.name}!`,
      bodyHtml: `<p>Your HACKSYRA account (<strong>@${escapeHtml(opts.username)}</strong>) is ready.</p>
<p>${
        isOrganizer
          ? "Complete your one-time organizer verification in Organizer → Profile & Payouts, then launch hackathons anytime with autosave, Razorpay checkout, QR check-in, judging rubrics, and verifiable certificates."
          : "Explore live hackathons across India and globally, form teams, publish project showcases, and earn verifiable credentials."
      }</p>`,
      cta: {
        label: isOrganizer ? "Open Organizer Console" : "Explore Hackathons",
        url: isOrganizer ? "/organizer/settings" : "/hackathons",
      },
    }),
  };
}

export function contactConfirmationEmail(opts: { name: string; subject: string }) {
  return {
    subject: `We received your message: ${opts.subject}`,
    html: renderEmail({
      title: "Thanks for reaching out to HACKSYRA",
      bodyHtml: `<p>Hi ${escapeHtml(opts.name)},</p>
<p>Our Innovation Hacks support team received your inquiry regarding <strong>${escapeHtml(opts.subject)}</strong> and will reply shortly.</p>`,
      cta: { label: "Visit Help Center", url: "/help" },
    }),
  };
}

export function paymentReceiptEmail(opts: { name: string; orderNumber: string; amountFormatted: string; hackathonName: string }) {
  return {
    subject: `Receipt ${opts.orderNumber} — ${opts.amountFormatted}`,
    html: renderEmail({
      title: "Payment Receipt",
      bodyHtml: `<p>Hi ${escapeHtml(opts.name)},</p>
<p>We received your payment of <strong>${escapeHtml(opts.amountFormatted)}</strong> for <strong>${escapeHtml(opts.hackathonName)}</strong> (Order <code>${escapeHtml(opts.orderNumber)}</code>).</p>`,
      cta: { label: "View Payment History", url: "/dashboard/payments" },
    }),
  };
}

export function deadlineReminderEmail(opts: { hackathonName: string; slug: string; windowLabel: string; deadlineLabel: string }) {
  return {
    subject: `Reminder: ${opts.hackathonName} deadline in ${opts.windowLabel}`,
    html: renderEmail({
      title: `${opts.windowLabel} left for ${opts.hackathonName}`,
      bodyHtml: `<p>Your ${escapeHtml(opts.deadlineLabel)} deadline closes in <strong>${escapeHtml(opts.windowLabel)}</strong>. Lock in your team and submit your project before the cutoff.</p>`,
      cta: { label: "Open Submissions", url: `/hackathons/${opts.slug}` },
    }),
  };
}

export type RegistrationCongratsInput = {
  participantName: string;
  hackathonName: string;
  hackathonSlug: string;
  ticketNumber?: string;
  tierName?: string;
  amountPaidPaise?: number;
  currency?: string;
  orderNumber?: string;
  trackName?: string;
  status: "confirmed" | "waitlisted" | "pending_approval";
};

export function buildRegistrationCongratsEmail(input: RegistrationCongratsInput) {
  const name = escapeHtml(input.participantName || "Builder");
  const event = escapeHtml(input.hackathonName || "Hackathon");
  const isConfirmed = input.status === "confirmed";
  const isWaitlisted = input.status === "waitlisted";

  const subject = isConfirmed
    ? `🎉 Congratulations! You're registered for ${input.hackathonName}`
    : isWaitlisted
      ? `Waitlist confirmation: ${input.hackathonName}`
      : `Application received: ${input.hackathonName}`;

  const summaryRows: string[] = [];
  if (input.ticketNumber) summaryRows.push(`<tr><td style="padding:6px 0;color:#64748B;">Ticket Number</td><td style="padding:6px 0;font-weight:700;color:#1565D8;font-family:monospace;">${escapeHtml(input.ticketNumber)}</td></tr>`);
  if (input.tierName) summaryRows.push(`<tr><td style="padding:6px 0;color:#64748B;">Pass</td><td style="padding:6px 0;font-weight:600;color:#0F172A;">${escapeHtml(input.tierName)}</td></tr>`);
  if (typeof input.amountPaidPaise === "number") {
    summaryRows.push(
      `<tr><td style="padding:6px 0;color:#64748B;">Amount Paid</td><td style="padding:6px 0;font-weight:700;color:#059669;">${
        input.amountPaidPaise === 0 ? "Free Pass (₹0)" : escapeHtml(formatMoney(input.amountPaidPaise, input.currency || "INR"))
      }</td></tr>`
    );
  }
  if (input.orderNumber) summaryRows.push(`<tr><td style="padding:6px 0;color:#64748B;">Order ID</td><td style="padding:6px 0;font-family:monospace;color:#334155;">${escapeHtml(input.orderNumber)}</td></tr>`);
  if (input.trackName) summaryRows.push(`<tr><td style="padding:6px 0;color:#64748B;">Selected Track</td><td style="padding:6px 0;font-weight:600;color:#0F172A;">${escapeHtml(input.trackName)}</td></tr>`);

  const summaryBox = summaryRows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;padding:14px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;font-size:14px;">${summaryRows.join("")}</table>`
    : "";

  const nextStepsHtml = isConfirmed
    ? `<div style="margin-top:20px;padding:16px;background:#EEF4FF;border:1px solid #DCE9FF;border-radius:12px;">
        <p style="margin:0 0 10px;font-weight:700;color:#0F172A;font-size:15px;">What happens next — Your Hackathon Roadmap</p>
        <ol style="margin:0;padding-left:18px;color:#334155;font-size:14px;line-height:1.7;">
          <li><strong>Create or Join a Team:</strong> Open your hackathon pass page or <em>Dashboard → Teams</em> to generate a team invite code and invite teammates by email.</li>
          <li><strong>Watch Live Organizer Updates:</strong> Announcements, schedule changes, and Q&amp;A sync live in real time on the hackathon page and in your notification bell.</li>
          <li><strong>Build &amp; Submit Your Project:</strong> Submit your GitHub repository, live demo link, and walkthrough from <em>Dashboard → Submissions</em> before the deadline.</li>
          <li><strong>Check In &amp; Earn Certificates:</strong> Present your QR Ticket at check-in and download your verified certificate after judging finishes.</li>
        </ol>
      </div>`
    : isWaitlisted
      ? `<p>Capacity is currently full, so you've been added to the priority waitlist. We'll notify and email you automatically the moment a spot opens up.</p>`
      : `<p>Your registration application has been received and sent to the organizer for review. You'll receive your confirmation &amp; QR pass as soon as they approve it.</p>`;

  const intro = isConfirmed
    ? `<p><strong>Congratulations, ${name}!</strong> Your spot for <strong>${event}</strong> is officially confirmed and your QR check-in pass is ready.</p>`
    : `<p>Hi <strong>${name}</strong>, thanks for registering for <strong>${event}</strong>!</p>`;

  return {
    subject,
    title: isConfirmed ? `🎉 Congratulations! You're in for ${input.hackathonName}` : subject,
    bodyHtml: `${intro}${summaryBox}${nextStepsHtml}`,
    cta: {
      label: isConfirmed ? "Open QR Pass & Setup Team" : "View Registration Status",
      url: `/hackathons/${input.hackathonSlug}/register`,
    },
  };
}

function formatStarterKitInline(escapedLine: string): string {
  return escapedLine
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" style="color:#1565D8;font-weight:600;text-decoration:underline;">$1</a>'
    )
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

export function renderStarterKitContentHtml(
  rawContent: string,
  vars: {
    hackathonName: string;
    participantName: string;
    whatsappUrl?: string;
    discordUrl?: string;
  }
): string {
  const replaced = rawContent
    .replace(/\{\{\s*Hackathon Name\s*\}\}/gi, vars.hackathonName || "Hackathon")
    .replace(/\{\{\s*Participant Name\s*\}\}/gi, vars.participantName || "Innovator")
    .replace(/\{\{\s*WhatsApp Link\s*\}\}/gi, vars.whatsappUrl || "")
    .replace(/\{\{\s*Discord Link\s*\}\}/gi, vars.discordUrl || "");

  const blocks = replaced
    .trim()
    .split(/\n{2,}/)
    .filter((b) => b.trim().length > 0);

  if (blocks.length === 0) return "";

  return blocks
    .map((block) => {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const isBullet = lines.every((l) => /^[-*•]\s+/.test(l));
      const isOrdered = lines.every((l) => /^\d+\.\s+/.test(l));
      if (isBullet) {
        const items = lines
          .map((l) => `<li>${formatStarterKitInline(escapeHtml(l.replace(/^[-*•]\s+/, "")))}</li>`)
          .join("");
        return `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.7;">${items}</ul>`;
      }
      if (isOrdered) {
        const items = lines
          .map((l) => `<li>${formatStarterKitInline(escapeHtml(l.replace(/^\d+\.\s+/, "")))}</li>`)
          .join("");
        return `<ol style="margin:0 0 14px;padding-left:20px;line-height:1.7;">${items}</ol>`;
      }
      const joined = lines.map((l) => formatStarterKitInline(escapeHtml(l))).join("<br />");
      return `<p style="margin:0 0 14px;line-height:1.7;color:#0F172A;">${joined}</p>`;
    })
    .join("");
}

export function buildStarterKitRegistrationEmail(
  input: RegistrationCongratsInput & {
    starterKitSubject: string;
    starterKitContent: string;
    whatsappUrl?: string;
    discordUrl?: string;
  }
) {
  const base = buildRegistrationCongratsEmail(input);
  const cleanEvent = input.hackathonName?.trim() || "Hackathon";
  const cleanSubj = input.starterKitSubject?.trim() || "Registration Confirmed – Welcome Aboard!";
  const subject = cleanSubj.toLowerCase().includes(cleanEvent.toLowerCase())
    ? cleanSubj
    : `${cleanEvent} — ${cleanSubj}`;

  const customHtml = renderStarterKitContentHtml(input.starterKitContent, {
    hackathonName: cleanEvent,
    participantName: input.participantName || "Innovator",
    whatsappUrl: input.whatsappUrl,
    discordUrl: input.discordUrl,
  });

  const summaryRows: string[] = [];
  if (input.ticketNumber) summaryRows.push(`<tr><td style="padding:5px 0;color:#64748B;">Ticket Number</td><td style="padding:5px 0;font-weight:700;color:#1565D8;font-family:monospace;">${escapeHtml(input.ticketNumber)}</td></tr>`);
  if (input.tierName) summaryRows.push(`<tr><td style="padding:5px 0;color:#64748B;">Pass</td><td style="padding:5px 0;font-weight:600;color:#0F172A;">${escapeHtml(input.tierName)}</td></tr>`);
  if (typeof input.amountPaidPaise === "number") {
    summaryRows.push(
      `<tr><td style="padding:5px 0;color:#64748B;">Amount Paid</td><td style="padding:5px 0;font-weight:700;color:#059669;">${
        input.amountPaidPaise === 0 ? "Free Pass (₹0)" : escapeHtml(formatMoney(input.amountPaidPaise, input.currency || "INR"))
      }</td></tr>`
    );
  }
  if (input.orderNumber) summaryRows.push(`<tr><td style="padding:5px 0;color:#64748B;">Order ID</td><td style="padding:5px 0;font-family:monospace;color:#334155;">${escapeHtml(input.orderNumber)}</td></tr>`);
  const summaryBox = summaryRows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;padding:14px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;font-size:14px;">${summaryRows.join("")}</table>`
    : "";

  return {
    subject,
    title: `${cleanEvent} — Starter Kit`,
    bodyHtml: `${customHtml}${summaryBox}`,
    cta: base.cta,
  };
}

export function judgeAddedEmail(opts: {
  judgeName: string;
  hackathonId?: string;
  hackathonName: string;
  organizerName?: string;
  company?: string;
  judgingStartFormatted?: string;
  judgingEndFormatted?: string;
  criteriaNames?: string[];
}) {
  const event = escapeHtml(opts.hackathonName || "HACKSYRA Hackathon");
  const windowHtml = opts.judgingStartFormatted
    ? `<p><strong>Judging Window:</strong> ${escapeHtml(opts.judgingStartFormatted)}${
        opts.judgingEndFormatted ? ` – ${escapeHtml(opts.judgingEndFormatted)}` : ""
      }</p>`
    : "";
  const criteriaHtml =
    opts.criteriaNames && opts.criteriaNames.length > 0
      ? `<p><strong>Judging Criteria:</strong> ${opts.criteriaNames.map(escapeHtml).join(", ")}</p>`
      : "";
  const judgeUrl = opts.hackathonId ? `/judge?hackathonId=${encodeURIComponent(opts.hackathonId)}` : "/judge";

  return {
    subject: `Approved as Judge: ${opts.hackathonName || "HACKSYRA Hackathon"}`,
    html: renderEmail({
      preheader: `You've been approved and added to the judging panel for ${opts.hackathonName || "a hackathon"}.`,
      title: `You're approved to judge ${opts.hackathonName || "a HACKSYRA Hackathon"}`,
      bodyHtml: `<p>Hi <strong>${escapeHtml(opts.judgeName)}</strong>,</p>
<p><strong>${escapeHtml(opts.organizerName || "The organizing team")}</strong> added you${
        opts.company ? ` (${escapeHtml(opts.company)})` : ""
      } to the official Judging Panel for <strong>${event}</strong> on HACKSYRA.</p>
${windowHtml}
${criteriaHtml}
<p>Your Judge Portal is now unlocked — open it anytime to view submitted projects and evaluate entries using the judging rubric.</p>`,
      cta: { label: "Open Judge Portal & View Submissions", url: judgeUrl },
    }),
  };
}

export function judgingPeriodStartedEmail(opts: {
  recipientName: string;
  recipientRole: "judge" | "manager";
  hackathonId?: string;
  hackathonName: string;
  judgingStartFormatted?: string;
  judgingEndFormatted?: string;
}) {
  const isJudge = opts.recipientRole === "judge";
  const event = escapeHtml(opts.hackathonName || "Hackathon");
  const endLine = opts.judgingEndFormatted
    ? `<p><strong>Judging Closes:</strong> ${escapeHtml(opts.judgingEndFormatted)}</p>`
    : "";
  const judgeUrl = opts.hackathonId ? `/judge?hackathonId=${encodeURIComponent(opts.hackathonId)}` : "/judge";
  const orgUrl = opts.hackathonId ? `/organizer/judging?hackathonId=${encodeURIComponent(opts.hackathonId)}` : "/organizer/judging";
  return {
    subject: `Judging Period Started: ${opts.hackathonName}`,
    html: renderEmail({
      preheader: `Judging is now open for ${opts.hackathonName}.`,
      title: `Judging is now open for ${opts.hackathonName}`,
      bodyHtml: `<p>Hi <strong>${escapeHtml(opts.recipientName)}</strong>,</p>
<p>The judging period for <strong>${event}</strong> has officially started${
        opts.judgingStartFormatted ? ` (${escapeHtml(opts.judgingStartFormatted)})` : ""
      }.</p>
${endLine}
<p>${
        isJudge
          ? "Click below to view all submitted projects, inspect demos, GitHub repos, and tech stacks, and score each project with the judging rubric."
          : "All assigned judges and managers have been notified. Track live evaluation progress and publish winners from your Organizer Judging Console."
      }</p>`,
      cta: {
        label: isJudge ? "Start Judging Now" : "Open Judging Console",
        url: isJudge ? judgeUrl : orgUrl,
      },
    }),
  };
}

export function judgePermissionRequestEmail(opts: {
  organizerName: string;
  hackathonId: string;
  hackathonName: string;
  judgeName: string;
  judgeEmail: string;
  expertise?: string;
  linkedinUrl?: string;
  note?: string;
}) {
  const event = escapeHtml(opts.hackathonName || "Hackathon");
  const detailsRows = [
    `<tr><td style="padding:6px 0;color:#64748B;">Candidate</td><td style="padding:6px 0;font-weight:700;color:#0F172A;">${escapeHtml(opts.judgeName)}</td></tr>`,
    `<tr><td style="padding:6px 0;color:#64748B;">Email</td><td style="padding:6px 0;font-family:monospace;color:#1565D8;">${escapeHtml(opts.judgeEmail)}</td></tr>`,
  ];
  if (opts.expertise) {
    detailsRows.push(
      `<tr><td style="padding:6px 0;color:#64748B;">Role / Expertise</td><td style="padding:6px 0;font-weight:600;color:#0F172A;">${escapeHtml(opts.expertise)}</td></tr>`
    );
  }
  if (opts.linkedinUrl) {
    detailsRows.push(
      `<tr><td style="padding:6px 0;color:#64748B;">LinkedIn / Profile</td><td style="padding:6px 0;color:#1565D8;">${escapeHtml(opts.linkedinUrl)}</td></tr>`
    );
  }
  const noteBlock = opts.note
    ? `<div style="margin:14px 0;padding:12px 14px;background:#EEF4FF;border-left:4px solid #1565D8;border-radius:8px;color:#1E293B;font-size:14px;">${escapeHtml(opts.note)}</div>`
    : "";

  return {
    subject: `Judge Permission Request: ${opts.judgeName} for ${opts.hackathonName}`,
    html: renderEmail({
      preheader: `${opts.judgeName} requested permission to judge ${opts.hackathonName}.`,
      title: `New Judge Request for ${opts.hackathonName}`,
      bodyHtml: `<p>Hi <strong>${escapeHtml(opts.organizerName || "Organizer")}</strong>,</p>
<p><strong>${escapeHtml(opts.judgeName)}</strong> is seeking permission to join the judging panel for <strong>${event}</strong>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;padding:12px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;font-size:14px;">${detailsRows.join("")}</table>
${noteBlock}
<p>Review their details and approve or decline with one click from your Organizer Judging Console.</p>`,
      cta: {
        label: "Review Judge Request",
        url: `/organizer/judging?hackathonId=${encodeURIComponent(opts.hackathonId)}`,
      },
    }),
  };
}

export function teamInvitationEmail(opts: {
  inviterName: string;
  teamName: string;
  hackathonName?: string;
  hackathonSlug?: string;
  inviteCode: string;
  origin?: string;
}) {
  const cleanOrigin = opts.origin?.replace(/\/$/, "");
  const joinPath = opts.hackathonSlug
    ? `/hackathons/${encodeURIComponent(opts.hackathonSlug)}/register?code=${encodeURIComponent(opts.inviteCode)}`
    : `/dashboard/teams?code=${encodeURIComponent(opts.inviteCode)}`;
  const ctaUrl = cleanOrigin ? `${cleanOrigin}${joinPath}` : joinPath;
  const eventLabel = opts.hackathonName?.trim() || "a HACKSYRA Hackathon";

  return {
    subject: `Team Invite: Join "${opts.teamName}" for ${eventLabel}`,
    html: renderEmail({
      preheader: `${opts.inviterName} invited you to join team "${opts.teamName}" for ${eventLabel}.`,
      title: `You're invited to join "${opts.teamName}"`,
      bodyHtml: `<p><strong>${escapeHtml(opts.inviterName)}</strong> invited you to team up in <strong>${escapeHtml(
        opts.teamName
      )}</strong> for <strong>${escapeHtml(eventLabel)}</strong> on HACKSYRA.</p>
<div style="margin:18px 0;padding:16px;background:#EEF4FF;border:1px solid #B3D1FF;border-radius:12px;text-align:center;">
  <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#475569;margin-bottom:6px;">Team Invite Code</div>
  <div style="font-family:monospace;font-size:24px;font-weight:800;letter-spacing:4px;color:#1565D8;">${escapeHtml(
    opts.inviteCode
  )}</div>
</div>
<p style="font-size:14px;color:#334155;">Click below to accept your invitation, confirm your registration for <strong>${escapeHtml(
        eventLabel
      )}</strong> (if you haven&apos;t yet), and enter the code above to join your team automatically.</p>`,
      cta: {
        label: "Accept Invite & Join Team",
        url: ctaUrl,
      },
    }),
  };
}
