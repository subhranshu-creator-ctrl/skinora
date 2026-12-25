import crypto from "node:crypto";

export const MEMBER_ID_PREFIX = "SB4U-";
export const MEMBER_ID_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const MEMBER_ID_CODE_LENGTH = 6;
export const MEMBER_ID_REGEX = /^SB4U-[A-Z0-9]{6}$/;

/**
 * Normalizes a candidate Member ID cleanly into uppercase `SB4U-XXXXXX` format if valid,
 * or returns uppercased trimmed input for error handling.
 */
export function normalizeMemberId(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase();
}

export function isValidMemberId(raw: string | null | undefined): boolean {
  return MEMBER_ID_REGEX.test(normalizeMemberId(raw));
}

export function looksLikeMemberIdInput(raw: string | null | undefined): boolean {
  const normalized = normalizeMemberId(raw);
  return normalized.startsWith("SB4U-") || isValidMemberId(normalized);
}

/**
 * Generates a cryptographically strong, unbiased random uppercase alphanumeric
 * Skinbeauty4u Member ID in format `SB4U-XXXXXX`.
 * Rejection sampling avoids modulo bias across the 36-character alphabet (252 = 7 * 36).
 */
export function generateSecureMemberId(): string {
  const chars: string[] = [];
  while (chars.length < MEMBER_ID_CODE_LENGTH) {
    const buf = crypto.randomBytes(12);
    for (let i = 0; i < buf.length && chars.length < MEMBER_ID_CODE_LENGTH; i += 1) {
      const byte = buf[i];
      if (byte < 252) {
        chars.push(MEMBER_ID_ALPHABET[byte % 36]);
      }
    }
  }
  return `${MEMBER_ID_PREFIX}${chars.join("")}`;
}

/**
 * Allocates a collision-free Member ID with retry guarantees.
 */
export async function allocateUniqueMemberId(
  isTaken: (candidate: string) => Promise<boolean>,
  maxAttempts = 32
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateSecureMemberId();
    const taken = await isTaken(candidate);
    if (!taken) {
      return candidate;
    }
  }
  throw new Error(
    `Unable to generate a unique Skinbeauty4u Member ID after ${maxAttempts} attempts.`
  );
}

export function maskEmailForPrivacy(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return "Hidden for Privacy";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const firstChar = local[0] ?? "*";
  return `${firstChar}***@${domain}`;
}
