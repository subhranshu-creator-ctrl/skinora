import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";

export class AiServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = "AI_ERROR") {
    super(message);
    this.name = "AiServiceError";
    this.status = status;
    this.code = code;
  }
}

const PREFERRED_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite-preview",
  "gemini-flash-latest",
];

const MAX_GEMINI_RETRIES = 3;
const GEMINI_REQUEST_TIMEOUT_MS = 22_000;
const RETRYABLE_SDK_STATUSES = new Set([429, 500, 502, 503, 504]);

let cachedModel: { name: string; expiresAt: number } | null = null;

function getApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || "").replace(/^\uFEFF/, "").trim();
  if (!key) {
    throw new AiServiceError(
      "AI service is not configured on the server yet.",
      503,
      "MISSING_API_KEY"
    );
  }
  return key;
}

export function createGeminiClient(): GoogleGenAI {
  const apiKey = getApiKey();
  return new GoogleGenAI({ apiKey });
}

function normalizeModelName(name: string): string {
  return name.replace(/^models\//, "");
}

export async function resolveSupportedModel(
  client: GoogleGenAI
): Promise<string[]> {
  const overrideRaw = process.env.GEMINI_MODEL?.trim();
  const override = overrideRaw ? normalizeModelName(overrideRaw) : "";

  const now = Date.now();
  if (!override && cachedModel && cachedModel.expiresAt > now) {
    return [
      cachedModel.name,
      ...PREFERRED_MODELS.filter((m) => m !== cachedModel?.name),
    ];
  }

  try {
    const pager = await client.models.list({ config: { pageSize: 50 } });
    const available: string[] = [];

    for await (const model of pager) {
      const actions = model.supportedActions ?? [];
      if (model.name && actions.includes("generateContent")) {
        available.push(normalizeModelName(model.name));
      }
      if (available.length >= 40) break;
    }

    const prioritized = PREFERRED_MODELS.filter((p) => available.includes(p));
    const fallbackAvailable = available.filter(
      (m) =>
        m.includes("gemini") &&
        m.includes("flash") &&
        !m.includes("image") &&
        !m.includes("tts") &&
        !m.includes("8b") &&
        !prioritized.includes(m)
    );
    const baseList = Array.from(new Set([...prioritized, ...fallbackAvailable]));
    const ordered = override
      ? Array.from(new Set([override, ...baseList, ...PREFERRED_MODELS]))
      : baseList;
    if (ordered.length > 0) {
      if (!override) {
        cachedModel = { name: ordered[0], expiresAt: now + 10 * 60 * 1000 };
      }
      return ordered;
    }
  } catch (err) {
    // If listing fails due to auth/quota, map immediately instead of masking
    const mapped = mapGeminiError(err);
    if (mapped.status === 401 || mapped.status === 403) {
      throw mapped;
    }
    console.warn("[SKINBEAUTY_GEMINI] models.list fallback triggered:", mapped.code);
  }

  return override
    ? Array.from(new Set([override, ...PREFERRED_MODELS]))
    : PREFERRED_MODELS;
}

export function mapGeminiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;

  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  const rawMessage =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const lower = rawMessage.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  ) {
    return new AiServiceError(
      "AI service authentication failed. Please verify the server API key configuration.",
      502,
      "UPSTREAM_AUTH_ERROR"
    );
  }

  if (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return new AiServiceError(
      "AI request quota or rate limit reached. Please wait a moment and try again.",
      429,
      "UPSTREAM_RATE_LIMIT"
    );
  }

  if (status === 400 || lower.includes("invalid_argument")) {
    return new AiServiceError(
      "The provided image or input could not be processed. Please try a clearer JPEG, PNG, or WebP photo.",
      400,
      "INVALID_INPUT"
    );
  }

  if (status === 504 || lower.includes("deadline_exceeded") || lower.includes("timed out")) {
    return new AiServiceError(
      "The AI analysis took too long to respond. Please try again.",
      504,
      "UPSTREAM_TIMEOUT"
    );
  }

  return new AiServiceError(
    "Unable to complete the AI request right now. Please try again.",
    502,
    "UPSTREAM_FAILURE"
  );
}

export async function generateWithVerifiedModel(
  params: Omit<GenerateContentParameters, "model">
): Promise<{ text: string; modelUsed: string }> {
  const client = createGeminiClient();
  const candidates = await resolveSupportedModel(client);

  let lastError: unknown;
  for (const model of candidates) {
    for (let attempt = 0; attempt <= MAX_GEMINI_RETRIES; attempt++) {
      const startedAt = Date.now();
      try {
        const response = await client.models.generateContent({
          ...params,
          model,
          config: {
            ...params.config,
            httpOptions: {
              ...(params.config?.httpOptions ?? {}),
              timeout: GEMINI_REQUEST_TIMEOUT_MS,
            },
          },
        });
        const text = response.text?.trim();
        if (!text) {
          throw new AiServiceError(
            "The AI model returned an empty response. Please try again.",
            502,
            "EMPTY_RESPONSE"
          );
        }
        cachedModel = { name: model, expiresAt: Date.now() + 10 * 60 * 1000 };
        console.info(
          "[SKINBEAUTY_GEMINI]",
          JSON.stringify({
            model,
            attempt: attempt + 1,
            ok: true,
            durationMs: Date.now() - startedAt,
          })
        );
        return { text, modelUsed: model };
      } catch (err) {
        lastError = err;
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? Number((err as { status?: unknown }).status)
            : undefined;
        const msg = err instanceof Error ? err.message.toLowerCase() : "";

        const isNotFound =
          status === 404 ||
          msg.includes("not found") ||
          msg.includes("is not supported") ||
          msg.includes("no longer available");

        const isTransient =
          RETRYABLE_SDK_STATUSES.has(status ?? -1) ||
          msg.includes("unavailable") ||
          msg.includes("high demand") ||
          msg.includes("rate limit") ||
          msg.includes("resource_exhausted") ||
          msg.includes("deadline_exceeded") ||
          msg.includes("timed out") ||
          msg.includes("timeout") ||
          msg.includes("fetch failed") ||
          msg.includes("econnreset");

        console.warn(
          "[SKINBEAUTY_GEMINI]",
          JSON.stringify({
            model,
            attempt: attempt + 1,
            maxAttempts: MAX_GEMINI_RETRIES + 1,
            status: status ?? null,
            isNotFound,
            isTransient,
            durationMs: Date.now() - startedAt,
            reason: msg.slice(0, 160),
          })
        );

        if (isNotFound) {
          if (cachedModel?.name === model) {
            cachedModel = null;
          }
          break; // Immediately advance to next fallback model
        }

        if (isTransient) {
          if (cachedModel?.name === model) {
            cachedModel = null;
          }
          if (attempt < MAX_GEMINI_RETRIES) {
            const backoffMs = Math.min(700 * Math.pow(2, attempt), 5000);
            await new Promise((r) => setTimeout(r, backoffMs));
            continue;
          }
          break; // Retries exhausted for this model; move to next candidate
        }

        throw mapGeminiError(err);
      }
    }
  }

  throw mapGeminiError(lastError);
}
