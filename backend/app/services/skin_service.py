from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from app.registry.model_registry import get_model_entry
from app.schemas.api import (
    AnalysisTier,
    ModuleAnalysisOutput,
    SkinProfileContext,
)
from app.services.image_processing import PreprocessedImage
from app.services.inference_service import inference_service
<<<<<<< HEAD
from app.services.postprocessing_service import summarize_module_postprocessing
=======
from app.services.ingredient_service import build_ingredient_intelligence
from app.services.recommendation_service import build_skin_routines_and_30_day_plan
from app.services.skin_scoring_service import compute_skin_index_and_assessment
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8


def _crop_region(bgr: np.ndarray, region: dict[str, int] | None) -> np.ndarray:
    if not region:
        h, w = bgr.shape[:2]
        return bgr[int(h * 0.25) : int(h * 0.75), int(w * 0.25) : int(w * 0.75)]
    x = max(0, int(region.get("x", 0)))
    y = max(0, int(region.get("y", 0)))
    rw = max(16, int(region.get("width", bgr.shape[1] // 3)))
    rh = max(16, int(region.get("height", bgr.shape[0] // 3)))
    return bgr[y : min(bgr.shape[0], y + rh), x : min(bgr.shape[1], x + rw)]


def _prepare_chw(bgr_patch: np.ndarray, size: int = 224) -> np.ndarray:
    rgb = cv2.cvtColor(cv2.resize(bgr_patch, (size, size)), cv2.COLOR_BGR2RGB)
    arr = rgb.astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    arr = (arr - mean) / std
    return np.transpose(arr, (2, 0, 1))[None, ...]


def analyze_face_parsing_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("bisenet_face_parser")
    tensor = _prepare_chw(pre.bgr, 512)
    ready, out, note = inference_service.run_onnx_if_ready("bisenet_face_parser", tensor)
    return ModuleAnalysisOutput(
        module_id="face_parsing",
        task="BiSeNet facial region parsing",
        architecture=entry.architecture if entry else "BiSeNet",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "cv_telemetry_only",
        measurable_signals={
            "face_detected": pre.face_regions.get("detected", False),
            "mapped_anatomical_zones": list((pre.face_regions.get("regions") or {}).keys()),
        },
        prediction={"mask_shape": list(out.shape)} if ready and out is not None else None,
        confidence=1.0 if pre.face_regions.get("detected") else 0.0,
        note=(
            "Trained BiSeNet facial segmentation executed."
            if ready
            else f"Anatomical zones mapped deterministically from detected face box. {note}"
        ),
    )


def analyze_acne_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    yolo_entry = get_model_entry("yolo26_seg_acne")
    sev_entry = get_model_entry("acne_severity_classifier")
    tensor = _prepare_chw(pre.bgr, 640)
    ready, out, note = inference_service.run_onnx_if_ready("yolo26_seg_acne", tensor)
    return ModuleAnalysisOutput(
        module_id="acne",
        task="YOLO26-seg blemish segmentation + separate severity classifier",
        architecture=f"{yolo_entry.architecture if yolo_entry else 'YOLO26-seg'} + {sev_entry.architecture if sev_entry else 'Severity Classifier'}",
        model_status=yolo_entry.training_status if yolo_entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals={},
        prediction={"raw_detections": int(out.shape[0])} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained YOLO26-seg acne segmentation executed."
            if ready
            else f"Blemish detection & severity classification not executed: {note}"
        ),
    )


def analyze_pigmentation_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    unet_entry = get_model_entry("unetpp_pigmentation")
    dl_entry = get_model_entry("deeplabv3p_pigmentation")
    tensor = _prepare_chw(pre.bgr, 512)
    ready, out, note = inference_service.run_onnx_if_ready("unetpp_pigmentation", tensor)

    regions = pre.face_regions.get("regions") or {}
    cheek_patch = _crop_region(pre.bgr, regions.get("left_cheek"))
    lab_patch = cv2.cvtColor(cheek_patch, cv2.COLOR_BGR2LAB)
    l_std = float(np.std(lab_patch[:, :, 0] * (100.0 / 255.0)))

    return ModuleAnalysisOutput(
        module_id="pigmentation",
        task="U-Net++ / DeepLabV3+ visible dark spot & uneven tone segmentation",
        architecture=f"{unet_entry.architecture if unet_entry else 'U-Net++'} / {dl_entry.architecture if dl_entry else 'DeepLabV3+'}",
        model_status=unet_entry.training_status if unet_entry else "training_required",
        executed_mode="trained_model" if ready else "cv_telemetry_only",
        measurable_signals={"cheek_luminance_std": round(l_std, 2)},
        prediction={"mask_shape": list(out.shape)} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained U-Net++ pigmentation segmentation executed."
            if ready
            else f"Measured cheek luminance dispersion only (not spot classification). {note}"
        ),
    )


def analyze_skin_texture_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("convnext_tiny_texture")
    regions = pre.face_regions.get("regions") or {}
    cheek_patch = _crop_region(pre.bgr, regions.get("left_cheek"))
    gray = cv2.cvtColor(cheek_patch, cv2.COLOR_BGR2GRAY)
    high_freq_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    local_std = float(np.std(gray))

    tensor = _prepare_chw(cheek_patch, 224)
    ready, out, note = inference_service.run_onnx_if_ready("convnext_tiny_texture", tensor)

    return ModuleAnalysisOutput(
        module_id="skin_texture",
        task="ConvNeXt-Tiny + OpenCV texture variance measurements",
        architecture=entry.architecture if entry else "ConvNeXt-Tiny + OpenCV",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "cv_telemetry_only",
        measurable_signals={
            "cheek_high_freq_laplacian_var": round(high_freq_var, 2),
            "cheek_intensity_std": round(local_std, 2),
        },
        prediction={"logits": out.tolist()} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained ConvNeXt-Tiny skin texture model executed."
            if ready
            else f"OpenCV surface variance measured deterministically; neural grade withheld. {note}"
        ),
    )


def analyze_redness_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("convnext_tiny_redness")
    regions = pre.face_regions.get("regions") or {}
    cheek_patch = _crop_region(pre.bgr, regions.get("left_cheek"))
    lab_patch = cv2.cvtColor(cheek_patch, cv2.COLOR_BGR2LAB)
    mean_a_star = float(np.mean(lab_patch[:, :, 1]) - 128.0)

    tensor = _prepare_chw(cheek_patch, 224)
    ready, out, note = inference_service.run_onnx_if_ready("convnext_tiny_redness", tensor)

    return ModuleAnalysisOutput(
        module_id="redness",
        task="ConvNeXt-Tiny + OpenCV CIELAB a* erythema index",
        architecture=entry.architecture if entry else "ConvNeXt-Tiny + OpenCV",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "cv_telemetry_only",
        measurable_signals={
            "cheek_cielab_a_star": round(mean_a_star, 2),
            "white_balance_status": pre.quality.white_balance_status,
        },
        prediction={"logits": out.tolist()} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained redness classifier executed."
            if ready
            else f"OpenCV CIELAB a* measured (subject to camera white balance); neural severity withheld. {note}"
        ),
    )


def analyze_pores_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("opencv_cnn_pores")
    regions = pre.face_regions.get("regions") or {}
    nose_patch = _crop_region(pre.bgr, regions.get("nose") or regions.get("nose_t_zone"))
    tensor = _prepare_chw(nose_patch, 224)
    ready, out, note = inference_service.run_onnx_if_ready("opencv_cnn_pores", tensor)

    return ModuleAnalysisOutput(
        module_id="pores",
        task="OpenCV + CNN pore estimation",
        architecture=entry.architecture if entry else "OpenCV + Pore CNN",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals={"t_zone_resolution": f"{nose_patch.shape[1]}x{nose_patch.shape[0]}"},
        prediction={"score": float(out.ravel()[0])} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained pore CNN executed."
            if ready
            else f"Standardized high-res pore CNN requires trained weights. {note}"
        ),
    )


def analyze_fine_lines_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("yolo26_seg_fine_lines")
    tensor = _prepare_chw(pre.bgr, 640)
    ready, out, note = inference_service.run_onnx_if_ready("yolo26_seg_fine_lines", tensor)
    return ModuleAnalysisOutput(
        module_id="fine_lines",
        task="YOLO26-seg fine lines segmentation",
        architecture=entry.architecture if entry else "YOLO26-seg",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals={},
        prediction={"mask_shape": list(out.shape)} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained fine-lines segmentation executed."
            if ready
            else f"Fine-lines segmentation requires trained domain weights. {note}"
        ),
    )


