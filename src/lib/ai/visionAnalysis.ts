import type { AnalysisFocusId, AnalysisTierId } from "@/data/glowai4u";
import type { UserConcerns } from "@/lib/serverStore";

export const MAX_VISION_IMAGE_BYTES = 8 * 1024 * 1024;
const GEMINI_TIMEOUT_MS = 20_000;
const GEMINI_OVERALL_BUDGET_MS = 46_000;
const MAX_VISION_RETRIES = 3;
const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);

const DEFAULT_VISION_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite-preview",
  "gemini-flash-latest",
];

export type SupportedVisionMimeType = "image/jpeg" | "image/png" | "image/webp";

export interface VisionModelOutput {
  summary: string;
  detectedConcerns: string[];
  markers: { index: string; label: string; value: string }[];
  recommendations: string[];
  suggestedRoutine: { phase: string; steps: string[] }[];
  recommendedProductsNote: string;
  rawPayload?: Record<string, unknown>;
}

export class VisionAnalysisError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = "ANALYSIS_FAILED") {
    super(message);
    this.name = "VisionAnalysisError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Verifies actual magic bytes (JPEG, PNG, WebP) so corrupted uploads, SVG/HEIC/BMP,
 * or empty browser MIME types are handled accurately before calling Gemini.
 */
export function validateVisionImageBytes(
  buffer: Buffer,
  declaredMime?: string
): SupportedVisionMimeType {
  if (buffer.length === 0) {
    throw new VisionAnalysisError(
      "Uploaded image file is empty. Please upload a valid JPG, PNG, or WebP photo.",
      400,
      "EMPTY_IMAGE"
    );
  }
  if (buffer.length > MAX_VISION_IMAGE_BYTES) {
    throw new VisionAnalysisError(
      "Image size must be 8 MB or smaller. Please upload a smaller JPG, PNG, or WebP photo.",
      400,
      "IMAGE_TOO_LARGE"
    );
  }

  let detected: SupportedVisionMimeType | null = null;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detected = "image/jpeg";
  } else if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detected = "image/png";
  } else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    detected = "image/webp";
  }

  if (!detected) {
    throw new VisionAnalysisError(
      "Unsupported or unreadable image format. Please upload a valid JPG, PNG, or WebP photograph.",
      400,
      "UNSUPPORTED_IMAGE_FORMAT"
    );
  }

  const normalizedDeclared = declaredMime?.trim().toLowerCase() ?? "";
  if (normalizedDeclared && normalizedDeclared.startsWith("image/")) {
    const mapped =
      normalizedDeclared === "image/jpg" ? "image/jpeg" : normalizedDeclared;
    if (mapped !== detected) {
      throw new VisionAnalysisError(
        "The uploaded image content does not match its declared format. Please upload a valid JPG, PNG, or WebP photo.",
        400,
        "MIME_MISMATCH"
      );
    }
  }

  return detected;
}

function getVisionModelCandidates(): string[] {
  const override = process.env.GEMINI_MODEL?.trim().replace(/^models\//, "");
  const ordered = override
    ? [override, ...DEFAULT_VISION_MODELS]
    : DEFAULT_VISION_MODELS;
  return [...new Set(ordered)];
}

function extractGeminiCandidateText(json: {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
}): string {
  const parts = json.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return "";
  }
  const nonThoughtTexts = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text!.trim())
    .filter(Boolean);
  if (nonThoughtTexts.length > 0) {
    return nonThoughtTexts.join("\n");
  }
  return parts
    .map((p) => (typeof p.text === "string" ? p.text.trim() : ""))
    .filter(Boolean)
    .join("\n");
}

