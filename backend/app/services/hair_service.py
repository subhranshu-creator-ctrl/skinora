from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from app.registry.model_registry import get_model_entry
from app.schemas.api import HairCaptureMode, ModuleAnalysisOutput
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
) -> dict[str, Any]:
    """
    Phase 4 Hair Analysis Pipeline.
    Enforces strict rule: hair density estimation is ONLY permitted on standardized
    close-up scalp photographs (`capture_mode == 'scalp_closeup'`), never ordinary selfies.
    """
    density_allowed = capture_mode == "scalp_closeup" and pre.width >= 480 and pre.height >= 480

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
    if pre.quality.lighting_status == "uneven":
        detected_concerns.append("Uneven capture lighting along hair/scalp zones")
    if not density_allowed:
        detected_concerns.append(
            "Density estimation withheld (upload a standardized close-up scalp photograph to enable density assessment once trained)"
        )

    ready_count = post["trained_neural_modules_executed"]

    summary = (
        f"Hair & scalp photograph validated ({pre.width}x{pre.height}, mode={capture_mode.replace('_', ' ')}, "
        f"blur {pre.quality.blur_score:.1f}, BRISQUE {pre.quality.brisque_score}). "
        f"{ready_count} trained neural module(s) executed; "
        f"hair density estimation {'permitted by capture scale' if density_allowed else 'blocked for non-closeup photo'}; "
        f"YOLO26n-seg, U-Net, and EfficientNet-B0 await custom domain dataset training."
    )

    return {
        "module_outputs": modules,
        "detected_concerns": detected_concerns,
        "density_allowed": density_allowed,
        "upload_guidelines": HAIR_UPLOAD_GUIDELINES,
        "confidence_summary": {
            "quality_gate_passed": pre.quality.passed,
            "capture_mode": capture_mode,
            "density_allowed": density_allowed,
            "trained_neural_modules_executed": ready_count,
            "total_modules": len(modules),
        },
        "summary": summary,
    }