def analyze_skin_type_module(
    pre: PreprocessedImage, user_skin_type: str | None
) -> ModuleAnalysisOutput:
    entry = get_model_entry("efficientnet_b0_skin_type")
    tensor = _prepare_chw(pre.bgr, 224)
    ready, out, note = inference_service.run_onnx_if_ready("efficientnet_b0_skin_type", tensor)

    return ModuleAnalysisOutput(
        module_id="skin_type",
        task="EfficientNet-B0 + user questionnaire skin type integration",
        architecture=entry.architecture if entry else "EfficientNet-B0",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "cv_telemetry_only",
        measurable_signals={"questionnaire_skin_type": user_skin_type or "not_provided"},
        prediction=(
            {"logits": out.tolist()}
            if ready and out is not None
            else ({"reported_skin_type": user_skin_type} if user_skin_type else None)
        ),
        confidence=None,
        note=(
            "Trained EfficientNet-B0 skin type model executed."
            if ready
            else f"Using user-reported questionnaire skin type only (never guessing from untrained weights). {note}"
        ),
    )


def analyze_skin_tone_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("cielab_skin_tone_analyzer")
    return ModuleAnalysisOutput(
        module_id="skin_tone",
        task="CIELAB colorimetry + lighting normalization + white balance validation",
        architecture=entry.architecture if entry else "CIELAB Colorimetry",
        model_status="production_ready",
        executed_mode="trained_model",
        measurable_signals=pre.cielab_metrics,
        prediction={
            "ita_tone_band": pre.cielab_metrics["ita_tone_band"],
            "ita_angle_deg": pre.cielab_metrics["ita_angle_deg"],
            "white_balance_status": pre.quality.white_balance_status,
        },
        confidence=0.85 if pre.quality.white_balance_status == "balanced" else 0.55,
        note="Deterministic CIELAB colorimetry executed on validated face region.",
    )


