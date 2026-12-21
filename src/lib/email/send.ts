import "server-only";
import { Resend } from "resend";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isBrevoConfigured, isResendConfigured, serverEnv } from "@/lib/env";

let resend: Resend | null = null;

export type EmailAttachment = { name: string; contentBase64: string };

export type SendEmailInput = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  tag?: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
};

export type SendEmailResult = { sent: boolean; id?: string; reason?: string; provider?: "brevo" | "resend" | "none" };

const VERIFIED_BREVO_FALLBACK_EMAIL = "contact@innovationhacks.in";

function parseSender(raw: string, fallbackName: string): { name: string; email: string } {
  const match = raw.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^["']|["']$/g, "").trim() || fallbackName,
      email: match[2].trim(),
    };
  }
  return { name: fallbackName, email: raw.trim() };
}

function resolveBrevoSender(): { name: string; email: string } {
  const explicitEmail = serverEnv.brevoSenderEmail.trim();
  const name = serverEnv.brevoSenderName.trim() || "Innovation Hacks (HACKSYRA)";
  if (explicitEmail) return { name, email: explicitEmail };

  const parsedFrom = parseSender(serverEnv.emailFrom, name);
  if (parsedFrom.email && !parsedFrom.email.endsWith("@resend.dev")) {
    return parsedFrom;
  }
  const resendFallback = process.env.RESEND_FROM_EMAIL?.trim();
  if (resendFallback) return { name, email: resendFallback };
  return { name, email: VERIFIED_BREVO_FALLBACK_EMAIL };
}

async function sendViaBrevo(
  sender: { name: string; email: string },
  to: string[],
  input: SendEmailInput
): Promise<SendEmailResult> {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": serverEnv.brevoApiKey.trim(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender,
      to: to.map((email) => ({ email })),
      subject: input.subject,
      htmlContent: input.html,
      ...(input.text ? { textContent: input.text } : {}),
      ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {}),
      ...(input.tag ? { tags: [input.tag.replace(/[^a-zA-Z0-9_-]/g, "_")] } : {}),
      ...(input.attachments?.length
        ? { attachment: input.attachments.map((a) => ({ name: a.name, content: a.contentBase64 })) }
        : {}),
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
  return res.ok
    ? { sent: true, id: json.messageId, provider: "brevo" }
    : { sent: false, reason: json.message || `Brevo HTTP ${res.status}`, provider: "brevo" };
}

/**
 * Sends a transactional email via Brevo (primary when BREVO_API_KEY is set) or
 * Resend (fallback). When neither provider is configured, logs to `emailLog`
 * with status "not_configured" and returns `{ sent: false }`.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const to = Array.isArray(input.to) ? input.to.map((e) => e.trim()).filter(Boolean) : [input.to.trim()].filter(Boolean);
  if (!to.length) return { sent: false, reason: "no_recipient", provider: "none" };

  let result: SendEmailResult = { sent: false, reason: "not_configured", provider: "none" };

  if (isBrevoConfigured()) {
    try {
      const primarySender = resolveBrevoSender();
      result = await sendViaBrevo(primarySender, to, input);

      // If primary sender was rejected by Brevo, retry once with verified sender contact@innovationhacks.in
      if (!result.sent && primarySender.email.toLowerCase() !== VERIFIED_BREVO_FALLBACK_EMAIL) {
        result = await sendViaBrevo(
          { name: primarySender.name, email: VERIFIED_BREVO_FALLBACK_EMAIL },
          to,
          { ...input, replyTo: input.replyTo || primarySender.email }
        );
      }
    } catch (e) {
      result = { sent: false, reason: e instanceof Error ? e.message : "brevo_send_failed", provider: "brevo" };
    }
  }

  if (!result.sent && isResendConfigured()) {
    try {
      resend ??= new Resend(serverEnv.resendApiKey);
      const { data, error } = await resend.emails.send({
        from: serverEnv.emailFrom,
        to,
        subject: input.subject,
        html: input.html,
        text: input.text,
        replyTo: input.replyTo,
        tags: input.tag ? [{ name: "category", value: input.tag.replace(/[^a-zA-Z0-9_-]/g, "_") }] : undefined,
        ...(input.attachments?.length
          ? {
              attachments: input.attachments.map((a) => ({
                filename: a.name,
                content: Buffer.from(a.contentBase64, "base64"),
              })),
            }
          : {}),
      });
      result = error
        ? { sent: false, reason: error.message, provider: "resend" }
        : { sent: true, id: data?.id, provider: "resend" };
    } catch (e) {
      result = { sent: false, reason: e instanceof Error ? e.message : "send_failed", provider: "resend" };
    }
  } else if (!isBrevoConfigured() && !isResendConfigured()) {
    console.info(`[email:not-configured] "${input.subject}" → ${to.join(", ")}`);
    result = { sent: false, reason: "not_configured", provider: "none" };
  }

  try {
    await adminDb()
      .collection(COLLECTIONS.EMAIL_LOG)
      .add({
        to,
        subject: input.subject,
        tag: input.tag ?? null,
        provider: result.provider ?? null,
        status: result.sent ? "sent" : result.reason === "not_configured" ? "not_configured" : "failed",
        providerId: result.id ?? null,
        error: result.sent ? null : result.reason ?? null,
        createdAt: FieldValue.serverTimestamp(),
      });
  } catch {
    /* logging is best-effort */
  }
  return result;
}
