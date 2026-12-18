"use client";

import { useState } from "react";
import { FacialSkinMap, type FacialRegionData } from "@/components/FacialSkinMap";

export interface SkinDimensionItem {
  dimension_id: string;
  label: string;
  score: number | null;
  available: boolean;
  weight: number;
  confidence: number;
  status_label: string;
  unavailable_reason?: string | null;
  signal_basis: string;
}

export interface SkinIndexData {
  score: number | null;
  available: boolean;
  scoring_version: string;
  confidence: number;
  methodology_summary: string;
  available_dimensions: number;
  total_dimensions: number;
  unavailable_dimensions: string[];
  notice: string;
}

export interface StructuredConcernItem {
  concern_id: string;
  concern_name: string;
  location: string;
  severity: "mild" | "moderate" | "notable";
  why_identified: string;
  visual_evidence: string;
  confidence: number;
  contributing_factors: string[];
  recommended_care: string;
  what_to_monitor: string;
  goal_aligned: boolean;
}

export interface RoutineStepItem {
  step_number: number;
  step_name: string;
  category: string;
  what_it_does: string;
  why_recommended: string;
  how_to_use: string;
  precautions: string;
}

export interface IngredientItem {
  ingredient_id: string;
  name: string;
  purpose: string;
  potential_benefits: string;
  suitable_goals: string[];
  how_to_introduce: string;
  potential_irritation: string;
  compatibility_notes: string;
  personalized_relevance: string;
  avoid_due_to_sensitivity: boolean;
}

export interface ThirtyDayPhaseItem {
  week_range: string;
  title: string;
  focus: string;
  actions: string[];
  watch_for: string;
}

export interface ProgressComparisonData {
  previous_analysis_id: string;
  previous_created_at: string;
  previous_skin_index: number | null;
  current_skin_index: number | null;
  skin_index_delta: number | null;
  comparable_conditions: boolean;
  comparability_warning: string | null;
  dimension_deltas: {
    dimension_id: string;
    label: string;
    previous_score: number | null;
    current_score: number | null;
    delta: number | null;
  }[];
}

export interface Phase1SkinReportPayload {
  analysis_id: string;
  tier: "basic" | "advanced";
  created_at?: string;
  summary: string;
  quality_metrics: {
    width: number;
    height: number;
    blur_score: number;
    blur_status: string;
    lighting_status: string;
    white_balance_status: string;
    shadow_status?: string;
    beauty_filter_detected?: boolean;
  };
  colorimetry_cielab?: Record<string, unknown>;
  skin_index?: SkinIndexData | null;
  dimension_scores?: SkinDimensionItem[];
  region_assessments?: FacialRegionData[];
  structured_concerns?: StructuredConcernItem[];
  ingredient_guidance?: IngredientItem[];
  plan_30_days?: ThirtyDayPhaseItem[];
  profile_vs_observed?: {
    user_reported?: Record<string, unknown>;
    ai_observed?: Record<string, unknown>;
  };
  progress_comparison?: ProgressComparisonData | null;
  recommendations: {
    morning_routine: string[];
    evening_routine: string[];
    weekly_routine: string[];
    type_specific: string[];
    concern_specific: string[];
    morning_steps?: RoutineStepItem[];
    evening_steps?: RoutineStepItem[];
    disclaimer: string;
  };
}

interface SkinIntelligenceReportProps {
  report: Phase1SkinReportPayload;
  isFounder: boolean;
}

