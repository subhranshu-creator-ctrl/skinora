"use client";

import { useState } from "react";
import { DigitalVerificationCard } from "@/components/DigitalVerificationCard";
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
  identified_observation?: string;
  what_it_does: string;
  why_recommended: string;
  product_characteristics?: string;
  how_to_use: string;
  frequency_of_use?: string;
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

export interface VisionCharacteristicFindingData {
  characteristic_id: string;
  label: string;
  status: "observed" | "estimated" | "not_assessable" | "not_enough_image_information";
  assessment: string;
  confidence: "high" | "moderate" | "low" | "unavailable";
  confidence_score?: number;
  supporting_evidence: string;
}

export interface VisibleHairAssessmentData {
  score: number | null;
  available: boolean;
  scoring_version?: string;
  confidence: number;
  status_label: string;
  single_photo_scope_note?: string;
  unavailable_reason?: string | null;
  findings: VisionCharacteristicFindingData[];
}

export interface CeoVerificationData {
  report_title?: string;
  issued_by?: string;
  authorized_by?: string;
  verified_by: string;
  designation: string;
  organization: string;
  report_id: string;
  verification_date: string;
  verification_code: string;
  verification_endpoint: string;
  signature_asset_available: boolean;
  signature_placeholder_notice: string;
  verification_statement: string;
}

export interface SkinConsultationData {
  assessment_summary: string;
  main_visible_concerns: string[];
  positive_characteristics: string[];
  morning_routine?: RoutineStepItem[];
  evening_routine?: RoutineStepItem[];
  recommended_ingredients: string[];
  cautious_ingredients: string[];
  practical_habits: string[];
  professional_guidance_note?: string;
}

export interface VisionStatusMeta {
  available: boolean;
  model_used?: string | null;
  status: string;
  notice: string;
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
  concern_changes?: string[];
  region_changes?: string[];
  routine_adjustment_suggestions?: string[];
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
    image_quality_score?: number;
    quality_status?: "Good" | "Acceptable" | "Poor";
    quality_confidence?: number;
    suitable_for_skin?: boolean;
    suitable_for_hair?: boolean;
    quality_observations?: string[];
    guidance?: string[];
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
  detailed_findings?: VisionCharacteristicFindingData[];
  surface_shine_assessment?: {
    score: number;
    status: string;
    confidence: number;
    explanation: string;
    supporting_evidence: string;
  } | null;
  skin_consultation?: SkinConsultationData | null;
  visible_hair_assessment?: VisibleHairAssessmentData | null;
  ceo_verification?: CeoVerificationData | null;
  report_verification_meta?: {
    reportId?: string;
    analysisId?: string;
    customerName?: string;
    engineName?: string;
  } | null;
  vision_status?: VisionStatusMeta;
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
  hideHeaderPdfButton?: boolean;
}

