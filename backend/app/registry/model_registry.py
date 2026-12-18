from __future__ import annotations

import json
from pathlib import Path
from app.core.config import settings
from app.schemas.api import ModelDeploymentStatus, ModelRegistryEntry, ModelTrainingStatus


def _weights_path(rel: str) -> Path:
    return Path(settings.model_weights_dir) / rel


def _load_validation_manifest(manifest_path: Path) -> dict | None:
    if not manifest_path.exists():
        return None
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("validated") is True:
            return data
    except Exception:
        return None
    return None


def _resolve_status(
    *,
    weights_rel: str,
    is_deterministic_cv: bool = False,
) -> tuple[bool, ModelTrainingStatus, ModelDeploymentStatus, dict[str, float | None]]:
    """
    Strictly verifies whether a model has real trained + validated weights on disk.
    NEVER marks an untrained neural model as production_ready.
    """
    full_path = _weights_path(weights_rel)
    manifest = _load_validation_manifest(full_path.with_suffix(".manifest.json"))
    exists = full_path.exists()

    if is_deterministic_cv:
        return (
            True,
            "production_ready",
            "production_ready",
            {"deterministic_cv": 1.0},
        )

    if exists and manifest is not None:
        metrics = manifest.get("metrics") if isinstance(manifest.get("metrics"), dict) else {}
        return (
            True,
            "production_ready",
            "production_ready",
            metrics,
        )

    if exists:
        return (
            True,
            "validation_required",
            "awaiting_validation",
            {"accuracy": None},
        )

    return (
        False,
        "training_required",
        "awaiting_training",
        {"accuracy": None},
    )


