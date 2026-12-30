import nodemailer from "nodemailer";
import { Resend } from "resend";
import { BRAND_NAME, BRAND_TAGLINE, SITE_URL } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/lib/support/constants";

export interface MemberRegistrationEmailParams {
  toEmail: string;
  fullName: string;
  memberId: string;
}

export interface MemberRegistrationEmailOutcome {
  sent: boolean;
  configured: boolean;
  provider: "resend" | "smtp" | null;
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

function buildRegistrationEmailContent(params: MemberRegistrationEmailParams) {
  const safeName = params.fullName.trim() || "Valued Member";
  const safeId = params.memberId.trim().toUpperCase();
  const subject = `Welcome to ${BRAND_NAME} — Your Member ID (${safeId})`;

  const text = [
    `Hello ${safeName},`,
    "",
    `Welcome to ${BRAND_NAME}! Your account has been successfully created.`,
    "",
    `Your unique ${BRAND_NAME} Member ID: ${safeId}`,
    "",
    "Dual Login Instructions:",
    `- Sign in anytime using either your registered email (${params.toEmail}) OR your Member ID (${safeId}) along with your password.`,
    "- Keep your Member ID saved safely — it stays permanent even if you update your name or email.",
    "",
    `Official Website: ${SITE_URL}`,
    `Support Email: ${SUPPORT_EMAIL}`,
    "",
    BRAND_TAGLINE,
    `— The ${BRAND_NAME} Team`,
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #27211C; background: #FAF8F2; padding: 28px;">
      <div style="max-width: 580px; margin: 0 auto; background: #FFFFFF; border: 1px solid #C5A477; border-radius: 16px; padding: 30px;">
        <p style="font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #7A6448; margin: 0 0 8px;">${escapeHtml(BRAND_NAME)} · WELCOME</p>
        <h1 style="margin: 0 0 12px; font-size: 24px; font-weight: 500; color: #27211C;">Welcome to ${escapeHtml(BRAND_NAME)}, ${escapeHtml(safeName)}!</h1>
        <p style="margin: 0 0 20px; line-height: 1.6; color: #4A433D;">
          Your account has been successfully created. Save your unique ${escapeHtml(BRAND_NAME)} Member ID below for fast, secure dual login and your Digital Member Card.
        </p>

        <div style="background: #FBF6EA; border: 1px solid #C5A477; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
          <p style="font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; color: #7A6448; margin: 0 0 6px;">YOUR UNIQUE ${escapeHtml(BRAND_NAME)} MEMBER ID</p>
          <p style="font-family: monospace; font-size: 24px; font-weight: 700; letter-spacing: 0.08em; color: #27211C; margin: 0;">${escapeHtml(safeId)}</p>
        </div>

        <h2 style="font-size: 15px; margin: 0 0 8px; color: #27211C;">How to Sign In</h2>
        <p style="margin: 0 0 18px; line-height: 1.6; color: #4A433D;">
          You can log in using either your registered email address (<strong>${escapeHtml(params.toEmail)}</strong>) <strong>or</strong> your ${escapeHtml(BRAND_NAME)} Member ID (<strong>${escapeHtml(safeId)}</strong>) with your password.
        </p>

        <hr style="border: 0; border-top: 1px solid #EFECE4; margin: 20px 0;" />
        <p style="font-size: 12.5px; color: #6B655D; margin: 0 0 6px;">
          Website: <a href="${SITE_URL}" style="color: #0F3D2E;">${SITE_URL}</a>
        </p>
        <p style="font-size: 12.5px; color: #6B655D; margin: 0;">
          Support: <a href="mailto:${SUPPORT_EMAIL}" style="color: #0F3D2E;">${SUPPORT_EMAIL}</a>
        </p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export async function sendMemberRegistrationEmail(
  params: MemberRegistrationEmailParams
): Promise<MemberRegistrationEmailOutcome> {
  const { subject, text, html } = buildRegistrationEmailContent(params);

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const fromAddress =
        process.env.RESEND_FROM_EMAIL?.trim() ||
        process.env.EMAIL_FROM?.trim() ||
        process.env.SUPPORT_FROM_EMAIL?.trim() ||
        `${BRAND_NAME} <onboarding@resend.dev>`;
      const resend = new Resend(resendKey);
      const { data, error } = await resend.emails.send({
        from: fromAddress,
        to: [params.toEmail],
        subject,
        text,
        html,
      });
      if (!error && data?.id) {
        return {
          sent: true,
          configured: true,
          provider: "resend",
          message: `Welcome email with your Member ID was sent to ${params.toEmail}.`,
        };
      }
      return {
        sent: false,
        configured: true,
        provider: "resend",
        message:
          "Welcome email provider rejected delivery. Please copy and save your Member ID directly from this screen.",
      };
    } catch {
      return {
        sent: false,
        configured: true,
        provider: "resend",
        message:
          "Welcome email delivery encountered a temporary error. Please save your Member ID from this screen.",
      };
    }
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    try {
      const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
      const port = Number(process.env.SMTP_PORT || "465") || 465;
      const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
      const secure =
        secureEnv === "true" ? true : secureEnv === "false" ? false : port === 465;
      const fromAddress =
        process.env.SUPPORT_FROM_EMAIL?.trim() || `${BRAND_NAME} <${smtpUser}>`;
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user: smtpUser, pass: smtpPass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      await transporter.sendMail({
        from: fromAddress,
        to: params.toEmail,
        subject,
        text,
        html,
      });
      return {
        sent: true,
        configured: true,
        provider: "smtp",
        message: `Welcome email with your Member ID was sent to ${params.toEmail}.`,
      };
    } catch {
      return {
        sent: false,
        configured: true,
        provider: "smtp",
        message:
          "Welcome email delivery encountered an SMTP error. Please copy and save your Member ID from this screen.",
      };
    }
  }

  return {
    sent: false,
    configured: false,
    provider: null,
    message:
      "Registration email delivery is not configured on the server (set RESEND_API_KEY or SMTP credentials). Please copy and save your Member ID shown above.",
  };
}
