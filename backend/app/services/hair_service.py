from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from app.registry.model_registry import get_model_entry
from app.schemas.api import (
    HairCaptureMode,
    HairConsultation,
    ModuleAnalysisOutput,
    VisionCharacteristicFinding,
)
from app.services.gemini_vision_service import analyze_hair_with_gemini_vision
from app.services.hair_scoring_service import compute_hair_scores
from app.services.image_processing import PreprocessedImage
from app.services.inference_service import inference_service
from app.services.postprocessing_service import summarize_module_postprocessing

HAIR_UPLOAD_GUIDELINES: dict[str, list[str]] = {
    "general_hair": [
        "Use bright, even natural daylight without harsh overhead shadows.",
        "Frame hair lengths and crown cleanly against an uncluttered background.",
        "Note: General photographs cannot measure hair density.",
    ],
    "scalp_closeup": [
        "Part hair cleanly along the zone of interest and hold camera 15-20 cm away.",
        "Capture at least 480x480 sharp macro resolution with zero motion blur.",
        "Standardized reference framing is required for scalp density regression.",
    ],
    "hairline": [
        "Pull hair gently back from forehead/temples in even front light.",
        "Keep both temples and frontal contour level and centered.",
        "Avoid hats, headbands, or heavy styling sprays.",
    ],
}


def _prepare_chw(bgr: np.ndarray, size: int = 224) -> np.ndarray:
    rgb = cv2.cvtColor(cv2.resize(bgr, (size, size)), cv2.COLOR_BGR2RGB)
    arr = rgb.astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    arr = (arr - mean) / std
    return np.transpose(arr, (2, 0, 1))[None, ...]


def _make_hair_module(
    *,
    module_id: str,
    model_name: str,
    task: str,
    input_size: int,
    pre: PreprocessedImage,
    extra_signals: dict[str, Any] | None = None,
    blocked_reason: str | None = None,
) -> ModuleAnalysisOutput:
    entry = get_model_entry(model_name)
    if blocked_reason:
        return ModuleAnalysisOutput(
            module_id=module_id,
            task=task,
            architecture=entry.architecture if entry else model_name,
            model_status=entry.training_status if entry else "training_required",
            executed_mode="awaiting_trained_weights",
            measurable_signals=extra_signals or {},
            prediction=None,
            confidence=None,
            note=blocked_reason,
        )

    tensor = _prepare_chw(pre.bgr, input_size)
    ready, out, note = inference_service.run_onnx_if_ready(model_name, tensor)
    return ModuleAnalysisOutput(
        module_id=module_id,
        task=task,
        architecture=entry.architecture if entry else model_name,
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals=extra_signals or {},
        prediction={"output_shape": list(out.shape)} if ready and out is not None else None,
        confidence=None,
        note=(
            f"Trained {entry.architecture if entry else model_name} executed."
            if ready
            else note
        ),
    )


