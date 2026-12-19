from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from app.schemas.api import HairAssessmentScore, HairCaptureMode
from app.services.image_processing import PreprocessedImage

HAIR_SCORING_VERSION = "hair-index-v1.0.0"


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


def compute_hair_scores(
    pre: PreprocessedImage,
    *,
    capture_mode: HairCaptureMode,
) -> dict[str, Any]:
    """
    Transparent, explainable cosmetic Hair Assessment Scoring Engine (`hair-index-v1.0.0`).
    Computes scores strictly from deterministic visual signals and explicitly withholds
    metrics (`Not enough image information`) when the photograph framing does not support them.
    """
    bgr = pre.bgr
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    center_bgr = bgr[h // 6 : (5 * h) // 6, w // 6 : (5 * w) // 6]
    center_gray = gray[h // 6 : (5 * h) // 6, w // 6 : (5 * w) // 6]
    if center_gray.size == 0:
        center_gray = gray
        center_bgr = bgr

    # Deterministic visual signals
    lap_var = float(cv2.Laplacian(center_gray, cv2.CV_64F).var())
    edges = cv2.Canny(center_gray, 45, 140)
    strand_edge_density = float(np.mean(edges > 0))
    intensity_std = float(np.std(center_gray))
    glare_ratio = float(np.mean(center_gray > 238))
    blur_soft = cv2.GaussianBlur(center_gray.astype(np.float32), (5, 5), 0)
    frizz_hf = float(np.std(center_gray.astype(np.float32) - blur_soft))

    # Colorimetric scalp exposure ratio (higher warm skin-like L*/a* ratio in closeup parted scalp zones)
    lab = cv2.cvtColor(center_bgr, cv2.COLOR_BGR2LAB)
    l_star = lab[:, :, 0].astype(np.float32) * (100.0 / 255.0)
    a_star = lab[:, :, 1].astype(np.float32) - 128.0
    scalp_expose_ratio = float(np.mean((l_star > 50.0) & (a_star > 3.5)))

    quality_conf = float(pre.quality.quality_confidence or 0.72)
    even_light = pre.quality.lighting_status == "even"

    scores: list[HairAssessmentScore] = []

    # 1. Hair Texture Assessment (observable across sharp hair photos)
    if pre.quality.blur_status == "blurry" or lap_var < 20.0:
        scores.append(
            HairAssessmentScore(
                metric_id="hair_texture",
                label="Hair Texture Assessment",
                score=None,
                available=False,
                confidence=0.0,
                status_label="Not enough image information",
                explanation="Measures visible strand alignment vs micro-frizz dispersion along lit hair sections.",
                supporting_observations="Strand edges were too soft to evaluate texture reliably.",
                unavailable_reason="Not enough image information (sharpness too low for strand texture reading).",
            )
        )
    else:
        tex_score = round(_clamp(90.0 - max(0.0, frizz_hf - 9.5) * 2.1), 1)
        scores.append(
            HairAssessmentScore(
                metric_id="hair_texture",
                label="Hair Texture Assessment",
                score=tex_score,
                available=True,
                confidence=round(min(0.84, quality_conf * (0.95 if even_light else 0.80)), 2),
                status_label=_status_from_score(tex_score),
                explanation="Reflects visible surface smoothness versus fine flyaway / edge dispersion.",
                supporting_observations=(
                    f"Measured high-frequency strand variation ({frizz_hf:.1f}) and edge activity ({strand_edge_density:.3f})."
                ),
            )
        )

    # 2. Hair Condition Assessment (specular dryness/dullness vs even sheen balance)
    if pre.quality.lighting_status in {"too_dark", "too_bright"}:
        scores.append(
            HairAssessmentScore(
                metric_id="hair_condition",
                label="Hair Condition Assessment",
                score=None,
                available=False,
                confidence=0.0,
                status_label="Not enough image information",
                explanation="Evaluates visible shine balance and cuticle surface uniformity without washout glare.",
                supporting_observations="Lighting extremes prevent reliable cuticle sheen reading.",
                unavailable_reason="Not enough image information due to extreme lighting conditions.",
            )
        )
    else:
        cond_score = round(
            _clamp(88.0 - max(0.0, frizz_hf - 10.5) * 1.6 - glare_ratio * 35.0),
            1,
        )
        scores.append(
            HairAssessmentScore(
                metric_id="hair_condition",
                label="Hair Condition Assessment",
                score=cond_score,
                available=True,
                confidence=round(min(0.80, quality_conf * 0.88), 2),
                status_label=_status_from_score(cond_score),
                explanation="Assesses visible surface condition via balanced tonal contrast and specular glare control.",
                supporting_observations=(
                    f"Intensity contrast {intensity_std:.1f}, highlight glare ratio {glare_ratio * 100:.1f}%."
                ),
            )
        )

    # 3. Visible Density Assessment (STRICTLY withheld unless standardized close-up scalp photo >=480x480)
    density_allowed = (
        capture_mode == "scalp_closeup" and pre.width >= 480 and pre.height >= 480
    )
    if not density_allowed:
        scores.append(
            HairAssessmentScore(
                metric_id="visible_density",
                label="Visible Density Assessment",
                score=None,
                available=False,
                confidence=0.0,
                status_label="Not enough image information",
                explanation="Requires a standardized close-up parted scalp photograph (>=480x480).",
                supporting_observations=(
                    f"Withheld because capture mode is '{capture_mode.replace('_', ' ')}'; general or hairline selfies cannot estimate follicle/scalp density."
                ),
                unavailable_reason="Not enough image information — upload a close-up parted scalp photo to estimate visible density.",
            )
        )
    else:
        dens_score = round(_clamp(92.0 - scalp_expose_ratio * 78.0), 1)
        scores.append(
            HairAssessmentScore(
                metric_id="visible_density",
                label="Visible Density Assessment",
                score=dens_score,
                available=True,
                confidence=round(min(0.76, quality_conf * 0.84), 2),
                status_label=_status_from_score(dens_score),
                explanation="Visual scalp coverage ratio inside standardized close-up framing (not clinical follicle count).",
                supporting_observations=(
                    f"Close-up framing ({pre.width}x{pre.height}); observed non-hair parted scalp exposure ~{scalp_expose_ratio * 100:.1f}%."
                ),
            )
        )

    # 4. Scalp Visibility Assessment (observable in scalp_closeup or clearly parted views)
    if capture_mode != "scalp_closeup" and scalp_expose_ratio < 0.04:
        scores.append(
            HairAssessmentScore(
                metric_id="scalp_visibility",
                label="Scalp Visibility Assessment",
                score=None,
                available=False,
                confidence=0.0,
                status_label="Not enough image information",
                explanation="Reflects how visible and evenly exposed the parted scalp surface is.",
                supporting_observations="Scalp skin is covered or outside primary frame in this photograph.",
                unavailable_reason="Not enough image information — scalp surface is not sufficiently visible.",
            )
        )
    else:
        scalp_score = round(_clamp(89.0 - scalp_expose_ratio * 55.0), 1)
        scores.append(
            HairAssessmentScore(
                metric_id="scalp_visibility",
                label="Scalp Visibility Assessment",
                score=scalp_score,
                available=True,
                confidence=round(min(0.78, quality_conf * 0.85), 2),
                status_label=_status_from_score(scalp_score),
                explanation="Reflects visible parting width / scalp skin exposure balanced against hair coverage.",
                supporting_observations=f"Scalp exposure index measured at {scalp_expose_ratio * 100:.1f}%.",
            )
        )

    available_scores = [s for s in scores if s.available and s.score is not None]
    if len(available_scores) >= 2:
        overall = round(
            sum(s.score or 0.0 for s in available_scores) / len(available_scores), 1
        )
        overall_conf = round(
            sum(s.confidence for s in available_scores) / len(available_scores), 2
        )
        overall_item = HairAssessmentScore(
            metric_id="overall_hair_appearance",
            label="Overall Hair Appearance Score",
            score=overall,
            available=True,
            confidence=overall_conf,
            status_label=_status_from_score(overall),
            explanation="Composite cosmetic score averaged strictly from available visible hair metrics (cosmetic estimate only).",
            supporting_observations=f"Aggregated from {len(available_scores)}/{len(scores)} available visual assessments.",
        )
    else:
        overall = None
        overall_item = HairAssessmentScore(
            metric_id="overall_hair_appearance",
            label="Overall Hair Appearance Score",
            score=None,
            available=False,
            confidence=0.0,
            status_label="Not enough image information",
            explanation="Requires at least 2 reliable visual hair metrics.",
            supporting_observations="Too few reliable metrics available in this capture.",
            unavailable_reason="Not enough image information.",
        )

    return {
        "hair_scoring_version": HAIR_SCORING_VERSION,
        "overall_hair_score": overall,
        "hair_scores": [overall_item, *scores],
        "signals": {
            "frizz_hf": round(frizz_hf, 2),
            "strand_edge_density": round(strand_edge_density, 4),
            "scalp_expose_ratio": round(scalp_expose_ratio, 4),
            "glare_ratio": round(glare_ratio, 4),
        },
    }
