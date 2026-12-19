import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { getSessionUser } from "@/lib/auth";
import {
  ADVANCED_VISION_PROMPT_INSTRUCTIONS,
  buildStructuredReportPayload,
  computeImageQualitySummary,
  extractImageDimensions,
  type ClientQualityTelemetry,
} from "@/lib/ai/advancedReportBuilder";
import {
  consumeCreditAndRecordAnalysis,
  storePrivateAnalysisImage,
  type UserConcerns,
} from "@/lib/serverStore";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TIERS = new Set<AnalysisTierId>(["basic", "advanced"]);
const ALLOWED_FOCUSES = new Set<AnalysisFocusId>([
  "skin-and-hair",
  "facial-skin",
  "hair-and-scalp",
]);
const GEMINI_VISION_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.0-flash",
] as const;

interface VisionModelOutput extends Record<string, unknown> {
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote?: string;
}

async function runGeminiVisionAnalysis(params: {
  base64Data: string;
  mimeType: string;
  tier: AnalysisTierId;
  focus: AnalysisFocusId;
  categories: string[];
  concerns: UserConcerns | null;
  qualitySummary: ReturnType<typeof computeImageQualitySummary>;
}): Promise<VisionModelOutput> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("AI_PROVIDER_UNCONFIGURED");
  }

  const concernContext = params.concerns
    ? `User profile: primaryGoal="${params.concerns.primaryGoal}", skinType="${params.concerns.skinType}", hairType="${params.concerns.hairType}", sensitivity="${params.concerns.sensitivity || "not specified"}", notes="${params.concerns.notes}".`
    : "No prior questionnaire details provided. Do not assume unprovided personal details.";
  const categoryList =
    params.categories.length > 0 ? params.categories.join(", ") : "Skin condition";

  const prompt = [
    "You are Skinbeauty4u's cosmetic personal-care AI visual consultant for men and women of all skin tones and hair types.",
    `Analysis Tier: ${params.tier === "advanced" ? "Advanced AI Analysis (complete regional, visible hair, concerns, and observation-linked routines)" : "Basic AI Analysis (core visible summary & top up to 3 concerns)"}`,
    `Focus Area: ${params.focus}`,
    `Requested Categories: ${categoryList}`,
    `Image Quality Assessment Telemetry: Score ${params.qualitySummary.image_quality_score}/100, Resolution ${params.qualitySummary.width}x${params.qualitySummary.height}, Sharpness ${params.qualitySummary.blur_status}, Lighting ${params.qualitySummary.lighting_status}.`,
    concernContext,
    ADVANCED_VISION_PROMPT_INSTRUCTIONS,
  ].join("\n\n");

  let lastStatus = 502;
  for (const model of GEMINI_VISION_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: params.mimeType,
                    data: params.base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
            maxOutputTokens: 4096,
          },
        }),
        signal: AbortSignal.timeout(25000),
      }
    );

    if (res.status === 404) continue;
    if (!res.ok) {
      lastStatus = res.status;
      throw new Error(`GEMINI_HTTP_${res.status}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error("GEMINI_EMPTY_RESPONSE");
    }

    const parsed = JSON.parse(rawText) as Partial<VisionModelOutput>;
    if (
      typeof parsed.summary !== "string" ||
      !Array.isArray(parsed.markers) ||
      !Array.isArray(parsed.recommendations)
    ) {
      throw new Error("GEMINI_INVALID_SCHEMA");
    }
    return parsed as VisionModelOutput;
  }

  throw new Error(`GEMINI_HTTP_${lastStatus}`);
}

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

  try {
    const formData = await request.formData();
    const file = formData.get("image");
    const tierRaw = formData.get("tier");
    const focusRaw = formData.get("focus");
    const captureModeRaw = formData.get("capture_mode");
    const categoriesRaw = formData.get("categories");
    const qualityRaw = formData.get("quality_report_json");
    const profileRaw = formData.get("skin_profile_json");
    const retainImage = formData.get("retain_image") !== "false";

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

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Uploaded file must be a JPG, PNG, or WebP image." },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image size must be 8 MB or smaller." },
        { status: 400 }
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

    const arrayBuffer = await file.arrayBuffer();
    const imgBytes = new Uint8Array(arrayBuffer);
    const dims = extractImageDimensions(imgBytes);
    const qualitySummary = computeImageQualitySummary(dims, clientQuality);
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const visionOutput = await runGeminiVisionAnalysis({
      base64Data,
      mimeType: file.type,
      tier,
      focus,
      categories,
      concerns: runtimeConcerns,
      qualitySummary,
    });

    const structured = buildStructuredReportPayload(visionOutput, {
      tier,
      focus,
      quality: qualitySummary,
      concerns: runtimeConcerns,
    });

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
    const suggestedRoutine = [
      { phase: "Morning Routine", steps: morningRoutineSteps },
      { phase: "Evening Routine", steps: eveningRoutineSteps },
    ];

    const analysisId = crypto.randomUUID();
    const imgExt =
      file.type === "image/png"
        ? ".png"
        : file.type === "image/webp"
          ? ".webp"
          : ".jpg";
    const expectedStorageKey = retainImage ? `${sessionUser.id}/${analysisId}${imgExt}` : null;
    const captureMode =
      typeof captureModeRaw === "string" && captureModeRaw.trim()
        ? captureModeRaw.trim().slice(0, 40)
        : null;
    const inlineImageBase64 =
      retainImage && imgBytes.length <= 1572864
        ? Buffer.from(imgBytes).toString("base64")
        : null;

    const consumed = await consumeCreditAndRecordAnalysis({
      analysisId,
      userId: sessionUser.id,
      tier,
      focus,
      captureMode,
      categories,
      summary: structured.summary,
      detectedConcerns: structured.advancedReport.structured_concerns.map(
        (c) => c.concern_name
      ),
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
      imageMimeType: file.type,
      imageDataBase64: inlineImageBase64,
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

    if (retainImage) {
      await storePrivateAnalysisImage({
        userId: sessionUser.id,
        analysisId,
        mimeType: file.type,
        bytes: imgBytes,
      });
    }

    return NextResponse.json(
      {
        analysis: consumed.analysis,
        user: consumed.user,
        quota: {
          basicCredits: consumed.user.basicCredits,
          advancedCredits: consumed.user.advancedCredits,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "AI_PROVIDER_UNCONFIGURED") {
      return NextResponse.json(
        {
          error:
            "Live AI vision analysis is not active on this server yet (GEMINI_API_KEY is not configured). No analysis credit was deducted.",
          code: "AI_PROVIDER_UNCONFIGURED",
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        error:
          "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
        code: "ANALYSIS_FAILED",
      },
      { status: 502 }
    );
  }
}
