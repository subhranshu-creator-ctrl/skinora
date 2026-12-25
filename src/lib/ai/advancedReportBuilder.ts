import type { AnalysisFocusId, AnalysisTierId } from "@/data/alba";
import type { UserConcerns } from "@/lib/serverStore";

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
    {"dimension_id": "texture_appearance", "label": "Texture Appearance", "score": 78, "available": true, "weight": 0.16, "confidence": 0.80, "status_label": "Mild Variation", "unavailable_reason": null, "signal_basis": "Visual micro-texture inspection"},
    {"dimension_id": "tone_evenness", "label": "Tone Uniformity", "score": 76, "available": true, "weight": 0.16, "confidence": 0.78, "status_label": "Mild Variation", "unavailable_reason": null, "signal_basis": "Visible facial tonal continuity"},
    {"dimension_id": "surface_shine", "label": "Oiliness & Surface Shine", "score": 74, "available": true, "weight": 0.14, "confidence": 0.78, "status_label": "Mild T-Zone Sheen", "unavailable_reason": null, "signal_basis": "Light reflection along forehead and nose"},
    {"dimension_id": "visible_blemish_activity", "label": "Visible Blemishes", "score": 82, "available": true, "weight": 0.16, "confidence": 0.75, "status_label": "Minimal Visible Blemishes", "unavailable_reason": null, "signal_basis": "Focal surface clarity check"},
    {"dimension_id": "redness_appearance", "label": "Visible Redness", "score": 80, "available": true, "weight": 0.14, "confidence": 0.76, "status_label": "Calm Appearance", "unavailable_reason": null, "signal_basis": "Cheek & nasal erythema appearance"},
    {"dimension_id": "pore_appearance", "label": "Visible Pores", "score": 75, "available": true, "weight": 0.12, "confidence": 0.72, "status_label": "Mild T-Zone Visibility", "unavailable_reason": null, "signal_basis": "Nasal & inner-cheek contrast"}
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

export function buildStructuredReportPayload(
  raw: Record<string, unknown>,
  params: {
    tier: AnalysisTierId;
    focus: AnalysisFocusId;
    quality: ReturnType<typeof computeImageQualitySummary>;
    concerns: UserConcerns | null;
  }
) {
  const skinScore =
    typeof raw.skin_appearance_score === "number"
      ? Math.max(25, Math.min(96, Math.round(raw.skin_appearance_score)))
      : null;
  const hairScore =
    typeof raw.visible_hair_appearance_score === "number"
      ? Math.max(25, Math.min(96, Math.round(raw.visible_hair_appearance_score)))
      : null;
  const confPct =
    typeof raw.analysis_confidence_pct === "number"
      ? Math.max(30, Math.min(95, Math.round(raw.analysis_confidence_pct)))
      : Math.round(params.quality.quality_confidence * 100);
  const confDec = Math.round((confPct / 100) * 100) / 100;

  const cleanRegions = Array.isArray(raw.region_assessments)
    ? raw.region_assessments.map((item) => {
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
      })
    : [];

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

  const cleanDims = Array.isArray(raw.dimension_scores) ? raw.dimension_scores : [];
  const cleanFindings = Array.isArray(raw.detailed_findings) ? raw.detailed_findings : [];
  const cleanHairFindings = Array.isArray(raw.visible_hair_findings)
    ? raw.visible_hair_findings
    : [];

  const summary = scrubUnsupportedClaims(String(raw.summary || ""));
  const limitationsDisclaimer =
    "Cosmetic visual assessment from one front-facing photograph only. Cannot establish physiological hydration levels, confirm skin-barrier integrity, evaluate crown/rear scalp, or diagnose medical conditions.";

  return {
    summary,
    advancedReport: {
      tier: params.tier,
      summary,
      quality_metrics: params.quality,
      skin_index: {
        score: skinScore,
        available: skinScore !== null,
        scoring_version: "skin-vision-v2.0.0",
        confidence: confDec,
        methodology_summary: scrubUnsupportedClaims(
          String(
            raw.skin_score_basis ||
              "Visual cosmetic evaluation weighted across visible surface clarity, tone continuity, texture, shine balance, and regional observations."
          )
        ),
        available_dimensions: cleanDims.filter((d) => Boolean((d as Record<string, unknown>)?.available)).length,
        total_dimensions: cleanDims.length || 6,
        unavailable_dimensions: [],
        notice: "Cosmetic appearance score from a single photograph — not a medical measurement.",
      },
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
      profile_vs_observed: {
        user_reported: {
          skin_type: params.concerns?.skinType || "Not provided",
          sensitivity: params.concerns?.sensitivity || "Not provided",
          primary_goal: params.concerns?.primaryGoal || "Not provided",
          current_routine: params.concerns?.currentRoutine || "Not provided",
        },
        ai_observed: {
          focus: params.focus,
          visible_region_count: cleanRegions.filter((r) => r.visible).length,
          total_regions: cleanRegions.length || 8,
        },
      },
      skin_consultation: {
        assessment_summary: summary,
        main_visible_concerns: structuredConcerns.map((c) => c.concern_name),
        positive_characteristics: cleanRegions
          .filter((r) => r.visible && r.severity_label === "None")
          .map((r) => `${r.label}: Calm visible surface continuity`),
        cautious_ingredients: Array.isArray(raw.cautious_ingredients)
          ? raw.cautious_ingredients.map(String)
          : ["Introduce one active at a time and avoid stacking strong exfoliants with retinoids."],
        practical_habits: Array.isArray(raw.practical_habits)
          ? raw.practical_habits.map(String)
          : ["Capture follow-up photos under matched front window lighting."],
        professional_guidance_note: limitationsDisclaimer,
      },
      recommendations: {
        morning_routine: amSteps.map((s) => `${s.step_name}: ${s.how_to_use}`),
        evening_routine: pmSteps.map((s) => `${s.step_name}: ${s.how_to_use}`),
        weekly_routine: ["Capture check-ins in even daylight without beauty filters."],
        type_specific: [],
        concern_specific: structuredConcerns.map(
          (c) => `${c.concern_name} (${c.location}): ${c.recommended_care}`
        ),
        morning_steps: amSteps,
        evening_steps: pmSteps,
        disclaimer: limitationsDisclaimer,
      },
      vision_status: {
        available: true,
        status: "success",
        notice: "Structured single-photo cosmetic assessment generated via Gemini Vision.",
      },
    },
  };
}
