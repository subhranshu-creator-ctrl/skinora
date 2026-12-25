import { createHash } from "node:crypto";
import { checkRateLimit, sanitizeText } from "@/lib/ai/security";
import { recordLocalSupportEnquiry } from "@/lib/serverStore";
import {
  SUPPORT_QUERY_CATEGORIES,
  SUPPORT_SUCCESS_MESSAGE,
  type SupportQueryCategory,
} from "@/lib/support/constants";
import {
  sendSupportEnquiry,
  SupportMailerError,
  type SupportEnquiryPayload,
} from "@/lib/support/mailer";
import {
  hasRecentSupabaseDuplicate,
  saveContactEnquiry,
  SupportStorageError,
  updateContactEnquiryStatus,
  type ContactEnquiryRecordInput,
  type ContactEnquirySaved,
} from "@/lib/support/supabase";

export interface SupportRequestPayload {
  name?: unknown;
  email?: unknown;
  category?: unknown;
  message?: unknown;
  website?: unknown;
  formStartedAt?: unknown;
}

export interface SupportDeps {
  sendEmail?: (
    payload: SupportEnquiryPayload
  ) => Promise<{ provider: "resend" | "smtp"; id: string }>;
  saveEnquiry?: (input: ContactEnquiryRecordInput) => Promise<ContactEnquirySaved>;
  updateStatus?: (
    id: string,
    status: "received" | "emailed" | "email_failed"
  ) => Promise<void>;
  hasDbDuplicate?: (digest: string) => Promise<boolean>;
  nowMs?: () => number;
}