export function SkinIntelligenceReport({
  report,
  isFounder,
  hideHeaderPdfButton = false,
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
  const detailedFindings = report.detailed_findings ?? [];
  const shineAssessment = report.surface_shine_assessment;
  const skinConsultation = report.skin_consultation;
  const visibleHair = report.visible_hair_assessment;
  const ceoMeta = report.ceo_verification;
  const visionStatus = report.vision_status;
  const qualityStatus = report.quality_metrics.quality_status ?? "Acceptable";
  const qualityObs = report.quality_metrics.quality_observations ?? [];
  const iqScore = report.quality_metrics.image_quality_score;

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
            {skinIndex?.available && skinIndex.score !== null ? (
              <>
                <span className="font-display text-[54px] leading-none text-[#292721] tabular-nums">
                  {skinIndex.score}
                </span>
                <span className="font-body text-body-md text-on-surface-variant">
                  / 100
                </span>
              </>
            ) : (
              <span className="font-display text-[24px] leading-snug text-[#6E5634]">
                Not enough image information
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

            {!hideHeaderPdfButton &&
              (isAdvanced ? (
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="btn-3d-tactile cursor-pointer rounded-full bg-[#292721] text-[#F5F1E8] px-5 py-2 font-body text-label-md hover:bg-[#3B382F] disabled:opacity-60"
                >
                  {downloadingPdf ? "Preparing PDF..." : "Download Official PDF Report"}
                </button>
              ) : (
                <span className="rounded-full border border-[#C5A477]/55 bg-[#EDE5D8]/70 px-3.5 py-1 font-label text-[10.5px] uppercase text-[#6E5634]">
                  Official PDF Report &amp; 30-Day Plan in Advanced Tier
                </span>
              ))}
          </div>
          {pdfError && (
            <p role="alert" className="font-body text-xs text-[#8E2A2A]">
              {pdfError}
            </p>
          )}
        </div>
      </div>

      {/* 1A. 4-SCORE SUMMARY STRIP (SKIN, VISIBLE HAIR, IMAGE QUALITY, CONFIDENCE) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl bg-surface border border-[#C5A477]/50 p-4 flex flex-col gap-1">
          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
            Skin Appearance Score
          </span>
          <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
            {skinIndex?.available && skinIndex.score !== null
              ? `${skinIndex.score} / 100`
              : "Not enough visual info"}
          </span>
        </div>

        <div className="rounded-xl bg-surface border border-[#C5A477]/50 p-4 flex flex-col gap-1">
          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
            Visible Hair Score
          </span>
          <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
            {visibleHair?.available && visibleHair.score !== null
              ? `${visibleHair.score} / 100`
              : "Not enough visual info"}
          </span>
        </div>

        <div className="rounded-xl bg-surface border border-[#C5A477]/50 p-4 flex flex-col gap-1">
          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
            Image Quality Score
          </span>
          <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
            {typeof iqScore === "number" ? `${iqScore} / 100` : qualityStatus}
          </span>
        </div>

        <div className="rounded-xl bg-surface border border-[#C5A477]/50 p-4 flex flex-col gap-1">
          <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
            Analysis Confidence
          </span>
          <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
            {skinIndex ? `${Math.round(skinIndex.confidence * 100)}%` : "N/A"}
          </span>
        </div>
      </div>

      {/* 1B. CONFIDENCE & IMAGE QUALITY REPORT */}
      <div className="rounded-2xl bg-surface border border-[#C5A477]/50 p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
            Image Quality &amp; AI Confidence Assessment
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-3 py-0.5 font-label text-[10.5px] uppercase ${
                qualityStatus === "Good"
                  ? "border-[#7A6448]/50 bg-[#EDE5D8] text-[#292721]"
                  : qualityStatus === "Poor"
                    ? "border-[#8E2A2A]/50 bg-[#8E2A2A]/10 text-[#8E2A2A]"
                    : "border-[#C5A477]/60 bg-[#FAF8F4] text-[#6E5634]"
              }`}
            >
              Image Quality: {qualityStatus}
              {typeof report.quality_metrics.quality_confidence === "number"
                ? ` · ${Math.round(report.quality_metrics.quality_confidence * 100)}%`
                : ""}
            </span>
            {visionStatus && (
              <span className="rounded-full border border-[#C5A477]/45 bg-[#FAF8F4] px-3 py-0.5 font-label text-[10.5px] text-[#7A6448]">
                {visionStatus.available ? "Gemini Vision + CV" : "Verified CV Telemetry"}
              </span>
            )}
          </div>
        </div>

        {qualityObs.length > 0 && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-body text-[12.5px] text-on-surface-variant">
            {qualityObs.map((item) => (
              <li key={item}>· {item}</li>
            ))}
          </ul>
        )}
        {visionStatus?.notice && (
          <p className="font-body text-[12px] text-[#7A6448]">
            {visionStatus.notice}
          </p>
        )}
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
                    Not enough image information: {dim.unavailable_reason || "Capture conditions limit reliable assessment."}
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

          {shineAssessment && (
            <div className="rounded-xl bg-[#FAF8F4] border border-[#C5A477]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Surface Shine Assessment · {shineAssessment.status}
                </span>
                <p className="font-body text-[13px] text-on-surface">
                  {shineAssessment.explanation}
                </p>
                <span className="font-body text-[11.5px] text-on-surface-variant">
                  {shineAssessment.supporting_evidence}
                </span>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <span className="font-display text-[26px] text-[#292721] tabular-nums block">
                  {shineAssessment.score}/100
                </span>
                <span className="font-label text-[10.5px] text-[#7A6448]">
                  Conf {Math.round(shineAssessment.confidence * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3B. DETAILED COSMETIC SKIN FINDINGS */}
      {detailedFindings.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Detailed Skin Observations &amp; Estimates
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Observed traits separated from estimates and inconclusive areas
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {detailedFindings.map((item) => (
              <div
                key={item.characteristic_id}
                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-body text-label-md font-medium text-on-surface">
                    {item.label}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-label text-[9.5px] uppercase shrink-0 ${
                      item.status === "observed"
                        ? "border-[#7A6448]/45 bg-[#EDE5D8] text-[#292721]"
                        : item.status === "not_enough_image_information" ||
                            item.status === "not_assessable"
                          ? "border-[#8E2A2A]/35 bg-[#8E2A2A]/8 text-[#8E2A2A]"
                          : "border-[#C5A477]/55 bg-[#FAF8F4] text-[#6E5634]"
                    }`}
                  >
                    {item.status === "not_enough_image_information" ||
                    item.status === "not_assessable"
                      ? "Not assessable"
                      : item.status}
                  </span>
                </div>
                <p className="font-body text-[13px] text-on-surface">
                  {item.assessment}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1 pt-1 font-label text-[10.5px] text-[#7A6448]">
                  <span className="uppercase">{item.confidence} confidence</span>
                  <span className="text-on-surface-variant truncate max-w-full">
                    {item.supporting_evidence}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3C. VISIBLE HAIR & FRONTAL HAIRLINE ASSESSMENT (SINGLE FACE PHOTO) */}
      {visibleHair && (
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/50 p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448] block">
                Visible Hair Analysis (From Uploaded Face Photo Only)
              </span>
              <p className="font-body text-[12.5px] text-on-surface-variant">
                {visibleHair.single_photo_scope_note}
              </p>
            </div>
            <span className="rounded-full bg-[#EDE5D8] border border-[#C5A477]/55 px-3 py-1 font-label text-[11px] text-[#292721]">
              {visibleHair.available && visibleHair.score !== null
                ? `Score: ${visibleHair.score}/100 (${visibleHair.status_label})`
                : "Not enough visual information"}
            </span>
          </div>

          {visibleHair.findings && visibleHair.findings.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleHair.findings.map((hf) => (
                <div
                  key={hf.characteristic_id}
                  className="rounded-xl bg-surface border border-[#C5A477]/40 p-3.5 flex flex-col gap-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-body text-label-md font-medium text-on-surface">
                      {hf.label}
                    </span>
                    <span className="rounded-full border border-[#C5A477]/45 bg-[#FAF8F4] px-2 py-0.5 font-label text-[9.5px] uppercase text-[#7A6448]">
                      {hf.status === "not_assessable" ||
                      hf.status === "not_enough_image_information"
                        ? "Not assessable"
                        : hf.status}
                    </span>
                  </div>
                  <p className="font-body text-[12.5px] text-on-surface">{hf.assessment}</p>
                  <span className="font-body text-[11px] text-on-surface-variant">
                    {hf.supporting_evidence}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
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

          {shineAssessment && (
            <div className="rounded-xl bg-[#FAF8F4] border border-[#C5A477]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Surface Shine Assessment · {shineAssessment.status}
                </span>
                <p className="font-body text-[13px] text-on-surface">
                  {shineAssessment.explanation}
                </p>
                <span className="font-body text-[11.5px] text-on-surface-variant">
                  {shineAssessment.supporting_evidence}
                </span>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <span className="font-display text-[26px] text-[#292721] tabular-nums block">
                  {shineAssessment.score}/100
                </span>
                <span className="font-label text-[10.5px] text-[#7A6448]">
                  Conf {Math.round(shineAssessment.confidence * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3B. DETAILED COSMETIC SKIN FINDINGS */}
      {detailedFindings.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Detailed Skin Observations &amp; Estimates
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Observed traits separated from estimates and inconclusive areas
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {detailedFindings.map((item) => (
              <div
                key={item.characteristic_id}
                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-body text-label-md font-medium text-on-surface">
                    {item.label}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-label text-[9.5px] uppercase shrink-0 ${
                      item.status === "observed"
                        ? "border-[#7A6448]/45 bg-[#EDE5D8] text-[#292721]"
                        : item.status === "not_enough_image_information" ||
                            item.status === "not_assessable"
                          ? "border-[#8E2A2A]/35 bg-[#8E2A2A]/8 text-[#8E2A2A]"
                          : "border-[#C5A477]/55 bg-[#FAF8F4] text-[#6E5634]"
                    }`}
                  >
                    {item.status === "not_enough_image_information" ||
                    item.status === "not_assessable"
                      ? "Not assessable"
                      : item.status}
                  </span>
                </div>
                <p className="font-body text-[13px] text-on-surface">
                  {item.assessment}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1 pt-1 font-label text-[10.5px] text-[#7A6448]">
                  <span className="uppercase">{item.confidence} confidence</span>
                  <span className="text-on-surface-variant truncate max-w-full">
                    {item.supporting_evidence}
                  </span>
                </div>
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
                    {step.identified_observation && (
                      <p className="font-body text-[12px] text-[#6E5634]">
                        <strong>Observation:</strong> {step.identified_observation}
                      </p>
                    )}
                    <p className="font-body text-[13px] text-on-surface-variant">
                      <strong>What it does:</strong> {step.what_it_does}
                    </p>
                    {step.product_characteristics && (
                      <p className="font-body text-[12.5px] text-on-surface-variant">
                        <strong>Product characteristics:</strong> {step.product_characteristics}
                      </p>
                    )}
                    {isAdvanced && (
                      <p className="font-body text-[12.5px] text-on-surface-variant">
                        <strong>Why recommended:</strong> {step.why_recommended}
                      </p>
                    )}
                    <p className="font-body text-[13px] text-on-surface">
                      <strong>How to use:</strong> {step.how_to_use}
                    </p>
                    {step.frequency_of_use && (
                      <p className="font-body text-[12px] text-on-surface-variant">
                        <strong>Frequency:</strong> {step.frequency_of_use}
                      </p>
                    )}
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

      {/* 6B. PERSONALISED SKINCARE CONSULTATION SUMMARY */}
      {skinConsultation && (
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/55 p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Personalised Skincare Consultation
            </span>
            <p className="font-body text-body-md text-on-surface text-pretty">
              {skinConsultation.assessment_summary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {skinConsultation.positive_characteristics.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/40 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Positive Characteristics
                </span>
                <ul className="flex flex-col gap-1 font-body text-[12.5px] text-on-surface">
                  {skinConsultation.positive_characteristics.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            )}

            {skinConsultation.cautious_ingredients.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/40 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#8E2A2A]">
                  Approach Cautiously
                </span>
                <ul className="flex flex-col gap-1 font-body text-[12.5px] text-on-surface">
                  {skinConsultation.cautious_ingredients.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            )}

            {skinConsultation.practical_habits.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/40 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Practical Habits
                </span>
                <ul className="flex flex-col gap-1 font-body text-[12.5px] text-on-surface">
                  {skinConsultation.practical_habits.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {skinConsultation.professional_guidance_note && (
            <p className="font-body text-[12px] text-[#7A6448]">
              {skinConsultation.professional_guidance_note}
            </p>
          )}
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

          {shineAssessment && (
            <div className="rounded-xl bg-[#FAF8F4] border border-[#C5A477]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Surface Shine Assessment · {shineAssessment.status}
                </span>
                <p className="font-body text-[13px] text-on-surface">
                  {shineAssessment.explanation}
                </p>
                <span className="font-body text-[11.5px] text-on-surface-variant">
                  {shineAssessment.supporting_evidence}
                </span>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <span className="font-display text-[26px] text-[#292721] tabular-nums block">
                  {shineAssessment.score}/100
                </span>
                <span className="font-label text-[10.5px] text-[#7A6448]">
                  Conf {Math.round(shineAssessment.confidence * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3B. DETAILED COSMETIC SKIN FINDINGS */}
      {detailedFindings.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Detailed Skin Observations &amp; Estimates
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Observed traits separated from estimates and inconclusive areas
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {detailedFindings.map((item) => (
              <div
                key={item.characteristic_id}
                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-body text-label-md font-medium text-on-surface">
                    {item.label}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-label text-[9.5px] uppercase shrink-0 ${
                      item.status === "observed"
                        ? "border-[#7A6448]/45 bg-[#EDE5D8] text-[#292721]"
                        : item.status === "not_enough_image_information" ||
                            item.status === "not_assessable"
                          ? "border-[#8E2A2A]/35 bg-[#8E2A2A]/8 text-[#8E2A2A]"
                          : "border-[#C5A477]/55 bg-[#FAF8F4] text-[#6E5634]"
                    }`}
                  >
                    {item.status === "not_enough_image_information" ||
                    item.status === "not_assessable"
                      ? "Not assessable"
                      : item.status}
                  </span>
                </div>
                <p className="font-body text-[13px] text-on-surface">
                  {item.assessment}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1 pt-1 font-label text-[10.5px] text-[#7A6448]">
                  <span className="uppercase">{item.confidence} confidence</span>
                  <span className="text-on-surface-variant truncate max-w-full">
                    {item.supporting_evidence}
                  </span>
                </div>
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

          {shineAssessment && (
            <div className="rounded-xl bg-[#FAF8F4] border border-[#C5A477]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Surface Shine Assessment · {shineAssessment.status}
                </span>
                <p className="font-body text-[13px] text-on-surface">
                  {shineAssessment.explanation}
                </p>
                <span className="font-body text-[11.5px] text-on-surface-variant">
                  {shineAssessment.supporting_evidence}
                </span>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <span className="font-display text-[26px] text-[#292721] tabular-nums block">
                  {shineAssessment.score}/100
                </span>
                <span className="font-label text-[10.5px] text-[#7A6448]">
                  Conf {Math.round(shineAssessment.confidence * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3B. DETAILED COSMETIC SKIN FINDINGS */}
      {detailedFindings.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Detailed Skin Observations &amp; Estimates
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Observed traits separated from estimates and inconclusive areas
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {detailedFindings.map((item) => (
              <div
                key={item.characteristic_id}
                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-body text-label-md font-medium text-on-surface">
                    {item.label}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-label text-[9.5px] uppercase shrink-0 ${
                      item.status === "observed"
                        ? "border-[#7A6448]/45 bg-[#EDE5D8] text-[#292721]"
                        : item.status === "not_enough_image_information" ||
                            item.status === "not_assessable"
                          ? "border-[#8E2A2A]/35 bg-[#8E2A2A]/8 text-[#8E2A2A]"
                          : "border-[#C5A477]/55 bg-[#FAF8F4] text-[#6E5634]"
                    }`}
                  >
                    {item.status === "not_enough_image_information" ||
                    item.status === "not_assessable"
                      ? "Not assessable"
                      : item.status}
                  </span>
                </div>
                <p className="font-body text-[13px] text-on-surface">
                  {item.assessment}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1 pt-1 font-label text-[10.5px] text-[#7A6448]">
                  <span className="uppercase">{item.confidence} confidence</span>
                  <span className="text-on-surface-variant truncate max-w-full">
                    {item.supporting_evidence}
                  </span>
                </div>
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
              {new Date(comparison.previous_created_at).toLocaleDateString("en-US", {
                year: "numeric",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })})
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

          {((comparison.concern_changes && comparison.concern_changes.length > 0) ||
            (comparison.region_changes && comparison.region_changes.length > 0) ||
            (comparison.routine_adjustment_suggestions &&
              comparison.routine_adjustment_suggestions.length > 0)) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {comparison.concern_changes && comparison.concern_changes.length > 0 && (
                <div className="rounded-xl bg-surface border border-[#C5A477]/40 p-3.5 flex flex-col gap-1">
                  <span className="font-label text-[10px] uppercase text-[#7A6448]">
                    Characteristic Shifts
                  </span>
                  <ul className="font-body text-[12px] text-on-surface flex flex-col gap-1">
                    {comparison.concern_changes.map((c) => (
                      <li key={c}>· {c}</li>
                    ))}
                  </ul>
                </div>
              )}
              {comparison.region_changes && comparison.region_changes.length > 0 && (
                <div className="rounded-xl bg-surface border border-[#C5A477]/40 p-3.5 flex flex-col gap-1">
                  <span className="font-label text-[10px] uppercase text-[#7A6448]">
                    Regional Changes
                  </span>
                  <ul className="font-body text-[12px] text-on-surface flex flex-col gap-1">
                    {comparison.region_changes.map((r) => (
                      <li key={r}>· {r}</li>
                    ))}
                  </ul>
                </div>
              )}
              {comparison.routine_adjustment_suggestions &&
                comparison.routine_adjustment_suggestions.length > 0 && (
                  <div className="rounded-xl bg-surface border border-[#C5A477]/40 p-3.5 flex flex-col gap-1">
                    <span className="font-label text-[10px] uppercase text-[#7A6448]">
                      Routine Check-In Notes
                    </span>
                    <ul className="font-body text-[12px] text-on-surface flex flex-col gap-1">
                      {comparison.routine_adjustment_suggestions.map((s) => (
                        <li key={s}>· {s}</li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          )}
        </div>
      )}

      {/* 10. OFFICIAL AI REPORT VERIFICATION + MEET OUR CEO */}
      <DigitalVerificationCard
        reportId={
          report.report_verification_meta?.reportId ??
          ceoMeta?.report_id ??
          report.analysis_id
        }
        analysisId={
          report.report_verification_meta?.analysisId ?? report.analysis_id
        }
        customerName={report.report_verification_meta?.customerName}
        generationDate={
          ceoMeta?.verification_date ?? report.created_at ?? ""
        }
        engineName={report.report_verification_meta?.engineName}
        verificationCode={ceoMeta?.verification_code}
        signatureAssetAvailable={ceoMeta?.signature_asset_available ?? true}
        verificationStatement={ceoMeta?.verification_statement}
      />

      <p className="font-label text-mono-xs text-on-surface-variant/85">
        {report.recommendations.disclaimer}
      </p>
    </div>
  );
}
