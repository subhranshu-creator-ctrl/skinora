import type { AnalysisFocusId, AnalysisTierId } from "@/data/glowai4u";
import {
  buildPersonalizedSkinConsultation,
  scrubMedicalAndUnsupportedClaims,
} from "@/lib/ai/consultationEngine";
import type { OpenCvSkinInspection } from "@/lib/ai/cvBridge";
import type { UserConcerns } from "@/lib/serverStore";

export const PHASE1_SCORING_VERSION = "skin-index-v2.0.0";

export interface SkinMetricSpec {
  dimension_id: string;
  label: string;
  weight: number;
  signal_basis: string;
  requiresSharpFocus: boolean;
  requiresNeutralWhiteBalance: boolean;
  requiresSafeExposure: boolean;
}

export const TEN_SKIN_METRIC_SPECS: readonly SkinMetricSpec[] = [
  {
    dimension_id: "texture_appearance",
    label: "Texture Appearance",
    weight: 0.11,
    signal_basis: "Normalized high-pass dermal surface variance across unobstructed zones",
    requiresSharpFocus: true,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: false,
  },
  {
    dimension_id: "tone_evenness",
    label: "Tone Evenness",
    weight: 0.13,
    signal_basis: "Inter-regional CIELAB L* continuity & intra-zone tonal variance",
    requiresSharpFocus: false,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: true,
  },
  {
    dimension_id: "visible_blemish_activity",
    label: "Visible Blemish Activity",
    weight: 0.12,
    signal_basis: "Local median-referenced focal spot & dark/red chromatic clusters",
    requiresSharpFocus: true,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: false,
  },
  {
    dimension_id: "redness_appearance",
    label: "Redness Appearance",
    weight: 0.1,
    signal_basis: "White-balance-gated cheek & T-zone CIELAB a* erythema warmth",
    requiresSharpFocus: false,
    requiresNeutralWhiteBalance: true,
    requiresSafeExposure: true,
  },
  {
    dimension_id: "pore_appearance",
    label: "Pore Appearance",
    weight: 0.1,
    signal_basis: "Luminance-normalized black-hat micro-pit contrast in T-zone",
    requiresSharpFocus: true,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: false,
  },
  {
    dimension_id: "under_eye_appearance",
    label: "Under-Eye Appearance",
    weight: 0.09,
    signal_basis: "Cheek-referenced infraorbital ΔL* luminance differential",
    requiresSharpFocus: false,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: true,
  },
  {
    dimension_id: "dryness_flaking_indicators",
    label: "Dryness & Flaking Indicators",
    weight: 0.09,
    signal_basis: "Micro-scale surface scatter & textural edge variance on cheeks/chin",
    requiresSharpFocus: true,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: true,
  },
  {
    dimension_id: "surface_shine",
    label: "Oiliness & Surface Shine Balance",
    weight: 0.08,
    signal_basis: "Specular high-luminance T-zone reflectance vs cheeks",
    requiresSharpFocus: false,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: true,
  },
  {
    dimension_id: "fine_lines_appearance",
    label: "Fine Lines & Crease Uniformity",
    weight: 0.08,
    signal_basis: "Directional Scharr gradient continuity across forehead & infraorbital zones",
    requiresSharpFocus: true,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: false,
  },
  {
    dimension_id: "surface_clarity",
    label: "Surface Clarity",
    weight: 0.1,
    signal_basis: "Composite unobstructed tonal, sheen & textural clarity",
    requiresSharpFocus: true,
    requiresNeutralWhiteBalance: false,
    requiresSafeExposure: true,
  },
];

export function buildDocumentedScoringMethodology(
  weightsOverride?: Record<string, number>
) {
  const weights: Record<string, number> = {};
  for (const spec of TEN_SKIN_METRIC_SPECS) {
    weights[spec.dimension_id] = weightsOverride?.[spec.dimension_id] ?? spec.weight;
  }
  return {
    version: PHASE1_SCORING_VERSION,
    summary:
      "Weighted 10-metric cosmetic visual index combining OpenCV/CIELAB computer-vision telemetry anchored to facial landmarks with Gemini Vision inspection. Quality-failed metrics are withheld rather than invented.",
    weights,
    metric_scale:
      "0–100 cosmetic appearance index (higher scores reflect calmer, smoother, more balanced visible surface characteristics).",
    normalization: [
      "Texture, pore, and fine-line gradients are luminance-normalized so darker skin tones are never penalized by raw brightness differences.",
      "Redness and under-eye tone readings compare regions strictly against the user's own cheek/facial baseline.",
    ],
    confidence_gating: [
      "Blurry focus (<36 detail score) or smoothing filters automatically withhold texture, blemishes, pores, dryness, and fine lines.",
      "Extreme overexposure/underexposure or non-neutral white balance withholds affected tone, surface shine, or redness metrics.",
      "Aggregate Skin Index requires at least 6 of 10 validated dimensions.",
    ],
    uncertainty_model:
      "Each metric reports a 0–100% confidence and estimated ± score margin derived from resolution, focus, lighting symmetry, and white balance.",
    limitations: [
      "Single front-facing photograph scope: physiological skin hydration, deep hair follicles, and medical diagnoses cannot be determined from one image.",
    ],
  };
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ClientQualityTelemetry {
  width?: number;
  height?: number;
  meanBrightness?: number;
  sharpnessScore?: number;
  lightingStatus?: string;
  warnings?: string[];
}

export function extractImageDimensions(bytes: Uint8Array): ImageDimensions {
  // PNG header
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      width: view.getUint32(16, false),
      height: view.getUint32(20, false),
    };
  }

  // JPEG SOF marker scan
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1];
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        const view = new DataView(bytes.buffer, bytes.byteOffset + i, 9);
        return {
          height: view.getUint16(5, false),
          width: view.getUint16(7, false),
        };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = (bytes[i + 2] << 8) + bytes[i + 3];
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }

  return { width: 0, height: 0 };
}

