const DEFAULT_FOUNDER_EMAIL = "jenakanhucharan20@gmail.com";
const DEFAULT_CEO_EMAIL = "skinbeauty.support@gmail.com";

export const FOUNDER_EMAIL = DEFAULT_FOUNDER_EMAIL;
export const CEO_EMAIL = DEFAULT_CEO_EMAIL;

export type AccountRole = "customer" | "founder" | "ceo";
export type AccountStatus = "active" | "suspended";

function normalizeEmail(email: string | null | undefined): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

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
 * Resolves the server-configured CEO email from `CEO_EMAIL`.
 * Falls back to the primary CEO address when unset.
 */
export function getConfiguredCeoEmail(): string {
  const configured = process.env.CEO_EMAIL?.trim().toLowerCase();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_CEO_EMAIL;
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
  if (!emailVerified) return false;
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return normalized === getConfiguredFounderEmail();
}

/**
 * Verifies CEO privileges strictly server-side.
 * Requires BOTH a verified email identity (`emailVerified === true`) AND
 * an exact case-insensitive match with the server-configured `CEO_EMAIL`.
 */
export function isCeoEmail(
  email: string | null | undefined,
  emailVerified = false
): boolean {
  if (!emailVerified) return false;
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return normalized === getConfiguredCeoEmail();
}

export function hasVerifiedCeoRole(params: {
  email: string | null | undefined;
  emailVerified?: boolean;
  role?: string | null;
  accountStatus?: string | null;
}): boolean {
  if (!isCeoEmail(params.email, Boolean(params.emailVerified))) {
    return false;
  }
  if (params.accountStatus === "suspended") {
    return false;
  }
  if (params.role && params.role !== "ceo") {
    return false;
  }
  return true;
}

export function hasUnlimitedAccessEmail(
  email: string | null | undefined,
  emailVerified = false
): boolean {
  return (
    isFounderEmail(email, emailVerified) || isCeoEmail(email, emailVerified)
  );
}