function parseVisionJsonOutput(
  rawText: string,
  markerCount: number
): VisionModelOutput {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: Partial<VisionModelOutput>;
  try {
    parsed = JSON.parse(cleaned) as Partial<VisionModelOutput>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(cleaned.slice(start, end + 1)) as Partial<VisionModelOutput>;
      } catch {
        throw new VisionAnalysisError(
          "The AI analysis engine returned an unreadable response. No analysis credit was deducted.",
          502,
          "GEMINI_INVALID_JSON"
        );
      }
    } else {
      throw new VisionAnalysisError(
        "The AI analysis engine returned an unreadable response. No analysis credit was deducted.",
        502,
        "GEMINI_INVALID_JSON"
      );
    }
  }

  if (
    typeof parsed.summary !== "string" ||
    !parsed.summary.trim() ||
    !Array.isArray(parsed.markers) ||
    !Array.isArray(parsed.recommendations)
  ) {
    throw new VisionAnalysisError(
      "The AI analysis engine returned an incomplete assessment. No analysis credit was deducted.",
      502,
      "GEMINI_INVALID_SCHEMA"
    );
  }

  return {
    summary: parsed.summary.trim(),
    detectedConcerns: Array.isArray(parsed.detectedConcerns)
      ? parsed.detectedConcerns
          .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
          .slice(0, 5)
      : [],
    markers: parsed.markers.slice(0, markerCount).map((m, idx) => {
      const rawIdx = (m as { index?: unknown }).index;
      const idxStr =
        typeof rawIdx === "string" && rawIdx.trim()
          ? rawIdx.trim()
          : typeof rawIdx === "number"
            ? String(rawIdx).padStart(2, "0")
            : String(idx + 1).padStart(2, "0");
      return {
        index: idxStr,
        label:
          typeof m.label === "string" && m.label.trim()
            ? m.label.trim()
            : "Visible Marker",
        value:
          typeof m.value === "string" && m.value.trim()
            ? m.value.trim()
            : "Observed",
      };
    }),
    recommendations: parsed.recommendations
      .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
      .slice(0, 4),
    suggestedRoutine: Array.isArray(parsed.suggestedRoutine)
      ? parsed.suggestedRoutine
          .filter(
            (r): r is { phase: string; steps: string[] } =>
              Boolean(r) &&
              typeof r.phase === "string" &&
              Array.isArray(r.steps)
          )
          .slice(0, 3)
      : [],
    recommendedProductsNote:
      typeof parsed.recommendedProductsNote === "string" &&
      parsed.recommendedProductsNote.trim()
        ? parsed.recommendedProductsNote.trim()
        : "Explore gentle, barrier-supporting formulations suited to your routine.",
    rawPayload: parsed as Record<string, unknown>,
  };
}

function mapHttpError(status: number, bodyText: string): VisionAnalysisError {
  const lower = bodyText.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid")
  ) {
    return new VisionAnalysisError(
      "AI service authentication failed on the server. No analysis credit was deducted.",
      502,
      "AI_AUTH_ERROR"
    );
  }
  if (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return new VisionAnalysisError(
      "The AI service is busy or rate-limited right now. Please wait a moment and try again. No analysis credit was deducted.",
      429,
      "AI_RATE_LIMITED"
    );
  }
  if (status === 400 || lower.includes("invalid_argument")) {
    return new VisionAnalysisError(
      "This image could not be processed. Please upload a clear JPG, PNG, or WebP photograph. No analysis credit was deducted.",
      400,
      "AI_INVALID_IMAGE"
    );
  }
  if (status === 504 || lower.includes("deadline_exceeded")) {
    return new VisionAnalysisError(
      "The AI analysis timed out while processing this image. Please try again. No analysis credit was deducted.",
      504,
      "AI_TIMEOUT"
    );
  }
  return new VisionAnalysisError(
    "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
    502,
    `GEMINI_HTTP_${status}`
  );
}

