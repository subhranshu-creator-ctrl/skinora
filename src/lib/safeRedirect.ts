const INTERNAL_BASE_ORIGIN = "https://skinbeauty.local";

/**
 * Validates that a post-authentication redirect path is strictly same-origin
 * relative (prevents open redirects via `//`, `/\`, schemes, or encoded tricks)
 * while preserving query strings such as `?tab=skin-analysis`.
 */
export function sanitizeNextPath(
  raw: string | string[] | null | undefined,
  fallback = "/dashboard"
): string {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== "string") return fallback;

  const trimmed = val.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, INTERNAL_BASE_ORIGIN);
    if (parsed.origin !== INTERNAL_BASE_ORIGIN) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || fallback;
  } catch {
    return fallback;
  }
}

export function buildSignInRedirectHref(destination: string): string {
  const safeDest = sanitizeNextPath(destination, "/dashboard");
  return `/signin?next=${encodeURIComponent(safeDest)}`;
}
