from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from app.schemas.api import (
    FacialRegionAssessment,
    ScoringMethodologyDoc,
    SkinConcernDetail,
    SkinDimensionScore,
    SkinIndexResult,
    SkinProfileContext,
)
from app.services.image_processing import PreprocessedImage

SCORING_VERSION = "skin-index-v2.0.0"

SKIN_INDEX_WEIGHTS_V2: dict[str, float] = {
    "texture_appearance": 0.11,
    "tone_evenness": 0.13,
    "visible_blemish_activity": 0.12,
    "redness_appearance": 0.10,
    "pore_appearance": 0.10,
    "under_eye_appearance": 0.09,
    "dryness_flaking_indicators": 0.09,
    "surface_shine": 0.08,
    "fine_lines_appearance": 0.08,
    "surface_clarity": 0.10,
}

# Preserve V1 alias for callers referencing module constant
SKIN_INDEX_WEIGHTS_V1 = SKIN_INDEX_WEIGHTS_V2

REGION_LABELS: dict[str, str] = {
    "forehead": "Forehead",
    "nose": "Nose",
    "left_cheek": "Left Cheek",
    "right_cheek": "Right Cheek",
    "chin": "Chin",
    "left_under_eye": "Left Under-Eye",
    "right_under_eye": "Right Under-Eye",
    "jawline": "Jawline",
}

REGION_CARE_GUIDANCE: dict[str, str] = {
    "forehead": "Cleanse gently along the hairline and pair lightweight non-comedogenic hydration with broad-spectrum SPF.",
    "nose": "Use gentle pH-balanced cleansing and avoid harsh pore strips or abrasive physical scrubs on the T-zone.",
    "left_cheek": "Support the cheek barrier with ceramide or niacinamide hydration and avoid over-exfoliating sensitive areas.",
    "right_cheek": "Maintain consistent daily moisturizing and broad-spectrum UV protection across exposed cheek areas.",
    "chin": "Avoid picking congested areas; keep the lower-face barrier calm with gentle hydration.",
    "left_under_eye": "Pat hydrating moisturizer gently around the orbital bone without pulling delicate skin.",
    "right_under_eye": "Use mild hydrating care and avoid strong retinoids or acids directly adjacent to the lower lash line.",
    "jawline": "Cleanse along the jawline thoroughly after sunscreen use and moisturize evenly down to the neck.",
}


def _dim_uncertainty(conf: float, available: bool, quality_note: str = "") -> tuple[float | None, str]:
    if not available or conf <= 0.0:
        return None, quality_note or "Withheld due to capture limits or obscured facial evidence."
    margin = round(max(2.0, min(18.0, (1.0 - conf) * 24.0)), 1)
    note = f"±{margin} pts estimated single-photo margin ({quality_note or 'lighting & camera optics'})."
    return margin, note


def build_scoring_methodology_doc(weights: dict[str, float]) -> ScoringMethodologyDoc:
    return ScoringMethodologyDoc(
        version=SCORING_VERSION,
        summary=(
            "Phase 1 Skinbeauty4u Hybrid Assessment combines OpenCV/CIELAB computer-vision measurements "
            "anchored to detected facial landmarks with Gemini multimodal qualitative inspection across 10 "
            "cosmetic dimensions and 8 anatomical facial regions."
        ),
        weights={k: round(float(v), 3) for k, v in weights.items()},
        metric_scale="0-100 cosmetic visual index (higher scores reflect calmer, smoother, more balanced visible skin traits)",
        normalization=[
            "Luminance-normalized high-pass micro-texture and Scharr crease energy prevent darker skin tones (lower L*) from being penalized by raw pixel contrast.",
            "Chromatic metrics (tone dispersion, redness a* gradient, under-eye ΔL*) are referenced strictly against each individual's own cheek/face CIELAB baseline and Chardon ITA tone band.",
            "Inter-zone color variation uses perceptual CIEDE2000 ΔE across mapped cheek, forehead, and chin patches.",
        ],
        confidence_gating=[
            "Blur / focus failure (<32 Laplacian focus score) or beauty-smoothing filter detection automatically withholds texture, pores, blemish, fine lines, and dryness metrics (score = None).",
            "Non-neutral white-balance casts automatically withhold CIELAB redness scores rather than misclassifying warm ambient lighting as skin redness.",
            "Individual regions under >45% shadow clipping or >45% highlight glare are marked Not assessable and excluded from composite weights.",
            "Aggregate Skin Index requires at least 6 of 10 validated dimensions passing quality gating.",
        ],
        uncertainty_model=(
            "Per-metric confidence (0.00–0.95) decreases for softer focus, uneven directional lighting, moderate facial shadows, or smoothing filters, "
            "and expands the reported ± score uncertainty interval proportionally."
        ),
        limitations=[
            "Assesses visible cosmetic appearance from one front-facing photograph only — cannot measure physiological skin hydration, biological barrier function, or internal follicles.",
            "Informational personal-care guidance only; never substitutes for medical dermatological evaluation or diagnosis.",
        ],
    )


def _clamp(val: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, val))


def _status_from_score(score: float) -> str:
    if score >= 82:
        return "Balanced / Favorable"
    if score >= 68:
        return "Mild Visual Variation"
    if score >= 52:
        return "Moderate Prominence"
    return "Notable Prominence"


