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
  findIdempotentAnalysisForUser,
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
const DEFAULT_GEMINI_VISION_MODELS = [
  "gemini-3.1-flash-lite-preview",
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-flash-latest",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.0-flash",
] as const;

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function detectImageMagicMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function normalizeModelName(name: string): string {
  return name.trim().replace(/^models\//, "");
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

async function discoverActiveFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const available = (data.models ?? [])
      .filter(
        (m) =>
          typeof m.name === "string" &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => normalizeModelName(m.name!))
      .filter((name) => name.includes("gemini") && name.includes("flash") && !name.includes("tts"));
    return available.slice(0, 6);
  } catch {
    return [];
  }
}

interface VisionModelOutput extends Record<string, unknown> {
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote?: string;
}

async function invokeGeminiVisionModel(params: {
  apiKey: string;
  model: string;
  prompt: string;
  mimeType: string;
  base64Data: string;
}): Promise<{ ok: true; data: VisionModelOutput } | { ok: false; status: number; retryNextModel: boolean; reason: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: params.prompt },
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
            maxOutputTokens: 8192,
          },
        }),
        signal: AbortSignal.timeout(40000),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "NetworkError";
      console.error(`[api/analysis] Gemini transport error on ${params.model} attempt=${attempt + 1}:`, name);
      if (attempt === 0) continue;
      return {
        ok: false,
        status: name === "TimeoutError" || name === "AbortError" ? 504 : 502,
        retryNextModel: true,
        reason: name === "TimeoutError" || name === "AbortError" ? "GEMINI_TIMEOUT" : "GEMINI_NETWORK_ERROR",
      };
    }

    if (res.status === 404) {
      console.warn(`[api/analysis] Gemini model ${params.model} unavailable (HTTP 404); trying next candidate.`);
      return { ok: false, status: 404, retryNextModel: true, reason: "GEMINI_MODEL_NOT_FOUND" };
    }

    if (res.status === 401 || res.status === 403) {
      console.error(`[api/analysis] Gemini API auth rejected on ${params.model}: HTTP ${res.status}`);
      return { ok: false, status: res.status, retryNextModel: false, reason: "GEMINI_AUTH_ERROR" };
    }

    if (res.status === 400) {
      const errBody = await res.text().catch(() => "");
      console.error(`[api/analysis] Gemini rejected request on ${params.model} HTTP 400:`, errBody.slice(0, 240));
      return { ok: false, status: 400, retryNextModel: false, reason: "GEMINI_INVALID_ARGUMENT" };
    }

    if (res.status === 429 || res.status >= 500) {
      console.warn(`[api/analysis] Gemini transient HTTP ${res.status} on ${params.model} attempt=${attempt + 1}`);
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      return {
        ok: false,
        status: res.status,
        retryNextModel: true,
        reason: res.status === 429 ? "GEMINI_RATE_LIMIT" : `GEMINI_HTTP_${res.status}`,
      };
    }

    if (!res.ok) {
      return { ok: false, status: res.status, retryNextModel: true, reason: `GEMINI_HTTP_${res.status}` };
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const candidate = json.candidates?.[0];
    const finishReason = candidate?.finishReason || "UNKNOWN";
    const rawText = (candidate?.content?.parts ?? [])
      .map((p) => (typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim();

    if (!rawText) {
      console.warn(`[api/analysis] Gemini empty candidate on ${params.model} finishReason=${finishReason}`);
      return { ok: false, status: 502, retryNextModel: true, reason: "GEMINI_EMPTY_RESPONSE" };
    }

    try {
      const cleaned = stripJsonCodeFences(rawText);
      const parsed = JSON.parse(cleaned) as Partial<VisionModelOutput>;
      if (
        typeof parsed.summary !== "string" ||
        parsed.summary.trim().length === 0 ||
        !Array.isArray(parsed.markers) ||
        !Array.isArray(parsed.recommendations)
      ) {
        console.warn(`[api/analysis] Gemini invalid schema on ${params.model} finishReason=${finishReason}`);
        return { ok: false, status: 502, retryNextModel: true, reason: "GEMINI_INVALID_SCHEMA" };
      }
      return { ok: true, data: parsed as VisionModelOutput };
    } catch {
      console.warn(`[api/analysis] Gemini JSON parse error on ${params.model} finishReason=${finishReason} len=${rawText.length}`);
      return { ok: false, status: 502, retryNextModel: true, reason: "GEMINI_MALFORMED_JSON" };
    }
  }

  return { ok: false, status: 502, retryNextModel: true, reason: "GEMINI_RETRY_EXHAUSTED" };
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
  const apiKey = (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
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

  const override = process.env.GEMINI_MODEL ? normalizeModelName(process.env.GEMINI_MODEL) : "";
  const candidates = Array.from(
    new Set([
      ...(override ? [override] : []),
      ...DEFAULT_GEMINI_VISION_MODELS,
    ])
  );

  let lastReason = "GEMINI_UNAVAILABLE";
  let triedAll404 = true;

  for (const model of candidates) {
    const attempt = await invokeGeminiVisionModel({
      apiKey,
      model,
      prompt,
      mimeType: params.mimeType,
      base64Data: params.base64Data,
    });
    if (attempt.ok) return attempt.data;
    if (attempt.status !== 404) triedAll404 = false;
    lastReason = attempt.reason;
    if (!attempt.retryNextModel) {
      throw new Error(lastReason);
    }
  }

  if (triedAll404) {
    const discovered = await discoverActiveFlashModels(apiKey);
    for (const model of discovered) {
      if (candidates.includes(model)) continue;
      const attempt = await invokeGeminiVisionModel({
        apiKey,
        model,
        prompt,
        mimeType: params.mimeType,
        base64Data: params.base64Data,
      });
      if (attempt.ok) return attempt.data;
      lastReason = attempt.reason;
      if (!attempt.retryNextModel) {
        throw new Error(lastReason);
      }
    }
  }

  throw new Error(lastReason);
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
    const categoriesRaw = formData.get("categories");
    const qualityRaw = formData.get("quality_report_json");
    const profileRaw = formData.get("skin_profile_json");
    const retainImage = formData.get("retain_image") !== "false";
    const headerIdem = request.headers.get("idempotency-key")?.trim() || "";
    const formIdemRaw = formData.get("idempotency_key");
    const formIdem = typeof formIdemRaw === "string" ? formIdemRaw.trim() : "";
    const explicitIdemKey = (headerIdem || formIdem).slice(0, 128);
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

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image size must be 8 MB or smaller." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const imgBytes = new Uint8Array(arrayBuffer);
    const detectedMime = detectImageMagicMime(imgBytes);
    const declaredMime = file.type.toLowerCase();
    const normalizedMime =
      detectedMime ||
      (ALLOWED_IMAGE_MIMES.has(declaredMime)
        ? declaredMime === "image/jpg"
          ? "image/jpeg"
          : declaredMime
        : null);

    if (!normalizedMime || (!detectedMime && !ALLOWED_IMAGE_MIMES.has(declaredMime))) {
      return NextResponse.json(
        { error: "Uploaded file must be a valid JPG, PNG, or WebP image." },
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

    const dims = extractImageDimensions(imgBytes);
    const qualitySummary = computeImageQualitySummary(dims, clientQuality);
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const visionOutput = await runGeminiVisionAnalysis({
      base64Data,
      mimeType: normalizedMime,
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
      normalizedMime === "image/png"
        ? ".png"
        : normalizedMime === "image/webp"
          ? ".webp"
          : ".jpg";
    const expectedStorageKey = retainImage ? `${sessionUser.id}/${analysisId}${imgExt}` : null;

    const consumed = await consumeCreditAndRecordAnalysis({
      idempotencyKey,
      analysisId,
      userId: sessionUser.id,
      emailVerified: true,
      isPrivileged: sessionUser.unlimitedAccess,
      tier,
      focus,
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
      imageMimeType: normalizedMime,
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
        mimeType: normalizedMime,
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
    if (errMsg === "AI_PROVIDER_UNCONFIGURED") {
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

    if (errMsg === "SUPABASE_SCHEMA_MISSING" || errMsg === "SUPABASE_CREDITS_UNAVAILABLE" || (error instanceof Error && (error.name === "SupabaseSchemaError" || error.name === "SupabaseCreditsError"))) {
      console.error("[api/analysis] Supabase credit backend error:", errMsg);
      return NextResponse.json(
        {
          error:
            "Account credit storage is temporarily unavailable. No analysis credit was deducted.",
          code: errMsg === "SUPABASE_SCHEMA_MISSING" ? "SUPABASE_SCHEMA_MISSING" : "SUPABASE_CREDITS_UNAVAILABLE",
          quota: {
            basicCredits: sessionUser.basicCredits,
            advancedCredits: sessionUser.advancedCredits,
          },
        },
        { status: 503 }
      );
    }

    console.error("[api/analysis] Analysis pipeline failed cleanly:", errMsg);
    const httpStatus =
      errMsg === "GEMINI_RATE_LIMIT"
        ? 429
        : errMsg === "GEMINI_TIMEOUT"
          ? 504
          : errMsg === "GEMINI_INVALID_ARGUMENT"
            ? 400
            : 502;

    return NextResponse.json(
      {
        error:
          errMsg === "GEMINI_RATE_LIMIT"
            ? "The AI analysis service is temporarily busy. Please try again in a few seconds. No analysis credit was deducted."
            : errMsg === "GEMINI_TIMEOUT"
              ? "The AI analysis timed out before finishing. Please try again. No analysis credit was deducted."
              : "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
        code: errMsg,
        quota: {
          basicCredits: sessionUser.basicCredits,
          advancedCredits: sessionUser.advancedCredits,
        },
      },
      { status: httpStatus }
    );
  }
}
