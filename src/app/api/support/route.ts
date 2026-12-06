import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  MAX_TEXT_JSON_BYTES,
  readJsonBodyWithLimit,
  sanitizeText,
} from "@/lib/ai/security";
import {
  SUPPORT_EMAIL,
  SUPPORT_QUERY_CATEGORIES,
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
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`support:${ip}`, 8, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: "Too many support requests. Please wait briefly before trying again.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<SupportRequestBody>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const name = sanitizeText(bodyResult.data.name, 100);
  const email = sanitizeText(bodyResult.data.email, 160);
  const categoryRaw = sanitizeText(bodyResult.data.category, 60);
  const message = sanitizeText(bodyResult.data.message, 2500);

  if (!name) {
    return NextResponse.json(
      { error: "Please enter your name.", code: "INVALID_NAME" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address.", code: "INVALID_EMAIL" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (
    !SUPPORT_QUERY_CATEGORIES.includes(categoryRaw as SupportQueryCategory)
  ) {
    return NextResponse.json(
      { error: "Please select a valid query category.", code: "INVALID_CATEGORY" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (message.length < 10) {
    return NextResponse.json(
      {
        error: "Please enter a message of at least 10 characters.",
        code: "INVALID_MESSAGE",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    await sendSupportEnquiry({
      name,
      email,
      category: categoryRaw as SupportQueryCategory,
      message,
    });

    return NextResponse.json(
      {
        ok: true,
        recipient: SUPPORT_EMAIL,
        message: `Your enquiry has been sent to ${SUPPORT_EMAIL}.`,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof SupportMailerError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        error: "Unable to send your enquiry right now. Please try again.",
        code: "INTERNAL_ERROR",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
