import { NextResponse } from "next/server";
import { runRecommendations } from "@/lib/ai/analysis";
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

interface RecommendationsRequestBody {
  profile?: unknown;
  previousSkinSummary?: unknown;
  previousHairSummary?: unknown;
}

export async function POST(request: Request) {
  const rateLimited = enforceRateLimit(request, "recommendations", 15, 60_000);
  if (rateLimited) return rateLimited;

  const bodyResult = await readJsonBodyWithLimit<RecommendationsRequestBody>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const profile = sanitizeProfileInput(bodyResult.data.profile);
  const previousSkinSummary =
    sanitizeText(bodyResult.data.previousSkinSummary, 1000) || undefined;
  const previousHairSummary =
    sanitizeText(bodyResult.data.previousHairSummary, 1000) || undefined;

  const hasAnySignal =
    Boolean(profile.skinType) ||
    Boolean(profile.hairType) ||
    Boolean(profile.concerns?.length) ||
    Boolean(profile.environment) ||
    Boolean(profile.lifestyle) ||
    Boolean(profile.preferences) ||
    Boolean(previousSkinSummary) ||
    Boolean(previousHairSummary);

  if (!hasAnySignal) {
    return NextResponse.json(
      {
        error:
          "Provide at least a skin type, hair type, concern, preference, or prior analysis summary.",
        code: "MISSING_PROFILE_INPUT",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const recommendations = await runRecommendations({
      profile,
      previousSkinSummary,
      previousHairSummary,
    });
    return NextResponse.json(recommendations, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorJsonResponse(err);
  }
}
