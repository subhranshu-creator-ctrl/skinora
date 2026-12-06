import { Resend } from "resend";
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

function getVerifiedSenderAddress(): string {
  const configuredFrom =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    process.env.SUPPORT_FROM_EMAIL?.trim() ||
    "";

  if (!configuredFrom) {
    console.error("[support/mailer] Missing RESEND_FROM_EMAIL / SUPPORT_FROM_EMAIL");
    throw new SupportMailerError(
      "Unable to send your enquiry right now. Please try again shortly.",
      503,
      "EMAIL_SERVICE_UNAVAILABLE"
    );
  }

  const emailPart = extractEmailAddress(configuredFrom);
  const atIndex = emailPart.lastIndexOf("@");
  const domain = atIndex > 0 ? emailPart.slice(atIndex + 1) : "";

  if (
    !domain ||
    !domain.includes(".") ||
    domain === "resend.dev" ||
    CONSUMER_EMAIL_DOMAINS.has(domain)
  ) {
    console.error(
      "[support/mailer] Sender address must use a verified custom domain in Resend"
    );
    throw new SupportMailerError(
      "Unable to send your enquiry right now. Please try again shortly.",
      503,
      "INVALID_SENDER_DOMAIN"
    );
  }

  return configuredFrom;
}

function buildEmailContent(payload: SupportEnquiryPayload) {
  const subject = `[SKINBEAUTY Support · ${payload.category}] Query from ${payload.name}`;
  const text = [
    "SKINBEAUTY Support Enquiry",
    "--------------------------",
    `Name: ${payload.name}`,
    `Reply-To Email: ${payload.email}`,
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
        <p style="margin: 4px 0;"><strong>Customer Reply-To:</strong> ${escapeHtml(payload.email)}</p>
        <hr style="border: 0; border-top: 1px solid #E8E5DA; margin: 16px 0;" />
        <p style="white-space: pre-wrap; line-height: 1.6; margin: 0;">${escapeHtml(payload.message)}</p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export async function sendSupportEnquiry(
  payload: SupportEnquiryPayload
): Promise<{ provider: "resend"; id: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    console.error("[support/mailer] Missing RESEND_API_KEY");
    throw new SupportMailerError(
      "Unable to send your enquiry right now. Please try again shortly.",
      503,
      "EMAIL_SERVICE_UNAVAILABLE"
    );
  }

  const fromAddress = getVerifiedSenderAddress();
  const { subject, text, html } = buildEmailContent(payload);
  const resend = new Resend(resendKey);

  try {
    const { data, error } = await resend.emails.send({
      from: fromAddress,
      to: [SUPPORT_EMAIL],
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
        "Unable to deliver your enquiry right now. Please try again shortly.",
        502,
        "EMAIL_DELIVERY_FAILED"
      );
    }

    return { provider: "resend", id: data.id };
  } catch (err) {
    if (err instanceof SupportMailerError) {
      throw err;
    }

    console.error("[support/mailer] Unexpected Resend error");
    throw new SupportMailerError(
      "Unable to deliver your enquiry right now. Please try again shortly.",
      502,
      "EMAIL_DELIVERY_FAILED"
    );
  }
}
