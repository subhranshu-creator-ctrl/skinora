import nodemailer from "nodemailer";
import { Resend } from "resend";
import { getConfiguredFounderEmail } from "@/lib/founder";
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
  enquiryId?: string;
  userId?: string | null;
  name: string;
  email: string;
  category: SupportQueryCategory;
  message: string;
  submittedAt?: string;
}

const CONSUMER_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
]);

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractEmailAddress(fromHeader: string): string {
  const angleMatch = fromHeader.match(/<([^<>]+)>/);
  return (angleMatch ? angleMatch[1] : fromHeader).trim().toLowerCase();
}

function getAdminRecipients(): string[] {
  const primary =
    process.env.SUPPORT_ADMIN_EMAIL?.trim() ||
    process.env.SUPPORT_EMAIL?.trim() ||
    process.env.ADMIN_EMAIL?.trim() ||
    SUPPORT_EMAIL;
  const founder = getConfiguredFounderEmail();
  const seen = new Set<string>();
  const recipients: string[] = [];
  for (const addr of [primary, founder]) {
    const normalized = addr.trim().toLowerCase();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      recipients.push(addr.trim());
    }
  }
  return recipients;
}

function getVerifiedSenderAddress(): string {
  const configuredFrom =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    process.env.SUPPORT_FROM_EMAIL?.trim() ||
    "";

  if (!configuredFrom) {
    // Allow Resend's default onboarding sender when custom domain is not configured yet
    return "SKINBEAUTY4U Support <onboarding@resend.dev>";
  }

  const emailPart = extractEmailAddress(configuredFrom);
  const atIndex = emailPart.lastIndexOf("@");
  const domain = atIndex > 0 ? emailPart.slice(atIndex + 1) : "";

  if (!domain || !domain.includes(".") || CONSUMER_EMAIL_DOMAINS.has(domain)) {
    console.error(
      "[support/mailer] RESEND_FROM_EMAIL uses an unverified consumer domain"
    );
    throw new SupportMailerError(
      `Support email sender configuration is invalid on the server. Please write directly to ${SUPPORT_EMAIL} while we finish updating our sender domain.`,
      503,
      "INVALID_SENDER_DOMAIN"
    );
  }

  return configuredFrom;
}

function formatSubmissionTimestamp(isoTimestamp?: string): string {
  const date = isoTimestamp ? new Date(isoTimestamp) : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return `${validDate.toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

function buildAdminEmailContent(payload: SupportEnquiryPayload) {
  const timestamp = formatSubmissionTimestamp(payload.submittedAt);
  const subject = `[SKINBEAUTY4U Support · ${payload.category}] Enquiry from ${payload.name}`;
  const textLines = [
    "SKINBEAUTY4U Support Enquiry",
    "----------------------------",
    `Submitted At: ${timestamp}`,
    ...(payload.enquiryId ? [`Enquiry ID: ${payload.enquiryId}`] : []),
    `Account Type: ${payload.userId ? "Authenticated User" : "Guest"}`,
    `Sender Name: ${payload.name}`,
    `Sender Email (Reply-To): ${payload.email}`,
    `Query Category: ${payload.category}`,
    "",
    "Message:",
    payload.message,
  ];

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #292B25; background: #F5F3ED; padding: 24px;">
      <div style="max-width: 560px; margin: 0 auto; background: #FEFCF6; border: 1px solid #D6C3B3; border-radius: 8px; padding: 24px;">
        <p style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #5D5F58; margin: 0 0 8px;">SKINBEAUTY4U SUPPORT ENQUIRY</p>
        <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 500;">${escapeHtml(payload.category)}</h2>
        <p style="margin: 4px 0;"><strong>Submitted:</strong> ${escapeHtml(timestamp)}</p>
        ${payload.enquiryId ? `<p style="margin: 4px 0;"><strong>Enquiry ID:</strong> ${escapeHtml(payload.enquiryId)}</p>` : ""}
        <p style="margin: 4px 0;"><strong>Name:</strong> ${escapeHtml(payload.name)}</p>
        <p style="margin: 4px 0;"><strong>Reply-To Email:</strong> ${escapeHtml(payload.email)}</p>
        <p style="margin: 4px 0;"><strong>Account Type:</strong> ${payload.userId ? "Authenticated User" : "Guest"}</p>
        <hr style="border: 0; border-top: 1px solid #E8E5DA; margin: 16px 0;" />
        <p style="white-space: pre-wrap; line-height: 1.6; margin: 0;">${escapeHtml(payload.message)}</p>
      </div>
    </div>
  `;

  return { subject, text: textLines.join("\n"), html };
}

