import { createHash } from "crypto";
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  MAX_TEXT_JSON_BYTES,
  readJsonBodyWithLimit,
  sanitizeText,
} from "@/lib/ai/security";
import {
  SUPPORT_QUERY_CATEGORIES,
  SUPPORT_SUCCESS_MESSAGE,
  type SupportQueryCategory,
} from "@/lib/support/constants";
import {
  sendSupportEnquiry,
  SupportMailerError,
} from "@/lib/support/mailer";

interface SupportRequestBody {
  name?: unknown;
  email?: unknown;
  category?: unknown;
  message?: unknown;
  website?: unknown;
  formStartedAt?: unknown;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_PATTERN = /(?:https?:\/\/|www\.)\S+/gi;
const MIN_DWELL_MS = 1200;
const DUPLICATE_COOLDOWN_MS = 3 * 60_000;

const inFlightEnquiries = new Set<string>();
const recentEnquiries = new Map<string, number>();

function noStoreJson(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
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

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRate = checkRateLimit(`support:ip:${ip}`, 5, 60_000);
  if (!ipRate.allowed) {
    return noStoreJson(
      {
        error: "Too many support requests. Please wait briefly before trying again.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      429,
      { "Retry-After": String(ipRate.retryAfterSeconds) }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<SupportRequestBody>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return noStoreJson(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      bodyResult.status
    );
  }

  // Honeypot trap for automated spam bots
  if (typeof bodyResult.data.website === "string" && bodyResult.data.website.trim().length > 0) {
    return noStoreJson(
      { error: "Unable to process this submission.", code: "SPAM_REJECTED" },
      400
    );
  }

  // Minimum dwell-time spam guard
  if (typeof bodyResult.data.formStartedAt === "number") {
    const elapsed = Date.now() - bodyResult.data.formStartedAt;
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < MIN_DWELL_MS) {
      return noStoreJson(
        {
          error: "Please take a moment before submitting your enquiry.",
          code: "SPAM_REJECTED",
        },
        400
      );
    }
  }

  const name = sanitizeText(bodyResult.data.name, 100);
  const email = sanitizeText(bodyResult.data.email, 160).replace(/[\r\n]/g, "");
  const categoryRaw = sanitizeText(bodyResult.data.category, 60);
  const message = sanitizeText(bodyResult.data.message, 2500);

  if (name.length < 2) {
    return noStoreJson(
      { error: "Please enter your name (at least 2 characters).", code: "INVALID_NAME" },
      400
    );
  }

  if (!EMAIL_PATTERN.test(email)) {
    return noStoreJson(
      { error: "Please enter a valid email address.", code: "INVALID_EMAIL" },
      400
    );
  }

  if (!SUPPORT_QUERY_CATEGORIES.includes(categoryRaw as SupportQueryCategory)) {
    return noStoreJson(
      { error: "Please select a valid query category.", code: "INVALID_CATEGORY" },
      400
    );
  }

  if (message.length < 10) {
    return noStoreJson(
      {
        error: "Please enter a message of at least 10 characters.",
        code: "INVALID_MESSAGE",
      },
      400
    );
  }

  const urlMatches = message.match(URL_PATTERN) ?? [];
  if (urlMatches.length > 3) {
    return noStoreJson(
      {
        error: "Please limit links in your message and try again.",
        code: "SPAM_REJECTED",
      },
      400
    );
  }

  const emailRate = checkRateLimit(`support:email:${email.toLowerCase()}`, 3, 120_000);
  if (!emailRate.allowed) {
    return noStoreJson(
      {
        error: "Too many enquiries sent from this email address. Please wait before retrying.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      429,
      { "Retry-After": String(emailRate.retryAfterSeconds) }
    );
  }

  const now = Date.now();
  pruneExpiredDuplicates(now);
  const digest = buildEnquiryDigest(email, categoryRaw, message);

  if (inFlightEnquiries.has(digest)) {
    return noStoreJson(
      {
        error: "Your enquiry is already being sent. Please wait a moment.",
        code: "DUPLICATE_IN_FLIGHT",
      },
      409
    );
  }

  const duplicateUntil = recentEnquiries.get(digest);
  if (duplicateUntil && duplicateUntil > now) {
    return noStoreJson(
      {
        error: "This enquiry was already submitted. Please wait before sending it again.",
        code: "DUPLICATE_SUBMISSION",
      },
      409
    );
  }

  inFlightEnquiries.add(digest);
  try {
    const result = await sendSupportEnquiry({
      name,
      email,
      category: categoryRaw as SupportQueryCategory,
      message,
    });

    recentEnquiries.set(digest, Date.now() + DUPLICATE_COOLDOWN_MS);

    return noStoreJson(
      {
        ok: true,
        id: result.id,
        message: SUPPORT_SUCCESS_MESSAGE,
      },
      200
    );
  } catch (err) {
    if (err instanceof SupportMailerError) {
      return noStoreJson({ error: err.message, code: err.code }, err.status);
    }

    return noStoreJson(
      {
        error: "Unable to send your enquiry right now. Please try again shortly.",
        code: "INTERNAL_ERROR",
      },
      500
    );
  } finally {
    inFlightEnquiries.delete(digest);
  }
}