export function SkinIntelligenceReport({
  report,
  isFounder,
}: SkinIntelligenceReportProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const isAdvanced = report.tier === "advanced" || isFounder;
  const skinIndex = report.skin_index;
  const dimensions = report.dimension_scores ?? [];
  const regions = report.region_assessments ?? [];
  const concerns = report.structured_concerns ?? [];
  const ingredients = report.ingredient_guidance ?? [];
  const amSteps = report.recommendations.morning_steps ?? [];
  const pmSteps = report.recommendations.evening_steps ?? [];
  const plan30 = report.plan_30_days ?? [];
  const comparison = report.progress_comparison;
  const userReported = report.profile_vs_observed?.user_reported ?? {};
  const aiObserved = report.profile_vs_observed?.ai_observed ?? {};

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError("");
    try {
      const res = await fetch(
        `/api/analysis/${encodeURIComponent(report.analysis_id)}/pdf`,
        { credentials: "same-origin" }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string; error?: string };
        setPdfError(body.detail || body.error || "Unable to generate PDF report right now.");
        setDownloadingPdf(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `skinbeauty-skin-report-${report.analysis_id.slice(0, 8)}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setPdfError("Network error while downloading PDF report.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {/* 1. COMPOSITE SKIN INDEX + HEADER SUMMARY */}
      <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/65 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-4 flex flex-col items-center lg:items-start gap-3">
          <div className="flex items-center gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Skin Index (0–100)
            </span>
            {skinIndex && (
              <span className="rounded-full bg-[#EDE5D8] border border-[#C5A477]/50 px-2.5 py-0.5 font-label text-[10px] text-[#6E5634]">
                {skinIndex.scoring_version}
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-[54px] leading-none text-[#292721] tabular-nums">
              {skinIndex?.available && skinIndex.score !== null
                ? skinIndex.score
                : "N/A"}
            </span>
            {skinIndex?.available && skinIndex.score !== null && (
              <span className="font-body text-body-md text-on-surface-variant">
                / 100
              </span>
            )}
          </div>

          {skinIndex && (
            <div className="w-full max-w-[260px] flex flex-col gap-1.5">
              <div className="h-2 w-full rounded-full bg-[#EDE5D8] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C48F84] via-[#B89566] to-[#7A6448] transition-all duration-500"
                  style={{
                    width: `${
                      skinIndex.available && skinIndex.score !== null
                        ? Math.max(4, Math.min(100, skinIndex.score))
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between font-label text-[11px] text-on-surface-variant">
                <span>AI Confidence: {Math.round(skinIndex.confidence * 100)}%</span>
                <span>
                  {skinIndex.available_dimensions}/{skinIndex.total_dimensions} metrics
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 flex flex-col gap-3">
          <p className="font-body text-body-lg text-on-surface text-pretty">
            {report.summary}
          </p>
          {skinIndex && (
            <p className="font-body text-[13px] text-on-surface-variant">
              {skinIndex.methodology_summary}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="font-label text-[11px] text-[#7A6448]">
              {skinIndex?.notice ||
                "Cosmetic visual appearance score only — not a medical assessment."}
            </span>

            {isAdvanced ? (
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="btn-3d-tactile cursor-pointer rounded-full bg-[#292721] text-[#F5F1E8] px-5 py-2 font-body text-label-md hover:bg-[#3B382F] disabled:opacity-60"
              >
                {downloadingPdf ? "Preparing PDF..." : "Download PDF Report"}
              </button>
            ) : (
              <span className="rounded-full border border-[#C5A477]/55 bg-[#EDE5D8]/70 px-3.5 py-1 font-label text-[10.5px] uppercase text-[#6E5634]">
                PDF Report &amp; 30-Day Plan in Advanced Tier
              </span>
            )}
          </div>
          {pdfError && (
            <p role="alert" className="font-body text-xs text-[#8E2A2A]">
              {pdfError}
            </p>
          )}
        </div>
      </div>

      {/* 2. USER-REPORTED PROFILE VS AI-OBSERVED TELEMETRY */}
      {(Object.keys(userReported).length > 0 || Object.keys(aiObserved).length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-surface border border-[#C5A477]/50 p-5 flex flex-col gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
              User-Reported Profile (Self-Entered)
            </span>
            <div className="grid grid-cols-2 gap-2 font-body text-[13.5px] text-on-surface-variant">
              <span>
                <strong className="text-on-surface">Skin Type:</strong>{" "}
                {String(userReported.skin_type ?? "Not provided")}
              </span>
              <span>
                <strong className="text-on-surface">Sensitivity:</strong>{" "}
                {String(userReported.sensitivity ?? "Not provided")}
              </span>
              <span>
                <strong className="text-on-surface">Primary Goal:</strong>{" "}
                {String(userReported.primary_goal ?? "Not provided")}
              </span>
              <span>
                <strong className="text-on-surface">Routine:</strong>{" "}
                {String(userReported.current_routine ?? "Not provided")}
              </span>
            </div>
            {Array.isArray(userReported.ingredient_sensitivities) &&
              userReported.ingredient_sensitivities.length > 0 && (
                <p className="font-body text-[12.5px] text-[#8E2A2A]">
                  Avoidance flags: {userReported.ingredient_sensitivities.join(", ")}
                </p>
              )}
          </div>

          <div className="rounded-2xl bg-[#EDE5D8]/55 border border-[#C5A477]/50 p-5 flex flex-col gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
              AI-Observed Visual Telemetry (Camera Reading)
            </span>
            <div className="grid grid-cols-2 gap-2 font-body text-[13.5px] text-on-surface-variant">
              <span>
                <strong className="text-on-surface">CIELAB ITA Band:</strong>{" "}
                {String(aiObserved.ita_tone_band ?? "Unavailable")}
              </span>
              <span>
                <strong className="text-on-surface">Visible Zones:</strong>{" "}
                {String(aiObserved.visible_region_count ?? 0)} /{" "}
                {String(aiObserved.total_regions ?? 8)}
              </span>
              <span>
                <strong className="text-on-surface">Lighting / WB:</strong>{" "}
                {report.quality_metrics.lighting_status} / {report.quality_metrics.white_balance_status}
              </span>
              <span>
                <strong className="text-on-surface">Shadows / Filter:</strong>{" "}
                {report.quality_metrics.shadow_status ?? "low"}
                {report.quality_metrics.beauty_filter_detected ? " · Smooth filter noted" : ""}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 3. EIGHT VISUAL DIMENSIONS */}
      {dimensions.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              8 Skin Index Visual Dimensions
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Higher scores indicate more balanced visible characteristics
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {dimensions.map((dim) => (
              <div
                key={dim.dimension_id}
                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-body text-label-md font-medium text-on-surface">
                    {dim.label}
                  </span>
                  <span className="font-display text-[22px] leading-none text-[#292721] tabular-nums">
                    {dim.available && dim.score !== null ? dim.score : "—"}
                  </span>
                </div>

                {dim.available && dim.score !== null ? (
                  <>
                    <div className="h-1.5 w-full rounded-full bg-[#EDE5D8] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#7A6448]"
                        style={{ width: `${Math.max(4, Math.min(100, dim.score))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 font-label text-[10.5px] text-[#7A6448]">
                      <span>{dim.status_label}</span>
                      <span>Conf {Math.round(dim.confidence * 100)}%</span>
                    </div>
                  </>
                ) : (
                  <p className="font-body text-[12px] text-[#8E2A2A]">
                    Unavailable: {dim.unavailable_reason || "Inconclusive measurement."}
                  </p>
                )}

                {isAdvanced && (
                  <p className="font-body text-[11.5px] text-on-surface-variant">
                    {dim.signal_basis}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. INTERACTIVE 8-REGION FACIAL MAP */}
      {regions.length > 0 && (
        <div className="flex flex-col gap-3">
          <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
            Facial Region Mapping (8 Anatomical Zones)
          </span>
          <FacialSkinMap regions={regions} isAdvanced={isAdvanced} />
        </div>
      )}

      {/* 5. STRUCTURED CONCERN DETECTION */}
      {concerns.length > 0 && (
        <div className="flex flex-col gap-3">
          <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
            {isAdvanced
              ? "Prioritized Skin Concerns (Detailed Assessment)"
              : "Top Visible Concerns (Up to 3 on Basic Plan)"}
          </span>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {concerns.map((concern) => (
              <div
                key={concern.concern_id}
                className="rounded-2xl bg-surface border border-[#C5A477]/50 p-5 flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[22px] leading-snug text-on-surface">
                      {concern.concern_name}
                    </h3>
                    <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                      {concern.location} · {concern.severity} prominence
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {concern.goal_aligned && (
                      <span className="rounded-full bg-[#292721] text-[#F5F1E8] px-2.5 py-0.5 font-label text-[10px] uppercase">
                        Goal Priority
                      </span>
                    )}
                    <span className="rounded-full bg-[#EDE5D8] px-2.5 py-0.5 font-label text-[10px] text-[#6E5634]">
                      Conf {Math.round(concern.confidence * 100)}%
                    </span>
                  </div>
                </div>

                <p className="font-body text-[13.5px] text-on-surface">
                  <strong>Why identified:</strong> {concern.why_identified}
                </p>
                {isAdvanced && (
                  <>
                    <p className="font-body text-[13px] text-on-surface-variant">
                      <strong>Supporting evidence:</strong> {concern.visual_evidence}
                    </p>
                    <p className="font-body text-[13px] text-on-surface-variant">
                      <strong>Possible contributing factors:</strong>{" "}
                      {concern.contributing_factors.join("; ")}
                    </p>
                  </>
                )}
                <p className="font-body text-[13.5px] text-on-surface-variant">
                  <strong>Recommended care:</strong> {concern.recommended_care}
                </p>
                <p className="font-body text-[12.5px] text-[#7A6448]">
                  <strong>What to monitor:</strong> {concern.what_to_monitor}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. PERSONALIZED MORNING & EVENING ROUTINES */}
      {(amSteps.length > 0 || pmSteps.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
          {[
            { title: "Morning Routine (AM)", steps: amSteps },
            { title: "Evening Routine (PM)", steps: pmSteps },
          ].map((col) => (
            <div
              key={col.title}
              className="rounded-2xl bg-surface border border-[#C5A477]/55 p-5 flex flex-col gap-3.5"
            >
              <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                {col.title}
              </span>
              <div className="flex flex-col gap-3">
                {col.steps.map((step) => (
                  <div
                    key={`${col.title}-${step.step_number}`}
                    className="rounded-xl bg-[#FAF8F4] border border-[#C5A477]/35 p-3.5 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-body text-label-md font-medium text-on-surface">
                        {step.step_number}. {step.step_name}
                      </span>
                      <span className="font-label text-[10px] uppercase text-[#7A6448]">
                        {step.category}
                      </span>
                    </div>
                    <p className="font-body text-[13px] text-on-surface-variant">
                      <strong>What it does:</strong> {step.what_it_does}
                    </p>
                    {isAdvanced && (
                      <p className="font-body text-[12.5px] text-on-surface-variant">
                        <strong>Why recommended:</strong> {step.why_recommended}
                      </p>
                    )}
                    <p className="font-body text-[13px] text-on-surface">
                      <strong>How to use:</strong> {step.how_to_use}
                    </p>
                    <p className="font-body text-[12px] text-[#7A6448]">
                      <strong>Precautions:</strong> {step.precautions}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 7. INGREDIENT INTELLIGENCE */}
      {ingredients.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Ingredient Intelligence ({ingredients.length}{" "}
              {isAdvanced ? "Key Actives" : "Core Highlights"})
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Educational guidance — does not replace dermatology care
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {ingredients.map((ing) => (
              <div
                key={ing.ingredient_id}
                className={`rounded-xl border p-4 flex flex-col gap-2 ${
                  ing.avoid_due_to_sensitivity
                    ? "border-[#8E2A2A]/45 bg-[#8E2A2A]/5"
                    : "border-[#C5A477]/45 bg-surface"
                }`}
              >
                <span className="font-body text-label-md font-medium text-on-surface">
                  {ing.name}
                </span>
                <p className="font-body text-[12.5px] text-on-surface-variant">
                  {ing.purpose}
                </p>
                <p className="font-body text-[12px] text-on-surface">
                  <strong>Relevance:</strong> {ing.personalized_relevance}
                </p>
                {isAdvanced && (
                  <>
                    <p className="font-body text-[12px] text-on-surface-variant">
                      <strong>Introduce:</strong> {ing.how_to_introduce}
                    </p>
                    <p className="font-body text-[11.5px] text-on-surface-variant">
                      <strong>Watch / Compatibility:</strong> {ing.potential_irritation}{" "}
                      {ing.compatibility_notes}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. 30-DAY SKINCARE PLAN (ADVANCED / PREMIUM / FOUNDER) */}
      {isAdvanced && plan30.length > 0 && (
        <div className="flex flex-col gap-3">
          <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
            30-Day Skincare Roadmap
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {plan30.map((phase) => (
              <div
                key={phase.week_range}
                className="rounded-xl bg-[#EDE5D8]/55 border border-[#C5A477]/50 p-4 flex flex-col gap-2"
              >
                <span className="font-label text-[10.5px] uppercase text-[#7A6448]">
                  {phase.week_range}
                </span>
                <h4 className="font-display text-[20px] leading-tight text-on-surface">
                  {phase.title}
                </h4>
                <p className="font-body text-[12.5px] text-on-surface-variant">
                  {phase.focus}
                </p>
                <ul className="flex flex-col gap-1 font-body text-[12px] text-on-surface">
                  {phase.actions.map((act) => (
                    <li key={act}>· {act}</li>
                  ))}
                </ul>
                <p className="font-body text-[11.5px] text-[#7A6448] pt-1">
                  Monitor: {phase.watch_for}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. HISTORICAL SKIN PROGRESS COMPARISON */}
      {comparison && (
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/55 p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Scan Comparison vs Previous Scan (
              {new Date(comparison.previous_created_at).toLocaleDateString()})
            </span>
            <span
              className={`rounded-full px-3 py-0.5 font-label text-[10.5px] uppercase ${
                comparison.comparable_conditions
                  ? "bg-[#EDE5D8] text-[#6E5634]"
                  : "bg-[#8E2A2A]/10 text-[#8E2A2A]"
              }`}
            >
              {comparison.comparable_conditions
                ? "Comparable Lighting"
                : "Different Capture Conditions"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-body text-body-md">
            <span>
              Previous Skin Index:{" "}
              <strong>{comparison.previous_skin_index ?? "N/A"}</strong>
            </span>
            <span>
              Current Skin Index:{" "}
              <strong>{comparison.current_skin_index ?? "N/A"}</strong>
            </span>
            {comparison.skin_index_delta !== null && (
              <span>
                Difference:{" "}
                <strong>
                  {comparison.skin_index_delta >= 0 ? "+" : ""}
                  {comparison.skin_index_delta}
                </strong>
              </span>
            )}
          </div>

          {comparison.comparability_warning && (
            <p className="font-body text-[13px] text-on-surface-variant">
              {comparison.comparability_warning}
            </p>
          )}
        </div>
      )}

      <p className="font-label text-mono-xs text-on-surface-variant/85">
        {report.recommendations.disclaimer}
      </p>
    </div>
  );
}
