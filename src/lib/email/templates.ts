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
