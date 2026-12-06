import nodemailer from "nodemailer";
import {
  SUPPORT_EMAIL,
  type SupportQueryCategory,
} from "@/lib/support/constants";

export class SupportMailerError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = "SUPPORT_MAIL_ERROR") {
    super(message);
    this.name = "SupportMailerError";
    this.status = status;
    this.code = code;
  }
}

export interface SupportEnquiryPayload {
  name: string;
  email: string;
  category: SupportQueryCategory;
  message: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildEmailContent(payload: SupportEnquiryPayload) {
  const subject = `[SKINBEAUTY Support · ${payload.category}] Query from ${payload.name}`;
  const text = [
    "SKINBEAUTY Support Enquiry",
    "--------------------------",
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Category: ${payload.category}`,
    "",
    "Message:",
    payload.message,
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #292B25; background: #F5F3ED; padding: 24px;">
      <div style="max-width: 560px; margin: 0 auto; background: #FEFCF6; border: 1px solid #D6C3B3; border-radius: 8px; padding: 24px;">
        <p style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #5D5F58; margin: 0 0 8px;">SKINBEAUTY SUPPORT ENQUIRY</p>
        <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 500;">${escapeHtml(payload.category)}</h2>
        <p style="margin: 4px 0;"><strong>Name:</strong> ${escapeHtml(payload.name)}</p>
        <p style="margin: 4px 0;"><strong>Reply Email:</strong> ${escapeHtml(payload.email)}</p>
        <hr style="border: 0; border-top: 1px solid #E8E5DA; margin: 16px 0;" />
        <p style="white-space: pre-wrap; line-height: 1.6; margin: 0;">${escapeHtml(payload.message)}</p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

async function sendViaResend(
  apiKey: string,
  payload: SupportEnquiryPayload
): Promise<void> {
  const { subject, text, html } = buildEmailContent(payload);
  const fromAddress =
    process.env.SUPPORT_FROM_EMAIL?.trim() ||
    "SKINBEAUTY Support <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [SUPPORT_EMAIL],
      reply_to: payload.email,
      subject,
      text,
      html,
    }),
  });

  if (!res.ok) {
    throw new SupportMailerError(
      "Unable to deliver your enquiry through the email service right now. Please try again or use Email Us directly.",
      502,
      "EMAIL_DELIVERY_FAILED"
    );
  }
}

async function sendViaSmtp(payload: SupportEnquiryPayload): Promise<void> {
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || "465");
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.trim() || "";
  const fromAddress =
    process.env.SUPPORT_FROM_EMAIL?.trim() || `SKINBEAUTY Support <${user}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const { subject, text, html } = buildEmailContent(payload);

  try {
    await transporter.sendMail({
      from: fromAddress,
      to: SUPPORT_EMAIL,
      replyTo: payload.email,
      subject,
      text,
      html,
    });
  } catch {
    throw new SupportMailerError(
      "Unable to deliver your enquiry via SMTP right now. Please try again or use Email Us directly.",
      502,
      "SMTP_DELIVERY_FAILED"
    );
  }
}

export async function sendSupportEnquiry(
  payload: SupportEnquiryPayload
): Promise<{ provider: "resend" | "smtp" }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    await sendViaResend(resendKey, payload);
    return { provider: "resend" };
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    await sendViaSmtp(payload);
    return { provider: "smtp" };
  }

  throw new SupportMailerError(
    `Support email delivery is not configured on the server yet. Please use the Email Us button to write directly to ${SUPPORT_EMAIL}.`,
    503,
    "EMAIL_SERVICE_NOT_CONFIGURED"
  );
}