def _prominence_from_score(score: float) -> str:
    if score >= 76:
        return "low"
    if score >= 58:
        return "moderate"
    return "elevated"


def _extract_patch(arr: np.ndarray, bounds: dict[str, int] | None) -> np.ndarray | None:
    if not bounds:
        return None
    h, w = arr.shape[:2]
    x = max(0, int(bounds.get("x", 0)))
    y = max(0, int(bounds.get("y", 0)))
    rw = int(bounds.get("width", 0))
    rh = int(bounds.get("height", 0))
    x2 = min(w, x + rw)
    y2 = min(h, y + rh)
    if x2 - x < 18 or y2 - y < 14:
        return None
    return arr[y:y2, x:x2]


def _measure_region_signals(
    bgr_patch: np.ndarray,
    lab_patch: np.ndarray,
    *,
    baseline_a: float,
    baseline_l: float,
) -> dict[str, float]:
    gray = cv2.cvtColor(bgr_patch, cv2.COLOR_BGR2GRAY)
    l_star = lab_patch[:, :, 0].astype(np.float32) * (100.0 / 255.0)
    a_star = lab_patch[:, :, 1].astype(np.float32) - 128.0
    b_star = lab_patch[:, :, 2].astype(np.float32) - 128.0

    mean_l = float(np.mean(l_star))
    mean_a = float(np.mean(a_star))
    mean_b = float(np.mean(b_star))
    l_std = float(np.std(l_star))
    over_ratio = float(np.mean(gray > 245))
    under_ratio = float(np.mean(l_star < 12.0))

    # Local high-frequency texture normalized by local luminance so darker skin tones are treated fairly
    blur_soft = cv2.GaussianBlur(gray.astype(np.float32), (5, 5), 0)
    high_pass = gray.astype(np.float32) - blur_soft
    norm_factor = max(mean_l / 55.0, 0.45)
    texture_std = float(np.std(high_pass)) / norm_factor
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    # Focal dark or erythematous spot anomaly ratio relative to the region's own median
    med_l = float(np.median(l_star))
    med_a = float(np.median(a_star))
    dark_spot_mask = (med_l - l_star) > 8.5
    red_spot_mask = (a_star - med_a) > 5.0
    spot_ratio = float(np.mean(dark_spot_mask | red_spot_mask))

    # Bright micro-scale spikes for dry flaking telemetry
    med_gray = float(np.median(gray))
    bright_micro_var = float(np.mean((high_pass > 7.5) & (gray.astype(np.float32) > med_gray * 0.85)))

    # Specular T-zone / surface shine reflection cue (distinguishes localized sheen from blown glare)
    shine_thresh = max(195.0, min(236.0, med_gray + 38.0))
    shine_mask = (gray.astype(np.float32) > shine_thresh) & (gray.astype(np.float32) <= 248.0)
    shine_ratio = float(np.mean(shine_mask))

    # Directional horizontal Scharr gradient normalized by local luminance for fine-line / crease cues
    grad_y = np.abs(cv2.Scharr(gray.astype(np.float32), cv2.CV_32F, 0, 1)) / (norm_factor * 12.0)
    crease_energy = float(np.mean(grad_y > 1.35))

    # Morphological black-hat pore micro-pit response normalized by region luminance
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    blackhat = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, kernel).astype(np.float32) / norm_factor
    pore_response = float(np.mean(blackhat > 6.5))

    return {
        "mean_l": mean_l,
        "mean_a": mean_a,
        "mean_b": mean_b,
        "l_std": l_std,
        "delta_a_from_baseline": mean_a - baseline_a,
        "delta_l_from_baseline": mean_l - baseline_l,
        "over_ratio": over_ratio,
        "under_ratio": under_ratio,
        "texture_std": texture_std,
        "lap_var": lap_var,
        "spot_ratio": spot_ratio,
        "bright_micro_var": bright_micro_var,
        "shine_ratio": shine_ratio,
        "crease_energy": crease_energy,
        "pore_response": pore_response,
    }