export async function runGeminiVisionAnalysis(
  params: {
    base64Data: string;
    mimeType: SupportedVisionMimeType;
    tier: AnalysisTierId;
    focus: AnalysisFocusId;
    categories: string[];
    concerns: UserConcerns | null;
    qualityContext?: string;
    schemaInstructions?: string;
  },
  deps?: {
    fetchImpl?: typeof fetch;
    apiKey?: string;
    timeoutMs?: number;
    retryDelayMs?: number;
  }
): Promise<VisionModelOutput> {
  const apiKey = (deps?.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new VisionAnalysisError(
      "Live AI vision analysis is not active on this server yet (GEMINI_API_KEY is not configured). No analysis credit was deducted.",
      503,
      "AI_PROVIDER_UNCONFIGURED"
    );
  }

  const fetchFn = deps?.fetchImpl ?? fetch;
  const timeoutMs = deps?.timeoutMs ?? GEMINI_TIMEOUT_MS;
  const baseRetryDelayMs = deps?.retryDelayMs ?? 700;
  const startedAtMs = Date.now();

  const markerCount = params.tier === "advanced" ? 5 : 3;
  const concernContext = params.concerns
    ? `User concerns: primaryGoal="${params.concerns.primaryGoal}", skinType="${params.concerns.skinType}", hairType="${params.concerns.hairType}", sensitivity="${params.concerns.sensitivity || "not specified"}", notes="${params.concerns.notes}".`
    : "No prior questionnaire details provided.";
  const categoryList =
    params.categories.length > 0
      ? params.categories.join(", ")
      : "Skin condition";

  const defaultSchemaPrompt = [
    `Return strict JSON matching this exact schema with ${markerCount} condition insight markers, 2-4 detected visible concerns, 3 concise recommendations, and a Morning/Evening suggested routine:`,
    `{`,
    `  "summary": "2-sentence calm cosmetic overall assessment of visible characteristics (lighting, texture/tone or scalp/strand appearance).",`,
    `  "detectedConcerns": ["Visible concern 1", "Visible concern 2"],`,
    `  "markers": [{ "index": "01", "label": "Condition insight", "value": "Short observation" }],`,
    `  "recommendations": ["Recommendation 1...", "Recommendation 2...", "Recommendation 3..."],`,
    `  "suggestedRoutine": [`,
    `    { "phase": "Morning Routine", "steps": ["Step 1", "Step 2"] },`,
    `    { "phase": "Evening Routine", "steps": ["Step 1", "Step 2"] }`,
    `  ],`,
    `  "recommendedProductsNote": "1 concise sentence suggesting general ingredient categories or routine types to explore in GlowAi4U Products."`,
    `}`,
  ].join("\n");

  const prompt = [
    "You are GlowAi4U's cosmetic personal-care visual analysis assistant for men and women of all skin tones and hair types.",
    "Provide a calm, objective, non-medical assessment of visible skin, hair, and/or scalp characteristics in the uploaded photo.",
    "Important safety rule: explicitly treat this as an informational assessment of visible characteristics for personal-care guidance, NEVER a medical diagnosis.",
    `Analysis Tier: ${params.tier === "advanced" ? "Advanced AI Analysis (detailed multi-zone observations)" : "Basic AI Analysis (core visible observations)"}`,
    `Focus Area: ${params.focus}`,
    `Requested Categories: ${categoryList}`,
    ...(params.qualityContext ? [params.qualityContext] : []),
    concernContext,
    params.schemaInstructions ?? defaultSchemaPrompt,
  ].join("\n\n");

  const models = getVisionModelCandidates();
  let lastError: VisionAnalysisError = new VisionAnalysisError(
    "The AI analysis engine could not process this image right now. No analysis credit was deducted.",
    502,
    "ANALYSIS_FAILED"
  );

  for (const model of models) {
    // Allow up to MAX_VISION_RETRIES (3) exponential-backoff retries per model on 429/5xx/network hiccups
    for (let attempt = 0; attempt <= MAX_VISION_RETRIES; attempt++) {
      const remainingMs = GEMINI_OVERALL_BUDGET_MS - (Date.now() - startedAtMs);
      if (remainingMs < 3_500 && attempt > 0) {
        break;
      }
      const attemptTimeoutMs = Math.max(4_000, Math.min(timeoutMs, remainingMs - 1_000));
      const backoffMs = Math.min(baseRetryDelayMs * Math.pow(2, attempt), 5_000);

      try {
        const res = await fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            signal: AbortSignal.timeout(attemptTimeoutMs),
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
                temperature: 0.25,
                maxOutputTokens: 8192,
              },
            }),
          }
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.error("[api/analysis] Gemini upstream HTTP error", {
            model,
            attempt: attempt + 1,
            maxAttempts: MAX_VISION_RETRIES + 1,
            status: res.status,
            mimeType: params.mimeType,
            elapsedMs: Date.now() - startedAtMs,
          });

          if (res.status === 404) {
            lastError = mapHttpError(res.status, errText);
            break; // Try next model candidate
          }

          lastError = mapHttpError(res.status, errText);
          if (TRANSIENT_HTTP_STATUSES.has(res.status) && attempt < MAX_VISION_RETRIES) {
            if (baseRetryDelayMs > 0) {
              await new Promise((r) => setTimeout(r, backoffMs));
            }
            continue;
          }
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            throw lastError;
          }
          break; // Try next model candidate on persistent 429/5xx for this model
        }

        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
            finishReason?: string;
          }>;
        };
        const rawText = extractGeminiCandidateText(json);
        if (!rawText) {
          console.error("[api/analysis] Gemini empty candidate", {
            model,
            attempt: attempt + 1,
            finishReason: json.candidates?.[0]?.finishReason,
          });
          lastError = new VisionAnalysisError(
            "The AI analysis engine returned an empty response. Please try again. No analysis credit was deducted.",
            502,
            "GEMINI_EMPTY_RESPONSE"
          );
          if (attempt < MAX_VISION_RETRIES) continue;
          break;
        }

        return parseVisionJsonOutput(rawText, markerCount);
      } catch (err) {
        if (err instanceof VisionAnalysisError) {
          throw err;
        }
        const isTimeout =
          err instanceof Error &&
          (err.name === "TimeoutError" ||
            err.name === "AbortError" ||
            err.message.toLowerCase().includes("timed out"));

        console.error("[api/analysis] Gemini request exception", {
          model,
          attempt: attempt + 1,
          errorName: err instanceof Error ? err.name : "Unknown",
          isTimeout,
          elapsedMs: Date.now() - startedAtMs,
        });

        lastError = isTimeout
          ? new VisionAnalysisError(
              "The AI analysis timed out after automatic retries while processing this image. Please try again — no analysis credit was deducted.",
              504,
              "AI_TIMEOUT"
            )
          : new VisionAnalysisError(
              "The AI analysis service is temporarily unavailable after automatic retries. Please try again shortly — no analysis credit was deducted.",
              502,
              "ANALYSIS_FAILED"
            );

        if (attempt < MAX_VISION_RETRIES) {
          if (baseRetryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, backoffMs));
          }
          continue;
        }
        break;
      }
    }
  }

  throw lastError;
}