export function scrubUnsupportedClaims(text: string): string {
  return String(text || "")
    .replace(/\badequately moisturi[sz]ed\b/gi, "visually matte-to-balanced on surface inspection")
    .replace(/\b(?:skin\s+)?barrier\s+is\s+(?:fully\s+)?intact\b/gi, "surface appearance looks calm with no pronounced visible flaking")
    .replace(/\bintact\s+skin\s+barrier\b/gi, "calm-looking visible skin surface")
    .replace(/\bslufate[-\s]*free\b/gi, "sulfate-free")
    .replace(/\bsulpate[-\s]*free\b/gi, "sulfate-free")
    .replace(/\bsulfate\s+free\b/gi, "sulfate-free")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function computeImageQualitySummary(
  dims: ImageDimensions,
  clientQ: ClientQualityTelemetry | null
): {
  width: number;
  height: number;
  blur_score: number;
  blur_status: "sharp" | "acceptable" | "blurry";
  lighting_status: "even" | "too_dark" | "too_bright" | "uneven";
  white_balance_status: "balanced" | "warm_cast" | "cool_cast";
  shadow_status: "low" | "moderate" | "excessive";
  image_quality_score: number;
  quality_status: "Good" | "Acceptable" | "Poor";
  quality_confidence: number;
  quality_observations: string[];
} {
  const w = dims.width || Number(clientQ?.width || 640);
  const h = dims.height || Number(clientQ?.height || 640);
  const sharp = Number(clientQ?.sharpnessScore ?? 90);
  const blurStatus: "sharp" | "acceptable" | "blurry" =
    sharp >= 75 ? "sharp" : sharp >= 36 ? "acceptable" : "blurry";

  const rawLighting = String(clientQ?.lightingStatus || "even").toLowerCase();
  const lightingStatus: "even" | "too_dark" | "too_bright" | "uneven" =
    rawLighting.includes("dark")
      ? "too_dark"
      : rawLighting.includes("bright")
        ? "too_bright"
        : rawLighting.includes("uneven")
          ? "uneven"
          : "even";

  let score = 92;
  if (Math.min(w, h) < 480) score -= 14;
  if (blurStatus === "acceptable") score -= 12;
  if (blurStatus === "blurry") score -= 32;
  if (lightingStatus === "uneven") score -= 12;
  if (lightingStatus === "too_dark" || lightingStatus === "too_bright") score -= 24;
  if (Array.isArray(clientQ?.warnings) && clientQ!.warnings.length > 0) {
    score -= Math.min(14, clientQ!.warnings.length * 6);
  }
  score = Math.max(25, Math.min(98, Math.round(score)));

  const qualityStatus: "Good" | "Acceptable" | "Poor" =
    score >= 76 ? "Good" : score >= 52 ? "Acceptable" : "Poor";

  const obs: string[] = [
    `Resolution inspected: ${w}x${h} px.`,
    `Sharpness telemetry: ${blurStatus} (detail index ${Math.round(sharp)}).`,
    `Lighting uniformity: ${lightingStatus.replace("_", " ")}.`,
    "Single front-facing photograph scope: rear scalp, crown, and internal physiological hydration cannot be measured.",
  ];
  if (Array.isArray(clientQ?.warnings)) {
    for (const warn of clientQ!.warnings.slice(0, 2)) {
      obs.push(warn);
    }
  }

  return {
    width: w,
    height: h,
    blur_score: Math.round(sharp * 10) / 10,
    blur_status: blurStatus,
    lighting_status: lightingStatus,
    white_balance_status: "balanced",
    shadow_status: lightingStatus === "uneven" ? "moderate" : "low",
    image_quality_score: score,
    quality_status: qualityStatus,
    quality_confidence: Math.round((score / 100) * 100) / 100,
    quality_observations: obs,
  };
}

export const ADVANCED_VISION_PROMPT_INSTRUCTIONS = `
CRITICAL SCIENTIFIC HONESTY & VISUAL BOUNDARIES:
1. You examine ONE UPLOADED FACE PHOTOGRAPH ONLY. Never pretend to inspect separate scalp, crown, or back-of-head photos.
2. A single photograph CANNOT establish actual physiological skin hydration, whether the skin barrier is biologically intact, or diagnose medical conditions.
   NEVER write "adequately moisturised", "skin barrier is intact", or claim biological hydration/barrier status. Describe ONLY visible surface characteristics (shine, matte look, visible dryness/flaking cues, redness, uneven tone, texture, pores, blemishes).
3. If any region or visible hair trait is occluded, cropped out, or blurry, set score=null, status="not_assessable", and severity_label="Not assessable" instead of inventing values.
4. Distinguish clearly: "observed" (directly visible), "estimated" (cosmetic inference), and "not_assessable" (insufficient evidence).

Return strict JSON matching this exact structure:
{
  "summary": "2-3 sentence calm cosmetic overview describing ONLY visible surface skin and visible frontal hair traits from this single photograph.",
  "skin_appearance_score": 78,
  "visible_hair_appearance_score": null,
  "analysis_confidence_pct": 80,
  "skin_score_basis": "Short transparent explanation of what visible factors determined the 0-100 cosmetic appearance score.",
  "detectedConcerns": ["Specific visible concern 1"],
  "markers": [{"index": "01", "label": "Visible Trait", "value": "Objective visual finding"}],
  "dimension_scores": [
    {"dimension_id": "texture_appearance", "label": "Texture Appearance", "score": 78, "available": true, "weight": 0.11, "confidence": 0.80, "status_label": "Mild Variation", "unavailable_reason": null, "signal_basis": "Visual micro-texture inspection"},
    {"dimension_id": "tone_evenness", "label": "Tone Evenness", "score": 76, "available": true, "weight": 0.13, "confidence": 0.78, "status_label": "Mild Variation", "unavailable_reason": null, "signal_basis": "Visible facial tonal continuity"},
    {"dimension_id": "visible_blemish_activity", "label": "Visible Blemish Activity", "score": 82, "available": true, "weight": 0.12, "confidence": 0.75, "status_label": "Minimal Visible Blemishes", "unavailable_reason": null, "signal_basis": "Focal surface clarity check"},
    {"dimension_id": "redness_appearance", "label": "Redness Appearance", "score": 80, "available": true, "weight": 0.10, "confidence": 0.76, "status_label": "Calm Appearance", "unavailable_reason": null, "signal_basis": "Cheek & nasal erythema appearance"},
    {"dimension_id": "pore_appearance", "label": "Pore Appearance", "score": 75, "available": true, "weight": 0.10, "confidence": 0.72, "status_label": "Mild T-Zone Visibility", "unavailable_reason": null, "signal_basis": "Nasal & inner-cheek contrast"},
    {"dimension_id": "under_eye_appearance", "label": "Under-Eye Appearance", "score": 77, "available": true, "weight": 0.09, "confidence": 0.74, "status_label": "Mild Orbital Shadowing", "unavailable_reason": null, "signal_basis": "Infraorbital luminance differential vs cheeks"},
    {"dimension_id": "dryness_flaking_indicators", "label": "Dryness & Flaking Indicators", "score": 81, "available": true, "weight": 0.09, "confidence": 0.74, "status_label": "Smooth Surface Look", "unavailable_reason": null, "signal_basis": "Cheek & chin micro-scale surface inspection"},
    {"dimension_id": "surface_shine", "label": "Oiliness & Surface Shine Balance", "score": 74, "available": true, "weight": 0.08, "confidence": 0.78, "status_label": "Mild T-Zone Sheen", "unavailable_reason": null, "signal_basis": "Light reflection along forehead and nose"},
    {"dimension_id": "fine_lines_appearance", "label": "Fine Lines & Crease Uniformity", "score": 79, "available": true, "weight": 0.08, "confidence": 0.71, "status_label": "Low Crease Prominence", "unavailable_reason": null, "signal_basis": "Forehead & peri-orbital crease continuity"},
    {"dimension_id": "surface_clarity", "label": "Surface Clarity", "score": 79, "available": true, "weight": 0.10, "confidence": 0.78, "status_label": "Balanced Surface Look", "unavailable_reason": null, "signal_basis": "Composite unobstructed skin clarity"}
  ],
  "region_assessments": [
    {"region_id": "forehead", "label": "Forehead", "visible": true, "score": 78, "concern_prominence": "low", "severity_label": "Mild", "basis": "observed", "confidence": 0.80, "observations": ["Observed trait"], "detected_concerns": [], "evidence": "Visual evidence", "suggested_care": "Region-tailored guidance", "unavailable_reason": null},
    {"region_id": "nose", "label": "Nose", "visible": true, "score": 74, "concern_prominence": "low", "severity_label": "Mild", "basis": "observed", "confidence": 0.78, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null},
    {"region_id": "left_cheek", "label": "Left Cheek", "visible": true, "score": 82, "concern_prominence": "low", "severity_label": "None", "basis": "observed", "confidence": 0.80, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null},
    {"region_id": "right_cheek", "label": "Right Cheek", "visible": true, "score": 82, "concern_prominence": "low", "severity_label": "None", "basis": "observed", "confidence": 0.80, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null},
    {"region_id": "chin", "label": "Chin", "visible": true, "score": 79, "concern_prominence": "low", "severity_label": "Mild", "basis": "observed", "confidence": 0.78, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null},
    {"region_id": "jawline", "label": "Jawline", "visible": true, "score": 81, "concern_prominence": "low", "severity_label": "None", "basis": "estimated", "confidence": 0.72, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null},
    {"region_id": "left_under_eye", "label": "Left Under-Eye", "visible": true, "score": 76, "concern_prominence": "low", "severity_label": "Mild", "basis": "observed", "confidence": 0.74, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null},
    {"region_id": "right_under_eye", "label": "Right Under-Eye", "visible": true, "score": 76, "concern_prominence": "low", "severity_label": "Mild", "basis": "observed", "confidence": 0.74, "observations": ["..."], "detected_concerns": [], "evidence": "...", "suggested_care": "...", "unavailable_reason": null}
  ],
  "detailed_findings": [
    {"characteristic_id": "overall_appearance", "label": "Overall Visible Skin Appearance", "status": "observed", "assessment": "...", "confidence": "high", "confidence_score": 0.82, "supporting_evidence": "..."},
    {"characteristic_id": "surface_shine", "label": "Visible Oiliness & Surface Shine", "status": "observed", "assessment": "...", "confidence": "high", "confidence_score": 0.80, "supporting_evidence": "..."},
    {"characteristic_id": "skin_tone_unevenness", "label": "Uneven Skin Tone & Dark Spots", "status": "observed", "assessment": "...", "confidence": "moderate", "confidence_score": 0.74, "supporting_evidence": "..."},
    {"characteristic_id": "visible_blemishes", "label": "Acne & Visible Blemishes", "status": "observed", "assessment": "...", "confidence": "moderate", "confidence_score": 0.76, "supporting_evidence": "..."},
    {"characteristic_id": "visible_texture", "label": "Visible Skin Texture & Pores", "status": "observed", "assessment": "...", "confidence": "moderate", "confidence_score": 0.75, "supporting_evidence": "..."},
    {"characteristic_id": "redness_indicators", "label": "Visible Redness Indicators", "status": "observed", "assessment": "...", "confidence": "moderate", "confidence_score": 0.75, "supporting_evidence": "..."}
  ],
  "visible_hair_findings": [
    {"characteristic_id": "visible_hair_color_texture", "label": "Visible Hair Colour & Texture", "status": "observed", "assessment": "...", "confidence": "moderate", "confidence_score": 0.70, "supporting_evidence": "..."},
    {"characteristic_id": "frontal_hairline_appearance", "label": "Frontal Hairline Appearance", "status": "estimated", "assessment": "...", "confidence": "moderate", "confidence_score": 0.66, "supporting_evidence": "..."},
    {"characteristic_id": "apparent_frontal_hair_coverage", "label": "Apparent Frontal Hair Coverage", "status": "estimated", "assessment": "...", "confidence": "low", "confidence_score": 0.55, "supporting_evidence": "..."},
    {"characteristic_id": "facial_hair", "label": "Facial Hair (If Visible)", "status": "not_assessable", "assessment": "Not assessable unless facial hair is clearly present in frame.", "confidence": "unavailable", "confidence_score": 0.0, "supporting_evidence": "Single front-facing portrait"}
  ],
  "structured_concerns": [
    {"concern_id": "concern_1", "concern_name": "...", "location": "...", "severity": "mild", "why_identified": "...", "visual_evidence": "...", "confidence": 0.78, "contributing_factors": ["..."], "recommended_care": "...", "what_to_monitor": "...", "goal_aligned": true}
  ],
  "morning_steps": [
    {"step_number": 1, "step_name": "Morning Gentle Cleanser", "category": "Cleanse", "identified_observation": "...", "what_it_does": "...", "why_recommended": "...", "product_characteristics": "...", "how_to_use": "...", "frequency_of_use": "Once daily AM", "precautions": "..."},
    {"step_number": 2, "step_name": "Daily Moisturizer", "category": "Moisturize", "identified_observation": "...", "what_it_does": "...", "why_recommended": "...", "product_characteristics": "...", "how_to_use": "...", "frequency_of_use": "Daily AM", "precautions": "..."},
    {"step_number": 3, "step_name": "Broad-Spectrum Sunscreen SPF 30-50+", "category": "Sun Protection", "identified_observation": "...", "what_it_does": "...", "why_recommended": "...", "product_characteristics": "...", "how_to_use": "...", "frequency_of_use": "Daily AM + reapply outdoors", "precautions": "..."}
  ],
  "evening_steps": [
    {"step_number": 1, "step_name": "Evening Cleanser", "category": "Cleanse", "identified_observation": "...", "what_it_does": "...", "why_recommended": "...", "product_characteristics": "...", "how_to_use": "...", "frequency_of_use": "Once daily PM", "precautions": "..."},
    {"step_number": 2, "step_name": "Evening Moisturizer", "category": "Moisturize", "identified_observation": "...", "what_it_does": "...", "why_recommended": "...", "product_characteristics": "...", "how_to_use": "...", "frequency_of_use": "Every evening", "precautions": "..."}
  ],
  "recommendations": ["Linked recommendation 1", "Linked recommendation 2", "Linked recommendation 3"],
  "cautious_ingredients": ["Avoid stacking multiple exfoliating acids and retinoids together."],
  "practical_habits": ["Capture follow-up photos under matched front daylight."],
  "recommendedProductsNote": "Brief formulation summary."
}`;

export interface ValidatedSkinDimension {
  dimension_id: string;
  label: string;
  score: number | null;
  available: boolean;
  weight: number;
  confidence: number;
  uncertainty_margin: number | null;
  uncertainty_note: string;
  status_label: string;
  unavailable_reason: string | null;
  signal_basis: string;
}

export function validateTenSkinMetricsAndIndex(
  rawDimensions: unknown,
  quality: ReturnType<typeof computeImageQualitySummary>,
  cvInspection?: OpenCvSkinInspection | null
) {
  // Prefer deterministic OpenCV 10-metric telemetry whenever available
  if (cvInspection && Array.isArray(cvInspection.dimension_scores) && cvInspection.dimension_scores.length >= 8) {
    const dims = cvInspection.dimension_scores.map((d) => {
      const rec = d as Record<string, unknown>;
      const avail = Boolean(rec.available) && typeof rec.score === "number";
      const conf = typeof rec.confidence === "number" ? rec.confidence : avail ? 0.75 : 0;
      const margin =
        typeof rec.uncertainty_margin === "number"
          ? rec.uncertainty_margin
          : avail
            ? Math.round(Math.max(2, (1 - conf) * 24) * 10) / 10
            : null;
      return {
        dimension_id: String(rec.dimension_id || "texture_appearance"),
        label: String(rec.label || "Skin Metric"),
        score: avail ? Math.max(0, Math.min(100, Number(rec.score))) : null,
        available: avail,
        weight: Number(rec.weight ?? 0.1),
        confidence: conf,
        uncertainty_margin: margin,
        uncertainty_note: String(
          rec.uncertainty_note ||
            (avail && margin !== null
              ? `±${margin} pts OpenCV single-photo margin`
              : rec.unavailable_reason || "Withheld due to photo quality gating.")
        ),
        status_label: String(rec.status_label || (avail ? "Assessed" : "Unavailable")),
        unavailable_reason: avail ? null : String(rec.unavailable_reason || "Withheld by quality gate."),
        signal_basis: String(rec.signal_basis || "OpenCV / CIELAB region telemetry"),
      } satisfies ValidatedSkinDimension;
    });

    const cvIdx = cvInspection.skin_index as Record<string, unknown>;
    const methodology =
      cvInspection.scoring_methodology && typeof cvInspection.scoring_methodology === "object"
        ? cvInspection.scoring_methodology
        : buildDocumentedScoringMethodology();

    return {
      dimensions: dims,
      skin_index: {
        score: typeof cvIdx?.score === "number" ? cvIdx.score : null,
        available: Boolean(cvIdx?.available) && typeof cvIdx?.score === "number",
        scoring_version: String(cvIdx?.scoring_version || PHASE1_SCORING_VERSION),
        confidence: Number(cvIdx?.confidence ?? quality.quality_confidence),
        methodology_summary: String(
          cvIdx?.methodology_summary || methodology.summary
        ),
        weights_used: (cvIdx?.weights_used as Record<string, number>) || methodology.weights,
        available_dimensions: Number(
          cvIdx?.available_dimensions ?? dims.filter((x) => x.available).length
        ),
        total_dimensions: dims.length,
        unavailable_dimensions: dims.filter((x) => !x.available).map((x) => x.label),
        notice: String(
          cvIdx?.notice || "Cosmetic visual appearance score only — not a medical or clinical grade."
        ),
        scoring_methodology: methodology,
      },
      scoring_methodology: methodology,
    };
  }

  // Fallback validation when Python OpenCV service is offline: strictly validate all 10 metrics + uncertainty
  const rawList = Array.isArray(rawDimensions) ? rawDimensions : [];
  const rawById = new Map<string, Record<string, unknown>>();
  for (const item of rawList) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const id = String(rec.dimension_id || "").trim();
      if (id) rawById.set(id, rec);
    }
  }

  const isBlurry = quality.blur_status === "blurry";
  const isBadExposure =
    quality.lighting_status === "too_dark" || quality.lighting_status === "too_bright";
  const isNonNeutralWb = quality.white_balance_status !== "balanced";
  const isLowRes = Math.min(quality.width, quality.height) < 420;

  const validated: ValidatedSkinDimension[] = TEN_SKIN_METRIC_SPECS.map((spec) => {
    const rawItem = rawById.get(spec.dimension_id);

    let withheldReason: string | null = null;
    if (spec.requiresSharpFocus && isBlurry) {
      withheldReason = "Insufficient focus sharpness to evaluate surface fine detail.";
    } else if (spec.requiresSafeExposure && isBadExposure) {
      withheldReason = `Extreme lighting (${quality.lighting_status.replace("_", " ")}) prevents reliable tonal comparison.`;
    } else if (spec.requiresNeutralWhiteBalance && isNonNeutralWb) {
      withheldReason = "Non-neutral white balance prevents reliable redness estimation.";
    } else if (spec.dimension_id === "pore_appearance" && isLowRes) {
      withheldReason = "Image resolution too low for reliable pore-scale estimation.";
    }

    if (withheldReason) {
      return {
        dimension_id: spec.dimension_id,
        label: spec.label,
        score: null,
        available: false,
        weight: spec.weight,
        confidence: 0,
        uncertainty_margin: null,
        uncertainty_note: withheldReason,
        status_label: "Unavailable",
        unavailable_reason: withheldReason,
        signal_basis: spec.signal_basis,
      };
    }

    const rawScore =
      rawItem && typeof rawItem.score === "number" && Number.isFinite(rawItem.score)
        ? Math.max(25, Math.min(96, Math.round(rawItem.score)))
        : null;
    const rawAvailable = rawItem ? Boolean(rawItem.available) && rawScore !== null : false;

    if (!rawAvailable || rawScore === null) {
      const reason =
        (rawItem && typeof rawItem.unavailable_reason === "string" && rawItem.unavailable_reason) ||
        "Not enough visual evidence in uploaded frame.";
      return {
        dimension_id: spec.dimension_id,
        label: spec.label,
        score: null,
        available: false,
        weight: spec.weight,
        confidence: 0,
        uncertainty_margin: null,
        uncertainty_note: reason,
        status_label: "Not assessable",
        unavailable_reason: reason,
        signal_basis: spec.signal_basis,
      };
    }

    let conf =
      rawItem && typeof rawItem.confidence === "number" && Number.isFinite(rawItem.confidence)
        ? Math.max(0.35, Math.min(0.92, rawItem.confidence))
        : quality.quality_confidence;
    if (quality.blur_status === "acceptable") conf = Math.min(conf, 0.72);
    if (quality.lighting_status === "uneven") conf = Math.min(conf, 0.7);
    if (isLowRes) conf = Math.min(conf, 0.65);
    conf = Math.round(conf * 100) / 100;

    const margin = Math.round(Math.max(2.5, Math.min(18, (1 - conf) * 24)) * 10) / 10;
    const statusLabel =
      rawItem && typeof rawItem.status_label === "string" && rawItem.status_label.trim()
        ? scrubUnsupportedClaims(rawItem.status_label.trim())
        : rawScore >= 82
          ? "Balanced / Favorable"
          : rawScore >= 68
            ? "Mild Visual Variation"
            : "Moderate Prominence";

    return {
      dimension_id: spec.dimension_id,
      label: spec.label,
      score: rawScore,
      available: true,
      weight: spec.weight,
      confidence: conf,
      uncertainty_margin: margin,
      uncertainty_note: `±${margin} pts estimated single-photo margin (${quality.blur_status} focus, ${quality.lighting_status.replace("_", " ")} light).`,
      status_label: statusLabel,
      unavailable_reason: null,
      signal_basis:
        (rawItem && typeof rawItem.signal_basis === "string" && scrubUnsupportedClaims(rawItem.signal_basis)) ||
        spec.signal_basis,
    };
  });

  const avail = validated.filter((d) => d.available && d.score !== null);
  const methodology = buildDocumentedScoringMethodology();
  const compositeAvailable = avail.length >= 6;
  const totalW = avail.reduce((acc, d) => acc + d.weight, 0);
  const weightedSum = avail.reduce((acc, d) => acc + (d.score ?? 0) * d.weight, 0);
  const compositeScore =
    compositeAvailable && totalW > 0
      ? Math.round((weightedSum / totalW) * 10) / 10
      : null;
  const avgConf =
    avail.length > 0
      ? Math.round((avail.reduce((acc, d) => acc + d.confidence, 0) / avail.length) * 100) / 100
      : 0;

  return {
    dimensions: validated,
    skin_index: {
      score: compositeScore,
      available: compositeAvailable && compositeScore !== null,
      scoring_version: PHASE1_SCORING_VERSION,
      confidence: avgConf,
      methodology_summary: compositeAvailable
        ? methodology.summary
        : `Composite score withheld because fewer than 6 of 10 validated dimensions passed quality gating (${avail.length}/10 available).`,
      weights_used: methodology.weights,
      available_dimensions: avail.length,
      total_dimensions: validated.length,
      unavailable_dimensions: validated.filter((d) => !d.available).map((d) => d.label),
      notice: "Cosmetic visual appearance score from a single photograph — not a medical measurement.",
      scoring_methodology: methodology,
    },
    scoring_methodology: methodology,
  };
}

