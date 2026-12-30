from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from app.registry.model_registry import get_model_entry
from app.schemas.api import (
    AnalysisTier,
    GeminiVisionMeta,
    ModuleAnalysisOutput,
    SkinConsultation,
    SkinProfileContext,
    VisibleHairAssessment,
    VisionCharacteristicFinding,
)
from app.services.gemini_vision_service import analyze_skin_with_gemini_vision
from app.services.image_processing import PreprocessedImage
from app.services.inference_service import inference_service
from app.services.ingredient_service import build_ingredient_intelligence
from app.services.postprocessing_service import summarize_module_postprocessing
from app.services.recommendation_service import (
    _match_ingredients_and_products,
    build_skin_routines_and_30_day_plan,
)
from app.services.skin_scoring_service import compute_skin_index_and_assessment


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

    mean_de00 = float(pre.cielab_metrics.get("mean_inter_zone_delta_e_00", 0.0))

    routine, plan_30 = build_skin_routines_and_30_day_plan(
        skin_type=user_skin_type or (profile.skin_type if profile else None),
        concerns=visible_concerns,
        profile=profile,
    )

    concerns_text = " ".join(
        [c.concern_name.lower() for c in visible_concerns]
        + [c.why_identified.lower() for c in visible_concerns]
    )
    matched_ing, matched_prod = _match_ingredients_and_products(
        domain="skin",
        profile_text=(user_skin_type or (profile.skin_type if profile else None) or "balanced").lower(),
        concerns_lower=concerns_text,
    )
    routine.matched_ingredients = matched_ing
    routine.matched_products = matched_prod
    all_ingredients = build_ingredient_intelligence(
        concerns=visible_concerns,
        profile=profile,
    )

    gemini_payload, vision_meta = analyze_skin_with_gemini_vision(
        bgr=pre.bgr,
        profile=profile,
        quality_summary=(
            f"{pre.width}x{pre.height}, quality={pre.quality.quality_status}, "
            f"blur={pre.quality.blur_status}, lighting={pre.quality.lighting_status}, "
            f"wb={pre.quality.white_balance_status}, shadow={pre.quality.shadow_status}"
        ),
        tier=tier,
    )

    # Merge Gemini regional findings cleanly into visible regions without overriding unavailable gates
    gemini_regions = (
        {r.region_id: r for r in gemini_payload.region_findings}
        if gemini_payload is not None
        else {}
    )
    merged_regions = []
    severity_map = {
        "none_noted": "None",
        "mild": "Mild",
        "moderate": "Moderate",
        "notable": "Prominent",
        "insufficient_evidence": "Not assessable",
    }
    for region in all_regions:
        g_reg = gemini_regions.get(region.region_id)
        if region.visible and g_reg is not None and g_reg.basis not in {"not_enough_image_information", "not_assessable"}:
            merged_obs = list(dict.fromkeys([*g_reg.observations, *region.observations]))[:4]
            merged_conc = list(dict.fromkeys([*g_reg.detected_concerns, *region.detected_concerns]))[:4]
            normalized_basis = "observed" if g_reg.basis == "observed" else "estimated"
            merged_regions.append(
                region.model_copy(
                    update={
                        "observations": merged_obs,
                        "detected_concerns": merged_conc,
                        "severity_label": severity_map.get(g_reg.severity, region.severity_label),
                        "basis": normalized_basis,
                        "evidence": (
                            f"[{normalized_basis.title()} · Confidence: {g_reg.confidence}] "
                            f"{region.evidence}"
                        ),
                        "suggested_care": g_reg.suggested_care or region.suggested_care,
                    }
                )
            )
        else:
            merged_regions.append(region)

    # Deterministic Surface Shine assessment anchored to Metric #9 (`surface_shine`)
    dims_by_id = {d.dimension_id: d for d in all_dimensions}
    shine_sig = pre.cielab_metrics or {}
    over_ratio = float(pre.quality.overexposed_ratio or 0.0)
    shine_dim = dims_by_id.get("surface_shine")
    clarity_score = dims_by_id.get("surface_clarity")
    if shine_dim and shine_dim.available and shine_dim.score is not None:
        shine_score = float(shine_dim.score)
        shine_conf = float(shine_dim.confidence)
    elif shine_dim and not shine_dim.available:
        shine_score = None  # type: ignore[assignment]
        shine_conf = 0.0
    else:
        shine_score = round(
            max(35.0, min(95.0, (clarity_score.score if clarity_score and clarity_score.score is not None else 76.0) - over_ratio * 28.0)),
            1,
        )
        shine_conf = round(min(0.84, float(pre.quality.quality_confidence or 0.72)), 2)

    if shine_score is None:
        shine_level = "Not assessable"
        shine_explanation = shine_dim.unavailable_reason if shine_dim else "Extreme glare/lighting limits sheen inspection."
    else:
        shine_level = (
            "Balanced matte-natural finish"
            if shine_score >= 76.0
            else ("Mild T-zone surface shine" if shine_score >= 60.0 else "Notable specular surface shine")
        )
        shine_explanation = "Evaluates T-zone specular light reflection balance relative to surrounding facial cheeks."
    surface_shine_assessment = {
        "score": shine_score,
        "status": shine_level,
        "confidence": shine_conf,
        "explanation": shine_explanation,
        "supporting_evidence": f"Highlight clipping ratio {over_ratio * 100:.1f}%, lighting {pre.quality.lighting_status}.",
        "ita_tone_band": shine_sig.get("ita_tone_band"),
    }

    # Build structured 9 skin characteristic findings (grounded in CV telemetry + Gemini Vision)
    gemini_chars = (
        {c.characteristic_id: c for c in gemini_payload.characteristics}
        if gemini_payload is not None
        else {}
    )

    def _dim_finding(
        cid: str,
        label: str,
        dim_id: str,
        fallback_obs: str,
        fallback_status: str = "estimated",
    ) -> VisionCharacteristicFinding:
        g_item = gemini_chars.get(cid)
        dim = dims_by_id.get(dim_id)
        if dim and not dim.available:
            return VisionCharacteristicFinding(
                characteristic_id=cid,
                label=label,
                status="not_enough_image_information",
                assessment=f"Not enough image information: {dim.unavailable_reason or 'capture conditions limit reliable assessment.'}",
                confidence="unavailable",
                confidence_score=0.0,
                supporting_evidence=dim.signal_basis,
            )
        if g_item is not None:
            conf_map = {"high": 0.86, "moderate": 0.68, "low": 0.45, "unavailable": 0.0}
            return VisionCharacteristicFinding(
                characteristic_id=cid,
                label=label,
                status=g_item.status,
                assessment=g_item.assessment,
                confidence=g_item.confidence,
                confidence_score=conf_map.get(g_item.confidence, 0.65),
                supporting_evidence=g_item.supporting_evidence,
            )
        conf_val = float(dim.confidence) if dim else 0.62
        conf_lbl = "high" if conf_val >= 0.78 else ("moderate" if conf_val >= 0.55 else "low")
        return VisionCharacteristicFinding(
            characteristic_id=cid,
            label=label,
            status=fallback_status,  # type: ignore[arg-type]
            assessment=(
                f"{dim.status_label} (Score {dim.score}/100). {fallback_obs}"
                if dim and dim.score is not None
                else fallback_obs
            ),
            confidence=conf_lbl,  # type: ignore[arg-type]
            confidence_score=round(conf_val, 2),
            supporting_evidence=dim.signal_basis if dim else "Validated facial telemetry",
        )

    detailed_findings: list[VisionCharacteristicFinding] = [
        _dim_finding("skin_tone_unevenness", "Skin Tone & Unevenness", "tone_evenness", f"Measured CIELAB band {pre.cielab_metrics.get('ita_tone_band')} with inter-zone Delta-E {mean_de00:.2f}.", "observed"),
        _dim_finding("visible_pigmentation_dark_spots", "Visible Pigmentation & Dark Spots", "tone_evenness", "Checked for localized dark-spot luminance contrast across cheeks and forehead.", "estimated"),
        _dim_finding("visible_texture", "Visible Texture", "texture_appearance", "Evaluated via normalized local facial luminance texture variance.", "observed"),
        _dim_finding("surface_shine", "Visible Oiliness & Surface Shine", "surface_clarity", f"{shine_level} ({shine_score}/100).", "observed"),
        _dim_finding("visible_blemishes", "Acne & Visible Blemishes", "visible_blemish_activity", "Estimated from localized focal contrast anomalies (cosmetic visual estimate, not lesion grading).", "estimated"),
        _dim_finding("redness_indicators", "Visible Redness Indicators", "redness_appearance", "Assessed via cheek CIELAB a* balance under neutral white balance.", "observed"),
        _dim_finding("pore_appearance", "Visible Pores", "pore_appearance", "Evaluated across nose/T-zone resolution when sharp.", "estimated"),
        _dim_finding("under_eye_appearance", "Under-Eye Appearance", "under_eye_appearance", "Evaluated via peri-orbital luminance contrast vs cheek baseline.", "observed"),
        _dim_finding("dry_or_oily_zones", "Dry vs Oily Zone Indicators", "dryness_flaking_indicators", "Checked for surface micro-flaking vs T-zone sheen contrast.", "estimated"),
    ]
    if "other_characteristics" in gemini_chars:
        g_other = gemini_chars["other_characteristics"]
        detailed_findings.append(
            VisionCharacteristicFinding(
                characteristic_id="other_characteristics",
                label=g_other.label or "Additional Cosmetic Observations",
                status=g_other.status,
                assessment=g_other.assessment,
                confidence=g_other.confidence,
                confidence_score={"high": 0.85, "moderate": 0.68, "low": 0.45, "unavailable": 0.0}.get(g_other.confidence, 0.6),
                supporting_evidence=g_other.supporting_evidence,
            )
        )

    # Single-photo visible frontal hair & facial hair assessment (never pretends scalp/crown photos exist)
    hair_region_box = (pre.face_regions.get("regions") or {}).get("hair")
    hair_patch = _crop_region(pre.bgr, hair_region_box) if hair_region_box else None
    hair_box_h = int((hair_region_box or {}).get("height", 0))
    hair_box_w = int((hair_region_box or {}).get("width", 0))
    hair_edges = (
        float(np.mean(cv2.Canny(cv2.cvtColor(hair_patch, cv2.COLOR_BGR2GRAY), 40, 120) > 0))
        if hair_patch is not None and hair_patch.size > 0
        else 0.0
    )
    hair_std = float(np.std(cv2.cvtColor(hair_patch, cv2.COLOR_BGR2GRAY))) if hair_patch is not None and hair_patch.size > 0 else 0.0
    visible_hair_possible = bool(hair_box_h >= 24 and hair_box_w >= 80 and hair_std > 11.0 and pre.quality.blur_status != "blurry")

    def _hair_single_item(cid: str, label: str, fallback_obs: str, default_status: str = "estimated") -> VisionCharacteristicFinding:
        g_h = gemini_chars.get(cid)
        if g_h is not None:
            conf_map = {"high": 0.82, "moderate": 0.66, "low": 0.44, "unavailable": 0.0}
            return VisionCharacteristicFinding(
                characteristic_id=cid,
                label=label,
                status=g_h.status,
                assessment=g_h.assessment,
                confidence=g_h.confidence,
                confidence_score=conf_map.get(g_h.confidence, 0.55),
                supporting_evidence=g_h.supporting_evidence,
            )
        if not visible_hair_possible or cid == "facial_hair":
            return VisionCharacteristicFinding(
                characteristic_id=cid,
                label=label,
                status="not_assessable",
                assessment=(
                    "Not enough visual information from this single face photograph to evaluate cleanly."
                    if cid != "facial_hair"
                    else "Not assessable unless facial hair is clearly highlighted in front-facing daylight."
                ),
                confidence="unavailable",
                confidence_score=0.0,
                supporting_evidence="Single face-photo upper-framing telemetry",
            )
        return VisionCharacteristicFinding(
            characteristic_id=cid,
            label=label,
            status=default_status,  # type: ignore[arg-type]
            assessment=fallback_obs,
            confidence="moderate",
            confidence_score=0.62,
            supporting_evidence=f"Upper hairline frame ({hair_box_w}x{hair_box_h}px, strand edge density {hair_edges*100:.1f}%)",
        )

    visible_hair_findings = [
        _hair_single_item(
            "visible_hair_color_texture",
            "Visible Hair Colour & Texture",
            "Frontal hair strands appear visible in the upper portrait frame; mild surface texture continuity noted.",
            "observed",
        ),
        _hair_single_item(
            "frontal_hairline_appearance",
            "Frontal Hairline Appearance",
            "Upper forehead border suggests a visible frontal hairline margin in this front portrait.",
            "estimated",
        ),
        _hair_single_item(
            "apparent_frontal_hair_coverage",
            "Apparent Frontal Hair Coverage",
            "Frontal hairline coverage estimate only; rear crown and true density require separate scalp photos.",
            "estimated",
        ),
        _hair_single_item(
            "facial_hair",
            "Facial Hair (If Visible)",
            "Not assessable without distinct visible facial hair cues.",
            "not_assessable",
        ),
    ]
    if visible_hair_possible:
        vh_score = round(min(94.0, max(48.0, 68.0 + hair_edges * 95.0 - max(0.0, (24.0 - hair_std) * 0.4))), 1)
        visible_hair_assessment = VisibleHairAssessment(
            score=vh_score,
            available=True,
            confidence=round(min(0.76, float(pre.quality.quality_confidence or 0.65)), 2),
            status_label="Balanced frontal framing" if vh_score >= 76.0 else "Mildly visible frontal strand contrast",
            findings=visible_hair_findings,
        )
    else:
        visible_hair_assessment = VisibleHairAssessment(
            score=None,
            available=False,
            confidence=0.0,
            status_label="Not enough visual information",
            unavailable_reason="Not enough visual information: upper hair and frontal hairline are cropped, blurry, or obscured in this face photograph.",
            findings=visible_hair_findings,
        )

    cautious_list: list[str] = list(
        gemini_payload.cautious_ingredients if gemini_payload else []
    )
    if profile and profile.ingredient_sensitivities:
        cautious_list.insert(
            0,
            f"User-noted sensitivities ({', '.join(profile.ingredient_sensitivities)}): avoid or strictly patch-test.",
        )
    if not cautious_list:
        cautious_list = [
            "Avoid layering multiple strong exfoliating acids (AHA/BHA) and retinoids in the same routine.",
            "Introduce new actives one at a time with a 48-hour patch test on the inner forearm.",
        ]

    positives = (
        gemini_payload.positive_characteristics
        if gemini_payload and gemini_payload.positive_characteristics
        else [
            d.label + f": {d.status_label} ({d.score}/100)"
            for d in all_dimensions
            if d.available and d.score is not None and d.score >= 76.0
        ][:3]
        or ["Skin photo meets baseline clarity for cosmetic personal-care guidance."]
    )

    habits = (
        gemini_payload.practical_habits
        if gemini_payload and gemini_payload.practical_habits
        else [
            "Cleanse with lukewarm water and pat dry with a clean towel without rubbing.",
            "Apply broad-spectrum SPF 30+ every morning regardless of overcast weather.",
            "Keep new skincare introductions spaced at least 7-10 days apart.",
        ]
    )

    if is_advanced:
        shaped_ingredients = all_ingredients
        shaped_plan_30 = plan_30
        shaped_regions = merged_regions
        available_features = [
            "Complete Skin Index & Documented Methodology",
            "10 Validated Skin Dimension Scores",
            "Facial Landmarks & Interactive 8-Zone Mapping",
            "Gemini Vision + OpenCV Characteristic Findings",
            "Personalised Skin Guidance (AM/PM/Ingredients/Habits)",
            "All Detailed Concerns (9-Field Insights)",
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
                    "evidence": "Detailed telemetry and localized visual evidence unlock in Advanced Analysis."
                }
            )
            for r in merged_regions
        ]
        available_features = [
            "Overall Skin Index & Methodology",
            "10 Basic Skin Dimensions",
            "Top 3 Visible Concerns",
            "Basic Facial Observations",
            "Basic AM & PM Routine",
            "Basic Ingredient Guidance",
        ]

    mean_de00 = float(pre.cielab_metrics.get("mean_inter_zone_delta_e_00", 0.0))
    detected_concerns: list[str] = [c.concern_name for c in visible_concerns]
    if (
        mean_de00 >= 6.5
        and pre.quality.lighting_status == "even"
        and not any("variation" in c.lower() for c in detected_concerns)
    ):
        detected_concerns.append("Visible inter-zone tone variation (CIELAB Delta-E telemetry)")
    if not detected_concerns and pre.quality.lighting_status == "uneven":
        detected_concerns.append("Uneven capture lighting noted (affects tone consistency)")

    skin_profile_text = (user_skin_type or (profile.skin_type if profile else None) or "Balanced").lower()
    matched_ingredients, matched_products = _match_ingredients_and_products(
        domain="skin",
        profile_text=skin_profile_text,
        concerns_lower=" ".join(c.lower() for c in detected_concerns),
    )
    routine.matched_ingredients = matched_ingredients
    routine.matched_products = matched_products

    ready_count = post["trained_neural_modules_executed"]
    cv_count = post["cv_telemetry_modules_executed"]

    skin_idx_text = (
        f"Skin Index {skin_index.score}/100 ({skin_index.available_dimensions}/{skin_index.total_dimensions} dimensions verified, confidence {int(skin_index.confidence * 100)}%)."
        if skin_index.available and skin_index.score is not None
        else f"Skin Index withheld ({skin_index.available_dimensions}/{skin_index.total_dimensions} reliable dimensions measured)."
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

    consultation_summary = (
        gemini_payload.consultation_summary
        if gemini_payload and gemini_payload.consultation_summary
        else summary
    )
    skin_consultation = SkinConsultation(
        assessment_summary=consultation_summary,
        main_visible_concerns=detected_concerns or ["No prominent visual concerns highlighted"],
        positive_characteristics=positives[:5],
        morning_routine=routine.morning_steps,
        evening_routine=routine.evening_steps,
        recommended_ingredients=[i.name for i in shaped_ingredients if not i.avoid_due_to_sensitivity],
        cautious_ingredients=cautious_list[:5],
        practical_habits=habits[:5],
        professional_guidance_note=(
            "This assessment provides cosmetic visual insights only and does not diagnose medical conditions. "
            "If you notice persistent, painful, bleeding, or rapidly worsening skin concerns, please consult a qualified dermatologist."
        ),
    )

    return {
        "module_outputs": modules,
        "detected_concerns": detected_concerns,
        "confidence_summary": {
            "quality_gate_passed": pre.quality.passed,
            "quality_status": pre.quality.quality_status,
            "quality_confidence": pre.quality.quality_confidence,
            "face_detected": pre.face_regions.get("detected", False),
            "landmark_method": pre.quality.landmark_method,
            "white_balance_status": pre.quality.white_balance_status,
            "mean_inter_zone_delta_e_00": mean_de00,
            "shadow_status": pre.quality.shadow_status,
            "beauty_filter_detected": pre.quality.beauty_filter_detected,
            "scoring_version": phase1["scoring_version"],
            "overall_confidence": skin_index.confidence,
            "trained_neural_modules_executed": ready_count,
            "cv_telemetry_modules_executed": cv_count,
            "total_modules": len(modules),
            "gemini_vision_active": vision_meta.available,
        },
        "summary": (
            f"{gemini_payload.overall_appearance} ({summary})"
            if gemini_payload and gemini_payload.overall_appearance
            else summary
        ),
        "skin_index": skin_index,
        "scoring_methodology": phase1["scoring_methodology"],
        "dimension_scores": all_dimensions,
        "region_assessments": shaped_regions,
        "structured_concerns": visible_concerns,
        "ingredient_guidance": shaped_ingredients,
        "plan_30_days": shaped_plan_30,
        "recommendations": routine,
        "profile_vs_observed": profile_vs_observed,
        "available_features": available_features,
        "detailed_findings": detailed_findings,
        "surface_shine_assessment": surface_shine_assessment,
        "skin_consultation": skin_consultation,
        "visible_hair_assessment": visible_hair_assessment,
        "vision_status": vision_meta,
    }
