import { NextResponse } from "next/server";
import { AiServiceError } from "@/lib/ai/gemini";
import {
  checkRateLimit,
  getClientIp,
  sanitizeStringArray,
  sanitizeText,
} from "@/lib/ai/security";
import type { CareProfileInput } from "@/lib/ai/types";
import {
  SupabaseCreditsError,
  SupabaseSchemaError,
} from "@/lib/supabase/creditsStore";

export function enforceRateLimit(
  request: Request,
  bucketPrefix: string,
  limit: number,
  windowMs = 60_000
): NextResponse | null {
  const ip = getClientIp(request);
  const result = checkRateLimit(`${bucketPrefix}:${ip}`, limit, windowMs);
  if (!result.allowed) {
    return NextResponse.json(
      {
        error: "Too many requests. Please wait briefly before trying again.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(result.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      }
    );
  }
  return null;
}

export function sanitizeProfileInput(raw: unknown): CareProfileInput {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  return {
    skinType: sanitizeText(obj.skinType, 60) || undefined,
    hairType: sanitizeText(obj.hairType, 60) || undefined,
    concerns: sanitizeStringArray(obj.concerns, 10, 80),
    ageRange: sanitizeText(obj.ageRange, 30) || undefined,
    environment: sanitizeText(obj.environment, 160) || undefined,
    lifestyle: sanitizeText(obj.lifestyle, 200) || undefined,
    preferences: sanitizeText(obj.preferences, 200) || undefined,
  };
}

export function errorJsonResponse(err: unknown): NextResponse {
  if (
    err instanceof SupabaseSchemaError ||
    err instanceof SupabaseCreditsError
  ) {
    return NextResponse.json(
      {
        error:
          "Account credit service is temporarily unavailable. No analysis credit was deducted.",
        code: err.code,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  if (err instanceof AiServiceError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      {
        status: err.status,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  return NextResponse.json(
    {
      error: "An unexpected server error occurred while processing the request.",
      code: "INTERNAL_ERROR",
    },
    {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
