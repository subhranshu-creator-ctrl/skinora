import crypto from "node:crypto";

export type DiagnosticStage =
  | "validation"
  | "image_prep"
  | "quality_check"
  | "quota_check"
  | "gemini_request"
  | "schema_parse"
  | "persistence"
  | "completed";

export type DiagnosticErrorCategory =
  | "none"
  | "validation"
  | "image_corrupted"
  | "unsupported_format"
  | "image_quality"
  | "quota_exhausted"
  | "unconfigured"
  | "invalid_credentials"
  | "model_unavailable"
  | "rate_limited"
  | "timeout"
  | "upstream_unavailable"
  | "malformed_response"
  | "database_error"
  | "unknown";

export type CreditTxStatus =
  | "not_started"
  | "skipped_unlimited"
  | "idempotent_replay"
  | "deducted"
  | "released_on_error"
  | "not_deducted_on_error"
  | "quota_exhausted"
  | "failed";

export interface SanitizedImageMeta {
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  aspectRatio?: number;
}

export interface DiagnosticEvent {
  requestId: string;
  timestamp: string;
  route: string;
  stage: DiagnosticStage;
  durationMs: number;
  ok: boolean;
  httpStatus: number;
  errorCode: string;
  errorCategory: DiagnosticErrorCategory;
  safeMessage: string;
  model: string | null;
  geminiHttpStatus: number | null;
  retryCount: number;
  imageMeta: SanitizedImageMeta | null;
  dbStatus: "ok" | "error" | "not_reached";
  creditTxStatus: CreditTxStatus;
}

const MAX_BUFFER_EVENTS = 120;
const recentDiagnosticEvents: DiagnosticEvent[] = [];

const SENSITIVE_PATTERN =
  /(key=|api[_-]?key|bearer\s+[a-z0-9._-]+|aq\.[a-z0-9._-]+|aiza[a-z0-9_-]{10,}|sb_(?:publishable|secret)_[a-z0-9_-]+|eyj[a-z0-9_-]{10,})/gi;

export function sanitizeDiagnosticText(raw: string): string {
  return raw
    .replace(SENSITIVE_PATTERN, "[REDACTED]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]")
    .slice(0, 260);
}

export function createDiagnosticRequestId(): string {
  return `sb4u-${crypto.randomUUID().slice(0, 12)}`;
}

export function recordDiagnosticEvent(event: DiagnosticEvent): void {
  const sanitized: DiagnosticEvent = {
    ...event,
    safeMessage: sanitizeDiagnosticText(event.safeMessage),
  };

  recentDiagnosticEvents.unshift(sanitized);
  if (recentDiagnosticEvents.length > MAX_BUFFER_EVENTS) {
    recentDiagnosticEvents.length = MAX_BUFFER_EVENTS;
  }

  try {
    console.info("[SKINBEAUTY_AI_DIAGNOSTIC]", JSON.stringify(sanitized));
  } catch {
    // Logging must never break request flow
  }
}

export function getRecentDiagnosticEvents(limit = 40): DiagnosticEvent[] {
  const bounded = Math.max(1, Math.min(limit, MAX_BUFFER_EVENTS));
  return recentDiagnosticEvents.slice(0, bounded);
}

export function clearDiagnosticEventsForTests(): void {
  recentDiagnosticEvents.length = 0;
}
