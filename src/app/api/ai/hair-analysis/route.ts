import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { runHairAnalysis } from "@/lib/ai/analysis";
import {
  enforceRateLimit,
  errorJsonResponse,
  sanitizeProfileInput,
} from "@/lib/ai/http";
import {
  MAX_HAIR_JSON_BYTES,
  readJsonBodyWithLimit,
  validateUploadedImage,
} from "@/lib/ai/security";
import type { UploadedImageInput } from "@/lib/ai/types";
import {
  consumeCreditAndRecordAnalysis,
  findIdempotentAnalysisForUser,
} from "@/lib/serverStore";

interface HairAnalysisRequestBody {
  images?: unknown;
  profile?: unknown;
  idempotencyKey?: unknown;
}

export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rateLimited = enforceRateLimit(request, "hair-analysis", 12, 60_000);
  if (rateLimited) return rateLimited;

  const bodyResult = await readJsonBodyWithLimit<HairAnalysisRequestBody>(
    request,
    MAX_HAIR_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawImages = bodyResult.data.images;
  if (!Array.isArray(rawImages) || rawImages.length === 0 || rawImages.length > 2) {
    return NextResponse.json(
      {
        error: "Please upload 1 or 2 hair/scalp photographs (JPEG, PNG, or WebP).",
        code: "INVALID_IMAGES",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const validatedImages: UploadedImageInput[] = [];
  for (const rawImg of rawImages) {
    const res = validateUploadedImage(rawImg);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, code: "INVALID_IMAGE" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    validatedImages.push(res.image);
  }

  if (!sessionUser.unlimitedAccess && sessionUser.basicCredits <= 0) {
    return NextResponse.json(
      {
        error: "Your Basic AI Analysis credits are exhausted.",
        code: "QUOTA_EXHAUSTED",
        quota: {
          basicCredits: sessionUser.basicCredits,
          advancedCredits: sessionUser.advancedCredits,
        },
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const headerIdem = request.headers.get("idempotency-key")?.trim() || "";
  const bodyIdem =
    typeof bodyResult.data.idempotencyKey === "string"
      ? bodyResult.data.idempotencyKey.trim()
      : "";
  const explicitIdemKey = (headerIdem || bodyIdem).slice(0, 128);
  const idempotencyKey = explicitIdemKey || crypto.randomUUID();

  if (explicitIdemKey) {
    const existingReplay = await findIdempotentAnalysisForUser(
      sessionUser.id,
      explicitIdemKey
    );
    if (existingReplay) {
      return NextResponse.json(
        {
          analysis: existingReplay,
          analysisId: existingReplay.id,
          idempotentReplay: true,
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  try {
    const profile = sanitizeProfileInput(bodyResult.data.profile);
    const analysis = await runHairAnalysis(validatedImages, profile);
    const consumed = await consumeCreditAndRecordAnalysis({
      idempotencyKey,
      userId: sessionUser.id,
      emailVerified: true,
      isPrivileged: sessionUser.unlimitedAccess,
      tier: "basic",
      focus: "hair-and-scalp",
      summary: analysis.summary,
      detectedConcerns: analysis.potentialConcerns,
      markers: analysis.observedCharacteristics.slice(0, 4).map((o, i) => ({
        index: String(i + 1).padStart(2, "0"),
        label: o.area,
        value: `${o.status}: ${o.observation}`,
      })),
      recommendations: analysis.personalisedRecommendations,
      suggestedRoutine: [
        { phase: "Morning Routine", steps: analysis.suggestedRoutine.morning },
        { phase: "Evening Routine", steps: analysis.suggestedRoutine.evening },
      ],
      recommendedProductsNote: analysis.limitations,
      imageMimeType: validatedImages[0]?.mimeType ?? "image/jpeg",
      imageRetained: false,
    });

    if (!consumed.ok) {
      return NextResponse.json(
        { error: "Free analysis credits exhausted.", code: consumed.code },
        { status: consumed.code === "QUOTA_EXHAUSTED" ? 403 : 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        ...analysis,
        analysisId: consumed.analysis.id,
        quota: {
          basicCredits: consumed.user.basicCredits,
          advancedCredits: consumed.user.advancedCredits,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    return errorJsonResponse(err);
  }
}