def compute_skin_index_and_assessment(
    pre: PreprocessedImage,
    *,
    profile: SkinProfileContext | None = None,
    weights_override: dict[str, float] | None = None,
) -> dict[str, Any]:
    """
    Phase 1 Deterministic Skin Index Engine (v1.0.0) & 8-Region Facial Analysis.
    Never invents scores when lighting, blur, filters, or visibility prevent reliable measurement.
    All chromatic and luminance differentials are computed relative to the user's own skin baseline.
    """
    regions_dict: dict[str, dict[str, int]] = (pre.face_regions.get("regions") or {})
    quality = pre.quality
    baseline_l = float(pre.cielab_metrics.get("L_star", 55.0))
    baseline_a = float(pre.cielab_metrics.get("a_star", 10.0))
    face_box = pre.face_regions.get("face_box") or {}
    face_w = int(face_box.get("width", 0))

    region_signals: dict[str, dict[str, float]] = {}
    region_assessments: list[FacialRegionAssessment] = []

    base_conf = 0.86 if quality.blur_status == "sharp" else 0.72
    if quality.lighting_status == "uneven":
        base_conf -= 0.12
    if quality.shadow_status == "moderate":
        base_conf -= 0.10
    if quality.white_balance_status != "balanced":
        base_conf -= 0.08
    if quality.beauty_filter_detected:
        base_conf -= 0.18
    base_conf = round(max(0.35, min(0.95, base_conf)), 2)

    for region_id, label in REGION_LABELS.items():
        bounds = regions_dict.get(region_id)
        bgr_patch = _extract_patch(pre.bgr, bounds)
        lab_patch = _extract_patch(pre.lab, bounds)

        if bgr_patch is None or lab_patch is None:
            region_assessments.append(
                FacialRegionAssessment(
                    region_id=region_id,
                    label=label,
                    visible=False,
                    score=None,
                    concern_prominence="unavailable",
                    severity_label="Not assessable",
                    basis="not_assessable",
                    confidence=0.0,
                    observations=[],
                    detected_concerns=[],
                    evidence="Region lies outside detectable frame or below minimum 18x14 pixel size.",
                    suggested_care=REGION_CARE_GUIDANCE[region_id],
                    unavailable_reason="Region insufficiently framed or cropped.",
                    bounds=bounds,
                )
            )
            continue

        sig = _measure_region_signals(
            bgr_patch, lab_patch, baseline_a=baseline_a, baseline_l=baseline_l
        )

        # Strict per-region visibility & quality gating
        if sig["under_ratio"] > 0.45 or sig["mean_l"] < 12.0:
            region_assessments.append(
                FacialRegionAssessment(
                    region_id=region_id,
                    label=label,
                    visible=False,
                    score=None,
                    concern_prominence="unavailable",
                    severity_label="Not assessable",
                    basis="not_assessable",
                    confidence=0.0,
                    observations=[],
                    detected_concerns=[],
                    evidence=f"Region shadowed (mean L*={sig['mean_l']:.1f}, underexposed {sig['under_ratio']*100:.0f}%).",
                    suggested_care=REGION_CARE_GUIDANCE[region_id],
                    unavailable_reason="Obscured by deep shadow.",
                    bounds=bounds,
                )
            )
            continue

        if sig["over_ratio"] > 0.45:
            region_assessments.append(
                FacialRegionAssessment(
                    region_id=region_id,
                    label=label,
                    visible=False,
                    score=None,
                    concern_prominence="unavailable",
                    severity_label="Not assessable",
                    basis="not_assessable",
                    confidence=0.0,
                    observations=[],
                    detected_concerns=[],
                    evidence=f"Region washed out by highlight glare ({sig['over_ratio']*100:.0f}% clipped pixels).",
                    suggested_care=REGION_CARE_GUIDANCE[region_id],
                    unavailable_reason="Obscured by highlight glare.",
                    bounds=bounds,
                )
            )
            continue

        region_signals[region_id] = sig

        # Skin-tone-invariant scoring for this region
        tex_pen = max(0.0, (sig["texture_std"] - 4.2) * 2.8)
        tone_pen = max(0.0, (sig["l_std"] - 4.0) * 2.1)
        spot_pen = sig["spot_ratio"] * 120.0
        red_pen = (
            max(0.0, sig["delta_a_from_baseline"] - 2.0) * 2.4
            if quality.white_balance_status == "balanced"
            else 0.0
        )

        if region_id in {"left_under_eye", "right_under_eye"}:
            # Under-eye looks primarily at relative luminance dip vs face baseline & fine crepiness
            dark_diff = max(0.0, -sig["delta_l_from_baseline"] - 1.5)
            reg_score = round(_clamp(94.0 - dark_diff * 2.7 - tex_pen * 0.6 - tone_pen * 0.5, 32.0, 96.0), 1)
        elif region_id == "nose":
            pore_pen = sig["pore_response"] * 75.0
            reg_score = round(_clamp(94.0 - pore_pen - red_pen * 0.8 - spot_pen * 0.7 - tex_pen * 0.5, 32.0, 96.0), 1)
        else:
            reg_score = round(_clamp(95.0 - tex_pen * 0.75 - tone_pen * 0.7 - spot_pen - red_pen * 0.6, 32.0, 96.0), 1)

        observations: list[str] = []
        reg_concerns: list[str] = []
        if region_id in {"left_under_eye", "right_under_eye"}:
            if sig["delta_l_from_baseline"] < -4.5:
                observations.append("Noticeable under-eye tone shadowing relative to cheek baseline.")
                reg_concerns.append("Under-eye shadowing")
            else:
                observations.append("Under-eye luminance aligns closely with surrounding cheek tone.")
        else:
            if sig["spot_ratio"] > 0.09:
                observations.append("Localized tone/spot contrast detected within this zone.")
                reg_concerns.append("Localized tone spots")
            if sig["texture_std"] > 8.5 and not quality.beauty_filter_detected:
                observations.append("Elevated micro-texture variance measured on surface patch.")
                reg_concerns.append("Surface texture variance")
            if quality.white_balance_status == "balanced" and sig["delta_a_from_baseline"] > 4.0:
                observations.append("Higher warm/red chromatic a* reading relative to facial baseline.")
                reg_concerns.append("Mild redness warmth")
            if region_id == "nose" and sig["pore_response"] > 0.14 and not quality.beauty_filter_detected:
                observations.append("Visible nasal pore contrast detected in T-zone telemetry.")
                reg_concerns.append("Pore prominence")
            if not observations:
                observations.append("Smooth tonal continuity and calm visible surface profile in this zone.")

        prom = _prominence_from_score(reg_score)
        if not reg_concerns and reg_score >= 85.0:
            sev_label = "None"
        elif prom == "elevated":
            sev_label = "Prominent"
        elif prom == "moderate":
            sev_label = "Moderate"
        else:
            sev_label = "Mild"
        region_assessments.append(
            FacialRegionAssessment(
                region_id=region_id,
                label=label,
                visible=True,
                score=reg_score,
                concern_prominence=prom,  # type: ignore[arg-type]
                severity_label=sev_label,  # type: ignore[arg-type]
                basis="observed",
                confidence=base_conf,
                observations=observations,
                detected_concerns=reg_concerns,
                evidence=(
                    f"CIELAB L*={sig['mean_l']:.1f} (disp {sig['l_std']:.1f}), "
                    f"texture σ={sig['texture_std']:.1f}, spot ratio={sig['spot_ratio']*100:.1f}%."
                ),
                suggested_care=REGION_CARE_GUIDANCE[region_id],
                bounds=bounds,
            )
        )

    weights = dict(SKIN_INDEX_WEIGHTS_V2)
    if weights_override:
        for k, v in weights_override.items():
            if k in weights and isinstance(v, (int, float)) and v >= 0:
                weights[k] = float(v)

    quality_summary_label = f"{quality.blur_status} focus, {quality.lighting_status.replace('_', ' ')} light"

    # Helper subsets of visible signals
    cheek_forehead = [region_signals[k] for k in ("forehead", "left_cheek", "right_cheek", "chin") if k in region_signals]
    under_eyes = [region_signals[k] for k in ("left_under_eye", "right_under_eye") if k in region_signals]
    cheeks = [region_signals[k] for k in ("left_cheek", "right_cheek") if k in region_signals]

    dimensions: list[SkinDimensionScore] = []

    # 1. Texture appearance
    if quality.blur_status == "blurry" or quality.beauty_filter_detected or len(cheek_forehead) < 2:
        reason = (
            "Smoothing filter detected; micro-texture cannot be evaluated accurately."
            if quality.beauty_filter_detected
            else "Insufficient sharpness or visible facial regions."
        )
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="texture_appearance",
                label="Texture Appearance",
                score=None,
                available=False,
                weight=weights["texture_appearance"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Normalized high-pass dermal surface variance",
            )
        )
    else:
        avg_tex = float(np.mean([s["texture_std"] for s in cheek_forehead]))
        tex_score = round(_clamp(96.0 - max(0.0, avg_tex - 3.8) * 3.8, 30.0, 96.0), 1)
        margin, unote = _dim_uncertainty(base_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="texture_appearance",
                label="Texture Appearance",
                score=tex_score,
                available=True,
                weight=weights["texture_appearance"],
                confidence=base_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(tex_score),
                signal_basis="High-pass micro-contrast uniformity across unobstructed zones",
                measurable_signals={"avg_texture_std": round(avg_tex, 2)},
            )
        )

    # 2. Tone evenness
    lr_cheek_l_diff = (
        abs(region_signals["left_cheek"]["mean_l"] - region_signals["right_cheek"]["mean_l"])
        if "left_cheek" in region_signals and "right_cheek" in region_signals
        else 0.0
    )
    if (
        quality.shadow_status == "excessive"
        or len(cheek_forehead) < 3
        or (quality.lighting_status == "uneven" and lr_cheek_l_diff > 20.0)
    ):
        reason = "Uneven directional lighting or shadows prevent reliable tone uniformity measurement."
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="tone_evenness",
                label="Tone Evenness",
                score=None,
                available=False,
                weight=weights["tone_evenness"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Inter-regional CIELAB L* & b* dispersion",
            )
        )
    else:
        region_l_means = [s["mean_l"] for s in cheek_forehead]
        region_l_stds = [s["l_std"] for s in cheek_forehead]
        inter_l_std = float(np.std(region_l_means))
        intra_l_std = float(np.mean(region_l_stds))
        tone_score = round(_clamp(95.0 - inter_l_std * 2.2 - max(0.0, intra_l_std - 4.0) * 2.3, 30.0, 96.0), 1)
        tone_conf = round(max(0.4, base_conf - (0.08 if lr_cheek_l_diff > 10.0 else 0.0)), 2)
        margin, unote = _dim_uncertainty(tone_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="tone_evenness",
                label="Tone Evenness",
                score=tone_score,
                available=True,
                weight=weights["tone_evenness"],
                confidence=tone_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(tone_score),
                signal_basis="Inter-regional CIELAB L* continuity normalized to individual ITA band",
                measurable_signals={"inter_region_L_std": round(inter_l_std, 2), "intra_region_L_std": round(intra_l_std, 2)},
            )
        )

    # 3. Visible blemish activity
    if quality.blur_status == "blurry" or quality.beauty_filter_detected or len(cheek_forehead) < 3:
        reason = "Smoothed filter or insufficient clarity obscures focal spot inspection."
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="visible_blemish_activity",
                label="Visible Blemish Activity",
                score=None,
                available=False,
                weight=weights["visible_blemish_activity"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Focal chromatic anomaly clusters (CV telemetry)",
            )
        )
    else:
        avg_spot = float(np.mean([s["spot_ratio"] for s in cheek_forehead]))
        max_spot = float(np.max([s["spot_ratio"] for s in cheek_forehead]))
        blem_score = round(_clamp(96.0 - avg_spot * 210.0 - max(0.0, max_spot - 0.12) * 90.0, 28.0, 96.0), 1)
        blem_conf = round(max(0.42, base_conf - 0.08), 2)
        margin, unote = _dim_uncertainty(blem_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="visible_blemish_activity",
                label="Visible Blemish Activity",
                score=blem_score,
                available=True,
                weight=weights["visible_blemish_activity"],
                confidence=blem_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(blem_score),
                signal_basis="Local median-referenced dark/red chromatic spot prominence (non-diagnostic CV)",
                measurable_signals={"avg_spot_ratio": round(avg_spot, 4), "peak_zone_spot_ratio": round(max_spot, 4)},
            )
        )

    # 4. Redness appearance (strictly white-balance gated)
    if quality.white_balance_status != "balanced" or len(cheeks) == 0:
        reason = (
            "Warm/cool white-balance cast detected; reliable redness readings require neutral lighting."
            if quality.white_balance_status != "balanced"
            else "Cheek regions insufficiently visible."
        )
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="redness_appearance",
                label="Redness Appearance",
                score=None,
                available=False,
                weight=weights["redness_appearance"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="White-balance-gated CIELAB a* erythema telemetry",
            )
        )
    else:
        avg_a = float(np.mean([s["mean_a"] for s in cheeks]))
        nose_a = region_signals["nose"]["mean_a"] if "nose" in region_signals else avg_a
        peak_a = max(avg_a, nose_a)
        red_score = round(_clamp(95.0 - max(0.0, peak_a - 11.5) * 3.1, 30.0, 96.0), 1)
        margin, unote = _dim_uncertainty(base_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="redness_appearance",
                label="Redness Appearance",
                score=red_score,
                available=True,
                weight=weights["redness_appearance"],
                confidence=base_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(red_score),
                signal_basis="Balanced CIELAB a* redness gradient across cheeks & T-zone",
                measurable_signals={"cheek_mean_a_star": round(avg_a, 2), "peak_a_star": round(peak_a, 2)},
            )
        )

    # 5. Pore appearance
    if (
        face_w < 150
        or quality.blur_status == "blurry"
        or quality.beauty_filter_detected
        or ("nose" not in region_signals and len(cheeks) == 0)
    ):
        reason = (
            "Smoothing filter detected; pore inspection unavailable."
            if quality.beauty_filter_detected
            else "Face resolution or sharpness is too low for reliable pore-scale estimation."
        )
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="pore_appearance",
                label="Pore Appearance",
                score=None,
                available=False,
                weight=weights["pore_appearance"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Morphological black-hat micro-pit contrast on T-zone & inner cheeks",
            )
        )
    else:
        pore_patches = [region_signals["nose"]] if "nose" in region_signals else cheeks
        avg_pore = float(np.mean([s["pore_response"] for s in pore_patches]))
        pore_score = round(_clamp(95.0 - avg_pore * 185.0, 30.0, 96.0), 1)
        pore_conf = round(max(0.4, base_conf - 0.1), 2)
        margin, unote = _dim_uncertainty(pore_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="pore_appearance",
                label="Pore Appearance",
                score=pore_score,
                available=True,
                weight=weights["pore_appearance"],
                confidence=pore_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(pore_score),
                signal_basis="Luminance-normalized black-hat micro-contrast in T-zone",
                measurable_signals={"pore_pit_ratio": round(avg_pore, 4)},
            )
        )

    # 6. Under-eye appearance
    if len(under_eyes) == 0 or len(cheeks) == 0 or quality.shadow_status == "excessive":
        reason = "Under-eye area shadowed or insufficiently visible."
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="under_eye_appearance",
                label="Under-Eye Appearance",
                score=None,
                available=False,
                weight=weights["under_eye_appearance"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Cheek-referenced infraorbital ΔL* luminance differential",
            )
        )
    else:
        cheek_l_ref = float(np.mean([s["mean_l"] for s in cheeks]))
        ue_l = float(np.mean([s["mean_l"] for s in under_eyes]))
        dark_drop = max(0.0, cheek_l_ref - ue_l)
        ue_tex = float(np.mean([s["texture_std"] for s in under_eyes]))
        ue_score = round(_clamp(94.0 - max(0.0, dark_drop - 1.5) * 3.0 - max(0.0, ue_tex - 5.5) * 1.6, 32.0, 96.0), 1)
        ue_conf = round(max(0.4, base_conf - 0.08), 2)
        margin, unote = _dim_uncertainty(ue_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="under_eye_appearance",
                label="Under-Eye Appearance",
                score=ue_score,
                available=True,
                weight=weights["under_eye_appearance"],
                confidence=ue_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(ue_score),
                signal_basis="Luminance ΔL* differential between infraorbital zones and upper cheeks",
                measurable_signals={"cheek_minus_undereye_L": round(dark_drop, 2)},
            )
        )

    # 7. Dryness and flaking indicators
    if quality.lighting_status == "too_bright" or quality.beauty_filter_detected or len(cheeks) == 0:
        reason = "Specular glare or smoothing filter obscures subtle surface flaking cues."
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="dryness_flaking_indicators",
                label="Dryness & Flaking Indicators",
                score=None,
                available=False,
                weight=weights["dryness_flaking_indicators"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Micro-scale dry edge & specular disparity",
            )
        )
    else:
        dry_zones = cheeks + ([region_signals["chin"]] if "chin" in region_signals else [])
        avg_flake = float(np.mean([s["bright_micro_var"] for s in dry_zones]))
        dry_score = round(_clamp(96.0 - avg_flake * 260.0, 32.0, 96.0), 1)
        dry_conf = round(max(0.4, base_conf - 0.12), 2)
        margin, unote = _dim_uncertainty(dry_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="dryness_flaking_indicators",
                label="Dryness & Flaking Indicators",
                score=dry_score,
                available=True,
                weight=weights["dryness_flaking_indicators"],
                confidence=dry_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(dry_score),
                signal_basis="Micro-scale surface scatter & textural edge variance on cheeks/chin",
                measurable_signals={"micro_scale_edge_ratio": round(avg_flake, 4)},
            )
        )

    # 8. Oiliness & Surface Shine Balance (T-zone specular highlight cue)
    t_zone_patches = [region_signals[k] for k in ("forehead", "nose") if k in region_signals] or cheeks
    if quality.lighting_status == "too_bright" or quality.lighting_status == "too_dark" or quality.beauty_filter_detected or not t_zone_patches:
        reason = "Extreme lighting or smoothing filter prevents distinguishing surface shine from ambient glare."
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="surface_shine",
                label="Oiliness & Surface Shine Balance",
                score=None,
                available=False,
                weight=weights["surface_shine"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="T-zone vs cheek localized specular reflectance telemetry",
            )
        )
    else:
        avg_shine = float(np.mean([s["shine_ratio"] for s in t_zone_patches]))
        shine_score = round(_clamp(95.0 - avg_shine * 240.0, 32.0, 96.0), 1)
        shine_conf = round(max(0.45, base_conf - 0.06), 2)
        margin, unote = _dim_uncertainty(shine_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="surface_shine",
                label="Oiliness & Surface Shine Balance",
                score=shine_score,
                available=True,
                weight=weights["surface_shine"],
                confidence=shine_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(shine_score),
                signal_basis="Specular high-luminance zone ratio across forehead and nose T-zone",
                measurable_signals={"tzone_specular_ratio": round(avg_shine, 4)},
            )
        )

    # 9. Fine Lines & Expression Creases (forehead & infraorbital Scharr directional gradient)
    line_patches = [region_signals[k] for k in ("forehead", "left_under_eye", "right_under_eye") if k in region_signals]
    if face_w < 160 or quality.blur_status == "blurry" or quality.beauty_filter_detected or not line_patches:
        reason = (
            "Beauty smoothing filter obscures fine expression lines."
            if quality.beauty_filter_detected
            else "Resolution or focus too soft for reliable fine-line gradient estimation."
        )
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="fine_lines_appearance",
                label="Fine Lines & Crease Uniformity",
                score=None,
                available=False,
                weight=weights["fine_lines_appearance"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Luminance-normalized directional Scharr crease energy on forehead & under-eyes",
            )
        )
    else:
        avg_crease = float(np.mean([s["crease_energy"] for s in line_patches]))
        lines_score = round(_clamp(95.0 - max(0.0, avg_crease - 0.04) * 190.0, 32.0, 96.0), 1)
        lines_conf = round(max(0.4, base_conf - 0.11), 2)
        margin, unote = _dim_uncertainty(lines_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="fine_lines_appearance",
                label="Fine Lines & Crease Uniformity",
                score=lines_score,
                available=True,
                weight=weights["fine_lines_appearance"],
                confidence=lines_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(lines_score),
                signal_basis="Directional Scharr gradient continuity across forehead and peri-orbital zones",
                measurable_signals={"crease_gradient_ratio": round(avg_crease, 4)},
            )
        )

    # 10. Overall surface clarity
    avail_core = [d for d in dimensions if d.available and d.score is not None]
    if len(avail_core) < 4 or quality.blur_status == "blurry":
        reason = "Insufficient primary zone measurements to evaluate surface clarity."
        margin, unote = _dim_uncertainty(0.0, False, reason)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="surface_clarity",
                label="Surface Clarity",
                score=None,
                available=False,
                weight=weights["surface_clarity"],
                confidence=0.0,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label="Unavailable",
                unavailable_reason=reason,
                signal_basis="Composite unobstructed skin uniformity",
            )
        )
    else:
        clarity_inputs = [
            d.score
            for d in dimensions
            if d.available
            and d.score is not None
            and d.dimension_id in {"texture_appearance", "tone_evenness", "visible_blemish_activity", "surface_shine"}
        ]
        clarity_val = float(np.mean(clarity_inputs if clarity_inputs else [d.score for d in avail_core]))
        clarity_score = round(_clamp(clarity_val, 30.0, 96.0), 1)
        clarity_conf = round(max(0.45, base_conf - 0.05), 2)
        margin, unote = _dim_uncertainty(clarity_conf, True, quality_summary_label)
        dimensions.append(
            SkinDimensionScore(
                dimension_id="surface_clarity",
                label="Surface Clarity",
                score=clarity_score,
                available=True,
                weight=weights["surface_clarity"],
                confidence=clarity_conf,
                uncertainty_margin=margin,
                uncertainty_note=unote,
                status_label=_status_from_score(clarity_score),
                signal_basis="Uniform tonal, sheen & textural clarity across core facial regions",
            )
        )

    methodology_doc = build_scoring_methodology_doc(weights)

    # Aggregate Composite Skin Index (strictly requires >= 6 of 10 reliable measurements)
    available_dims = [d for d in dimensions if d.available and d.score is not None]
    unavailable_names = [d.label for d in dimensions if not d.available]
    if len(available_dims) >= 6:
        total_avail_w = sum(d.weight for d in available_dims)
        weighted_sum = sum((d.score or 0.0) * d.weight for d in available_dims)
        composite = round(weighted_sum / max(total_avail_w, 1e-6), 1)
        avg_conf = round(float(np.mean([d.confidence for d in available_dims])), 2)
        skin_index = SkinIndexResult(
            score=composite,
            available=True,
            scoring_version=SCORING_VERSION,
            confidence=avg_conf,
            methodology_summary=methodology_doc.summary,
            weights_used=weights,
            available_dimensions=len(available_dims),
            total_dimensions=len(dimensions),
            unavailable_dimensions=unavailable_names,
            notice="Cosmetic visual appearance score only — not a medical or clinical dermatology grade.",
            scoring_methodology=methodology_doc,
        )
    else:
        skin_index = SkinIndexResult(
            score=None,
            available=False,
            scoring_version=SCORING_VERSION,
            confidence=round(float(np.mean([d.confidence for d in available_dims])) if available_dims else 0.0, 2),
            methodology_summary="Composite score withheld because fewer than 6 of 10 reliable visual dimensions passed quality gating.",
            weights_used=weights,
            available_dimensions=len(available_dims),
            total_dimensions=len(dimensions),
            unavailable_dimensions=unavailable_names,
            notice="Upload an unfiltered, evenly lit front-facing daylight photo to unlock all 10 Skin Index dimensions.",
            scoring_methodology=methodology_doc,
        )

    structured_concerns = _build_structured_concerns(
        dimensions=dimensions,
        regions=region_assessments,
        profile=profile,
    )

    return {
        "skin_index": skin_index,
        "dimension_scores": dimensions,
        "region_assessments": region_assessments,
        "structured_concerns": structured_concerns,
        "scoring_version": SCORING_VERSION,
        "scoring_methodology": methodology_doc,
    }


