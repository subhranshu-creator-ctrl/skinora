import { NextResponse } from "next/server";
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

interface HairAnalysisRequestBody {
  images?: unknown;
  profile?: unknown;
}

export async function POST(request: Request) {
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

  try {
    const profile = sanitizeProfileInput(bodyResult.data.profile);
    const analysis = await runHairAnalysis(validatedImages, profile);
    return NextResponse.json(analysis, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorJsonResponse(err);
  }
}