export interface SupportProcessResult {
  status: number;
  headers?: Record<string, string>;
  body: {
    ok?: boolean;
    id?: string;
    emailId?: string;
    message?: string;
    error?: string;
    code?: string;
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_PATTERN = /(?:https?:\/\/|www\.)\S+/gi;
const MIN_DWELL_MS = 1200;
const DUPLICATE_COOLDOWN_MS = 3 * 60_000;

const inFlightEnquiries = new Set<string>();
const recentEnquiries = new Map<string, number>();

export function clearSupportRateAndDuplicateStateForTests() {
  inFlightEnquiries.clear();
  recentEnquiries.clear();
}

function buildEnquiryDigest(email: string, category: string, message: string): string {
  return createHash("sha256")
    .update(`${email.toLowerCase()}|${category}|${message.toLowerCase()}`)
    .digest("hex");
}

function pruneExpiredDuplicates(now: number) {
  if (recentEnquiries.size < 200) return;
  for (const [key, expiresAt] of recentEnquiries.entries()) {
    if (expiresAt <= now) {
      recentEnquiries.delete(key);
    }
  }
}

export async function processSupportEnquiry(
  input: SupportRequestPayload,
  context: {
    ip: string;
    userId?: string | null;
  },
  deps: SupportDeps = {}
): Promise<SupportProcessResult> {
  const nowFn = deps.nowMs ?? (() => Date.now());
  const now = nowFn();

  const ipRate = checkRateLimit(`support:ip:${context.ip}`, 5, 60_000);
  if (!ipRate.allowed) {
    return {
      status: 429,
      headers: { "Retry-After": String(ipRate.retryAfterSeconds) },
      body: {
        error: "Too many support requests. Please wait briefly before trying again.",
        code: "RATE_LIMIT_EXCEEDED",
      },
    };
  }

  // Honeypot trap for automated spam bots
  if (typeof input.website === "string" && input.website.trim().length > 0) {
    return {
      status: 400,
      body: {
        error: "Unable to process this submission.",
        code: "SPAM_REJECTED",
      },
    };
  }

  // Minimum dwell-time spam guard
  if (typeof input.formStartedAt === "number") {
    const elapsed = now - input.formStartedAt;
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < MIN_DWELL_MS) {
      return {
        status: 400,
        body: {
          error: "Please take a moment before submitting your enquiry.",
          code: "SPAM_REJECTED",
        },
      };
    }
  }

  const name = sanitizeText(input.name, 100);
  const email = sanitizeText(input.email, 160).replace(/[\r\n]/g, "");
  const categoryRaw = sanitizeText(input.category, 60);
  const message = sanitizeText(input.message, 2500);

  if (name.length < 2) {
    return {
      status: 400,
      body: {
        error: "Please enter your name (at least 2 characters).",
        code: "INVALID_NAME",
      },
    };
  }

  if (!EMAIL_PATTERN.test(email)) {
    return {
      status: 400,
      body: {
        error: "Please enter a valid email address.",
        code: "INVALID_EMAIL",
      },
    };
  }

  if (!SUPPORT_QUERY_CATEGORIES.includes(categoryRaw as SupportQueryCategory)) {
    return {
      status: 400,
      body: {
        error: "Please select a valid query category.",
        code: "INVALID_CATEGORY",
      },
    };
  }

  if (message.length < 10) {
    return {
      status: 400,
      body: {
        error: "Please enter a message of at least 10 characters.",
        code: "INVALID_MESSAGE",
      },
    };
  }

  const urlMatches = message.match(URL_PATTERN) ?? [];
  if (urlMatches.length > 3) {
    return {
      status: 400,
      body: {
        error: "Please limit links in your message and try again.",
        code: "SPAM_REJECTED",
      },
    };
  }

  const emailRate = checkRateLimit(`support:email:${email.toLowerCase()}`, 3, 120_000);
  if (!emailRate.allowed) {
    return {
      status: 429,
      headers: { "Retry-After": String(emailRate.retryAfterSeconds) },
      body: {
        error: "Too many enquiries sent from this email address. Please wait before retrying.",
        code: "RATE_LIMIT_EXCEEDED",
      },
    };
  }

  pruneExpiredDuplicates(now);
  const digest = buildEnquiryDigest(email, categoryRaw, message);

  if (inFlightEnquiries.has(digest)) {
    return {
      status: 409,
      body: {
        error: "Your enquiry is already being sent. Please wait a moment.",
        code: "DUPLICATE_IN_FLIGHT",
      },
    };
  }

  const duplicateUntil = recentEnquiries.get(digest);
  const checkDbDuplicate = deps.hasDbDuplicate ?? hasRecentSupabaseDuplicate;
  if ((duplicateUntil && duplicateUntil > now) || (await checkDbDuplicate(digest))) {
    return {
      status: 409,
      body: {
        error: "This enquiry was already submitted. Please wait before sending it again.",
        code: "DUPLICATE_SUBMISSION",
      },
    };
  }

  const saveFn = deps.saveEnquiry ?? saveContactEnquiry;
  const emailFn = deps.sendEmail ?? sendSupportEnquiry;
  const updateStatusFn = deps.updateStatus ?? updateContactEnquiryStatus;

  inFlightEnquiries.add(digest);
  try {
    // 1. Persist validated enquiry in Supabase `contact_enquiries`
    const saved = await saveFn({
      userId: context.userId ?? null,
      name,
      email,
      category: categoryRaw as SupportQueryCategory,
      message,
      status: "received",
      contentDigest: digest,
    });

    if (!deps.saveEnquiry) {
      await recordLocalSupportEnquiry({
        id: saved.id,
        userId: context.userId ?? null,
        name,
        email,
        category: categoryRaw,
        message,
        status: "received",
        createdAt: saved.createdAt,
      }).catch(() => undefined);
    }

    // 2. Deliver notification email to configured administrator via Resend
    try {
      const mailResult = await emailFn({
        enquiryId: saved.id,
        userId: context.userId ?? null,
        name,
        email,
        category: categoryRaw as SupportQueryCategory,
        message,
        submittedAt: saved.createdAt,
      });

      await updateStatusFn(saved.id, "emailed");
      if (!deps.saveEnquiry) {
        await recordLocalSupportEnquiry({
          id: saved.id,
          userId: context.userId ?? null,
          name,
          email,
          category: categoryRaw,
          message,
          status: "emailed",
          createdAt: saved.createdAt,
        }).catch(() => undefined);
      }
      recentEnquiries.set(digest, now + DUPLICATE_COOLDOWN_MS);

      return {
        status: 200,
        body: {
          ok: true,
          id: saved.id,
          emailId: mailResult.id,
          message: SUPPORT_SUCCESS_MESSAGE,
        },
      };
    } catch (mailErr) {
      await updateStatusFn(saved.id, "email_failed");
      throw mailErr;
    }
  } catch (err) {
    if (err instanceof SupportStorageError || err instanceof SupportMailerError) {
      return {
        status: err.status,
        body: { error: err.message, code: err.code },
      };
    }

    return {
      status: 500,
      body: {
        error: "Unable to send your enquiry right now. Please try again shortly.",
        code: "INTERNAL_ERROR",
      },
    };
  } finally {
    inFlightEnquiries.delete(digest);
  }
}