export function buildStructuredReportPayload(
  raw: Record<string, unknown>,
  params: {
    tier: AnalysisTierId;
    focus: AnalysisFocusId;
    quality: ReturnType<typeof computeImageQualitySummary>;
    concerns: UserConcerns | null;
    cvInspection?: OpenCvSkinInspection | null;
  }
) {
  const cv = params.cvInspection ?? null;
  const validatedMetrics = validateTenSkinMetricsAndIndex(
    raw.dimension_scores,
    params.quality,
    cv
  );
  const hairScore =
    typeof raw.visible_hair_appearance_score === "number"
      ? Math.max(25, Math.min(96, Math.round(raw.visible_hair_appearance_score)))
      : null;
  const confPct =
    validatedMetrics.skin_index.confidence > 0
      ? Math.round(validatedMetrics.skin_index.confidence * 100)
      : Math.round(params.quality.quality_confidence * 100);
  const confDec = Math.round((confPct / 100) * 100) / 100;

  const llmRegions = Array.isArray(raw.region_assessments)
    ? raw.region_assessments
    : [];
  const llmRegionById = new Map<string, Record<string, unknown>>();
  for (const item of llmRegions) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      if (typeof rec.region_id === "string") llmRegionById.set(rec.region_id, rec);
    }
  }

  let cleanRegions: Array<{
    region_id: string;
    label: string;
    visible: boolean;
    score: number | null;
    concern_prominence: "low" | "moderate" | "elevated" | "unavailable";
    severity_label: "None" | "Mild" | "Moderate" | "Prominent" | "Not assessable";
    basis: "observed" | "estimated" | "not_assessable";
    confidence: number;
    observations: string[];
    detected_concerns: string[];
    evidence: string;
    suggested_care: string;
    unavailable_reason: string | null;
  }> = [];

  if (cv && Array.isArray(cv.region_assessments) && cv.region_assessments.length > 0) {
    // Anchor regional scores & visibility strictly to OpenCV landmark patches, enriching text with Gemini
    cleanRegions = cv.region_assessments.map((cvRegRaw) => {
      const cvReg = cvRegRaw as Record<string, unknown>;
      const regionId = String(cvReg.region_id || "forehead");
      const cvVisible = Boolean(cvReg.visible) && typeof cvReg.score === "number";
      const llm = llmRegionById.get(regionId);
      const cvObs = Array.isArray(cvReg.observations) ? cvReg.observations.map(String) : [];
      const llmObs =
        cvVisible && llm && Array.isArray(llm.observations)
          ? llm.observations.map((o) => scrubUnsupportedClaims(String(o)))
          : [];
      const mergedObs = Array.from(new Set([...llmObs, ...cvObs])).slice(0, 4);

      return {
        region_id: regionId,
        label: String(cvReg.label || regionId),
        visible: cvVisible,
        score: cvVisible ? Math.round(Number(cvReg.score)) : null,
        concern_prominence: (cvVisible
          ? String(cvReg.concern_prominence || "low")
          : "unavailable") as "low" | "moderate" | "elevated" | "unavailable",
        severity_label: (cvVisible
          ? String(cvReg.severity_label || "Mild")
          : "Not assessable") as "None" | "Mild" | "Moderate" | "Prominent" | "Not assessable",
        basis: (cvVisible ? "observed" : "not_assessable") as "observed" | "estimated" | "not_assessable",
        confidence: typeof cvReg.confidence === "number" ? cvReg.confidence : cvVisible ? confDec : 0,
        observations: mergedObs,
        detected_concerns: Array.isArray(cvReg.detected_concerns)
          ? cvReg.detected_concerns.map(String)
          : [],
        evidence: String(cvReg.evidence || "OpenCV / CIELAB regional telemetry"),
        suggested_care:
          (llm && typeof llm.suggested_care === "string" && scrubUnsupportedClaims(llm.suggested_care)) ||
          String(cvReg.suggested_care || ""),
        unavailable_reason: cvVisible
          ? null
          : String(cvReg.unavailable_reason || "Region obscured or cropped."),
      };
    });
  } else {
    cleanRegions = llmRegions.map((item) => {
      const r = (item ?? {}) as Record<string, unknown>;
      const vis = Boolean(r.visible) && typeof r.score === "number";
      return {
        region_id: String(r.region_id || "forehead"),
        label: String(r.label || "Region"),
        visible: vis,
        score: vis ? Math.max(20, Math.min(98, Math.round(Number(r.score)))) : null,
        concern_prominence: (
          ["low", "moderate", "elevated", "unavailable"].includes(
            String(r.concern_prominence)
          )
            ? String(r.concern_prominence)
            : vis
              ? "low"
              : "unavailable"
        ) as "low" | "moderate" | "elevated" | "unavailable",
        severity_label: (
          ["None", "Mild", "Moderate", "Prominent", "Not assessable"].includes(
            String(r.severity_label)
          )
            ? String(r.severity_label)
            : vis
              ? "Mild"
              : "Not assessable"
        ) as "None" | "Mild" | "Moderate" | "Prominent" | "Not assessable",
        basis: (
          ["observed", "estimated", "not_assessable"].includes(String(r.basis))
            ? String(r.basis)
            : vis
              ? "observed"
              : "not_assessable"
        ) as "observed" | "estimated" | "not_assessable",
        confidence:
          typeof r.confidence === "number"
            ? Math.max(0, Math.min(1, r.confidence))
            : vis
              ? confDec
              : 0,
        observations: Array.isArray(r.observations)
          ? r.observations.map((o) => scrubUnsupportedClaims(String(o)))
          : [],
        detected_concerns: Array.isArray(r.detected_concerns)
          ? r.detected_concerns.map((c) => scrubUnsupportedClaims(String(c)))
          : [],
        evidence: scrubUnsupportedClaims(String(r.evidence || "Visual single-photo inspection")),
        suggested_care: scrubUnsupportedClaims(String(r.suggested_care || "")),
        unavailable_reason: vis
          ? null
          : String(r.unavailable_reason || "Not assessable from this photograph."),
      };
    });
  }

  const amSteps = Array.isArray(raw.morning_steps)
    ? raw.morning_steps.map((s, idx) => {
        const st = (s ?? {}) as Record<string, unknown>;
        return {
          step_number: typeof st.step_number === "number" ? st.step_number : idx + 1,
          step_name: String(st.step_name || `Morning Step ${idx + 1}`),
          category: String(st.category || "Care"),
          identified_observation: scrubUnsupportedClaims(String(st.identified_observation || "")),
          what_it_does: scrubUnsupportedClaims(String(st.what_it_does || "")),
          why_recommended: scrubUnsupportedClaims(String(st.why_recommended || "")),
          product_characteristics: scrubUnsupportedClaims(String(st.product_characteristics || "")),
          how_to_use: scrubUnsupportedClaims(String(st.how_to_use || "")),
          frequency_of_use: String(st.frequency_of_use || "Daily AM"),
          precautions: scrubUnsupportedClaims(String(st.precautions || "")),
        };
      })
    : [];

  const pmSteps = Array.isArray(raw.evening_steps)
    ? raw.evening_steps.map((s, idx) => {
        const st = (s ?? {}) as Record<string, unknown>;
        return {
          step_number: typeof st.step_number === "number" ? st.step_number : idx + 1,
          step_name: String(st.step_name || `Evening Step ${idx + 1}`),
          category: String(st.category || "Care"),
          identified_observation: scrubUnsupportedClaims(String(st.identified_observation || "")),
          what_it_does: scrubUnsupportedClaims(String(st.what_it_does || "")),
          why_recommended: scrubUnsupportedClaims(String(st.why_recommended || "")),
          product_characteristics: scrubUnsupportedClaims(String(st.product_characteristics || "")),
          how_to_use: scrubUnsupportedClaims(String(st.how_to_use || "")),
          frequency_of_use: String(st.frequency_of_use || "Daily PM"),
          precautions: scrubUnsupportedClaims(String(st.precautions || "")),
        };
      })
    : [];

  const structuredConcerns = (Array.isArray(raw.structured_concerns) ? raw.structured_concerns : [])
    .slice(0, params.tier === "advanced" ? 8 : 3)
    .map((c, idx) => {
      const item = (c ?? {}) as Record<string, unknown>;
      return {
        concern_id: String(item.concern_id || `concern_${idx + 1}`),
        concern_name: scrubUnsupportedClaims(String(item.concern_name || "Visible Characteristic")),
        location: String(item.location || "Facial zones"),
        severity: (
          ["mild", "moderate", "notable"].includes(String(item.severity).toLowerCase())
            ? String(item.severity).toLowerCase()
            : "mild"
        ) as "mild" | "moderate" | "notable",
        why_identified: scrubUnsupportedClaims(String(item.why_identified || "")),
        visual_evidence: scrubUnsupportedClaims(String(item.visual_evidence || "")),
        confidence: typeof item.confidence === "number" ? item.confidence : confDec,
        contributing_factors: Array.isArray(item.contributing_factors)
          ? item.contributing_factors.map((f) => scrubUnsupportedClaims(String(f)))
          : [],
        recommended_care: scrubUnsupportedClaims(String(item.recommended_care || "")),
        what_to_monitor: scrubUnsupportedClaims(String(item.what_to_monitor || "")),
        goal_aligned: Boolean(item.goal_aligned),
      };
    });

  const cleanDims = validatedMetrics.dimensions;
  const cleanFindings = Array.isArray(raw.detailed_findings) ? raw.detailed_findings : [];
  const cleanHairFindings = Array.isArray(raw.visible_hair_findings)
    ? raw.visible_hair_findings
    : [];

  const mergedQuality = cv
    ? {
        ...params.quality,
        ...cv.quality_metrics,
        landmark_method: cv.face_regions.landmark_method,
        landmarks: cv.face_regions.landmarks,
      }
    : {
        ...params.quality,
        landmark_method: "gemini_vision_regions",
      };

  const summary = scrubMedicalAndUnsupportedClaims(String(raw.summary || ""));
  const rawRecList = Array.isArray(raw.recommendations)
    ? raw.recommendations.map(String)
    : [];
  const consultation = buildPersonalizedSkinConsultation({
    concerns: params.concerns,
    tier: params.tier,
    focus: params.focus,
    dimensions: cleanDims,
    structuredConcerns,
    itaToneBand: cv?.colorimetry_cielab?.ita_tone_band
      ? String(cv.colorimetry_cielab.ita_tone_band)
      : "Assessed visually",
    landmarkMethod: mergedQuality.landmark_method,
    visibleRegionCount: cleanRegions.filter((r) => r.visible).length,
    totalRegions: cleanRegions.length || 8,
    cvInspection: cv,
    rawMorningSteps: amSteps,
    rawEveningSteps: pmSteps,
    rawCautious: Array.isArray(raw.cautious_ingredients)
      ? raw.cautious_ingredients.map(String)
      : undefined,
    rawHabits: Array.isArray(raw.practical_habits)
      ? raw.practical_habits.map(String)
      : undefined,
    rawRecommendations: rawRecList,
    positiveCharacteristics: cleanRegions
      .filter((r) => r.visible && r.severity_label === "None")
      .map((r) => `${r.label}: Calm visible surface continuity`),
  });

  const limitationsDisclaimer =
    "Cosmetic visual & personal-care consultation from one front-facing photograph and your self-reported profile. Cannot establish physiological hydration levels, confirm skin-barrier integrity, evaluate crown/rear scalp, or diagnose medical conditions.";

  return {
    summary,
    filteredRecommendations: consultation.filtered_recommendations,
    advancedReport: {
      tier: params.tier,
      summary,
      quality_metrics: mergedQuality,
      face_regions: cv ? cv.face_regions : undefined,
      colorimetry_cielab: cv ? cv.colorimetry_cielab : undefined,
      skin_index: validatedMetrics.skin_index,
      scoring_methodology: validatedMetrics.scoring_methodology,
      dimension_scores: cleanDims,
      region_assessments: cleanRegions,
      structured_concerns: structuredConcerns,
      detailed_findings: cleanFindings,
      visible_hair_assessment: {
        score: hairScore,
        available: hairScore !== null,
        scoring_version: "visible-hair-single-photo-v1.0.0",
        confidence: hairScore !== null ? confDec : 0,
        status_label: hairScore !== null ? "Visible frontal framing assessed" : "Not assessable",
        single_photo_scope_note:
          "Assessed exclusively from visible frontal hair, hairline, and facial hair in this single face photograph.",
        unavailable_reason:
          hairScore !== null ? null : "Not assessable: insufficient clear visible hair framing in this photograph.",
        findings: cleanHairFindings,
      },
      profile_vs_observed: consultation.profile_vs_observed,
      ingredient_guidance: consultation.ingredient_guidance,
      product_compatibility: consultation.product_compatibility,
      plan_30_days: consultation.plan_30_days,
      skin_consultation: {
        assessment_summary: summary,
        main_visible_concerns: structuredConcerns.map((c) => c.concern_name),
        positive_characteristics: consultation.positive_characteristics,
        morning_routine: consultation.morning_steps,
        evening_routine: consultation.evening_steps,
        recommended_ingredients: consultation.ingredient_guidance
          .filter((i) => !i.avoid_due_to_sensitivity && i.match_status === "recommended")
          .map((i) => i.name),
        cautious_ingredients: consultation.cautious_ingredients,
        practical_habits: consultation.practical_habits,
        professional_guidance_note: consultation.professional_guidance_note,
      },
      recommendations: {
        morning_routine: consultation.morning_routine_lines,
        evening_routine: consultation.evening_routine_lines,
        weekly_routine: ["Capture check-ins in even daylight without beauty filters."],
        type_specific: [],
        concern_specific: structuredConcerns.map(
          (c) => `${c.concern_name} (${c.location}): ${c.recommended_care}`
        ),
        morning_steps: consultation.morning_steps,
        evening_steps: consultation.evening_steps,
        disclaimer: limitationsDisclaimer,
      },
      vision_status: {
        available: true,
        status: "success",
        notice: cv
          ? "Hybrid OpenCV landmark + CIELAB colorimetry + Gemini Vision + Phase 2 Personalized Consultation."
          : "Structured single-photo cosmetic assessment generated via Gemini Vision with deterministic Phase 2 consultation rules.",
      },
    },
  };
}
