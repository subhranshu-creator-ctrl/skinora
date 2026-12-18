import emailjs from "@emailjs/browser";
import {
  SUPPORT_EMAIL,
  SUPPORT_QUERY_CATEGORIES,
  SUPPORT_SUCCESS_MESSAGE,
  type SupportQueryCategory,
} from "@/lib/support/constants";

export interface RawEnquiryInput {
  name: string;
  email: string;
  category: string;
  message: string;
  website?: string;
  formStartedAt?: number;
}

export interface SanitizedEnquiryParams {
  name: string;
  email: string;
  category: SupportQueryCategory;
  message: string;
  submitted_at: string;
  reply_to: string;
  to_email: string;
}

export type EmailJsSendFn = (
  serviceId: string,
  templateId: string,
  templateParams: Record<string, unknown>,
  options: { publicKey: string }
) => Promise<{ status: number; text: string }>;

export interface EmailJsSubmissionResult {
  ok: true;
  message: string;
  submittedAt: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_PATTERN = /(?:https?:\/\/|www\.)\S+/gi;
const MIN_DWELL_MS = 1200;
const COOLDOWN_MS = 15_000;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 3;
const DUPLICATE_TTL_MS = 3 * 60_000;

const STORAGE_TIMESTAMPS_KEY = "skinbeauty_support_send_ts";
const STORAGE_DIGESTS_KEY = "skinbeauty_support_digests";

const memoryTimestamps: number[] = [];
const memoryDigests = new Map<string, number>();

export function clearEmailJsClientStateForTests() {
  memoryTimestamps.length = 0;
  memoryDigests.clear();
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(STORAGE_TIMESTAMPS_KEY);
      window.sessionStorage.removeItem(STORAGE_DIGESTS_KEY);
    } catch {
      // Ignore storage access restrictions
    }
  }
}

export function sanitizeField(value: string, maxLength: number): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}

export function formatSubmittedAt(nowMs: number): string {
  const iso = new Date(nowMs).toISOString();
  return `${iso.replace("T", " ").slice(0, 19)} UTC`;
}

export function getEmailJsConfig(
  envOverride?: Partial<{
    publicKey: string;
    serviceId: string;
    templateId: string;
  }>
): { publicKey: string; serviceId: string; templateId: string } {
  const publicKey = (
    envOverride?.publicKey ??
    process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY ??
    ""
  ).trim();
  const serviceId = (
    envOverride?.serviceId ??
    process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID ??
    ""
  ).trim();
  const templateId = (
    envOverride?.templateId ??
    process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID ??
    ""
  ).trim();

  if (!publicKey || !serviceId || !templateId) {
    throw new Error(
      "Support email configuration is missing. Please verify EmailJS settings and try again."
    );
  }

  return { publicKey, serviceId, templateId };
}

export function validateAndSanitizeEnquiry(
  input: RawEnquiryInput,
  nowMs = Date.now()
): { ok: true; params: SanitizedEnquiryParams; digest: string } | { ok: false; error: string } {
  if (typeof input.website === "string" && input.website.trim().length > 0) {
    return { ok: false, error: "Unable to submit this enquiry." };
  }

  if (typeof input.formStartedAt === "number") {
    const elapsed = nowMs - input.formStartedAt;
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < MIN_DWELL_MS) {
      return {
        ok: false,
        error: "Please take a moment before submitting your enquiry.",
      };
    }
  }

  const name = sanitizeField(input.name, 100);
  if (name.length < 2) {
    return {
      ok: false,
      error: "Please enter your name (at least 2 characters).",
    };
  }

  const email = sanitizeField(input.email, 160).replace(/[\r\n\s]/g, "");
  if (!EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      error: "Please enter a valid email address.",
    };
  }

  const category = sanitizeField(input.category, 60) as SupportQueryCategory;
  if (!SUPPORT_QUERY_CATEGORIES.includes(category)) {
    return {
      ok: false,
      error: "Please select a valid query category.",
    };
  }

  const message = sanitizeField(input.message, 2500);
  if (message.length < 10) {
    return {
      ok: false,
      error: "Please enter a message of at least 10 characters.",
    };
  }

  const urlMatches = message.match(URL_PATTERN) ?? [];
  if (urlMatches.length > 3) {
    return {
      ok: false,
      error: "Please reduce the number of links in your message and try again.",
    };
  }

  const submittedAt = formatSubmittedAt(nowMs);
  const digest = `${email.toLowerCase()}|${category}|${message.toLowerCase()}`;

  return {
    ok: true,
    digest,
    params: {
      name,
      email,
      category,
      message,
      submitted_at: submittedAt,
      reply_to: email,
      to_email: SUPPORT_EMAIL,
    },
  };
}