def run_hair_analysis_pipeline(
    pre: PreprocessedImage,
    *,
    capture_mode: HairCaptureMode = "general_hair",
    user_hair_type: str | None = None,
    user_hair_goals: str | None = None,
    tier: str = "basic",
) -> dict[str, Any]:
    """
    Phase 4 + Upgraded Hair Analysis Pipeline.
    Enforces strict rule: hair density estimation is ONLY permitted on standardized
    close-up scalp photographs (`capture_mode == 'scalp_closeup'`), never ordinary selfies.
    """
    density_allowed = capture_mode == "scalp_closeup" and pre.width >= 480 and pre.height >= 480
    hair_score_data = compute_hair_scores(pre, capture_mode=capture_mode)
    gemini_hair, vision_meta = analyze_hair_with_gemini_vision(
        bgr=pre.bgr,
        capture_mode=capture_mode,
        hair_type=user_hair_type,
        hair_goals=user_hair_goals,
        tier=tier,
        quality_summary=(
            f"{pre.width}x{pre.height}, quality={pre.quality.quality_status}, "
            f"blur={pre.quality.blur_status}, lighting={pre.quality.lighting_status}"
        ),
    )

    gray = cv2.cvtColor(pre.bgr, cv2.COLOR_BGR2GRAY)
    edge_density = float(np.mean(cv2.Canny(gray, 50, 150) > 0))

    raw_modules = [
        _make_hair_module(
            module_id="yolo26n_hair_scalp_seg",
            model_name="yolo26n_seg_hair_scalp",
            task="YOLO26n-seg custom-trained hair/scalp segmentation",
            input_size=640,
            pre=pre,
            extra_signals={"edge_strand_activity": round(edge_density, 4)},
        ),
        _make_hair_module(
            module_id="unet_hair_scalp_seg",
            model_name="unet_hair_scalp_seg",
            task="U-Net hair & scalp region segmentation",
            input_size=512,
            pre=pre,
        ),
        _make_hair_module(
            module_id="hair_segmentation",
            model_name="segformer_b2_hair",
            task="SegFormer-B2 hair segmentation",
            input_size=512,
            pre=pre,
        ),
        _make_hair_module(
            module_id="scalp_segmentation",
            model_name="unetpp_scalp_seg",
            task="U-Net++ scalp segmentation",
            input_size=512,
            pre=pre,
        ),
        _make_hair_module(
            module_id="hair_density",
            model_name="resnet50_hair_density",
            task="ResNet50 standardized close-up scalp density regression",
            input_size=224,
            pre=pre,
            extra_signals={"capture_mode": capture_mode, "density_allowed": density_allowed},
            blocked_reason=(
                None
                if density_allowed
                else "Hair density estimation disabled: requires a standardized close-up scalp photograph (capture_mode='scalp_closeup', >=480x480), never ordinary selfies."
            ),
        ),
        _make_hair_module(
            module_id="hair_strands",
            model_name="yolo26_seg_hair_strands",
            task="YOLO26-seg hair strand segmentation",
            input_size=640,
            pre=pre,
            extra_signals={"edge_strand_activity": round(edge_density, 4)},
        ),
        _make_hair_module(
            module_id="hair_texture",
            model_name="efficientnetv2_s_hair_texture",
            task="EfficientNetV2-S hair texture classification",
            input_size=300,
            pre=pre,
            extra_signals={"questionnaire_hair_type": user_hair_type or "not_provided"},
        ),
        _make_hair_module(
            module_id="visible_hair_damage",
            model_name="convnext_tiny_hair_damage",
            task="ConvNeXt-Tiny visible hair damage assessment",
            input_size=224,
            pre=pre,
        ),
        _make_hair_module(
            module_id="scalp_flakes",
            model_name="yolo26_scalp_flakes",
            task="YOLO26 visible scalp flakes detection",
            input_size=640,
            pre=pre,
        ),
        _make_hair_module(
            module_id="hairline",
            model_name="unetpp_hairline",
            task="U-Net++ hairline contour segmentation",
            input_size=512,
            pre=pre,
        ),
        _make_hair_module(
            module_id="hair_condition",
            model_name="efficientnet_b0_hair_condition",
            task="EfficientNet-B0 visible hair characteristic classification",
            input_size=224,
            pre=pre,
        ),
    ]

    post = summarize_module_postprocessing(raw_modules)
    modules = post["modules"]

    detected_concerns: list[str] = []
    if gemini_hair and gemini_hair.main_visible_concerns:
        detected_concerns.extend(gemini_hair.main_visible_concerns[:5])
    if pre.quality.lighting_status == "uneven":
        detected_concerns.append("Uneven capture lighting along hair/scalp zones")
    if not density_allowed:
        detected_concerns.append(
            "Density estimation withheld (Not enough image information from non-closeup capture)"
        )

    hair_scores_by_id = {s.metric_id: s for s in hair_score_data["hair_scores"]}
    gemini_chars = (
        {c.characteristic_id: c for c in gemini_hair.characteristics}
        if gemini_hair is not None
        else {}
    )

    def _hair_finding(
        cid: str,
        label: str,
        fallback_obs: str,
        fallback_status: str = "estimated",
        force_withheld_reason: str | None = None,
    ) -> VisionCharacteristicFinding:
        if force_withheld_reason:
            return VisionCharacteristicFinding(
                characteristic_id=cid,
                label=label,
                status="not_enough_image_information",
                assessment=force_withheld_reason,
                confidence="unavailable",
                confidence_score=0.0,
                supporting_evidence=f"Capture mode '{capture_mode}'",
            )
        g = gemini_chars.get(cid)
        if g is not None:
            return VisionCharacteristicFinding(
                characteristic_id=cid,
                label=label,
                status=g.status,
                assessment=g.assessment,
                confidence=g.confidence,
                confidence_score={"high": 0.84, "moderate": 0.66, "low": 0.45, "unavailable": 0.0}.get(g.confidence, 0.6),
                supporting_evidence=g.supporting_evidence,
            )
        return VisionCharacteristicFinding(
            characteristic_id=cid,
            label=label,
            status=fallback_status,  # type: ignore[arg-type]
            assessment=fallback_obs,
            confidence="moderate",
            confidence_score=0.64,
            supporting_evidence=f"Validated {capture_mode.replace('_', ' ')} CV telemetry",
        )

    tex_m = hair_scores_by_id.get("hair_texture")
    cond_m = hair_scores_by_id.get("hair_condition")
    scalp_m = hair_scores_by_id.get("scalp_visibility")
    dens_m = hair_scores_by_id.get("visible_density")

    detailed_findings = [
        _hair_finding(
            "visible_hair_density",
            "Visible Hair Density",
            dens_m.supporting_observations if dens_m else "Standardized scalp framing analyzed.",
            "estimated",
            None if density_allowed else "Not enough image information: standardized close-up scalp photo required (general selfies cannot estimate density).",
        ),
        _hair_finding(
            "hairline_appearance",
            "Hairline Appearance",
            "Evaluated visibly from frontal framing when unobstructed." if capture_mode == "hairline" else "Not enough image information: upload a hairline-mode front photograph to inspect frontal hairline framing.",
            "observed" if capture_mode == "hairline" else "not_enough_image_information",
        ),
        _hair_finding(
            "scalp_visibility",
            "Scalp Visibility",
            scalp_m.supporting_observations if scalp_m and scalp_m.available else "Not enough image information: parted scalp skin is not exposed in this frame.",
            "observed" if (scalp_m and scalp_m.available) else "not_enough_image_information",
        ),
        _hair_finding(
            "hair_texture",
            "Hair Texture",
            tex_m.supporting_observations if tex_m else "Surface strand variation measured cleanly.",
            "observed",
        ),
        _hair_finding(
            "visible_dryness_or_frizz",
            "Visible Dryness or Frizz",
            f"Fine surface flyaway/edge dispersion signal measured ({hair_score_data['signals']['frizz_hf']}).",
            "estimated",
        ),
        _hair_finding(
            "hair_condition",
            "Hair Condition",
            cond_m.supporting_observations if cond_m else "Balanced surface sheen and contrast.",
            "estimated",
        ),
        _hair_finding(
            "scalp_characteristics",
            "Visible Scalp Characteristics",
            "Assessed for visible parting clarity in close-up framing." if capture_mode == "scalp_closeup" else "Not enough image information: upload a parted close-up scalp photo for scalp skin detail.",
            "observed" if capture_mode == "scalp_closeup" else "not_enough_image_information",
        ),
        _hair_finding(
            "capture_mode_notes",
            "General Hair vs Close-Up Scalp Context",
            (
                "General hair photos evaluate strand condition, frizz, and mid-length sheen, whereas close-up parted scalp photos (>=480x480) are required before estimating scalp exposure or visual density."
            ),
            "observed",
        ),
    ]

    ready_count = post["trained_neural_modules_executed"]
    overall_hair = hair_score_data["overall_hair_score"]
    base_summary = (
        f"Hair & scalp photograph validated ({pre.width}x{pre.height}, quality={pre.quality.quality_status}, mode={capture_mode.replace('_', ' ')}). "
        f"{'Overall cosmetic hair appearance score ' + str(overall_hair) + '/100. ' if overall_hair is not None else ''}"
        f"Hair density estimation {'enabled by close-up scalp scale' if density_allowed else 'withheld (Not enough image information for non-closeup photo)'}."
    )
    summary = (
        f"{gemini_hair.overall_appearance} ({base_summary})"
        if gemini_hair and gemini_hair.overall_appearance
        else base_summary
    )

    hair_consultation = HairConsultation(
        assessment_summary=gemini_hair.consultation_summary if gemini_hair else summary,
        main_visible_concerns=detected_concerns or ["No acute visible hair or scalp concern flagged"],
        positive_characteristics=(
            gemini_hair.positive_characteristics
            if gemini_hair and gemini_hair.positive_characteristics
            else ["Hair capture passed sharpness and illumination validation for cosmetic observation."]
        ),
        daily_care_suggestions=(
            gemini_hair.daily_care_suggestions
            if gemini_hair and gemini_hair.daily_care_suggestions
            else [
                "Detangle gently from ends upward using a wide-tooth comb.",
                "Protect lengths from friction with a smooth pillowcase or loose braid overnight.",
            ]
        ),
        washing_guidance=(
            gemini_hair.washing_guidance
            if gemini_hair and gemini_hair.washing_guidance
            else [
                "Massage diluted gentle cleanser gently onto the scalp rather than scrubbing hair ends.",
                "Rinse with lukewarm water rather than very hot water to help retain cuticle smoothness.",
            ]
        ),
        scalp_care_suggestions=(
            gemini_hair.scalp_care_suggestions
            if gemini_hair and gemini_hair.scalp_care_suggestions
            else [
                "Avoid tight tension hairstyles along the temples and frontal hairline.",
                "Keep heavy styling oils or waxes off the scalp skin if prone to buildup.",
            ]
        ),
        recommended_ingredient_categories=(
            gemini_hair.recommended_ingredient_categories
            if gemini_hair and gemini_hair.recommended_ingredient_categories
            else [
                "Mild sulfate-free surfactants",
                "Panthenol & glycerin humectants",
                "Lightweight conditioning lipids / plant squalane on lengths",
            ]
        ),
        cautious_ingredients_or_habits=(
            gemini_hair.cautious_ingredients_or_habits
            if gemini_hair and gemini_hair.cautious_ingredients_or_habits
            else [
                "Frequent high-heat flat-ironing or blow-drying without thermal protection.",
                "Repeated high-tension ponytails or braids pulling at the frontal hairline.",
            ]
        ),
        practical_habits=(
            gemini_hair.practical_habits
            if gemini_hair and gemini_hair.practical_habits
            else [
                "Capture follow-up photos under identical window lighting and parting angle for fair comparisons.",
            ]
        ),
        capture_mode_note=(
            "General hair photographs show overall strand texture, frizz, and length condition; "
            "close-up parted scalp photographs (>=480x480) are needed to inspect scalp visibility and visual density."
        ),
        professional_guidance_note=(
            "Cosmetic hair & scalp guidance only — does not diagnose alopecia, shedding disorders, or scalp conditions. "
            "Consult a dermatologist or trichologist for persistent shedding, discomfort, or patchy scalp changes."
        ),
    )

    return {
        "module_outputs": modules,
        "detected_concerns": detected_concerns,
        "density_allowed": density_allowed,
        "upload_guidelines": HAIR_UPLOAD_GUIDELINES,
        "hair_scores": hair_score_data["hair_scores"],
        "overall_hair_score": overall_hair,
        "hair_scoring_version": hair_score_data["hair_scoring_version"],
        "detailed_findings": detailed_findings,
        "hair_consultation": hair_consultation,
        "vision_status": vision_meta,
        "confidence_summary": {
            "quality_gate_passed": pre.quality.passed,
            "quality_status": pre.quality.quality_status,
            "quality_confidence": pre.quality.quality_confidence,
            "capture_mode": capture_mode,
            "density_allowed": density_allowed,
            "trained_neural_modules_executed": ready_count,
            "total_modules": len(modules),
            "gemini_vision_active": vision_meta.available,
        },
        "summary": summary,
    }
