"use client";

import {
  DigitalVerificationCard,
} from "@/components/DigitalVerificationCard";
import type {
  CeoVerificationData,
  ProgressComparisonData,
  VisionCharacteristicFindingData,
  VisionStatusMeta,
} from "@/components/SkinIntelligenceReport";

export interface HairAssessmentScoreItem {
  metric_id: string;
  label: string;
  score: number | null;
  available: boolean;
  confidence: number;
  status_label: string;
  unavailable_reason?: string | null;
  supporting_evidence: string;
}

export interface HairConsultationData {
  assessment_summary: string;
  main_visible_concerns: string[];
  positive_characteristics: string[];
  daily_care_suggestions: string[];
  washing_guidance: string[];
  scalp_care_suggestions: string[];
  recommended_ingredient_categories: string[];
  cautious_ingredients_or_habits: string[];
  practical_habits: string[];
  capture_mode_note: string;
  professional_guidance_note: string;
}

export interface HairIntelligenceReportPayload {
  analysis_id: string;
  tier: "basic" | "advanced";
  capture_mode: "general_hair" | "scalp_closeup" | "hairline";
  density_allowed: boolean;
  created_at?: string;
  summary: string;
  detected_concerns?: string[];
  quality_metrics: {
    width: number;
    height: number;
    blur_score: number;
    blur_status: string;
    lighting_status: string;
    white_balance_status: string;
    quality_status?: "Good" | "Acceptable" | "Poor";
    quality_confidence?: number;
    suitable_for_hair?: boolean;
    quality_observations?: string[];
    guidance?: string[];
  };
  hair_scores?: HairAssessmentScoreItem[];
  overall_hair_score?: number | null;
  hair_scoring_version?: string;
  detailed_findings?: VisionCharacteristicFindingData[];
  hair_consultation?: HairConsultationData | null;
  progress_comparison?: ProgressComparisonData | null;
  ceo_verification?: CeoVerificationData | null;
  vision_status?: VisionStatusMeta;
  recommendations: {
    morning_routine: string[];
    evening_routine: string[];
    weekly_routine: string[];
    type_specific: string[];
    concern_specific: string[];
    disclaimer: string;
  };
}

interface HairIntelligenceReportProps {
  report: HairIntelligenceReportPayload;
}

