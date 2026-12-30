export type AppTabId =
  | "home"
  | "analysis"
  | "progress"
  | "routine"
  | "profile";

export type GlowScreenId =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19;

export const GLOW_SCREENS: readonly {
  id: GlowScreenId;
  label: string;
  title: string;
  phase: "onboarding" | "scanner" | "app";
}[] = [
  { id: 1, label: "01 · Welcome Screen", title: "Welcome", phase: "onboarding" },
  { id: 2, label: "02 · Skin Goals", title: "Skin Goals", phase: "onboarding" },
  { id: 3, label: "03 · Age Selection", title: "Age", phase: "onboarding" },
  { id: 4, label: "04 · Skin Type", title: "Skin Type", phase: "onboarding" },
  { id: 5, label: "05 · Skin Concerns", title: "Concerns", phase: "onboarding" },
  { id: 6, label: "06 · Lifestyle", title: "Lifestyle", phase: "onboarding" },
  { id: 7, label: "07 · Profile Summary", title: "Skin Profile", phase: "onboarding" },
  { id: 8, label: "08 · How It Works", title: "How It Works", phase: "scanner" },
  { id: 9, label: "09 · Scan Preparation", title: "Scan Prep", phase: "scanner" },
  { id: 10, label: "10 · Privacy & Consent", title: "Privacy", phase: "scanner" },
  { id: 11, label: "11 · AI Face Scanner", title: "Analyse", phase: "scanner" },
  { id: 12, label: "12 · Analysis Loading", title: "Analysing", phase: "scanner" },
  { id: 13, label: "13 · Skin Dashboard", title: "Home", phase: "app" },
  { id: 14, label: "14 · Detailed Report", title: "Report", phase: "app" },
  { id: 15, label: "15 · Routine Plan", title: "Routine", phase: "app" },
  { id: 16, label: "16 · EDITH AI Assistant", title: "EDITH", phase: "app" },
  { id: 17, label: "17 · Skin Progress", title: "History", phase: "app" },
  { id: 18, label: "18 · Subscription", title: "Plans", phase: "app" },
  { id: 19, label: "19 · Profile & Settings", title: "Profile", phase: "app" },
] as const;

export const GLOW_NAV_SCREENS = new Set<GlowScreenId>([13, 14, 15, 16, 17, 19]);

export const APP_TABS: readonly {
  id: AppTabId;
  screenId: GlowScreenId;
  label: string;
  shortLabel: string;
}[] = [
  { id: "home", screenId: 13, label: "Home", shortLabel: "Home" },
  { id: "progress", screenId: 17, label: "History", shortLabel: "History" },
  { id: "analysis", screenId: 11, label: "Analyse", shortLabel: "Analyse" },
  { id: "routine", screenId: 16, label: "EDITH AI Assistant", shortLabel: "EDITH" },
  { id: "profile", screenId: 19, label: "Profile", shortLabel: "Profile" },
] as const;

export function sanitizeGlowScreen(
  raw: string | string[] | number | null | undefined,
  fallback: GlowScreenId = 1
): GlowScreenId {
  const val = Array.isArray(raw) ? raw[0] : raw;
  const num = typeof val === "number" ? val : Number.parseInt(String(val ?? ""), 10);
  if (Number.isInteger(num) && num >= 1 && num <= 19) {
    return num as GlowScreenId;
  }
  return fallback;
}

export function sanitizeAppTab(
  raw: string | string[] | null | undefined
): AppTabId {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== "string") return "home";
  const clean = val.trim().toLowerCase();
  if (
    clean === "home" ||
    clean === "analysis" ||
    clean === "progress" ||
    clean === "routine" ||
    clean === "profile"
  ) {
    return clean;
  }
  return "home";
}

export function mapTabToGlowScreen(tab: AppTabId): GlowScreenId {
  switch (tab) {
    case "analysis":
      return 11;
    case "progress":
      return 17;
    case "routine":
      return 15;
    case "profile":
      return 19;
    default:
      return 13;
  }
}