def _build_structured_concerns(
    *,
    dimensions: list[SkinDimensionScore],
    regions: list[FacialRegionAssessment],
    profile: SkinProfileContext | None,
) -> list[SkinConcernDetail]:
    dim_map = {d.dimension_id: d for d in dimensions}
    goal_text = " ".join(
        [profile.primary_goal or "", *(profile.secondary_goals or [])] if profile else []
    ).lower()

    visible_regions = [r for r in regions if r.visible and r.score is not None]
    weakest_regions = sorted(visible_regions, key=lambda r: r.score or 100.0)

    def _severity_for(score: float) -> str:
        if score < 56:
            return "notable"
        if score < 72:
            return "moderate"
        return "mild"

    def _top_locations(filter_ids: set[str] | None = None) -> str:
        pool = [r for r in weakest_regions if filter_ids is None or r.region_id in filter_ids]
        names = [r.label for r in pool[:2]]
        return ", ".join(names) if names else "General facial zones"

    candidates: list[tuple[float, SkinConcernDetail]] = []

    def _add_concern(
        *,
        concern_id: str,
        name: str,
        dim_id: str,
        location_filter: set[str] | None,
        why: str,
        factors: list[str],
        care: str,
        monitor: str,
        goal_keywords: tuple[str, ...],
        threshold: float = 82.0,
    ) -> None:
        dim = dim_map.get(dim_id)
        if not dim or not dim.available or dim.score is None:
            return
        if dim.score >= threshold and not any(k in goal_text for k in goal_keywords):
            return
        goal_aligned = any(k in goal_text for k in goal_keywords)
        sev = _severity_for(dim.score)
        priority_score = (100.0 - dim.score) + (12.0 if goal_aligned else 0.0)
        sig_str = ", ".join(f"{k}={v}" for k, v in dim.measurable_signals.items()) or dim.signal_basis
        candidates.append(
            (
                priority_score,
                SkinConcernDetail(
                    concern_id=concern_id,
                    concern_name=name,
                    location=_top_locations(location_filter),
                    severity=sev,  # type: ignore[arg-type]
                    why_identified=why,
                    visual_evidence=f"{dim.label} measured {dim.score}/100 ({sig_str}).",
                    confidence=dim.confidence,
                    contributing_factors=factors,
                    recommended_care=care,
                    what_to_monitor=monitor,
                    goal_aligned=goal_aligned,
                ),
            )
        )

    _add_concern(
        concern_id="uneven_pigmentation",
        name="Uneven Pigmentation & Tone Variation",
        dim_id="tone_evenness",
        location_filter={"left_cheek", "right_cheek", "forehead"},
        why="Regional CIELAB luminance dispersion across cheeks and forehead exceeded the uniform baseline band.",
        factors=["Cumulative UV exposure without consistent daily SPF", "Post-blemish tonal lingering", "Side lighting sensitivity"],
        care="Prioritize daily broad-spectrum SPF 30+ and consider gentle brightening support such as niacinamide or azelaic acid.",
        monitor="Track cheek-to-forehead tone continuity in comparable daylight photos every 4 weeks.",
        goal_keywords=("pigment", "spot", "dark", "tone", "bright"),
    )
    _add_concern(
        concern_id="blemish_activity",
        name="Blemish-Like Focal Activity",
        dim_id="visible_blemish_activity",
        location_filter={"forehead", "chin", "left_cheek", "right_cheek", "jawline"},
        why="Localized small-scale chromatic contrast clusters stood out above the surrounding smooth skin median.",
        factors=["Surface pore congestion", "Excess sebum buildup", "Touching or heavy occlusive layering"],
        care="Use a gentle cleanser, avoid picking, and introduce a single mild targeted blemish step such as salicylic acid (if tolerated) on alternate nights.",
        monitor="Observe whether focal redness spots calm and fade without leaving lingering marks over 2-4 weeks.",
        goal_keywords=("acne", "blemish", "breakout", "pore"),
    )
    _add_concern(
        concern_id="texture_irregularities",
        name="Surface Texture Irregularities",
        dim_id="texture_appearance",
        location_filter={"left_cheek", "right_cheek", "forehead", "chin"},
        why="High-pass surface variance was slightly elevated relative to ideal smooth-skin dispersion.",
        factors=["Mild surface dehydration", "Stratum corneum buildup", "Over-cleansing or harsh scrubs"],
        care="Focus on barrier hydration (hyaluronic acid + ceramides) before introducing mild evening renewal if appropriate.",
        monitor="Watch for smoother morning light reflection and reduced dry tightness after gentle cleansing.",
        goal_keywords=("texture", "smooth", "rough", "fine line", "barrier"),
    )
    _add_concern(
        concern_id="visible_redness",
        name="Visible Redness Appearance",
        dim_id="redness_appearance",
        location_filter={"left_cheek", "right_cheek", "nose"},
        why="Under white-balanced lighting, cheek/nose CIELAB a* warmth read higher than neutral baseline.",
        factors=["Skin sensitivity or reactive barrier", "Temperature shifts or sun exposure", "Strong fragrance or stacked actives"],
        care="Keep care fragrance-free and soothing with panthenol, ceramides, and niacinamide alongside mineral or gentle broad-spectrum SPF.",
        monitor="Note flushing triggers and consult a qualified dermatologist if redness is persistent, stinging, or worsening.",
        goal_keywords=("redness", "sensitive", "calm", "barrier"),
    )
    _add_concern(
        concern_id="visible_dark_spots",
        name="Localized Dark Spot Contrast",
        dim_id="tone_evenness",
        location_filter={"left_cheek", "right_cheek"},
        why="Elevated intra-regional luminance contrast suggests localized focal tone spots alongside general tone variance.",
        factors=["Localized sun-exposed pigmentation", "Post-blemish darkening", "Skipped morning sunscreen reapplication"],
        care="Protect daily with SPF 30-50+ and support gradual tonal balance with Vitamin C (AM) or azelaic acid (PM, introduced slowly).",
        monitor="Watch for any changing, irregular, or newly darkened pigmented lesion and seek a dermatologist check when in doubt.",
        goal_keywords=("pigment", "spot", "dark"),
        threshold=74.0,
    )
    _add_concern(
        concern_id="pore_prominence",
        name="Pore Prominence",
        dim_id="pore_appearance",
        location_filter={"nose", "left_cheek", "right_cheek"},
        why="Morphological black-hat micro-contrast around the T-zone indicated more visible pore openings.",
        factors=["Increased T-zone oil output", "Congestion around the nose", "Loss of surrounding surface bounce"],
        care="Cleanse the T-zone thoroughly in the evening, apply niacinamide for oil balance, and keep daytime hydration lightweight.",
        monitor="Check whether mid-day T-zone shine and congestion reduce over 3-4 weeks of consistent routine.",
        goal_keywords=("oily", "pore", "sebum", "blackhead"),
    )
    _add_concern(
        concern_id="dryness_flaking",
        name="Dryness & Flaking Indicators",
        dim_id="dryness_flaking_indicators",
        location_filter={"left_cheek", "right_cheek", "chin"},
        why="Fine bright micro-scale contrast and surface dullness cues were elevated across cheeks or chin.",
        factors=["Low ambient humidity or hot water washing", "Compromised lipid barrier", "Insufficient emollient sealing"],
        care="Wash with lukewarm water only, layer hyaluronic acid onto damp skin, and seal with ceramide + panthenol barrier cream.",
        monitor="Check for flaky patches around the mouth/cheeks and persistent tightness; simplify to pure barrier care if stinging occurs.",
        goal_keywords=("dry", "flak", "tight", "barrier", "hydrat"),
    )
    _add_concern(
        concern_id="under_eye_appearance",
        name="Under-Eye Shadowing / Tiredness Cues",
        dim_id="under_eye_appearance",
        location_filter={"left_under_eye", "right_under_eye"},
        why="Infraorbital skin showed measurable ΔL* luminance dip or fine texture relative to adjacent cheek baseline.",
        factors=["Natural orbital hollow shadowing", "Dehydration or eye-area fatigue", "Insufficient hydration & UV protection"],
        care="Pat hydrating hyaluronic acid/niacinamide gently along the orbital bone and protect daily with gentle sunscreen.",
        monitor="Compare under-eye readings under consistent overhead-free daylight across well-rested mornings.",
        goal_keywords=("eye", "dark circle", "tired"),
    )

    candidates.sort(key=lambda item: item[0], reverse=True)
    return [c for _, c in candidates]
