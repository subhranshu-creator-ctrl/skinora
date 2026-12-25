export type DashboardSectionId =
  | "overview"
  | "skin-analysis"
  | "hair-analysis"
  | "history"
  | "reports"
  | "payments"
  | "profile"
  | "settings"
  | "support";

const VALID_SECTIONS = new Set<DashboardSectionId>([
  "overview",
  "skin-analysis",
  "hair-analysis",
  "history",
  "reports",
  "payments",
  "profile",
  "settings",
  "support",
]);

export function sanitizeDashboardSection(raw?: string | null): DashboardSectionId {
  if (raw && VALID_SECTIONS.has(raw as DashboardSectionId)) {
    return raw as DashboardSectionId;
  }
  return "overview";
}