export function HairIntelligenceReport({ report }: HairIntelligenceReportProps) {
  const scores = report.hair_scores ?? [];
  const findings = report.detailed_findings ?? [];
  const consultation = report.hair_consultation;
  const comparison = report.progress_comparison;
  const visionStatus = report.vision_status;
  const qualityStatus = report.quality_metrics.quality_status ?? "Acceptable";
  const qualityObs = report.quality_metrics.quality_observations ?? [];
  const overallScore = report.overall_hair_score;

  const captureLabel =
    report.capture_mode === "scalp_closeup"
      ? "Scalp Close-Up Capture"
      : report.capture_mode === "hairline"
        ? "Hairline Framing"
        : "General Hair Photograph";

  return (
    <div className="flex flex-col gap-8">
      {/* 1. OVERALL HAIR ASSESSMENT SCORE & REPORT OVERVIEW */}
      <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/65 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-4 flex flex-col items-center lg:items-start gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Hair Assessment (0–100)
            </span>
            {report.hair_scoring_version && (
              <span className="rounded-full bg-[#EDE5D8] border border-[#C5A477]/50 px-2.5 py-0.5 font-label text-[10px] text-[#6E5634]">
                {report.hair_scoring_version}
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2.5">
            {typeof overallScore === "number" ? (
              <>
                <span className="font-display text-[54px] leading-none text-[#292721] tabular-nums">
                  {overallScore}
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

          <span className="rounded-full border border-[#C5A477]/55 bg-surface px-3 py-1 font-label text-[10.5px] uppercase text-[#7A6448]">
            {captureLabel}
          </span>
        </div>

        <div className="lg:col-span-8 flex flex-col gap-3">
          <p className="font-body text-body-lg text-on-surface text-pretty">
            {report.summary}
          </p>
          {consultation?.capture_mode_note && (
            <p className="font-body text-[13px] text-on-surface-variant">
              {consultation.capture_mode_note}
            </p>
          )}
          <span className="font-label text-[11px] text-[#7A6448]">
            Cosmetic appearance estimate only — photographs cannot diagnose alopecia, shedding disorders, or internal follicle health.
          </span>
        </div>
      </div>

      {/* 2. IMAGE QUALITY & CONFIDENCE REPORT */}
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
          <p className="font-body text-[12px] text-[#7A6448]">{visionStatus.notice}</p>
        )}
      </div>

      {/* 3. HAIR & SCALP ASSESSMENT SCORES */}
      {scores.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Hair &amp; Scalp Assessment Dimensions
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Withheld metrics show &ldquo;Not enough image information&rdquo;
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {scores.map((metric) => (
              <div
                key={metric.metric_id}
                className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-body text-label-md font-medium text-on-surface">
                    {metric.label}
                  </span>
                  <span className="font-display text-[22px] leading-none text-[#292721] tabular-nums">
                    {metric.available && metric.score !== null ? metric.score : "—"}
                  </span>
                </div>

                {metric.available && metric.score !== null ? (
                  <>
                    <div className="h-1.5 w-full rounded-full bg-[#EDE5D8] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#7A6448]"
                        style={{ width: `${Math.max(4, Math.min(100, metric.score))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 font-label text-[10.5px] text-[#7A6448]">
                      <span>{metric.status_label}</span>
                      <span>Conf {Math.round(metric.confidence * 100)}%</span>
                    </div>
                  </>
                ) : (
                  <p className="font-body text-[12px] text-[#8E2A2A]">
                    {metric.unavailable_reason || "Not enough image information"}
                  </p>
                )}

                <p className="font-body text-[11.5px] text-on-surface-variant">
                  {metric.supporting_evidence}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. DETAILED HAIR & SCALP FINDINGS */}
      {findings.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Detailed Hair &amp; Scalp Observations
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              Visible traits vs estimates based on image framing
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {findings.map((item) => (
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
                  <span className="text-on-surface-variant">{item.supporting_evidence}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. PERSONALISED HAIR CONSULTATION */}
      {consultation && (
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/55 p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Personalised Hair-Care Consultation
            </span>
            <p className="font-body text-body-md text-on-surface text-pretty">
              {consultation.assessment_summary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {consultation.daily_care_suggestions.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Daily Hair-Care Routine
                </span>
                <ul className="font-body text-[13px] text-on-surface flex flex-col gap-1">
                  {consultation.daily_care_suggestions.map((step) => (
                    <li key={step}>· {step}</li>
                  ))}
                </ul>
              </div>
            )}

            {consultation.washing_guidance.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Hair-Washing Guidance
                </span>
                <ul className="font-body text-[13px] text-on-surface flex flex-col gap-1">
                  {consultation.washing_guidance.map((step) => (
                    <li key={step}>· {step}</li>
                  ))}
                </ul>
              </div>
            )}

            {consultation.scalp_care_suggestions.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Scalp-Care Suggestions
                </span>
                <ul className="font-body text-[13px] text-on-surface flex flex-col gap-1">
                  {consultation.scalp_care_suggestions.map((step) => (
                    <li key={step}>· {step}</li>
                  ))}
                </ul>
              </div>
            )}

            {consultation.recommended_ingredient_categories.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Ingredient Categories
                </span>
                <ul className="font-body text-[13px] text-on-surface flex flex-col gap-1">
                  {consultation.recommended_ingredient_categories.map((ing) => (
                    <li key={ing}>· {ing}</li>
                  ))}
                </ul>
              </div>
            )}

            {consultation.cautious_ingredients_or_habits.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#8E2A2A]">
                  Approach Cautiously
                </span>
                <ul className="font-body text-[13px] text-on-surface flex flex-col gap-1">
                  {consultation.cautious_ingredients_or_habits.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            )}

            {consultation.practical_habits.length > 0 && (
              <div className="rounded-xl bg-surface border border-[#C5A477]/45 p-4 flex flex-col gap-1.5">
                <span className="font-label text-mono-xs uppercase text-[#7A6448]">
                  Practical Habits
                </span>
                <ul className="font-body text-[13px] text-on-surface flex flex-col gap-1">
                  {consultation.practical_habits.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <p className="font-body text-[12px] text-[#7A6448]">
            {consultation.professional_guidance_note}
          </p>
        </div>
      )}

      {/* 6. HAIR PROGRESS COMPARISON */}
      {comparison && (
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#C5A477]/55 p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-mono-xs uppercase tracking-[0.14em] text-[#7A6448]">
              Hair Check-In Comparison vs{" "}
              {new Date(comparison.previous_created_at).toLocaleDateString()}
            </span>
            <span
              className={`rounded-full px-3 py-0.5 font-label text-[10.5px] uppercase ${
                comparison.comparable_conditions
                  ? "bg-[#EDE5D8] text-[#6E5634]"
                  : "bg-[#8E2A2A]/10 text-[#8E2A2A]"
              }`}
            >
              {comparison.comparable_conditions
                ? "Comparable Conditions"
                : "Different Capture Conditions"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-body text-body-md">
            <span>
              Previous Score: <strong>{comparison.previous_skin_index ?? "Not enough info"}</strong>
            </span>
            <span>
              Current Score: <strong>{comparison.current_skin_index ?? "Not enough info"}</strong>
            </span>
            {comparison.skin_index_delta !== null && (
              <span>
                Delta:{" "}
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
          {comparison.concern_changes && comparison.concern_changes.length > 0 && (
            <ul className="font-body text-[12.5px] text-on-surface flex flex-col gap-1">
              {comparison.concern_changes.map((c) => (
                <li key={c}>· {c}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <DigitalVerificationCard
        reportId={report.ceo_verification?.report_id ?? report.analysis_id}
        generationDate={
          report.ceo_verification?.verification_date ?? report.created_at ?? ""
        }
        issuedBy={report.ceo_verification?.issued_by}
        authorizedBy={
          report.ceo_verification?.authorized_by ??
          report.ceo_verification?.verified_by
        }
        designation={report.ceo_verification?.designation}
        organization={report.ceo_verification?.organization}
        verificationCode={report.ceo_verification?.verification_code}
        signatureAssetAvailable={
          report.ceo_verification?.signature_asset_available ?? true
        }
        verificationStatement={report.ceo_verification?.verification_statement}
      />

      <p className="font-label text-mono-xs text-on-surface-variant/85">
        {report.recommendations.disclaimer}
      </p>
    </div>
  );
}
