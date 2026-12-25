import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import { SKIN_ANALYSIS_SYSTEM_INSTRUCTION, HAIR_ANALYSIS_SYSTEM_INSTRUCTION } from "@/lib/ai/prompts";
import type { UserGender } from "@/lib/memberId/gender";
import type { UserConcerns } from "@/lib/serverStore";
import {
  ADVANCED_VISION_PROMPT_INSTRUCTIONS,
  type computeImageQualitySummary,
} from "@/lib/ai/advancedReportBuilder";
import type { DiagnosticErrorCategory } from "@/lib/ai/diagnostics";

export const DEFAULT_GEMINI_VISION_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
] as const;

export const DEFAULT_GEMINI_TIMEOUT_MS = 32_000;
export const MAX_TRANSIENT_RETRIES = 2;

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
      return Math.min(Math.round(secs * 1000), 8000);
    }
  }
  // Controlled exponential backoff with light jitter: ~600ms, ~1600ms
  const base = 500 * Math.pow(2, attempt);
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
      ? Math.min(envTimeout, 50_000)
      : DEFAULT_GEMINI_TIMEOUT_MS);

  const genderContext = params.gender
    ? `Authenticated user gender: ${params.gender} (use solely where biologically or cosmetically relevant to visible skin observations, facial hair/shaving considerations, sebum characteristics, or routine texture preferences; never diagnose hormonal/medical conditions or assume skin type from gender alone).`
    : "Authenticated user gender: not specified.";

  const concernContext = params.concerns
    ? `User profile: primaryGoal="${params.concerns.primaryGoal}", skinType="${params.concerns.skinType}", hairType="${params.concerns.hairType}", sensitivity="${params.concerns.sensitivity || "not specified"}", notes="${params.concerns.notes}".`
    : "No prior questionnaire details provided. Do not assume unprovided personal details.";
  const categoryList =
    params.categories.length > 0 ? params.categories.join(", ") : "Skin condition";

  const systemInstructionText =
    params.focus === "hair-and-scalp"
      ? HAIR_ANALYSIS_SYSTEM_INSTRUCTION
      : SKIN_ANALYSIS_SYSTEM_INSTRUCTION;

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
            signal: AbortSignal.timeout(timeoutMs),
          }
        );

        if (res.status === 404) {
          notFoundModels += 1;
          lastError = new GeminiAnalysisError({
            code: "AI_MODEL_UNAVAILABLE",
            message:
              "Configured Gemini Vision model was unavailable on upstream API. Trying fallback or please check GEMINI_MODEL configuration. No credit was deducted.",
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
          let detailHint = "";
          try {
            const errJson = (await res.json()) as {
              error?: { status?: string; message?: string };
            };
            detailHint = errJson.error?.status || "";
          } catch {
            // ignore
          }
          throw new GeminiAnalysisError({
            code: "AI_INVALID_CREDENTIALS",
            message:
              "AI vision service credentials were rejected by the provider" +
              (detailHint ? ` (${detailHint})` : "") +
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

        if (res.status === 429) {
          lastError = new GeminiAnalysisError({
            code: "AI_RATE_LIMITED",
            message:
              "The AI analysis engine is experiencing temporary high demand (rate limit). Please wait a few seconds and retry. No credit was deducted.",
            httpStatus: 429,
            category: "rate_limited",
            geminiHttpStatus: 429,
            model,
            retryCount: totalRetries,
            retryable: true,
          });
          if (attempt < MAX_TRANSIENT_RETRIES) {
            totalRetries += 1;
            await sleepFn(
              parseRetryAfterMs(res.headers.get("retry-after"), attempt)
            );
            continue;
          }
          break; // Try next fallback model if current model is rate-limited
        }

        if (res.status >= 500) {
          lastError = new GeminiAnalysisError({
            code: "AI_UPSTREAM_UNAVAILABLE",
            message:
              "The upstream AI service returned a temporary server error. Please try again shortly. No credit was deducted.",
            httpStatus: 502,
            category: "upstream_unavailable",
            geminiHttpStatus: res.status,
            model,
            retryCount: totalRetries,
            retryable: true,
          });
          if (attempt < MAX_TRANSIENT_RETRIES) {
            totalRetries += 1;
            await sleepFn(parseRetryAfterMs(null, attempt));
            continue;
          }
          break;
        }

        const payload = (await res.json()) as {
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
        };

        const { text: rawText } = extractNonThoughtTextFromCandidate(payload);
        try {
          const extracted = extractJsonObjectFromModelText(rawText);
          const validated = validateVisionModelOutput(extracted);
          return {
            output: validated,
            modelUsed: model,
            geminiHttpStatus: res.status,
            retryCount: totalRetries,
          };
        } catch {
          lastError = new GeminiAnalysisError({
            code: "AI_MALFORMED_RESPONSE",
            message:
              "The AI engine returned an incomplete response structure. Please retry — no credit was deducted.",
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

        lastError = new GeminiAnalysisError({
          code: isTimeout ? "AI_TIMEOUT" : "AI_UPSTREAM_UNAVAILABLE",
          message: isTimeout
            ? "The AI analysis timed out while inspecting your photograph. Please retry with the same photo — no credit was deducted."
            : "Temporary network interruption reaching the AI analysis engine. Please retry — no credit was deducted.",
          httpStatus: isTimeout ? 504 : 502,
          category: isTimeout ? "timeout" : "upstream_unavailable",
          geminiHttpStatus: isTimeout ? 504 : null,
          model,
          retryCount: totalRetries,
          retryable: true,
        });

        if (attempt < MAX_TRANSIENT_RETRIES) {
          totalRetries += 1;
          await sleepFn(parseRetryAfterMs(null, attempt));
          continue;
        }
        break;
      }
    }
  }

  if (lastError) {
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