function buildAcknowledgementEmailContent(payload: SupportEnquiryPayload) {
  const timestamp = formatSubmissionTimestamp(payload.submittedAt);
  const subject = `We received your SKINBEAUTY4U enquiry (${payload.category})`;
  const text = [
    `Hello ${payload.name},`,
    "",
    "Thank you for contacting SKINBEAUTY4U. Your enquiry has been received by our support team.",
    "",
    `Category: ${payload.category}`,
    `Submitted At: ${timestamp}`,
    "",
    "We will review your message and get back to you soon.",
    "",
    "— SKINBEAUTY4U Support",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #292B25; background: #F5F3ED; padding: 24px;">
      <div style="max-width: 560px; margin: 0 auto; background: #FEFCF6; border: 1px solid #D6C3B3; border-radius: 8px; padding: 24px;">
        <p style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #5D5F58; margin: 0 0 8px;">SKINBEAUTY4U SUPPORT</p>
        <h2 style="margin: 0 0 14px; font-size: 20px; font-weight: 500;">Thank you for reaching out</h2>
        <p style="margin: 0 0 12px; line-height: 1.6;">Hello ${escapeHtml(payload.name)}, your enquiry under <strong>${escapeHtml(payload.category)}</strong> was received on ${escapeHtml(timestamp)}.</p>
        <p style="margin: 0; line-height: 1.6;">Our support team will get back to you soon.</p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

async function sendViaResend(
  resendKey: string,
  payload: SupportEnquiryPayload
): Promise<{ provider: "resend"; id: string }> {
  const fromAddress = getVerifiedSenderAddress();
  const adminRecipients = getAdminRecipients();
  const { subject, text, html } = buildAdminEmailContent(payload);
  const resend = new Resend(resendKey);

  try {
    const { data, error } = await resend.emails.send({
      from: fromAddress,
      to: adminRecipients,
      replyTo: payload.email,
      subject,
      text,
      html,
    });

    if (error || !data?.id) {
      console.error(
        "[support/mailer] Resend API rejected delivery:",
        error?.name || "UNKNOWN_ERROR"
      );
      throw new SupportMailerError(
        `Our email service could not deliver the message automatically. Please email ${SUPPORT_EMAIL} directly or try again shortly.`,
        502,
        "EMAIL_DELIVERY_FAILED"
      );
    }

    if (process.env.RESEND_SEND_ACKNOWLEDGEMENT?.trim().toLowerCase() === "true") {
      try {
        const ack = buildAcknowledgementEmailContent(payload);
        await resend.emails.send({
          from: fromAddress,
          to: [payload.email],
          subject: ack.subject,
          text: ack.text,
          html: ack.html,
        });
      } catch {
        // Optional user acknowledgement failure must not block confirmed admin delivery
      }
    }

    return { provider: "resend", id: data.id };
  } catch (err) {
    if (err instanceof SupportMailerError) {
      throw err;
    }

    console.error("[support/mailer] Unexpected Resend network or SDK failure");
    throw new SupportMailerError(
      `Our email service encountered a temporary connection error. Please email ${SUPPORT_EMAIL} directly or try again shortly.`,
      502,
      "EMAIL_DELIVERY_FAILED"
    );
  }
}

async function sendViaSmtp(
  payload: SupportEnquiryPayload
): Promise<{ provider: "smtp"; id: string }> {
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const parsedPort = Number(process.env.SMTP_PORT || "465");
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.trim() || "";
  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure =
    secureEnv === "true" ? true : secureEnv === "false" ? false : port === 465;
  const fromAddress =
    process.env.SUPPORT_FROM_EMAIL?.trim() || `SKINBEAUTY4U Support <${user}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  const { subject, text, html } = buildAdminEmailContent(payload);

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: SUPPORT_EMAIL,
      replyTo: payload.email,
      subject,
      text,
      html,
    });
    return { provider: "smtp", id: info.messageId || `smtp-${Date.now()}` };
  } catch (err) {
    console.error(
      "[support/mailer] SMTP delivery failed:",
      err instanceof Error ? err.name : "UNKNOWN_ERROR"
    );
    throw new SupportMailerError(
      `Our SMTP mail service could not deliver your enquiry right now. Please email ${SUPPORT_EMAIL} directly or try again shortly.`,
      502,
      "SMTP_DELIVERY_FAILED"
    );
  }
}

export async function sendSupportEnquiry(
  payload: SupportEnquiryPayload
): Promise<{ provider: "resend" | "smtp"; id: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    return sendViaResend(resendKey, payload);
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    return sendViaSmtp(payload);
  }

  console.error(
    "[support/mailer] Missing mail configuration: set RESEND_API_KEY (and optional verified RESEND_FROM_EMAIL) or SMTP_USER + SMTP_PASS"
  );
  throw new SupportMailerError(
    `Support email delivery is not configured on the server yet. Please write directly to ${SUPPORT_EMAIL} while email delivery setup is completed.`,
    503,
    "EMAIL_SERVICE_UNAVAILABLE"
  );
}
