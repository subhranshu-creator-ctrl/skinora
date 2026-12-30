export type AppTabId =
  | "home"
  | "analysis"
  | "progress"
  | "routine"
  | "profile";

export const APP_TABS: readonly {
  id: AppTabId;
  label: string;
  shortLabel: string;
}[] = [
  { id: "home", label: "Home", shortLabel: "Home" },
  { id: "analysis", label: "Skin Analysis", shortLabel: "Scan" },
  { id: "progress", label: "My Progress", shortLabel: "Progress" },
  { id: "routine", label: "My Routine", shortLabel: "Routine" },
  { id: "profile", label: "Profile", shortLabel: "Profile" },
] as const;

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
