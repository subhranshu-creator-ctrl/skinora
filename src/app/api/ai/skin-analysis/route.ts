import { NextResponse } from "next/server";
import { runSkinAnalysis } from "@/lib/ai/analysis";
import {
  enforceRateLimit,
  errorJsonResponse,
  sanitizeProfileInput,
} from "@/lib/ai/http";
import {
  MAX_SKIN_JSON_BYTES,
  readJsonBodyWithLimit,
  validateUploadedImage,
} from "@/lib/ai/security";

interface SkinAnalysisRequestBody {
  image?: unknown;
  profile?: unknown;
}

export async function POST(request: Request) {
  const rateLimited = enforceRateLimit(request, "skin-analysis", 12, 60_000);
  if (rateLimited) return rateLimited;

  const bodyResult = await readJsonBodyWithLimit<SkinAnalysisRequestBody>(
    request,
    MAX_SKIN_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const imageResult = validateUploadedImage(bodyResult.data.image);
  if (!imageResult.ok) {
    return NextResponse.json(
      { error: imageResult.error, code: "INVALID_IMAGE" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const profile = sanitizeProfileInput(bodyResult.data.profile);
    const analysis = await runSkinAnalysis(imageResult.image, profile);
    return NextResponse.json(analysis, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorJsonResponse(err);
  }
}
