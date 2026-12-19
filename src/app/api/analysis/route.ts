import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import {
  ADVANCED_VISION_PROMPT_INSTRUCTIONS,
  buildStructuredReportPayload,
  computeImageQualitySummary,
  extractImageDimensions,
  type ClientQualityTelemetry,
} from "@/lib/ai/advancedReportBuilder";
import {
  MAX_VISION_IMAGE_BYTES,
  runGeminiVisionAnalysis,
  validateVisionImageBytes,
  VisionAnalysisError,
} from "@/lib/ai/visionAnalysis";
import { getSessionUser } from "@/lib/auth";
import {
  consumeCreditAndRecordAnalysis,
  findIdempotentAnalysisForUser,
  storePrivateAnalysisImage,
  type UserConcerns,
} from "@/lib/serverStore";

const ALLOWED_TIERS = new Set<AnalysisTierId>(["basic", "advanced"]);
const ALLOWED_FOCUSES = new Set<AnalysisFocusId>([
  "skin-and-hair",
  "facial-skin",
  "hair-and-scalp",
]);
export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      {
        error: "Please sign in to access your free AI analysis.",
        code: "UNAUTHORIZED",
      },
      { status: 401 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      {
        error: "Unable to read the uploaded form data. Please re-select your image and try again.",
        code: "INVALID_FORM_DATA",
      },
      { status: 400 }
    );
  }

  const file = formData.get("image");
  const tierRaw = formData.get("tier");
  const focusRaw = formData.get("focus");
  const categoriesRaw = formData.get("categories");
  const qualityRaw = formData.get("quality_report_json");
  const profileRaw = formData.get("skin_profile_json");
  const retainImage = formData.get("retain_image") !== "false";
  const headerIdem = request.headers.get("idempotency-key")?.trim() || "";
  const formIdemRaw = formData.get("idempotency_key");
  const formIdem = typeof formIdemRaw === "string" ? formIdemRaw.trim() : "";
  const requestIdRaw = formData.get("requestId");
  const requestId =
    typeof requestIdRaw === "string" && requestIdRaw.trim().length > 0
      ? requestIdRaw.trim().slice(0, 80)
      : undefined;
  const explicitIdemKey = (headerIdem || formIdem || requestId || "").slice(0, 128);
  const idempotencyKey = explicitIdemKey || crypto.randomUUID();

  if (explicitIdemKey) {
    try {
      const existingReplay = await findIdempotentAnalysisForUser(
        sessionUser.id,
        explicitIdemKey
      );
      if (existingReplay) {
        return NextResponse.json(
          {
            analysis: existingReplay,
            user: sessionUser,
            idempotentReplay: true,
            quota: {
              basicCredits: sessionUser.basicCredits,
              advancedCredits: sessionUser.advancedCredits,
            },
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "UNKNOWN_ERROR";
      if (
        errMsg === "SUPABASE_SCHEMA_MISSING" ||
        errMsg === "SUPABASE_CREDITS_UNAVAILABLE" ||
        (error instanceof Error &&
          (error.name === "SupabaseSchemaError" || error.name === "SupabaseCreditsError"))
      ) {
        console.error("[api/analysis] Supabase credit backend error:", errMsg);
        return NextResponse.json(
          {
            error:
              "Account credit storage is temporarily unavailable. No analysis credit was deducted.",
            code:
              errMsg === "SUPABASE_SCHEMA_MISSING"
                ? "SUPABASE_SCHEMA_MISSING"
                : "SUPABASE_CREDITS_UNAVAILABLE",
            quota: {
              basicCredits: sessionUser.basicCredits,
              advancedCredits: sessionUser.advancedCredits,
            },
          },
          { status: 503 }
        );
      }
      throw error;
    }
  }

  let categories: string[] = [];
  if (typeof categoriesRaw === "string" && categoriesRaw.trim().length > 0) {
    try {
      const parsedCats = JSON.parse(categoriesRaw) as unknown;
      if (Array.isArray(parsedCats)) {
        categories = parsedCats
          .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
          .slice(0, 6);
      }
    } catch {
      categories = [];
    }
  }

  let clientQuality: ClientQualityTelemetry | null = null;
  if (typeof qualityRaw === "string" && qualityRaw.trim()) {
    try {
      clientQuality = JSON.parse(qualityRaw) as ClientQualityTelemetry;
    } catch {
      clientQuality = null;
    }
  }

  let runtimeConcerns: UserConcerns | null = sessionUser.concerns;
  if (typeof profileRaw === "string" && profileRaw.trim()) {
    try {
      const p = JSON.parse(profileRaw) as Record<string, unknown>;
      runtimeConcerns = {
        primaryGoal:
          typeof p.primary_goal === "string"
            ? p.primary_goal
            : sessionUser.concerns?.primaryGoal || "",
        skinType:
          typeof p.skin_type === "string"
            ? p.skin_type
            : sessionUser.concerns?.skinType || "",
        hairType:
          typeof p.hair_type === "string"
            ? p.hair_type
            : sessionUser.concerns?.hairType || "",
        sensitivity:
          typeof p.sensitivity === "string"
            ? p.sensitivity
            : sessionUser.concerns?.sensitivity,
        notes: sessionUser.concerns?.notes || "",
      };
    } catch {
      // Keep stored concerns
    }
  }

  const tier: AnalysisTierId =
    typeof tierRaw === "string" && ALLOWED_TIERS.has(tierRaw as AnalysisTierId)
      ? (tierRaw as AnalysisTierId)
      : "basic";
  const focus: AnalysisFocusId =
    typeof focusRaw === "string" &&
    ALLOWED_FOCUSES.has(focusRaw as AnalysisFocusId)
      ? (focusRaw as AnalysisFocusId)
      : categories.includes("Hair and scalp") && categories.length === 1
        ? "hair-and-scalp"
        : categories.includes("Hair and scalp")
          ? "skin-and-hair"
          : "facial-skin";

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Please upload or capture a valid image before running analysis." },
      { status: 400 }
    );
  }

  if (file.size > MAX_VISION_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image size must be 8 MB or smaller." },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const imgBytes = new Uint8Array(arrayBuffer);
  const buffer = Buffer.from(arrayBuffer);
  let verifiedMimeType: ReturnType<typeof validateVisionImageBytes>;
  try {
    verifiedMimeType = validateVisionImageBytes(buffer, file.type);
  } catch (err) {
    const vErr =
      err instanceof VisionAnalysisError
        ? err
        : new VisionAnalysisError(
            "Uploaded file must be a valid JPG, PNG, or WebP image.",
            400,
            "UNSUPPORTED_IMAGE_FORMAT"
          );
    return NextResponse.json(
      { error: vErr.message, code: vErr.code },
      { status: vErr.status }
    );
  }

  const remainingCredits =
    tier === "advanced"
      ? sessionUser.advancedCredits
      : sessionUser.basicCredits;

  if (!sessionUser.unlimitedAccess && remainingCredits <= 0) {
    return NextResponse.json(
      {
        error: `Your Free plan ${tier === "advanced" ? "Advanced AI Analysis" : "Basic AI Analysis"} quota is exhausted (2 free ${tier} analyses used). Upgrade your plan on Pricing to continue.`,
        code: "QUOTA_EXHAUSTED",
        quota: {
          basicCredits: sessionUser.basicCredits,
          advancedCredits: sessionUser.advancedCredits,
        },
      },
      { status: 403 }
    );
  }

  const dims = extractImageDimensions(imgBytes);
  const qualitySummary = computeImageQualitySummary(dims, clientQuality);
  const qualityContext = `Image Quality Assessment Telemetry: Score ${qualitySummary.image_quality_score}/100, Resolution ${qualitySummary.width}x${qualitySummary.height}, Sharpness ${qualitySummary.blur_status}, Lighting ${qualitySummary.lighting_status}.`;

  let visionOutput: Awaited<ReturnType<typeof runGeminiVisionAnalysis>>;
  try {
    visionOutput = await runGeminiVisionAnalysis({
      base64Data: buffer.toString("base64"),
      mimeType: verifiedMimeType,
      tier,
      focus,
      categories,
      concerns: runtimeConcerns,
      qualityContext,
      schemaInstructions: ADVANCED_VISION_PROMPT_INSTRUCTIONS,
    });
  } catch (error) {
    if (error instanceof VisionAnalysisError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: error.status }
      );
    }

    console.error("[api/analysis] Unexpected vision error", {
      errorName: error instanceof Error ? error.name : "Unknown",
      mimeType: verifiedMimeType,
      bytes: buffer.length,
    });
    return NextResponse.json(
      {
        error:
          "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
        code: "ANALYSIS_FAILED",
      },
      { status: 502 }
    );
  }

  const structured = buildStructuredReportPayload(
    visionOutput.rawPayload ?? { ...visionOutput },
    {
      tier,
      focus,
      quality: qualitySummary,
      concerns: runtimeConcerns,
    }
  );

  const markers = visionOutput.markers.slice(0, tier === "advanced" ? 6 : 4).map((m, idx) => ({
    index:
      typeof m.index === "string" && m.index
        ? m.index
        : String(idx + 1).padStart(2, "0"),
    label: typeof m.label === "string" ? m.label : "Visible Characteristic",
    value: typeof m.value === "string" ? m.value : "Observed",
  }));

  const morningRoutineSteps = structured.advancedReport.recommendations.morning_routine;
  const eveningRoutineSteps = structured.advancedReport.recommendations.evening_routine;
  const suggestedRoutine =
    morningRoutineSteps.length > 0 || eveningRoutineSteps.length > 0
      ? [
          { phase: "Morning Routine", steps: morningRoutineSteps },
          { phase: "Evening Routine", steps: eveningRoutineSteps },
        ]
      : visionOutput.suggestedRoutine;

  const detectedConcerns =
    structured.advancedReport.structured_concerns.length > 0
      ? structured.advancedReport.structured_concerns.map((c) => c.concern_name)
      : visionOutput.detectedConcerns;

  const analysisId = crypto.randomUUID();
  const imgExt =
    verifiedMimeType === "image/png"
      ? ".png"
      : verifiedMimeType === "image/webp"
        ? ".webp"
        : ".jpg";
  const expectedStorageKey = retainImage ? `${sessionUser.id}/${analysisId}${imgExt}` : null;

  try {
    const consumed = await consumeCreditAndRecordAnalysis({
      idempotencyKey,
      analysisId,
      userId: sessionUser.id,
      requestId,
      emailVerified: true,
      isPrivileged: sessionUser.unlimitedAccess,
      tier,
      focus,
      categories,
      summary: structured.summary,
      detectedConcerns,
      markers,
      recommendations: visionOutput.recommendations
        .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
        .slice(0, 5),
      suggestedRoutine,
      recommendedProductsNote:
        typeof visionOutput.recommendedProductsNote === "string"
          ? visionOutput.recommendedProductsNote
          : "Choose gentle, fragrance-free skincare formulations aligned with your visible skin characteristics.",
      advancedReport: structured.advancedReport,
      imageStorageKey: expectedStorageKey,
      imageMimeType: verifiedMimeType,
      imageRetained: retainImage,
    });

    if (!consumed.ok) {
      return NextResponse.json(
        {
          error:
            consumed.code === "QUOTA_EXHAUSTED"
              ? "Your free analysis quota is exhausted. Please upgrade to continue."
              : "Account session is no longer valid.",
          code: consumed.code,
          quota: consumed.user
            ? {
                basicCredits: consumed.user.basicCredits,
                advancedCredits: consumed.user.advancedCredits,
              }
            : null,
        },
        { status: consumed.code === "QUOTA_EXHAUSTED" ? 403 : 401 }
      );
    }

    if (retainImage && !consumed.idempotentReplay) {
      await storePrivateAnalysisImage({
        userId: sessionUser.id,
        analysisId: consumed.analysis.id,
        mimeType: verifiedMimeType,
        bytes: imgBytes,
      });
    }

    return NextResponse.json(
      {
        analysis: consumed.analysis,
        user: consumed.user,
        idempotentReplay: Boolean(consumed.idempotentReplay),
        quota: {
          basicCredits: consumed.user.basicCredits,
          advancedCredits: consumed.user.advancedCredits,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    if (
      errMsg === "SUPABASE_SCHEMA_MISSING" ||
      errMsg === "SUPABASE_CREDITS_UNAVAILABLE" ||
      (error instanceof Error &&
        (error.name === "SupabaseSchemaError" || error.name === "SupabaseCreditsError"))
    ) {
      console.error("[api/analysis] Supabase credit backend error:", errMsg);
      return NextResponse.json(
        {
          error:
            "Account credit storage is temporarily unavailable. No analysis credit was deducted.",
          code:
            errMsg === "SUPABASE_SCHEMA_MISSING"
              ? "SUPABASE_SCHEMA_MISSING"
              : "SUPABASE_CREDITS_UNAVAILABLE",
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 503 }
      );
    }

    console.error("[api/analysis] Failed to persist analysis record", {
      errorCode:
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code)
          : "STORE_ERROR",
    });
    return NextResponse.json(
      {
        error:
          "Unable to save your analysis results right now. No analysis credit was deducted.",
        code: "STORAGE_FAILED",
      },
      { status: 500 }
    );
  }
}
