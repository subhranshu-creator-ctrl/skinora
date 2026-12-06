import { NextResponse } from "next/server";
import { runAssistantChat } from "@/lib/ai/analysis";
import {
  enforceRateLimit,
  errorJsonResponse,
  sanitizeProfileInput,
} from "@/lib/ai/http";
import {
  MAX_TEXT_JSON_BYTES,
  readJsonBodyWithLimit,
  sanitizeText,
} from "@/lib/ai/security";
import type { ChatMessageItem } from "@/lib/ai/types";

interface ChatRequestBody {
  message?: unknown;
  history?: unknown;
  authorizedContext?: {
    skinSummary?: unknown;
    hairSummary?: unknown;
    profile?: unknown;
  };
}

function sanitizeHistory(raw: unknown): ChatMessageItem[] {
  if (!Array.isArray(raw)) return [];
  const clean: ChatMessageItem[] = [];
  for (const item of raw.slice(-10)) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as { role?: unknown; content?: unknown };
    const role = candidate.role === "assistant" ? "assistant" : "user";
    const content = sanitizeText(candidate.content, 800);
    if (content) {
      clean.push({ role, content });
    }
  }
  return clean;
}

export async function POST(request: Request) {
  const rateLimited = enforceRateLimit(request, "ai-chat", 30, 60_000);
  if (rateLimited) return rateLimited;

  const bodyResult = await readJsonBodyWithLimit<ChatRequestBody>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const message = sanitizeText(bodyResult.data.message, 800);
  if (!message) {
    return NextResponse.json(
      { error: "Please enter a skincare or hair-care question.", code: "EMPTY_MESSAGE" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const history = sanitizeHistory(bodyResult.data.history);
  const rawAuthCtx = bodyResult.data.authorizedContext;
  const authorizedContext =
    rawAuthCtx && typeof rawAuthCtx === "object"
      ? {
          skinSummary: sanitizeText(rawAuthCtx.skinSummary, 1000) || undefined,
          hairSummary: sanitizeText(rawAuthCtx.hairSummary, 1000) || undefined,
          profile: rawAuthCtx.profile
            ? sanitizeProfileInput(rawAuthCtx.profile)
            : undefined,
        }
      : undefined;

  try {
    const result = await runAssistantChat({
      message,
      history,
      authorizedContext,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorJsonResponse(err);
  }
}
