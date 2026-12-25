export type UserGender = "male" | "female";

export function normalizeUserGender(raw: unknown): UserGender | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  if (clean === "male" || clean === "female") {
    return clean;
  }
  return null;
}

export function isValidUserGender(raw: unknown): raw is UserGender {
  return normalizeUserGender(raw) !== null;
}

export function formatGenderLabel(gender: UserGender | null | undefined): string {
  if (gender === "male") return "Male";
  if (gender === "female") return "Female";
  return "Not set";
}
