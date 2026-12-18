export const FOUNDER_EMAIL = "jenakanhucharan20@gmail.com";

export function isFounderEmail(email: string | null | undefined): boolean {
  if (typeof email !== "string") return false;
  return email.trim().toLowerCase() === FOUNDER_EMAIL;
}
