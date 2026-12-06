import type { UploadedImageInput } from "@/lib/ai/types";

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// ~5 MB decoded binary per image (~6.8 MB base64)
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_SKIN_JSON_BYTES = 8 * 1024 * 1024;
export const MAX_HAIR_JSON_BYTES = 15 * 1024 * 1024;
export const MAX_TEXT_JSON_BYTES = 256 * 1024;

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();

  // Opportunistic cleanup so memory stays bounded
  if (rateLimitStore.size > 500) {
    for (const [k, bucket] of rateLimitStore.entries()) {
      if (bucket.resetAt <= now) {
        rateLimitStore.delete(k);
      }
    }
  }

  const existing = rateLimitStore.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function sanitizeText(value: unknown, maxLength = 500): string {
  if (typeof value !== "string") return "";
  // Strip ASCII control chars except newline/tab
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return cleaned.slice(0, maxLength);
}

export function sanitizeStringArray(
  value: unknown,
  maxItems = 10,
  maxItemLength = 120
): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    const clean = sanitizeText(entry, maxItemLength);
    if (clean) {
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export async function readJsonBodyWithLimit<T>(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: "Request payload exceeds maximum allowed size.",
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Unable to read request body.",
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: "Request payload exceeds maximum allowed size.",
    };
  }

  try {
    const data = JSON.parse(rawText) as T;
    if (!data || typeof data !== "object") {
      return { ok: false, status: 400, error: "Invalid JSON payload." };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 400, error: "Malformed JSON request body." };
  }
}

export function validateUploadedImage(
  raw: unknown
): { ok: true; image: UploadedImageInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Image payload is missing." };
  }

  const candidate = raw as { mimeType?: unknown; base64Data?: unknown };
  const mimeType = sanitizeText(candidate.mimeType, 40).toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      error: "Unsupported image format. Upload JPEG, PNG, or WebP.",
    };
  }

  if (typeof candidate.base64Data !== "string") {
    return { ok: false, error: "Image data must be base64 encoded." };
  }

  // Strip optional data URL prefix if sent
  const stripped = candidate.base64Data
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "")
    .replace(/\s+/g, "");

  if (stripped.length < 64) {
    return { ok: false, error: "Uploaded image appears empty or invalid." };
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(stripped)) {
    return { ok: false, error: "Invalid base64 image encoding." };
  }

  const estimatedBytes = Math.floor((stripped.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Image exceeds the 5 MB size limit.",
    };
  }

  return {
    ok: true,
    image: {
      mimeType,
      base64Data: stripped,
    },
  };
}