function readPersistedTimestamps(nowMs: number): number[] {
  let list = memoryTimestamps.filter((ts) => nowMs - ts < WINDOW_MS);
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_TIMESTAMPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (n): n is number => typeof n === "number" && nowMs - n < WINDOW_MS
          );
          if (valid.length > list.length) list = valid;
        }
      }
    } catch {
      // Fall back to in-memory timestamps
    }
  }
  return list;
}

function writePersistedTimestamps(list: number[]) {
  memoryTimestamps.length = 0;
  memoryTimestamps.push(...list);
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(STORAGE_TIMESTAMPS_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage errors
    }
  }
}

function hasRecentDuplicate(digest: string, nowMs: number): boolean {
  const memExp = memoryDigests.get(digest);
  if (memExp && memExp > nowMs) return true;

  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_DIGESTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (typeof parsed[digest] === "number" && parsed[digest] > nowMs) {
          return true;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return false;
}

function recordSuccessfulSubmission(digest: string, nowMs: number, recentTimestamps: number[]) {
  const updatedTimestamps = [...recentTimestamps, nowMs];
  writePersistedTimestamps(updatedTimestamps);

  const expiresAt = nowMs + DUPLICATE_TTL_MS;
  memoryDigests.set(digest, expiresAt);

  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_DIGESTS_KEY);
      const existing = raw ? (JSON.parse(raw) as Record<string, number>) : {};
      const pruned: Record<string, number> = {};
      for (const [k, exp] of Object.entries(existing)) {
        if (typeof exp === "number" && exp > nowMs) {
          pruned[k] = exp;
        }
      }
      pruned[digest] = expiresAt;
      window.sessionStorage.setItem(STORAGE_DIGESTS_KEY, JSON.stringify(pruned));
    } catch {
      // Ignore storage errors
    }
  }
}

function formatEmailJsFailureMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const maybeStatus = (err as { status?: unknown }).status;
    const maybeText = (err as { text?: unknown }).text;
    if (typeof maybeStatus === "number") {
      if (maybeStatus === 429) {
        return "Too many enquiries sent in a short period. Please wait a minute and try again.";
      }
      if (maybeStatus === 400 || maybeStatus === 403) {
        return "Email service rejected this request. Please verify allowed domains or try again shortly.";
      }
    }
    if (typeof maybeText === "string" && maybeText.trim()) {
      return "Unable to deliver your enquiry right now. Please check your details and try again shortly.";
    }
  }

  if (err instanceof TypeError) {
    return "Network error while sending your enquiry. Please check your internet connection and try again.";
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return "Unable to deliver your enquiry right now. Please try again shortly.";
}

export async function sendEnquiryViaEmailJs(
  input: RawEnquiryInput,
  options?: {
    sendFn?: EmailJsSendFn;
    nowMs?: number;
    envOverride?: Partial<{
      publicKey: string;
      serviceId: string;
      templateId: string;
    }>;
  }
): Promise<EmailJsSubmissionResult> {
  const nowMs = options?.nowMs ?? Date.now();
  const validated = validateAndSanitizeEnquiry(input, nowMs);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  if (hasRecentDuplicate(validated.digest, nowMs)) {
    throw new Error(
      "This enquiry has already been submitted. Please update your message before sending again."
    );
  }

  const recentTimestamps = readPersistedTimestamps(nowMs);
  const lastTs = recentTimestamps[recentTimestamps.length - 1];
  if (typeof lastTs === "number" && nowMs - lastTs < COOLDOWN_MS) {
    const waitSec = Math.max(1, Math.ceil((COOLDOWN_MS - (nowMs - lastTs)) / 1000));
    throw new Error(
      `Please wait ${waitSec} seconds before sending another enquiry.`
    );
  }
  if (recentTimestamps.length >= MAX_PER_WINDOW) {
    throw new Error(
      "You have sent several enquiries recently. Please wait a minute before trying again."
    );
  }

  const config = getEmailJsConfig(options?.envOverride);
  const sendFn: EmailJsSendFn =
    options?.sendFn ??
    ((serviceId, templateId, templateParams, opts) =>
      emailjs.send(serviceId, templateId, templateParams, opts));

  try {
    const response = await sendFn(
      config.serviceId,
      config.templateId,
      {
        name: validated.params.name,
        email: validated.params.email,
        category: validated.params.category,
        message: validated.params.message,
        submitted_at: validated.params.submitted_at,
        reply_to: validated.params.reply_to,
        to_email: validated.params.to_email,
      },
      { publicKey: config.publicKey }
    );

    if (!response || response.status < 200 || response.status >= 300) {
      throw new Error(
        "Email service did not confirm delivery. Please try again in a moment."
      );
    }

    recordSuccessfulSubmission(validated.digest, nowMs, recentTimestamps);

    return {
      ok: true,
      message: SUPPORT_SUCCESS_MESSAGE,
      submittedAt: validated.params.submitted_at,
    };
  } catch (err) {
    throw new Error(formatEmailJsFailureMessage(err));
  }
}