export interface ProgressComparisonDimensionDelta {
  dimension_id: string;
  label: string;
  baselineScore: number | null;
  currentScore: number | null;
  delta: number | null;
}

export interface ClientSkinComparisonResult {
  baselineId: string;
  currentId: string;
  baselineDate: string;
  currentDate: string;
  baselineScore: number | null;
  currentScore: number | null;
  overallDelta: number | null;
  comparableConditions: boolean;
  comparabilityNote: string;
  dimensionDeltas: ProgressComparisonDimensionDelta[];
}

interface ReportLikeItem {
  id: string;
  createdAt: string;
  overallScore: number | null;
  advancedReport: Record<string, unknown> | null;
}

export function buildClientSkinComparison(
  baseline: ReportLikeItem,
  current: ReportLikeItem
): ClientSkinComparisonResult {
  const baseAdv = (baseline.advancedReport ?? {}) as Record<string, unknown>;
  const currAdv = (current.advancedReport ?? {}) as Record<string, unknown>;

  const baseDims = Array.isArray(baseAdv.dimension_scores)
    ? (baseAdv.dimension_scores as Array<Record<string, unknown>>)
    : [];
  const currDims = Array.isArray(currAdv.dimension_scores)
    ? (currAdv.dimension_scores as Array<Record<string, unknown>>)
    : [];

  const baseMap = new Map<string, Record<string, unknown>>();
  for (const d of baseDims) {
    if (typeof d?.dimension_id === "string") baseMap.set(d.dimension_id, d);
  }

  const seen = new Set<string>();
  const dimensionDeltas: ProgressComparisonDimensionDelta[] = [];

  for (const c of currDims) {
    const id = typeof c?.dimension_id === "string" ? c.dimension_id : "";
    if (!id) continue;
    seen.add(id);
    const b = baseMap.get(id);
    const cScore =
      c.available && typeof c.score === "number" ? Number(c.score) : null;
    const bScore =
      b && b.available && typeof b.score === "number" ? Number(b.score) : null;
    const delta =
      cScore !== null && bScore !== null
        ? Math.round((cScore - bScore) * 10) / 10
        : null;
    dimensionDeltas.push({
      dimension_id: id,
      label: String(c.label || b?.label || id),
      baselineScore: bScore,
      currentScore: cScore,
      delta,
    });
  }

  for (const [id, b] of baseMap.entries()) {
    if (seen.has(id)) continue;
    const bScore =
      b.available && typeof b.score === "number" ? Number(b.score) : null;
    dimensionDeltas.push({
      dimension_id: id,
      label: String(b.label || id),
      baselineScore: bScore,
      currentScore: null,
      delta: null,
    });
  }

  const bQuality = (baseAdv.quality_metrics ?? {}) as Record<string, unknown>;
  const cQuality = (currAdv.quality_metrics ?? {}) as Record<string, unknown>;
  const bLight = String(bQuality.lighting_status || "unknown");
  const cLight = String(cQuality.lighting_status || "unknown");
  const comparable =
    bLight === "unknown" || cLight === "unknown" || bLight === cLight;

  const overallDelta =
    baseline.overallScore !== null && current.overallScore !== null
      ? Math.round((current.overallScore - baseline.overallScore) * 10) / 10
      : null;

  return {
    baselineId: baseline.id,
    currentId: current.id,
    baselineDate: baseline.createdAt,
    currentDate: current.createdAt,
    baselineScore: baseline.overallScore,
    currentScore: current.overallScore,
    overallDelta,
    comparableConditions: comparable,
    comparabilityNote: comparable
      ? "Capture lighting conditions align closely between scans."
      : `Lighting differed (${bLight} vs ${cLight}); compare visual changes under matched daylight.`,
    dimensionDeltas,
  };
}
