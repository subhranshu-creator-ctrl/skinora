import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { SKIN_ANALYSIS_SYSTEM_INSTRUCTION, HAIR_ANALYSIS_SYSTEM_INSTRUCTION } from "@/lib/ai/prompts";
import type { UserGender } from "@/lib/memberId/gender";
import type { UserConcerns } from "@/lib/serverStore";
import {
  ADVANCED_VISION_PROMPT_INSTRUCTIONS,
  type computeImageQualitySummary,
} from "@/lib/ai/advancedReportBuilder";
import type { OpenCvSkinInspection } from "@/lib/ai/cvBridge";
import type { DiagnosticErrorCategory } from "@/lib/ai/diagnostics";

export const DEFAULT_GEMINI_VISION_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite-preview",
  "gemini-flash-latest",
] as const;

export const DEFAULT_GEMINI_TIMEOUT_MS = 20_000;
export const DEFAULT_GEMINI_OVERALL_BUDGET_MS = 48_000;
export const MAX_TRANSIENT_RETRIES = 3;
const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);

export type GeminiFailureCode =
  | "AI_PROVIDER_UNCONFIGURED"
  | "AI_INVALID_CREDENTIALS"
  | "AI_MODEL_UNAVAILABLE"
  | "AI_RATE_LIMITED"
  | "AI_TIMEOUT"
  | "AI_INVALID_REQUEST"
  | "AI_MALFORMED_RESPONSE"
  | "AI_UPSTREAM_UNAVAILABLE"
  | "QUOTA_EXHAUSTED"
  | "REQUEST_IN_PROGRESS"
  | "USER_NOT_FOUND";

export class GeminiAnalysisError extends Error {
  readonly code: GeminiFailureCode;
  readonly httpStatus: number;
  readonly category: DiagnosticErrorCategory;
  readonly geminiHttpStatus: number | null;
  readonly model: string | null;
  readonly retryCount: number;
  readonly retryable: boolean;

  constructor(params: {
    code: GeminiFailureCode;
    message: string;
    httpStatus: number;
    category: DiagnosticErrorCategory;
    geminiHttpStatus?: number | null;
    model?: string | null;
    retryCount?: number;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = "GeminiAnalysisError";
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.category = params.category;
    this.geminiHttpStatus = params.geminiHttpStatus ?? null;
    this.model = params.model ?? null;
    this.retryCount = params.retryCount ?? 0;
    this.retryable = params.retryable ?? false;
  }
}

export interface VisionModelOutput extends Record<string, unknown> {
  summary: string;
  detectedConcerns?: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine?: { phase: string; steps: string[] }[];
  recommendedProductsNote?: string;
}

export interface GeminiVisionRunResult {
  output: VisionModelOutput;
  modelUsed: string;
  geminiHttpStatus: number;
  retryCount: number;
}

export interface GeminiVisionDependencies {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  apiKeyOverride?: string;
  modelsOverride?: readonly string[];
  timeoutMs?: number;
  overallBudgetMs?: number;
  requestId?: string;
}

function logGeminiVisionDebug(
  level: "info" | "warn" | "error",
  payload: Record<string, unknown>
): void {
  try {
    const safePayload = {
      component: "geminiVisionEngine",
      timestamp: new Date().toISOString(),
      ...payload,
    };
    if (level === "error") {
      console.error("[SKINBEAUTY_GEMINI_VISION]", JSON.stringify(safePayload));
    } else if (level === "warn") {
      console.warn("[SKINBEAUTY_GEMINI_VISION]", JSON.stringify(safePayload));
    } else {
      console.info("[SKINBEAUTY_GEMINI_VISION]", JSON.stringify(safePayload));
    }
  } catch {
    // Logging must never crash analysis execution
  }
}

async function readSafeUpstreamErrorDetail(res: Response): Promise<{
  statusLabel: string;
  detail: string;
}> {
  try {
    const raw = await res.text();
    if (!raw) return { statusLabel: "", detail: "" };
    try {
      const parsed = JSON.parse(raw) as {
        error?: { status?: string; message?: string };
      };
      const statusLabel = parsed.error?.status || "";
      const detail = (parsed.error?.message || raw)
        .replace(/(key=|api[_-]?key|aiza[a-z0-9_-]{10,}|aq\.[a-z0-9._-]+)/gi, "[REDACTED]")
        .slice(0, 220);
      return { statusLabel, detail };
    } catch {
      return {
        statusLabel: "",
        detail: raw
          .replace(/(key=|api[_-]?key|aiza[a-z0-9_-]{10,}|aq\.[a-z0-9._-]+)/gi, "[REDACTED]")
          .slice(0, 220),
      };
    }
  } catch {
    return { statusLabel: "", detail: "" };
  }
}

export function resolveConfiguredGeminiKey(override?: string): string {
  const raw = override !== undefined ? override : process.env.GEMINI_API_KEY || "";
  return raw.replace(/^\uFEFF/, "").trim();
}

export function resolveVisionCandidateModels(override?: readonly string[]): string[] {
  if (override && override.length > 0) {
    return override.map((m) => m.replace(/^models\//, "").trim()).filter(Boolean);
  }
  const envModel = process.env.GEMINI_MODEL?.trim().replace(/^models\//, "");
  if (envModel) {
    return [
      envModel,
      ...DEFAULT_GEMINI_VISION_MODELS.filter((m) => m !== envModel),
    ];
  }
  return [...DEFAULT_GEMINI_VISION_MODELS];
}

export function extractJsonObjectFromModelText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("EMPTY_JSON_TEXT");
  }

  // Strip optional markdown code fences
  const fenceStripped = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(fenceStripped);
  } catch {
    // Extract first balanced JSON object substring if surrounding prose appeared
    const start = fenceStripped.indexOf("{");
    if (start === -1) {
      throw new Error("NO_JSON_OBJECT_FOUND");
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < fenceStripped.length; i++) {
      const ch = fenceStripped[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            return JSON.parse(fenceStripped.slice(start, i + 1));
          }
        }
      }
    }
    throw new Error("TRUNCATED_JSON_OBJECT");
  }
}

