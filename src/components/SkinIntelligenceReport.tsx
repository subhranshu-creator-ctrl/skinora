"use client";

import { useRef, useState } from "react";
import { DigitalVerificationCard } from "@/components/DigitalVerificationCard";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { FacialSkinMap, type FacialRegionData } from "@/components/FacialSkinMap";
import { downloadOfficialReportPdf } from "@/lib/pdfDownload";

export interface SkinDimensionItem {
  dimension_id: string;
  label: string;
  score: number | null;
  available: boolean;
  weight: number;
  confidence: number;
  uncertainty_margin?: number | null;
  uncertainty_note?: string;
  status_label: string;
  unavailable_reason?: string | null;
  signal_basis: string;
}

export interface ScoringMethodologyData {
  version?: string;
  summary?: string;
  weights?: Record<string, number>;
  metric_scale?: string;
  normalization?: string[];
  confidence_gating?: string[];
  uncertainty_model?: string;
  limitations?: string[];
}

export interface SkinIndexData {
  score: number | null;
  available: boolean;
  scoring_version: string;
  confidence: number;
  methodology_summary: string;
  weights_used?: Record<string, number>;
  available_dimensions: number;
  total_dimensions: number;
  unavailable_dimensions: string[];
  notice: string;
  scoring_methodology?: ScoringMethodologyData | null;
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
  match_status?: "recommended" | "optional" | "caution" | "avoid";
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

export interface ProductCompatibilityAssessment {
  overall_status: "compatible" | "caution" | "conflict_detected";
  detected_actives_in_current_products?: string[];
  conflicts: string[];
  sensitivity_overlaps: string[];
  routine_gaps: string[];
  compatibility_summary: string;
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
    landmark_method?: string;
    landmarks?: {
      method?: string;
      point_count?: number;
      roll_angle_deg?: number;
      inter_ocular_px?: number;
    };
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
  scoring_methodology?: ScoringMethodologyData | null;
  dimension_scores?: SkinDimensionItem[];
  region_assessments?: FacialRegionData[];
  structured_concerns?: StructuredConcernItem[];
  ingredient_guidance?: IngredientItem[];
  product_compatibility?: ProductCompatibilityAssessment | null;
  plan_30_days?: ThirtyDayPhaseItem[];
  profile_vs_observed?: {
    distinction_note?: string;
    user_reported?: Record<string, unknown>;
    ai_observed?: Record<string, unknown>;
    alignment_insights?: string[];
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
  photoPreviewUrl?: string | null;
}

const REPORT_SLIDES = [
  { id: "overview", step: "01", label: "Overview" },
  { id: "zones", step: "02", label: "Zones & Metrics" },
  { id: "concerns", step: "03", label: "Concerns & Hair" },
  { id: "routine", step: "04", label: "Routine & Plan" },
  { id: "verification", step: "05", label: "Verification" },
] as const;

export function SkinIntelligenceReport({
  report,
  isFounder,
  hideHeaderPdfButton = false,
  photoPreviewUrl = null,
}: SkinIntelligenceReportProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [pdfSuccess, setPdfSuccess] = useState("");
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const downloadInFlightRef = useRef(false);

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
  const alignmentInsights = report.profile_vs_observed?.alignment_insights ?? [];
  const profileDistinctionNote = report.profile_vs_observed?.distinction_note;
  const productCompatibility = report.product_compatibility;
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
    if (downloadInFlightRef.current) return;
    downloadInFlightRef.current = true;
    setDownloadingPdf(true);
    setPdfError("");
    setPdfSuccess("");
    try {
      const result = await downloadOfficialReportPdf({
        reportId: report.analysis_id,
        domain: "skin",
      });
      setPdfSuccess(`Downloaded ${result.filename}`);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : "Unable to download PDF report right now. Please try again."
      );
    } finally {
      downloadInFlightRef.current = false;
      setDownloadingPdf(false);
    }
  };

  const activeSlide = REPORT_SLIDES[activeSlideIndex] ?? REPORT_SLIDES[0];