def analyze_skin_appearance_b2_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("efficientnet_b2_skin_appearance")
    tensor = _prepare_chw(pre.bgr, 260)
    ready, out, note = inference_service.run_onnx_if_ready(
        "efficientnet_b2_skin_appearance", tensor
    )
    return ModuleAnalysisOutput(
        module_id="skin_appearance_b2",
        task="EfficientNet-B2 visible skin appearance classification",
        architecture=entry.architecture if entry else "EfficientNet-B2",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals={},
        prediction={"logits": out.tolist()} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained EfficientNet-B2 skin appearance model executed."
            if ready
            else f"Skin appearance classification withheld until EfficientNet-B2 domain weights are trained. {note}"
        ),
    )


def analyze_unet_resnet34_skin_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("unet_resnet34_skin_concerns")
    tensor = _prepare_chw(pre.bgr, 512)
    ready, out, note = inference_service.run_onnx_if_ready(
        "unet_resnet34_skin_concerns", tensor
    )
    return ModuleAnalysisOutput(
        module_id="unet_resnet34_skin",
        task="U-Net (ResNet34 encoder) pigmentation, redness & texture segmentation",
        architecture=entry.architecture if entry else "U-Net (ResNet34 Encoder)",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals={
            "mean_inter_zone_delta_e_00": pre.cielab_metrics.get("mean_inter_zone_delta_e_00", 0.0),
        },
        prediction={"mask_shape": list(out.shape)} if ready and out is not None else None,
        confidence=None,
        note=(
            "Trained U-Net (ResNet34 encoder) segmentation executed."
            if ready
            else f"Multi-channel lesion/pigmentation/redness mask awaits custom training. {note}"
        ),
    )


