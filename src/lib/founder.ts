const DEFAULT_FOUNDER_EMAIL = "jenakanhucharan20@gmail.com";

/**
 * Resolves the server-configured founder email from `FOUNDER_EMAIL`.
 * Falls back to the primary founder address when unset so local development
 * works while production environments can override via `FOUNDER_EMAIL`.
 */
export function getConfiguredFounderEmail(): string {
  const configured = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_FOUNDER_EMAIL;
}

/**
 * Verifies founder privileges strictly server-side.
 * Requires BOTH a verified email identity (`emailVerified === true`) AND
 * a case-insensitive match with the configured `FOUNDER_EMAIL`.
 */
export function isFounderEmail(
  email: string | null | undefined,
  emailVerified = false
): boolean {
  if (!emailVerified || typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return normalized === getConfiguredFounderEmail();
}