  return (
    <div className="flex flex-col gap-6">
      {/* CLEAN SLIDE NAVIGATION STRIP */}
      <nav
        aria-label="Skin Analysis Report Slides"
        className="flex items-center justify-between gap-3 rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/45 p-2 sm:p-2.5 overflow-x-auto"
      >
        <div role="tablist" aria-label="Report sections" className="flex items-center gap-1.5 min-w-max">
          {REPORT_SLIDES.map((slide, idx) => {
            const isSelected = idx === activeSlideIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveSlideIndex(idx)}
                className={`cursor-pointer inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-body text-[13px] transition-colors duration-150 whitespace-nowrap ${
                  isSelected
                    ? "bg-[#292721] text-[#FAF8F2] font-medium shadow-xs"
                    : "text-[#5D584F] hover:bg-[#EDE5D8]/70 hover:text-[#292721]"
                }`}
              >
                <span
                  className={`font-label text-[10px] tracking-[0.08em] ${
                    isSelected ? "text-[#D8C2A0]" : "text-[#8D7351]"
                  }`}
                >
                  {slide.step}
                </span>
                <span>{slide.label}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden md:inline-block shrink-0 pr-2 font-label text-[10.5px] uppercase tracking-[0.12em] text-[#7A6448] tabular-nums">
          Slide {activeSlideIndex + 1} / {REPORT_SLIDES.length}
        </span>
      </nav>

      {/* ACTIVE SLIDE VIEWPORT (smooth fade/settle, minimal card spacing) */}
      <div
        key={activeSlide.id}
        role="tabpanel"
        aria-label={`${activeSlide.step} ${activeSlide.label}`}
        className="flex flex-col gap-6 transition-opacity duration-300 ease-out motion-reduce:transition-none"
      >
        {/* SLIDE 01: OVERVIEW, UPLOADED PHOTOGRAPH & SCORE SUMMARY */}
        {activeSlide.id === "overview" && (
          <div className="flex flex-col gap-6">
            <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/55 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {photoPreviewUrl && (
                <div className="lg:col-span-3 flex flex-col gap-2 items-center">
                  <div className="w-full max-w-[200px] aspect-[4/5] rounded-xl overflow-hidden border border-[#C5A477]/55 bg-[#F3EFE6] p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoPreviewUrl}
                      alt="Submitted photograph for this skin analysis"
                      className="w-full h-full object-contain object-center"
                    />
                  </div>
                  <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                    Submitted Photo
                  </span>
                </div>
              )}

              <div
                className={`${
                  photoPreviewUrl ? "lg:col-span-4" : "lg:col-span-4"
                } flex flex-col items-center lg:items-start gap-3`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    Skin Index (0–100)
                  </span>
                  {skinIndex && (
                    <span className="rounded-full bg-[#EDE5D8] border border-[#C5A477]/45 px-2.5 py-0.5 font-label text-[10px] text-[#6E5634]">
                      {skinIndex.scoring_version}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2.5">
                  {skinIndex?.available && skinIndex.score !== null ? (
                    <>
                      <span className="font-display text-[52px] leading-none text-[#292721] tabular-nums">
                        {skinIndex.score}
                      </span>
                      <span className="font-body text-body-md text-on-surface-variant">
                        / 100
                      </span>
                    </>
                  ) : (
                    <span className="font-display text-[24px] leading-snug text-[#6E5634]">
                      Not enough visual information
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
                      <span>Confidence: {Math.round(skinIndex.confidence * 100)}%</span>
                      <span>
                        {skinIndex.available_dimensions}/{skinIndex.total_dimensions} metrics
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div
                className={`${
                  photoPreviewUrl ? "lg:col-span-5" : "lg:col-span-8"
                } flex flex-col gap-3`}
              >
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
                      <DownloadPdfButton
                        loading={downloadingPdf}
                        onClick={() => void handleDownloadPdf()}
                      />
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
                {pdfSuccess && !pdfError && (
                  <p role="status" className="font-body text-xs text-[#0F3D2E]">
                    {pdfSuccess}
                  </p>
                )}
              </div>
            </div>

            {/* 4-SCORE SUMMARY STRIP */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                  Skin Appearance Score
                </span>
                <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
                  {skinIndex?.available && skinIndex.score !== null
                    ? `${skinIndex.score} / 100`
                    : "Not enough info"}
                </span>
              </div>

              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                  Visible Hair Score
                </span>
                <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
                  {visibleHair?.available && visibleHair.score !== null
                    ? `${visibleHair.score} / 100`
                    : "Not enough info"}
                </span>
              </div>

              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                  Image Quality Score
                </span>
                <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
                  {typeof iqScore === "number" ? `${iqScore} / 100` : qualityStatus}
                </span>
              </div>

              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase tracking-[0.1em] text-[#7A6448]">
                  Analysis Confidence
                </span>
                <span className="font-display text-[26px] leading-tight text-[#292721] tabular-nums">
                  {skinIndex ? `${Math.round(skinIndex.confidence * 100)}%` : "N/A"}
                </span>
              </div>
            </div>

            {/* IMAGE QUALITY & PROFILE VS AI TELEMETRY */}
            <div className="rounded-2xl bg-surface border border-[#C5A477]/45 p-5 flex flex-col gap-3">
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
                <p className="font-body text-[12px] text-[#7A6448]">{visionStatus.notice}</p>
              )}
            </div>

            {(Object.keys(userReported).length > 0 || Object.keys(aiObserved).length > 0) && (
              <div className="flex flex-col gap-3">
                {profileDistinctionNote && (
                  <p className="rounded-xl border border-[#C5A477]/45 bg-[#FAF8F4] px-4 py-2.5 font-body text-[12.5px] text-[#5D584F]">
                    <strong className="text-[#292721]">Self-Reported vs Image Observation:</strong>{" "}
                    {profileDistinctionNote}
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-surface border border-[#C5A477]/45 p-5 flex flex-col gap-2">
                    <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                      Your Self-Reported Profile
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
                    {typeof userReported.current_products === "string" &&
                      userReported.current_products !== "Not specified" && (
                        <p className="font-body text-[12.5px] text-on-surface-variant">
                          <strong className="text-on-surface">Current products:</strong>{" "}
                          {userReported.current_products}
                        </p>
                      )}
                    {Array.isArray(userReported.ingredient_sensitivities) &&
                      userReported.ingredient_sensitivities.length > 0 && (
                        <p className="font-body text-[12.5px] text-[#8E2A2A]">
                          Avoidance flags: {userReported.ingredient_sensitivities.join(", ")}
                        </p>
                      )}
                  </div>

                  <div className="rounded-2xl bg-[#EDE5D8]/50 border border-[#C5A477]/45 p-5 flex flex-col gap-2">
                    <span className="font-label text-mono-xs uppercase tracking-[0.12em] text-[#7A6448]">
                      AI-Observed Camera Telemetry
                    </span>
                    <div className="grid grid-cols-2 gap-2 font-body text-[13.5px] text-on-surface-variant">
                      <span>
                        <strong className="text-on-surface">CIELAB Tone Band:</strong>{" "}
                        {String(aiObserved.ita_tone_band ?? "Unavailable")}
                      </span>
                      <span>
                        <strong className="text-on-surface">Visible Zones:</strong>{" "}
                        {String(aiObserved.visible_region_count ?? 0)} /{" "}
                        {String(aiObserved.total_regions ?? 8)}
                      </span>
                      <span>
                        <strong className="text-on-surface">Lighting / WB:</strong>{" "}
                        {report.quality_metrics.lighting_status} /{" "}
                        {report.quality_metrics.white_balance_status}
                      </span>
                      <span>
                        <strong className="text-on-surface">Shadows / Filter:</strong>{" "}
                        {report.quality_metrics.shadow_status ?? "low"}
                        {report.quality_metrics.beauty_filter_detected ? " · Smooth filter noted" : ""}
                      </span>
                    </div>
                  </div>
                </div>

                {alignmentInsights.length > 0 && (
                  <div className="rounded-2xl bg-surface border border-[#C5A477]/45 px-5 py-3.5 flex flex-col gap-1.5">
                    <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
                      Profile &amp; Observation Reconciliation
                    </span>
                    <ul className="flex flex-col gap-1 font-body text-[12.5px] text-on-surface">
                      {alignmentInsights.map((note) => (
                        <li key={note}>· {note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SLIDE 02: FACIAL REGION MAPPING, 10 METRICS, LANDMARKS & SCORING METHODOLOGY */}
        {activeSlide.id === "zones" && (
          <div className="flex flex-col gap-6">
            {regions.length > 0 && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    Facial Region Mapping ({regions.length} Anatomical Zones)
                  </span>
                  {report.quality_metrics?.landmark_method && (
                    <span className="rounded-full border border-[#C5A477]/50 bg-[#FAF8F4] px-3 py-0.5 font-label text-[10px] text-[#7A6448]">
                      Landmarks: {String(report.quality_metrics.landmark_method).replace(/_/g, " ")}
                      {typeof report.quality_metrics.landmarks?.point_count === "number" &&
                      report.quality_metrics.landmarks.point_count > 0
                        ? ` (${report.quality_metrics.landmarks.point_count} pts)`
                        : ""}
                    </span>
                  )}
                </div>
                <FacialSkinMap regions={regions} isAdvanced={isAdvanced} />
              </div>
            )}

            {dimensions.length > 0 && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    {dimensions.length} Skin Index Visual Metrics &amp; Uncertainty
                  </span>
                  <span className="font-body text-xs text-on-surface-variant">
                    Higher scores indicate more balanced visible characteristics
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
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
                            <span>
                              Conf {Math.round(dim.confidence * 100)}%
                              {typeof dim.uncertainty_margin === "number"
                                ? ` · ±${dim.uncertainty_margin}`
                                : ""}
                            </span>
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
              </div>
            )}

            {(report.scoring_methodology || skinIndex?.scoring_methodology) && (
              <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/50 p-5 flex flex-col gap-3">
                {(() => {
                  const meth = report.scoring_methodology ?? skinIndex?.scoring_methodology;
                  if (!meth) return null;
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                          Documented Scoring Methodology
                        </span>
                        <span className="font-label text-[10.5px] uppercase text-[#6E5634]">
                          {meth.version || skinIndex?.scoring_version || "skin-index-v2.0.0"}
                        </span>
                      </div>
                      {meth.summary && (
                        <p className="font-body text-[13px] text-on-surface">
                          {meth.summary}
                        </p>
                      )}
                      {meth.uncertainty_model && (
                        <p className="font-body text-[12px] text-on-surface-variant">
                          <strong className="text-on-surface">Uncertainty Model:</strong>{" "}
                          {meth.uncertainty_model}
                        </p>
                      )}
                      {Array.isArray(meth.confidence_gating) && meth.confidence_gating.length > 0 && (
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-body text-[12px] text-on-surface-variant">
                          {meth.confidence_gating.map((rule) => (
                            <li key={rule}>· {rule}</li>
                          ))}
                        </ul>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {shineAssessment && (
              <div className="rounded-xl bg-[#FAF8F4] border border-[#C5A477]/50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                    Surface Shine Assessment · {shineAssessment.status}
                  </span>
                  <p className="font-body text-[13.5px] text-on-surface">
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
          </div>
        )}

        {/* SLIDE 03: DETECTED CONCERNS & VISIBLE HAIR ASSESSMENT */}
        {activeSlide.id === "concerns" && (
          <div className="flex flex-col gap-6">
            {concerns.length > 0 ? (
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
                      className="rounded-2xl bg-surface border border-[#C5A477]/45 p-5 flex flex-col gap-2.5"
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
            ) : (
              <div className="rounded-2xl bg-surface border border-[#C5A477]/45 p-5">
                <p className="font-body text-body-md text-on-surface-variant">
                  No elevated visible skin concerns stood out under current photo framing. Maintain gentle daily cleansing and broad-spectrum sun protection.
                </p>
              </div>
            )}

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
          </div>
        )}

        {/* SLIDE 04: PERSONALIZED ROUTINES, CONSULTATION, INGREDIENTS & 30-DAY ROADMAP */}
        {activeSlide.id === "routine" && (
          <div className="flex flex-col gap-6">
            {(amSteps.length > 0 || pmSteps.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {[
                  { title: "Morning Routine (AM)", steps: amSteps },
                  { title: "Evening Routine (PM)", steps: pmSteps },
                ].map((col) => (
                  <div
                    key={col.title}
                    className="rounded-2xl bg-surface border border-[#C5A477]/50 p-5 flex flex-col gap-3.5"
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
                              <strong>Product characteristics:</strong>{" "}
                              {step.product_characteristics}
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

            {skinConsultation && (
              <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/50 p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    Personalised Skincare Guidance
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

            {productCompatibility && (
              <div
                data-testid="product-compatibility-card"
                className={`rounded-2xl border p-5 flex flex-col gap-3 ${
                  productCompatibility.overall_status === "conflict_detected"
                    ? "border-[#8E2A2A]/50 bg-[#8E2A2A]/5"
                    : productCompatibility.overall_status === "caution"
                      ? "border-[#C5A477]/70 bg-[#FAF6EC]"
                      : "border-[#B9CDBF] bg-[#F2F7F4]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
                    Product &amp; Ingredient Compatibility Check
                  </span>
                  <span
                    className={`rounded-full px-3 py-0.5 font-label text-[10px] uppercase ${
                      productCompatibility.overall_status === "conflict_detected"
                        ? "bg-[#8E2A2A] text-[#FAF8F2]"
                        : productCompatibility.overall_status === "caution"
                          ? "bg-[#EDE5D8] text-[#6E5634]"
                          : "bg-[#175B3A]/15 text-[#175B3A]"
                    }`}
                  >
                    {productCompatibility.overall_status.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="font-body text-[13.5px] text-on-surface">
                  {productCompatibility.compatibility_summary}
                </p>
                {productCompatibility.conflicts.length > 0 && (
                  <ul className="flex flex-col gap-1 font-body text-[12.5px] text-[#8E2A2A]">
                    {productCompatibility.conflicts.map((item) => (
                      <li key={item}>· Conflict alert: {item}</li>
                    ))}
                  </ul>
                )}
                {productCompatibility.sensitivity_overlaps.length > 0 && (
                  <ul className="flex flex-col gap-1 font-body text-[12.5px] text-[#8E2A2A]">
                    {productCompatibility.sensitivity_overlaps.map((item) => (
                      <li key={item}>· Sensitivity match: {item}</li>
                    ))}
                  </ul>
                )}
                {productCompatibility.routine_gaps.length > 0 && (
                  <ul className="flex flex-col gap-1 font-body text-[12.5px] text-[#6E5634]">
                    {productCompatibility.routine_gaps.map((item) => (
                      <li key={item}>· Protection note: {item}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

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
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-body text-label-md font-medium text-on-surface">
                          {ing.name}
                        </span>
                        {ing.match_status && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-label text-[9px] uppercase shrink-0 ${
                              ing.match_status === "avoid"
                                ? "bg-[#8E2A2A]/15 text-[#8E2A2A]"
                                : ing.match_status === "caution"
                                  ? "bg-[#C5A477]/25 text-[#6E5634]"
                                  : ing.match_status === "recommended"
                                    ? "bg-[#175B3A]/15 text-[#175B3A]"
                                    : "bg-[#EDE5D8] text-[#5D584F]"
                            }`}
                          >
                            {ing.match_status}
                          </span>
                        )}
                      </div>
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
                    })}
                    )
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
          </div>
        )}

        {/* SLIDE 05: OFFICIAL REPORT VERIFICATION & CEO MESSAGE */}
        {activeSlide.id === "verification" && (
          <div className="flex flex-col gap-5">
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
        )}
      </div>

      {/* BOTTOM SLIDE STEPPER (SMOOTH PREVIOUS / NEXT TRANSITION) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline-variant/50">
        <button
          type="button"
          disabled={activeSlideIndex === 0}
          onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
          className="cursor-pointer rounded-full border border-[#C5A477]/65 bg-surface px-4 py-2 font-body text-[13px] font-medium text-[#292721] transition-colors hover:bg-[#EDE5D8] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ← Previous Slide
        </button>

        <div className="flex items-center gap-1.5" aria-hidden="true">
          {REPORT_SLIDES.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx === activeSlideIndex ? "w-6 bg-[#292721]" : "w-1.5 bg-[#C5A477]/60"
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          disabled={activeSlideIndex === REPORT_SLIDES.length - 1}
          onClick={() =>
            setActiveSlideIndex((i) => Math.min(REPORT_SLIDES.length - 1, i + 1))
          }
          className="cursor-pointer rounded-full bg-[#292721] text-[#FAF8F2] px-4 py-2 font-body text-[13px] font-medium transition-colors hover:bg-[#3B382F] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next Slide →
        </button>
      </div>
    </div>
  );
}