def analyze_overall_skin_module(pre: PreprocessedImage) -> ModuleAnalysisOutput:
    entry = get_model_entry("efficientnetv2_s_skin_overall")
    tensor = _prepare_chw(pre.bgr, 300)
    ready, out, note = inference_service.run_onnx_if_ready(
        "efficientnetv2_s_skin_overall", tensor
    )
    return ModuleAnalysisOutput(
        module_id="overall_skin_assessment",
        task="EfficientNetV2-S validated multi-head skin assessment",
        architecture=entry.architecture if entry else "EfficientNetV2-S",
        model_status=entry.training_status if entry else "training_required",
        executed_mode="trained_model" if ready else "awaiting_trained_weights",
        measurable_signals={},
        prediction={"heads": out.tolist()} if ready and out is not None else None,
        confidence=None,
        note=(
            "Validated EfficientNetV2-S assessment executed."
            if ready
            else f"Multi-head assessment requires independent multi-skin-tone validation. {note}"
        ),
    )


def run_skin_analysis_pipeline(
    pre: PreprocessedImage,
    *,
    user_skin_type: str | None = None,
    tier: AnalysisTier = "basic",
    profile: SkinProfileContext | None = None,
) -> dict[str, Any]:
    raw_modules = [
        analyze_face_parsing_module(pre),
        analyze_skin_tone_module(pre),
        analyze_skin_appearance_b2_module(pre),
        analyze_unet_resnet34_skin_module(pre),
        analyze_skin_texture_module(pre),
        analyze_redness_module(pre),
        analyze_skin_type_module(pre, user_skin_type),
        analyze_acne_module(pre),
        analyze_pigmentation_module(pre),
        analyze_pores_module(pre),
        analyze_fine_lines_module(pre),
        analyze_overall_skin_module(pre),
    ]
    post = summarize_module_postprocessing(raw_modules)
    modules = post["modules"]

    # Phase 1 Deterministic Skin Index + 8-Region Facial Analysis + Structured Concerns
    phase1 = compute_skin_index_and_assessment(pre, profile=profile)
    skin_index = phase1["skin_index"]
    all_dimensions = phase1["dimension_scores"]
    all_regions = phase1["region_assessments"]
    all_concerns = phase1["structured_concerns"]

    # Tier shaping (Objective 8): Basic = top 3 concerns, basic routine & ingredient guidance;
    # Advanced / Premium / Founder = complete 8-region map, all detailed concerns, AM/PM steps, full ingredients, 30-day plan & PDF
    is_advanced = tier == "advanced"
    visible_concerns = all_concerns if is_advanced else all_concerns[:3]

<<<<<<< HEAD
    mean_de00 = float(pre.cielab_metrics.get("mean_inter_zone_delta_e_00", 0.0))
    if mean_de00 >= 6.5 and pre.quality.lighting_status == "even":
        detected_concerns.append("Visible inter-zone tone variation (CIELAB Delta-E telemetry)")

    if pre.quality.lighting_status == "uneven":
=======
    routine, plan_30 = build_skin_routines_and_30_day_plan(
        skin_type=user_skin_type or (profile.skin_type if profile else None),
        concerns=visible_concerns,
        profile=profile,
    )
    all_ingredients = build_ingredient_intelligence(
        concerns=visible_concerns,
        profile=profile,
    )

    if is_advanced:
        shaped_ingredients = all_ingredients
        shaped_plan_30 = plan_30
        shaped_regions = all_regions
        available_features = [
            "Complete Skin Index & Weighting",
            "8 Detailed Dimension Scores",
            "8-Region Interactive Facial Mapping",
            "All Detailed Concerns (9-Field Insights)",
            "Structured AM & PM Skincare Routine",
            "Complete Ingredient Intelligence (8 Actives)",
            "30-Day Progressive Skincare Plan",
            "Historical Scan Progress Comparison",
            "Downloadable PDF Report",
        ]
    else:
        # Basic exposes core ingredient highlights, concise AM/PM steps, top 3 concerns, basic regional overview
        shaped_ingredients = all_ingredients[:4]
        shaped_plan_30 = []
        shaped_regions = [
            r.model_copy(
                update={
                    "evidence": "Detailed telemetry and localized clinical metrics unlock in Advanced Analysis."
                }
            )
            for r in all_regions
        ]
        available_features = [
            "Overall Skin Index",
            "8 Basic Skin Dimensions",
            "Top 3 Visible Concerns",
            "Basic Facial Observations",
            "Basic AM & PM Routine",
            "Basic Ingredient Guidance",
        ]

    detected_concerns: list[str] = [c.concern_name for c in visible_concerns]
    if not detected_concerns and pre.quality.lighting_status == "uneven":
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
        detected_concerns.append("Uneven capture lighting noted (affects tone consistency)")

    ready_count = post["trained_neural_modules_executed"]
    cv_count = post["cv_telemetry_modules_executed"]