def get_registered_models() -> list[ModelRegistryEntry]:
    """
    Centralized Model Registry covering every Phase 3 Skin & Phase 4 Hair architecture.
    Pretrained generic ImageNet weights are NEVER marked production ready.
    """
    specs: list[dict] = [
        # FACE PROCESSING
        {
            "model_name": "blazeface_detector",
            "architecture": "MediaPipe BlazeFace / OpenCV Haar Fallback",
            "domain": "skin",
            "task": "face_detection",
            "version": "1.0.0",
            "weights_rel": "face/blazeface.tflite",
            "dataset_used": "MediaPipe BlazeFace pre-bundled detector",
            "is_deterministic_cv": True,
            "notes": "Active deterministic face bounding box detector for quality & framing checks.",
        },
        {
            "model_name": "face_landmarker",
            "architecture": "MediaPipe Face Landmarker (468 pts)",
            "domain": "skin",
            "task": "facial_landmarks_and_alignment",
            "version": "1.0.0",
            "weights_rel": "face/face_landmarker.task",
            "dataset_used": "MediaPipe canonical face mesh",
            "is_deterministic_cv": False,
            "notes": "468-point facial landmark polygon region extraction when face_landmarker.task asset is installed; falls back cleanly to OpenCV Haar proportional zones.",
        },
        {
            "model_name": "bisenet_face_parser",
            "architecture": "BiSeNet (ResNet18 backbone)",
            "domain": "skin",
            "task": "facial_region_parsing",
            "version": "1.0.0",
            "weights_rel": "skin/bisenet_celebamask_hq.onnx",
            "dataset_used": "CelebAMask-HQ (licensed research/commercial check required)",
            "is_deterministic_cv": False,
            "notes": "Separates forehead, cheeks, nose, chin, eyes, lips, and hair regions; awaits trained BiSeNet weights.",
        },
        {
            "model_name": "opencv_quality_preprocessor",
            "architecture": "OpenCV Laplacian + BRISQUE NSS + Exposure Engine",
            "domain": "shared",
            "task": "blur_brisque_exposure_lighting_validation",
            "version": "1.1.0",
            "weights_rel": "shared/opencv_builtin",
            "dataset_used": "Deterministic signal processing & Mittal-Moorthy-Bovik NSS quality",
            "is_deterministic_cv": True,
            "notes": "Production-ready deterministic blur, BRISQUE quality, exposure, and lighting gate before analysis.",
        },
        # SKIN ANALYSIS AI (PHASE 3)
        {
            "model_name": "efficientnet_b2_skin_appearance",
            "architecture": "EfficientNet-B2",
            "domain": "skin",
            "task": "skin_appearance_classification",
            "version": "1.0.0",
            "weights_rel": "skin/efficientnet_b2_skin_appearance.onnx",
            "dataset_used": "Dermatologist-annotated multi-skin-tone facial appearance dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Custom EfficientNet-B2 head for visible cosmetic skin appearance; never runs pretrained ImageNet labels.",
        },
        {
            "model_name": "unet_resnet34_skin_concerns",
            "architecture": "U-Net (ResNet34 Encoder)",
            "domain": "skin",
            "task": "pigmentation_redness_texture_segmentation",
            "version": "1.0.0",
            "weights_rel": "skin/unet_resnet34_skin_concerns.onnx",
            "dataset_used": "Pixel-annotated pigmentation, redness, and texture facial mask corpus (required)",
            "is_deterministic_cv": False,
            "notes": "Custom multi-channel U-Net (ResNet34 encoder) for pigmentation, redness, and texture segmentation; awaits custom masks & training.",
        },
        {
            "model_name": "yolo26_seg_acne",
            "architecture": "YOLO26-seg",
            "domain": "skin",
            "task": "acne_blemish_detection_and_segmentation",
            "version": "1.0.0",
            "weights_rel": "skin/yolo26_seg_acne.onnx",
            "dataset_used": "ACNE04 / DermNet licensed curated blemish dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Requires licensed blemish segmentation dataset & expert dermatology annotations.",
        },
        {
            "model_name": "acne_severity_classifier",
            "architecture": "ConvNeXt / ResNet Severity Head",
            "domain": "skin",
            "task": "acne_severity_estimation",
            "version": "1.0.0",
            "weights_rel": "skin/acne_severity_classifier.onnx",
            "dataset_used": "IGA-graded ACNE04 split (required)",
            "is_deterministic_cv": False,
            "notes": "Separately trained severity classifier; not trained yet.",
        },
        {
            "model_name": "unetpp_pigmentation",
            "architecture": "U-Net++",
            "domain": "skin",
            "task": "visible_dark_spot_segmentation",
            "version": "1.0.0",
            "weights_rel": "skin/unetpp_pigmentation.onnx",
            "dataset_used": "Expert-annotated hyperpigmentation dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Architecture defined; requires annotated pigmentation masks and multi-tone validation.",
        },
        {
            "model_name": "deeplabv3p_pigmentation",
            "architecture": "DeepLabV3+",
            "domain": "skin",
            "task": "uneven_pigmentation_estimation",
            "version": "1.0.0",
            "weights_rel": "skin/deeplabv3p_pigmentation.onnx",
            "dataset_used": "Expert-annotated tone uniformity dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Architecture defined; awaits dataset and training.",
        },
        {
            "model_name": "convnext_tiny_texture",
            "architecture": "ConvNeXt-Tiny + OpenCV Texture Metrics",
            "domain": "skin",
            "task": "skin_texture_analysis",
            "version": "1.0.0",
            "weights_rel": "skin/convnext_tiny_texture.onnx",
            "dataset_used": "Dermatologist-graded texture patch dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Deterministic OpenCV roughness variance runs today; neural head awaits domain training.",
        },
        {
            "model_name": "convnext_tiny_redness",
            "architecture": "ConvNeXt-Tiny + OpenCV CIELAB a* Analysis",
            "domain": "skin",
            "task": "visible_redness_analysis",
            "version": "1.0.0",
            "weights_rel": "skin/convnext_tiny_redness.onnx",
            "dataset_used": "Multi-skin-tone erythema graded dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Deterministic CIELAB a* colorimetry runs today; neural classifier awaits domain training.",
        },
        {
            "model_name": "opencv_cnn_pores",
            "architecture": "OpenCV + Lightweight Pore CNN",
            "domain": "skin",
            "task": "pore_visibility_estimation",
            "version": "1.0.0",
            "weights_rel": "skin/pore_cnn.onnx",
            "dataset_used": "High-res standardized pore dataset (required)",
            "is_deterministic_cv": False,
            "notes": "CNN head requires standardized high-res training data.",
        },
        {
            "model_name": "yolo26_seg_fine_lines",
            "architecture": "YOLO26-seg",
            "domain": "skin",
            "task": "fine_lines_segmentation",
            "version": "1.0.0",
            "weights_rel": "skin/yolo26_seg_fine_lines.onnx",
            "dataset_used": "FFHQ-Aging / annotated expression-line masks (required)",
            "is_deterministic_cv": False,
            "notes": "Awaits fine-line segmentation annotations & training.",
        },
        {
            "model_name": "efficientnet_b0_skin_type",
            "architecture": "EfficientNet-B0 + Questionnaire Fusion",
            "domain": "skin",
            "task": "skin_type_classification",
            "version": "1.0.0",
            "weights_rel": "skin/efficientnet_b0_skin_type.onnx",
            "dataset_used": "Sebum/hydration-verified oily/dry/normal/combination dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Never substitutes ImageNet weights; currently reports questionnaire skin type only if provided.",
        },
        {
            "model_name": "cielab_skin_tone_analyzer",
            "architecture": "CIELAB + Delta-E (CIE76/CIEDE2000) & White Balance",
            "domain": "skin",
            "task": "skin_tone_ita_and_delta_e_color_variation",
            "version": "1.1.0",
            "weights_rel": "shared/cielab_builtin",
            "dataset_used": "Deterministic colorimetric math (Chardon ITA + CIEDE2000)",
            "is_deterministic_cv": True,
            "notes": "Production-ready deterministic CIELAB skin tone luminance, ITA angle, and inter-zone Delta-E variation.",
        },
        {
            "model_name": "efficientnetv2_s_skin_overall",
            "architecture": "EfficientNetV2-S Multi-Head",
            "domain": "skin",
            "task": "overall_skin_assessment",
            "version": "1.0.0",
            "weights_rel": "skin/efficientnetv2_s_skin_overall.onnx",
            "dataset_used": "Validated multi-task facial assessment corpus (required)",
            "is_deterministic_cv": False,
            "notes": "Independent heads must be validated per Fitzpatrick skin tone group before activation.",
        },
        # HAIR ANALYSIS AI (PHASE 4)
        {
            "model_name": "yolo26n_seg_hair_scalp",
            "architecture": "YOLO26n-seg",
            "domain": "hair",
            "task": "hair_and_scalp_instance_segmentation",
            "version": "1.0.0",
            "weights_rel": "hair/yolo26n_seg_hair_scalp.onnx",
            "dataset_used": "Custom-annotated dedicated hair & scalp segmentation dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Custom-trained YOLO26n-seg for hair and scalp region segmentation; rejects face-only photos.",
        },
        {
            "model_name": "unet_hair_scalp_seg",
            "architecture": "U-Net",
            "domain": "hair",
            "task": "hair_scalp_region_segmentation",
            "version": "1.0.0",
            "weights_rel": "hair/unet_hair_scalp.onnx",
            "dataset_used": "Trichoscopy & parted scalp segmentation dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Custom U-Net pixel-level hair & scalp region segmentation; awaits custom training weights.",
        },
        {
            "model_name": "segformer_b2_hair",
            "architecture": "SegFormer-B2",
            "domain": "hair",
            "task": "hair_segmentation",
            "version": "1.0.0",
            "weights_rel": "hair/segformer_b2_hair.onnx",
            "dataset_used": "Figaro-1k / CelebAMask-HQ / curated scalp-hair masks (required)",
            "is_deterministic_cv": False,
            "notes": "Architecture implemented; awaits hair segmentation training & validation.",
        },
        {
            "model_name": "unetpp_scalp_seg",
            "architecture": "U-Net++",
            "domain": "hair",
            "task": "scalp_segmentation",
            "version": "1.0.0",
            "weights_rel": "hair/unetpp_scalp.onnx",
            "dataset_used": "Annotated trichoscopy/scalp ROI dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Architecture defined; awaits scalp segmentation training.",
        },
        {
            "model_name": "resnet50_hair_density",
            "architecture": "ResNet50 Regression",
            "domain": "hair",
            "task": "standardized_closeup_hair_density_regression",
            "version": "1.0.0",
            "weights_rel": "hair/resnet50_hair_density.onnx",
            "dataset_used": "Standardized macro scalp-count clinical reference dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Only permitted on standardized close-up scalp photographs with reference scale; disallowed on selfies.",
        },
        {
            "model_name": "yolo26_seg_hair_strands",
            "architecture": "YOLO26-seg",
            "domain": "hair",
            "task": "hair_strand_segmentation",
            "version": "1.0.0",
            "weights_rel": "hair/yolo26_seg_strands.onnx",
            "dataset_used": "High-resolution macro hair-strand segmentation dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Requires macro strand segmentation dataset.",
        },
        {
            "model_name": "efficientnetv2_s_hair_texture",
            "architecture": "EfficientNetV2-S",
            "domain": "hair",
            "task": "hair_texture_classification",
            "version": "1.0.0",
            "weights_rel": "hair/efficientnetv2_s_hair_texture.onnx",
            "dataset_used": "Curated straight/wavy/curly/coily annotated dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Awaits balanced curl-pattern & texture training dataset.",
        },
        {
            "model_name": "convnext_tiny_hair_damage",
            "architecture": "ConvNeXt-Tiny",
            "domain": "hair",
            "task": "visible_hair_damage_assessment",
            "version": "1.0.0",
            "weights_rel": "hair/convnext_tiny_hair_damage.onnx",
            "dataset_used": "Expert-labeled dryness/frizz/split-end dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Awaits labeled hair-damage training data.",
        },
        {
            "model_name": "yolo26_scalp_flakes",
            "architecture": "YOLO26",
            "domain": "hair",
            "task": "visible_scalp_flakes_detection",
            "version": "1.0.0",
            "weights_rel": "hair/yolo26_scalp_flakes.onnx",
            "dataset_used": "Annotated scalp flaking bounding-box dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Awaits scalp flake annotations and validation.",
        },
        {
            "model_name": "unetpp_hairline",
            "architecture": "U-Net++",
            "domain": "hair",
            "task": "hairline_contour_segmentation",
            "version": "1.0.0",
            "weights_rel": "hair/unetpp_hairline.onnx",
            "dataset_used": "Annotated hairline contour dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Awaits hairline contour dataset & training.",
        },
        {
            "model_name": "efficientnet_b0_hair_condition",
            "architecture": "EfficientNet-B0",
            "domain": "hair",
            "task": "overall_hair_condition_assessment",
            "version": "1.0.0",
            "weights_rel": "hair/efficientnet_b0_hair_condition.onnx",
            "dataset_used": "Multi-attribute hair condition dataset (required)",
            "is_deterministic_cv": False,
            "notes": "Awaits domain training and cross-hair-type evaluation.",
        },
    ]

    entries: list[ModelRegistryEntry] = []
    for spec in specs:
        present, train_status, deploy_status, metrics = _resolve_status(
            weights_rel=spec["weights_rel"],
            is_deterministic_cv=spec["is_deterministic_cv"],
        )
        entries.append(
            ModelRegistryEntry(
                model_name=spec["model_name"],
                architecture=spec["architecture"],
                domain=spec["domain"],
                task=spec["task"],
                version=spec["version"],
                weights_path=str(_weights_path(spec["weights_rel"])),
                weights_present_on_disk=present,
                dataset_used=spec["dataset_used"],
                training_status=train_status,
                deployment_status=deploy_status,
                evaluation_metrics=metrics,
                notes=spec["notes"],
            )
        )
    return entries


def get_model_entry(model_name: str) -> ModelRegistryEntry | None:
    for entry in get_registered_models():
        if entry.model_name == model_name:
            return entry
    return None