export function extractNonThoughtTextFromCandidate(json: {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}): { text: string; finishReason: string | null } {
  const candidate = json.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const textParts = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text as string);
  return {
    text: textParts.join("\n").trim(),
    finishReason: candidate?.finishReason ?? null,
  };
}

export function validateVisionModelOutput(parsed: unknown): VisionModelOutput {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("SCHEMA_NOT_OBJECT");
  }
  const obj = parsed as Partial<VisionModelOutput>;
  if (typeof obj.summary !== "string" || obj.summary.trim().length < 8) {
    throw new Error("SCHEMA_MISSING_SUMMARY");
  }
  if (!Array.isArray(obj.markers) || obj.markers.length === 0) {
    throw new Error("SCHEMA_MISSING_MARKERS");
  }
  if (!Array.isArray(obj.recommendations) || obj.recommendations.length === 0) {
    throw new Error("SCHEMA_MISSING_RECOMMENDATIONS");
  }
  return obj as VisionModelOutput;
}

function parseRetryAfterMs(headerVal: string | null, attempt: number): number {
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(Math.round(secs * 1000), 6000);
    }
  }
  // Exponential backoff (attempt 0 -> ~700ms, 1 -> ~1400ms, 2 -> ~2800ms) with light jitter
  const base = 700 * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(base + jitter, 6000);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runGeminiVisionAnalysis(
  params: {
    base64Data: string;
    mimeType: string;
    tier: AnalysisTierId;
    focus: AnalysisFocusId;
    categories: string[];
    gender: UserGender | null;
    concerns: UserConcerns | null;
    qualitySummary: ReturnType<typeof computeImageQualitySummary>;
    cvInspection?: OpenCvSkinInspection | null;
  },
  deps: GeminiVisionDependencies = {}
): Promise<GeminiVisionRunResult> {
  const apiKey = resolveConfiguredGeminiKey(deps.apiKeyOverride);
  if (!apiKey) {
    throw new GeminiAnalysisError({
      code: "AI_PROVIDER_UNCONFIGURED",
      message:
        "Live AI vision analysis is not configured on this server (missing GEMINI_API_KEY). No analysis credit was deducted.",
      httpStatus: 503,
      category: "unconfigured",
      retryable: false,
    });
  }

  const fetchFn = deps.fetchImpl ?? fetch;
  const sleepFn = deps.sleepImpl ?? defaultSleep;
  const models = resolveVisionCandidateModels(deps.modelsOverride);
  const envTimeout = Number(process.env.GEMINI_TIMEOUT_MS);
  const timeoutMs =
    deps.timeoutMs ??
    (Number.isFinite(envTimeout) && envTimeout >= 5000
      ? Math.min(envTimeout, 45_000)
      : DEFAULT_GEMINI_TIMEOUT_MS);
  const overallBudgetMs =
    deps.overallBudgetMs ?? DEFAULT_GEMINI_OVERALL_BUDGET_MS;
  const startedAtMs = Date.now();
  const requestId = deps.requestId ?? "untracked";

  const genderContext = params.gender
    ? `Authenticated user gender: ${params.gender} (use solely where biologically or cosmetically relevant to visible skin observations, facial hair/shaving considerations, sebum characteristics, or routine texture preferences; never diagnose hormonal/medical conditions or assume skin type from gender alone).`
    : "Authenticated user gender: not specified.";

  const concernContext = params.concerns
    ? [
        `User self-reported skin profile (NEVER invent unprovided details):`,
        `- primaryGoal="${params.concerns.primaryGoal}", skinGoals="${(params.concerns.skinGoals || []).join(", ") || "none"}", primaryConcerns="${(params.concerns.primaryConcerns || []).join(", ") || "none"}", secondaryGoals="${(params.concerns.secondaryGoals || []).join(", ") || "none"}"`,
        `- skinType="${params.concerns.skinType}", sensitivity="${params.concerns.sensitivity || "not specified"}", age="${params.concerns.age ?? (params.concerns.ageRange || "not specified")}", hairType="${params.concerns.hairType}"`,
        `- lifestyle: sleep="${params.concerns.lifestyle?.sleep || "not specified"}", water="${params.concerns.lifestyle?.water || "not specified"}", sun="${params.concerns.lifestyle?.sun || "not specified"}", dailyTime="${params.concerns.lifestyle?.time || "not specified"}"`,
        `- currentRoutine="${params.concerns.currentRoutine || params.concerns.lifestyle?.routine || "not specified"}", currentProducts="${params.concerns.currentProducts || "none listed"}"`,
        `- ingredientSensitivities="${(params.concerns.ingredientSensitivities || []).join(", ") || "none"}", productReactions="${params.concerns.productReactions || "none"}"`,
        `- notes="${params.concerns.notes}"`,
        `IMPORTANT Phase 2 rule: Never suggest any active ingredient listed in ingredientSensitivities or productReactions. Explicitly distinguish self-reported skin profile from single-photo visual cues, and never stack strong exfoliants with retinoids.`,
      ].join("\n")
    : "No prior questionnaire details provided. Do not assume unprovided personal details.";
  const categoryList =
    params.categories.length > 0 ? params.categories.join(", ") : "Skin condition";

  const systemInstructionText =
    params.focus === "hair-and-scalp"
      ? HAIR_ANALYSIS_SYSTEM_INSTRUCTION
      : SKIN_ANALYSIS_SYSTEM_INSTRUCTION;

  const cvContext = params.cvInspection
    ? [
        `Empirical OpenCV Computer Vision Telemetry (landmark_method=${params.cvInspection.face_regions.landmark_method}, facial landmarks=${params.cvInspection.face_regions.landmarks?.point_count ?? 0}):`,
        `- Quality Gate Score: ${params.cvInspection.quality_metrics.image_quality_score}/100 (${params.cvInspection.quality_metrics.quality_status}, blur=${params.cvInspection.quality_metrics.blur_status}, brisque=${params.cvInspection.quality_metrics.brisque_score ?? "n/a"}, lighting=${params.cvInspection.quality_metrics.lighting_status}, WB=${params.cvInspection.quality_metrics.white_balance_status}, shadow=${params.cvInspection.quality_metrics.shadow_status})`,
        `- CIELAB Colorimetry: L*=${params.cvInspection.colorimetry_cielab.L_star}, a*=${params.cvInspection.colorimetry_cielab.a_star}, b*=${params.cvInspection.colorimetry_cielab.b_star}, ITA=${params.cvInspection.colorimetry_cielab.ita_angle_deg}° (${params.cvInspection.colorimetry_cielab.ita_tone_band}), mean ΔE00=${params.cvInspection.colorimetry_cielab.mean_inter_zone_delta_e_00}`,
        `- 10 Deterministic Skin Metrics: ${params.cvInspection.dimension_scores
          .map((d) => {
            const r = d as Record<string, unknown>;
            return `${String(r.dimension_id)}=${r.available ? String(r.score) : "WITHHELD(" + String(r.unavailable_reason || "gated") + ")"}`;
          })
          .join(", ")}`,
        "Respect every withheld OpenCV dimension above and do not invent scores for unassessable areas.",
      ].join("\n")
    : "OpenCV Pre-Inspection: Not run separately; apply strict visual uncertainty gating across all 10 skin metrics.";

  const basePrompt = [
    "You are Skinbeauty4u's cosmetic personal-care AI visual consultant for men and women of all skin tones and hair types.",
    `Analysis Tier: ${
      params.tier === "advanced"
        ? "Advanced AI Analysis (complete regional, visible hair, concerns, and observation-linked routines)"
        : "Basic AI Analysis (core visible summary & top up to 3 concerns)"
    }`,
    `Focus Area: ${params.focus}`,
    `Requested Categories: ${categoryList}`,
    `Image Quality Assessment Telemetry: Score ${params.qualitySummary.image_quality_score}/100, Resolution ${params.qualitySummary.width}x${params.qualitySummary.height}, Sharpness ${params.qualitySummary.blur_status}, Lighting ${params.qualitySummary.lighting_status}.`,
    cvContext,
    genderContext,
    concernContext,
    ADVANCED_VISION_PROMPT_INSTRUCTIONS,
  ].join("\n\n");

  let totalRetries = 0;
  let lastError: GeminiAnalysisError | null = null;
  let notFoundModels = 0;

  for (const model of models) {
    let schemaRepairPrompt = false;

    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
      const elapsedBeforeAttempt = Date.now() - startedAtMs;
      const remainingBudgetMs = overallBudgetMs - elapsedBeforeAttempt;
      if (remainingBudgetMs < 3_500 && lastError) {
        logGeminiVisionDebug("warn", {
          requestId,
          model,
          attempt: attempt + 1,
          event: "budget_exhausted",
          elapsedMs: elapsedBeforeAttempt,
          remainingBudgetMs,
          totalRetries,
        });
        break;
      }

      const attemptTimeoutMs = Math.max(
        4_000,
        Math.min(timeoutMs, remainingBudgetMs - 1_000)
      );
      const attemptStartedAt = Date.now();

      const promptText = schemaRepairPrompt
        ? `${basePrompt}\n\nIMPORTANT: Return ONLY one valid, complete, compact JSON object matching all required keys ("summary", "markers", "recommendations", etc.) with no markdown code fences or trailing prose.`
        : basePrompt;

      try {
        const res = await fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: systemInstructionText }],
              },
              contents: [
                {
                  role: "user",
                  parts: [
                    { text: promptText },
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
                maxOutputTokens: 6144,
              },
            }),
            signal: AbortSignal.timeout(attemptTimeoutMs),
          }
        );

        const attemptDurationMs = Date.now() - attemptStartedAt;

        if (res.status === 404) {
          notFoundModels += 1;
          const { detail } = await readSafeUpstreamErrorDetail(res);
          logGeminiVisionDebug("warn", {
            requestId,
            model,
            attempt: attempt + 1,
            httpStatus: 404,
            durationMs: attemptDurationMs,
            event: "model_not_found_fallback",
            detail,
          });
          lastError = new GeminiAnalysisError({
            code: "AI_MODEL_UNAVAILABLE",
            message:
              "Our primary AI vision model was unavailable and fallback models could not be reached. Please try again in a moment — no credit was deducted.",
            httpStatus: 502,
            category: "model_unavailable",
            geminiHttpStatus: 404,
            model,
            retryCount: totalRetries,
            retryable: true,
          });
          break; // Move directly to next candidate model
        }

        if (res.status === 401 || res.status === 403) {
          const { statusLabel, detail } = await readSafeUpstreamErrorDetail(res);
          logGeminiVisionDebug("error", {
            requestId,
            model,
            attempt: attempt + 1,
            httpStatus: res.status,
            durationMs: attemptDurationMs,
            event: "auth_error",
            statusLabel,
            detail,
          });
          throw new GeminiAnalysisError({
            code: "AI_INVALID_CREDENTIALS",
            message:
              "AI vision service credentials were rejected by the provider" +
              (statusLabel ? ` (${statusLabel})` : "") +
              ". Please verify GEMINI_API_KEY configuration. No analysis credit was deducted.",
            httpStatus: 502,
            category: "invalid_credentials",
            geminiHttpStatus: res.status,
            model,
            retryCount: totalRetries,
            retryable: false,
          });
        }

        if (res.status === 400) {
          const { statusLabel, detail } = await readSafeUpstreamErrorDetail(res);
          logGeminiVisionDebug("warn", {
            requestId,
            model,
            attempt: attempt + 1,
            httpStatus: 400,
            durationMs: attemptDurationMs,
            event: "invalid_request",
            statusLabel,
            detail,
          });
          throw new GeminiAnalysisError({
            code: "AI_INVALID_REQUEST",
            message:
              "The uploaded photograph could not be accepted by the AI image processor. Please try a clean JPG, PNG, or WEBP photo. No credit was deducted.",
            httpStatus: 400,
            category: "validation",
            geminiHttpStatus: 400,
            model,
            retryCount: totalRetries,
            retryable: false,
          });
        }

        if (RETRYABLE_HTTP_STATUSES.has(res.status)) {
          const { statusLabel, detail } = await readSafeUpstreamErrorDetail(res);
          const isRateLimit = res.status === 429;
          const isGatewayTimeout = res.status === 504;
          const backoffMs =
            attempt < MAX_TRANSIENT_RETRIES
              ? parseRetryAfterMs(
                  isRateLimit ? res.headers.get("retry-after") : null,
                  attempt
                )
              : 0;

          logGeminiVisionDebug("warn", {
            requestId,
            model,
            attempt: attempt + 1,
            maxAttempts: MAX_TRANSIENT_RETRIES + 1,
            httpStatus: res.status,
            statusLabel,
            durationMs: attemptDurationMs,
            backoffMs,
            event: isRateLimit ? "rate_limited_retry" : "transient_http_retry",
            detail,
          });

          lastError = new GeminiAnalysisError({
            code: isRateLimit
              ? "AI_RATE_LIMITED"
              : isGatewayTimeout
                ? "AI_TIMEOUT"
                : "AI_UPSTREAM_UNAVAILABLE",
            message: isRateLimit
              ? "Our AI skin analysis service is experiencing high demand right now. We retried automatically, and no analysis credit was deducted — please wait a few seconds and try again."
              : isGatewayTimeout
                ? "The AI service took longer than expected to respond after automatic retries. Your photo is safe and no credit was deducted — please tap Retry Analysis."
                : "Our AI skin analysis server hit a temporary hiccup after automatic retries. Your photo is preserved and no credit was deducted — please try again shortly.",
            httpStatus: isRateLimit ? 429 : isGatewayTimeout ? 504 : 502,
            category: isRateLimit
              ? "rate_limited"
              : isGatewayTimeout
                ? "timeout"
                : "upstream_unavailable",
            geminiHttpStatus: res.status,
            model,
            retryCount: totalRetries,
            retryable: true,
          });

          if (attempt < MAX_TRANSIENT_RETRIES) {
            const remainingAfterAttempt = overallBudgetMs - (Date.now() - startedAtMs);
            if (remainingAfterAttempt > backoffMs + 3_500) {
              totalRetries += 1;
              await sleepFn(backoffMs);
              continue;
            }
          }
          break; // Retries exhausted or budget low; try next candidate model
        }

        if (!res.ok) {
          const { statusLabel, detail } = await readSafeUpstreamErrorDetail(res);
          logGeminiVisionDebug("warn", {
            requestId,
            model,
            attempt: attempt + 1,
            httpStatus: res.status,
            durationMs: attemptDurationMs,
            event: "unexpected_http_status",
            statusLabel,
            detail,
          });
          lastError = new GeminiAnalysisError({
            code: "AI_UPSTREAM_UNAVAILABLE",
            message:
              "The AI skin analysis service could not complete this request right now. No credit was deducted — please try again shortly.",
            httpStatus: 502,
            category: "upstream_unavailable",
            geminiHttpStatus: res.status,
            model,
            retryCount: totalRetries,
            retryable: true,
          });
          break;
        }

        const payload = (await res.json()) as {
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
        };

        const { text: rawText, finishReason } = extractNonThoughtTextFromCandidate(payload);
        try {
          const extracted = extractJsonObjectFromModelText(rawText);
          const validated = validateVisionModelOutput(extracted);
          logGeminiVisionDebug("info", {
            requestId,
            model,
            attempt: attempt + 1,
            httpStatus: res.status,
            durationMs: attemptDurationMs,
            totalElapsedMs: Date.now() - startedAtMs,
            retryCount: totalRetries,
            finishReason,
            event: "vision_success",
          });
          return {
            output: validated,
            modelUsed: model,
            geminiHttpStatus: res.status,
            retryCount: totalRetries,
          };
        } catch (parseErr) {
          const parseMsg = parseErr instanceof Error ? parseErr.message : "PARSE_ERROR";
          logGeminiVisionDebug("warn", {
            requestId,
            model,
            attempt: attempt + 1,
            httpStatus: res.status,
            durationMs: attemptDurationMs,
            finishReason,
            event: "malformed_json_response",
            parseMsg,
          });
          lastError = new GeminiAnalysisError({
            code: "AI_MALFORMED_RESPONSE",
            message:
              "The AI service returned an incomplete analysis response. No credit was deducted — please tap Retry Analysis.",
            httpStatus: 502,
            category: "malformed_response",
            geminiHttpStatus: res.status,
            model,
            retryCount: totalRetries,
            retryable: true,
          });
          if (attempt < 1) {
            schemaRepairPrompt = true;
            totalRetries += 1;
            continue;
          }
          break;
        }
      } catch (err) {
        if (err instanceof GeminiAnalysisError) {
          throw err;
        }
        const errName = err instanceof Error ? err.name : "";
        const errMsg = err instanceof Error ? err.message.toLowerCase() : "";
        const isTimeout =
          errName === "TimeoutError" ||
          errName === "AbortError" ||
          errMsg.includes("timeout") ||
          errMsg.includes("aborted");

        const backoffMs =
          attempt < MAX_TRANSIENT_RETRIES ? parseRetryAfterMs(null, attempt) : 0;

        logGeminiVisionDebug("warn", {
          requestId,
          model,
          attempt: attempt + 1,
          maxAttempts: MAX_TRANSIENT_RETRIES + 1,
          durationMs: Date.now() - attemptStartedAt,
          backoffMs,
          isTimeout,
          errorName: errName || "Error",
          event: isTimeout ? "request_timeout_retry" : "network_error_retry",
        });

        lastError = new GeminiAnalysisError({
          code: isTimeout ? "AI_TIMEOUT" : "AI_UPSTREAM_UNAVAILABLE",
          message: isTimeout
            ? "The AI skin analysis timed out after automatic retries while inspecting your photo. Your photo is preserved and no credit was deducted — please try again."
            : "Temporary network interruption reaching the AI skin analysis service. We retried automatically and no credit was deducted — please tap Retry Analysis.",
          httpStatus: isTimeout ? 504 : 502,
          category: isTimeout ? "timeout" : "upstream_unavailable",
          geminiHttpStatus: isTimeout ? 504 : null,
          model,
          retryCount: totalRetries,
          retryable: true,
        });

        if (attempt < MAX_TRANSIENT_RETRIES) {
          const remainingAfterAttempt = overallBudgetMs - (Date.now() - startedAtMs);
          if (remainingAfterAttempt > backoffMs + 3_500) {
            totalRetries += 1;
            await sleepFn(backoffMs);
            continue;
          }
        }
        break;
      }
    }
  }

  if (lastError) {
    logGeminiVisionDebug("error", {
      requestId,
      event: "all_models_and_retries_failed",
      finalCode:
        notFoundModels >= models.length ? "AI_MODEL_UNAVAILABLE" : lastError.code,
      lastModel: lastError.model,
      lastGeminiHttpStatus: lastError.geminiHttpStatus,
      totalRetries,
      totalElapsedMs: Date.now() - startedAtMs,
    });
    throw new GeminiAnalysisError({
      code:
        notFoundModels >= models.length
          ? "AI_MODEL_UNAVAILABLE"
          : lastError.code,
      message: lastError.message,
      httpStatus: lastError.httpStatus,
      category: lastError.category,
      geminiHttpStatus: lastError.geminiHttpStatus,
      model: lastError.model,
      retryCount: totalRetries,
      retryable: lastError.retryable,
    });
  }

  throw new GeminiAnalysisError({
    code: "AI_UPSTREAM_UNAVAILABLE",
    message:
      "The AI analysis engine is temporarily unavailable. No analysis credit was deducted.",
    httpStatus: 502,
    category: "upstream_unavailable",
    retryCount: totalRetries,
    retryable: true,
  });
}