<<<<<<< HEAD
    summary = (
        f"Image quality passed ({pre.width}x{pre.height}, blur {pre.quality.blur_score:.1f}, "
        f"BRISQUE {pre.quality.brisque_score}, lighting {pre.quality.lighting_status}). "
        f"CIELAB telemetry measured ITA {pre.cielab_metrics['ita_angle_deg']}° "
        f"({pre.cielab_metrics['ita_tone_band']}) and inter-zone Delta-E00 {mean_de00:.2f}. "
        f"{ready_count} trained neural module(s) executed; {cv_count} deterministic CV telemetry module(s) active; "
        f"untrained clinical modules await domain dataset training."
=======
    skin_idx_text = (
        f"Skin Index {skin_index.score}/100 ({skin_index.available_dimensions}/{skin_index.total_dimensions} dimensions verified, confidence {int(skin_index.confidence * 100)}%)."
        if skin_index.available and skin_index.score is not None
        else f"Skin Index withheld ({skin_index.available_dimensions}/{skin_index.total_dimensions} reliable dimensions measured)."
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
    )

    summary = (
        f"Quality validation passed ({pre.width}x{pre.height}, blur {pre.quality.blur_score:.1f}, "
        f"lighting {pre.quality.lighting_status}, shadow {pre.quality.shadow_status}). "
        f"{skin_idx_text} CIELAB tone measured ITA {pre.cielab_metrics['ita_angle_deg']}° ({pre.cielab_metrics['ita_tone_band']})."
    )

    profile_vs_observed = {
        "user_reported": {
            "skin_type": (user_skin_type or (profile.skin_type if profile else None) or "Not provided"),
            "sensitivity": (profile.sensitivity if profile else None) or "Not provided",
            "primary_goal": (profile.primary_goal if profile else None) or "Not provided",
            "current_routine": (profile.current_routine if profile else None) or "Not provided",
            "current_products": (profile.current_products if profile else None) or "None listed",
            "ingredient_sensitivities": (profile.ingredient_sensitivities if profile else []),
            "product_reactions": (profile.product_reactions if profile else None) or "None reported",
        },
        "ai_observed": {
            "scoring_version": phase1["scoring_version"],
            "ita_tone_band": pre.cielab_metrics.get("ita_tone_band"),
            "ita_angle_deg": pre.cielab_metrics.get("ita_angle_deg"),
            "skin_index": skin_index.score,
            "top_concerns": [c.concern_name for c in visible_concerns[:3]],
            "visible_region_count": sum(1 for r in all_regions if r.visible),
            "total_regions": len(all_regions),
        },
    }

    return {
        "module_outputs": modules,
        "detected_concerns": detected_concerns,
        "confidence_summary": {
            "quality_gate_passed": pre.quality.passed,
            "face_detected": pre.face_regions.get("detected", False),
            "landmark_method": pre.quality.landmark_method,
            "white_balance_status": pre.quality.white_balance_status,
<<<<<<< HEAD
            "mean_inter_zone_delta_e_00": mean_de00,
=======
            "shadow_status": pre.quality.shadow_status,
            "beauty_filter_detected": pre.quality.beauty_filter_detected,
            "scoring_version": phase1["scoring_version"],
            "overall_confidence": skin_index.confidence,
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
            "trained_neural_modules_executed": ready_count,
            "cv_telemetry_modules_executed": cv_count,
            "total_modules": len(modules),
        },
        "summary": summary,
        "skin_index": skin_index,
        "dimension_scores": all_dimensions,
        "region_assessments": shaped_regions,
        "structured_concerns": visible_concerns,
        "ingredient_guidance": shaped_ingredients,
        "plan_30_days": shaped_plan_30,
        "recommendations": routine,
        "profile_vs_observed": profile_vs_observed,
        "available_features": available_features,
    }
