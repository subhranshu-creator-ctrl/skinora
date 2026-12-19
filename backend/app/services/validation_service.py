from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from app.core.config import settings
from app.schemas.api import HairCaptureMode, ImageQualityReport
from app.services.preprocessing_service import (
    PreprocessedImage,
    build_anatomical_regions,
    decode_and_normalize_image,
    detect_face_and_landmarks,
    estimate_cielab_and_delta_e,
)

MIN_WIDTH = 320
MIN_HEIGHT = 320
BLUR_REJECT_THRESHOLD = 32.0
BLUR_SHARP_THRESHOLD = 95.0
DARK_MEAN_THRESHOLD = 38.0
BRIGHT_MEAN_THRESHOLD = 224.0
CLIPPED_RATIO_THRESHOLD = 0.40
BRISQUE_REJECT_THRESHOLD = 78.0


def compute_brisque_assessment(gray: np.ndarray, bgr: np.ndarray) -> tuple[float, str, str]:
    """
    Computes BRISQUE no-reference image quality score:
    1. Uses `cv2.quality.QualityBRISQUE_compute` if trained OpenCV BRISQUE YAML files exist under `weights/shared/`.
    2. Otherwise computes deterministic Mittal-Moorthy-Bovik MSCN Natural Scene Statistics (NSS) distortion index scaled to [0, 100] (lower = sharper/cleaner natural image).
    """
    model_yml = Path(settings.model_weights_dir) / "shared" / "brisque_model_live.yml"
    range_yml = Path(settings.model_weights_dir) / "shared" / "brisque_range_live.yml"
    if (
        hasattr(cv2, "quality")
        and hasattr(cv2.quality, "QualityBRISQUE_compute")
        and model_yml.exists()
        and range_yml.exists()
    ):
        try:
            score_vec = cv2.quality.QualityBRISQUE_compute(bgr, str(model_yml), str(range_yml))
            score = float(score_vec[0])
            status = "good" if score <= 45.0 else ("acceptable" if score <= BRISQUE_REJECT_THRESHOLD else "poor")
            return round(score, 2), status, "opencv_quality_brisque"
        except Exception:
            pass

    # Deterministic MSCN NSS naturalness distortion index evaluated on the central subject frame
    # (avoids falsely penalizing clean studio backdrops while rejecting flat/noisy/over-compressed frames)
    ch, cw = gray.shape[:2]
    center_gray = gray[ch // 6 : (5 * ch) // 6, cw // 6 : (5 * cw) // 6]
    if center_gray.size == 0:
        center_gray = gray
    img_f = center_gray.astype(np.float64)
    mu = cv2.GaussianBlur(img_f, (7, 7), 7.0 / 6.0, borderType=cv2.BORDER_REPLICATE)
    sigma = np.sqrt(
        np.maximum(
            cv2.GaussianBlur(img_f * img_f, (7, 7), 7.0 / 6.0, borderType=cv2.BORDER_REPLICATE)
            - mu * mu,
            0.0,
        )
    )
    mscn = (img_f - mu) / (sigma + 1.0)
    mscn_var = float(np.var(mscn))
    flat_ratio = float(np.mean(sigma < 1.2))
    extreme_noise_ratio = float(np.mean(np.abs(mscn) > 3.0))
    var_deviation = abs(mscn_var - 0.75)
    score = float(
        np.clip(
            14.0 + var_deviation * 38.0 + flat_ratio * 42.0 + extreme_noise_ratio * 45.0,
            0.0,
            100.0,
        )
    )
    status = "good" if score <= 45.0 else ("acceptable" if score <= BRISQUE_REJECT_THRESHOLD else "poor")
    return round(score, 2), status, "mscn_nss_deterministic"


def validate_and_preprocess_image(
    raw_bytes: bytes,
    mime_type: str,
    domain: str,
    capture_mode: HairCaptureMode = "general_hair",
) -> PreprocessedImage:
    """
    Validates resolution, blur, BRISQUE quality, exposure & lighting (with darker-skin-tone sensitivity),
    white balance, MediaPipe/OpenCV face & landmark extraction, and strict Skin vs Hair separation.
    """
    bgr, rgb, gray, lab = decode_and_normalize_image(raw_bytes)
    height, width = bgr.shape[:2]

    failure_reasons: list[str] = []
    guidance: list[str] = []

    # 1. Resolution check
    min_req_w = 480 if (domain == "hair" and capture_mode == "scalp_closeup") else MIN_WIDTH
    min_req_h = 480 if (domain == "hair" and capture_mode == "scalp_closeup") else MIN_HEIGHT
    if width < min_req_w or height < min_req_h:
        failure_reasons.append(
            f"Image resolution ({width}x{height}) is below the minimum required {min_req_w}x{min_req_h}."
        )
        guidance.append(f"Upload a clearer photo at least {min_req_w}x{min_req_h} pixels.")

    # 2. Skin-tone-fair Blur detection via center-subject luminance-normalized Laplacian variance
    mean_brightness = float(np.mean(gray))
    center_subject = gray[height // 5 : (4 * height) // 5, width // 5 : (4 * width) // 5]
    subject_mean = float(np.mean(center_subject)) if center_subject.size > 0 else mean_brightness
    blur_gain = min(2.2, max(1.0, 150.0 / max(subject_mean, 25.0)))
    gray_blur_norm = np.clip(gray.astype(np.float64) * blur_gain, 0.0, 255.0)
    blur_score = float(cv2.Laplacian(gray_blur_norm, cv2.CV_64F).var())
    if blur_score < BLUR_REJECT_THRESHOLD:
        blur_status = "blurry"
        failure_reasons.append(
            f"Image appears too blurry for reliable surface inspection (focus score {blur_score:.1f} < {BLUR_REJECT_THRESHOLD:.0f})."
        )
        guidance.append("Hold the camera steady and tap to focus before capturing.")
    elif blur_score < BLUR_SHARP_THRESHOLD:
        blur_status = "acceptable"
    else:
        blur_status = "sharp"

    # 3. BRISQUE no-reference image quality assessment
    brisque_score, brisque_status, brisque_method = compute_brisque_assessment(gray, bgr)
    if brisque_status == "poor":
        failure_reasons.append(
            f"Image failed no-reference quality assessment (BRISQUE score {brisque_score:.1f} > {BRISQUE_REJECT_THRESHOLD:.0f})."
        )
        guidance.append("Avoid heavy compression, low-detail framing, or motion artifacts.")

    # 4. Lighting & Exposure validation (skin-tone inclusive: only reject true underexposure or severe washout)
    underexposed_ratio = float(np.mean(gray < 14))
    overexposed_ratio = float(np.mean(gray > 246))
    dynamic_range = float(np.percentile(gray, 95) - np.percentile(gray, 5))

    if (mean_brightness < DARK_MEAN_THRESHOLD and dynamic_range < 45.0) or underexposed_ratio > CLIPPED_RATIO_THRESHOLD:
        lighting_status = "too_dark"
        failure_reasons.append("Photograph is too dark or severely underexposed.")
        guidance.append("Move into bright, even natural daylight facing a window.")
    elif mean_brightness > BRIGHT_MEAN_THRESHOLD or overexposed_ratio > CLIPPED_RATIO_THRESHOLD:
        lighting_status = "too_bright"
        failure_reasons.append("Photograph is overexposed or washed out by glare.")
        guidance.append("Avoid direct flash or harsh overhead spotlights.")
    else:
        left_mean = float(np.mean(gray[:, : width // 2]))
        right_mean = float(np.mean(gray[:, width // 2 :]))
        if abs(left_mean - right_mean) > 65.0:
            lighting_status = "uneven"
            guidance.append("Even front lighting across both sides yields more reliable tone readings.")
        else:
            lighting_status = "even"

    # 5. Face detection & landmark extraction
    boxes, landmark_zones, landmark_method = detect_face_and_landmarks(bgr, rgb)
    face_detected = len(boxes) > 0
    primary_box = max(boxes, key=lambda b: b[2] * b[3]) if face_detected else None
    face_area_ratio = (
        (primary_box[2] * primary_box[3]) / float(width * height)
        if primary_box is not None
        else 0.0
    )

    alignment_status = "not_applicable"
    skin_region_visible: bool | None = None
    hair_region_visible: bool | None = None
    face_positioning_issue: str | None = None
    shadow_ratio: float | None = None
    shadow_status: str = "not_applicable"
    beauty_filter_detected = False
    beauty_filter_confidence: float | None = None
    quality_observations: list[str] = []

    quality_observations.append(f"Resolution measured at {width}x{height} pixels ({mime_type}).")
    quality_observations.append(f"Sharpness / focus score: {blur_score:.1f} ({blur_status}).")
    quality_observations.append(f"Lighting condition: {lighting_status.replace('_', ' ')} (mean brightness {mean_brightness:.0f}/255).")

    if domain == "skin":
        skin_region_visible = face_detected
        if not face_detected:
            alignment_status = "no_face_detected"
            face_positioning_issue = "no_face_detected"
            failure_reasons.append(
                "No clear front-facing face was detected in the photograph."
            )
            guidance.append("Center your uncovered face facing forward without sunglasses or obstructions.")
        elif len(boxes) > 1:
            alignment_status = "multiple_faces_detected"
            face_positioning_issue = "multiple_faces"
            failure_reasons.append(
                f"Multiple faces ({len(boxes)}) detected. Please upload a clear photograph showing only one person."
            )
            guidance.append("Capture a solo front-facing photograph so facial regions can be mapped accurately.")
        else:
            bx, by, bw, bh = primary_box  # type: ignore[misc]
            center_x = (bx + bw / 2.0) / width
            center_y = (by + bh / 2.0) / height
            if face_area_ratio < 0.04:
                alignment_status = "face_too_distant"
                face_positioning_issue = "too_far"
                failure_reasons.append("Face is too small or far from the camera.")
                guidance.append("Move closer so your face fills at least 25-50% of the frame.")
            elif center_x < 0.2 or center_x > 0.8 or center_y < 0.15 or center_y > 0.85:
                alignment_status = "off_center"
                face_positioning_issue = "off_center"
                guidance.append("Keep your face centered vertically and horizontally.")
            else:
                alignment_status = "centered"

            # Skin-tone-invariant shadow & lighting asymmetry check inside detected face ROI
            face_gray = gray[by : min(height, by + bh), bx : min(width, bx + bw)]
            if face_gray.size > 0:
                med_face_l = max(24.0, float(np.median(face_gray)))
                deep_shadow_cutoff = min(38.0, med_face_l * 0.42)
                dark_shadow = float(np.mean(face_gray < deep_shadow_cutoff))
                l_quad = float(np.mean(face_gray[:, : max(1, bw // 2)]))
                r_quad = float(np.mean(face_gray[:, max(1, bw // 2) :]))
                lr_gap = abs(l_quad - r_quad)
                shadow_ratio = round(dark_shadow, 4)
                if dark_shadow > 0.38 or lr_gap > 58.0:
                    shadow_status = "excessive"
                    failure_reasons.append(
                        "Excessive directional shadows across the face obscure surface clarity."
                    )
                    guidance.append("Face natural window light directly so both cheeks and under-eyes are evenly lit.")
                elif dark_shadow > 0.18 or lr_gap > 32.0:
                    shadow_status = "moderate"
                    quality_observations.append("Moderate facial shadow asymmetry detected; soft front daylight improves accuracy.")
                else:
                    shadow_status = "low"

                # Conservative beauty filter check: very flat micro-texture paired with sharp edge contours
                face_hf_std = float(
                    np.std(face_gray.astype(np.float32) - cv2.GaussianBlur(face_gray.astype(np.float32), (5, 5), 0))
                )
                if blur_score >= 65.0 and face_hf_std < 1.35:
                    beauty_filter_detected = True
                    beauty_filter_confidence = 0.72
                    quality_observations.append(
                        "Possible beauty/smoothing filter detected on skin pixels; unfiltered photos improve reliability."
                    )
                    guidance.append("Disable camera smoothing or beauty filters before taking your check-in photo.")
    else:
        # Strict Hair vs Skin separation: reject face-only portrait photos from Hair/Scalp pipeline
        std_intensity = float(np.std(gray))
        is_face_only_portrait = (
            face_detected
            and (
                (capture_mode == "scalp_closeup" and face_area_ratio >= 0.14)
                or (capture_mode == "general_hair" and face_area_ratio >= 0.22 and primary_box is not None and primary_box[1] < int(height * 0.20))
            )
        )
        if is_face_only_portrait:
            hair_region_visible = False
            alignment_status = "face_only_rejected"
            failure_reasons.append(
                "Face-only photograph detected. Scalp and hair analysis requires a separate dedicated hair or scalp photograph."
            )
            guidance.append(
                "Upload a photo focused clearly on your crown, parted scalp, or hairline rather than a facial portrait."
            )
        else:
            hair_region_visible = std_intensity > 12.0
            alignment_status = f"hair_capture_{capture_mode}"
            if not hair_region_visible:
                failure_reasons.append(
                    "No clear hair or scalp detail detected (frame appears nearly uniform or blank)."
                )
                guidance.append("Ensure your hair, hairline, or scalp clearly fills the center of the photo.")

    face_regions = build_anatomical_regions(
        width,
        height,
        primary_box,
        landmark_zones=landmark_zones,
        landmark_method=landmark_method,
    )
    cielab_metrics = estimate_cielab_and_delta_e(lab, bgr, primary_box, face_regions)
    rb_ratio = abs(float(cielab_metrics["white_balance_rb_ratio"]))
    if rb_ratio > 0.35:
        wb_status = "warm_cast" if cielab_metrics["white_balance_rb_ratio"] > 0 else "cool_cast"
        guidance.append("Noticeable color cast detected; neutral daylight improves color consistency.")
    else:
        wb_status = "balanced"
    quality_observations.append(f"White balance check: {wb_status.replace('_', ' ')}.")

    passed = len(failure_reasons) == 0
    if not passed:
        quality_status: str = "Poor"
        quality_confidence = 0.25
    elif (
        blur_status == "sharp"
        and lighting_status == "even"
        and shadow_status in {"low", "not_applicable"}
        and brisque_status == "good"
        and not beauty_filter_detected
        and wb_status == "balanced"
    ):
        quality_status = "Good"
        quality_confidence = 0.90
    else:
        quality_status = "Acceptable"
        quality_confidence = 0.72 if not beauty_filter_detected else 0.58

    suitable_for_skin = bool(
        passed and (domain == "skin" or (face_detected and len(boxes) == 1 and face_area_ratio >= 0.04))
    )
    suitable_for_hair = bool(
        passed and (domain == "hair" or bool(hair_region_visible))
    )

    # Deterministic 0-100 Image Quality Score from sharpness, BRISQUE, exposure, shadows, WB & positioning
    iq_score = 96.0
    if blur_score < BLUR_SHARP_THRESHOLD:
        iq_score -= min(28.0, (BLUR_SHARP_THRESHOLD - blur_score) * 0.45)
    if brisque_score > 35.0:
        iq_score -= min(20.0, (brisque_score - 35.0) * 0.42)
    if lighting_status == "uneven":
        iq_score -= 10.0
    elif lighting_status in {"too_dark", "too_bright"}:
        iq_score -= 26.0
    if wb_status != "balanced":
        iq_score -= 7.0
    if shadow_status == "moderate":
        iq_score -= 7.0
    elif shadow_status == "excessive":
        iq_score -= 22.0
    if beauty_filter_detected:
        iq_score -= 14.0
    if face_positioning_issue:
        iq_score -= 18.0
    if min(width, height) < 512:
        iq_score -= 8.0
    if not passed:
        iq_score = min(iq_score, 39.0)
    image_quality_score = int(round(max(0.0, min(100.0, iq_score))))

    quality = ImageQualityReport(
        passed=passed,
        format=mime_type,
        width=width,
        height=height,
        blur_score=round(blur_score, 2),
        blur_status=blur_status,
        brisque_score=brisque_score,
        brisque_status=brisque_status,
        brisque_method=brisque_method,
        mean_brightness=round(mean_brightness, 2),
        lighting_status=lighting_status,
        overexposed_ratio=round(overexposed_ratio, 4),
        underexposed_ratio=round(underexposed_ratio, 4),
        white_balance_cast=round(float(cielab_metrics["white_balance_rb_ratio"]), 3),
        white_balance_status=wb_status,
        face_detected=face_detected,
        face_count=len(boxes),
        alignment_status=alignment_status,
        landmark_method=landmark_method,
        skin_region_visible=skin_region_visible,
        hair_region_visible=hair_region_visible,
        shadow_ratio=shadow_ratio,
        shadow_status=shadow_status,
        beauty_filter_detected=beauty_filter_detected,
        beauty_filter_confidence=beauty_filter_confidence,
        face_positioning_issue=face_positioning_issue,
        image_quality_score=image_quality_score,
        quality_status=quality_status,  # type: ignore[arg-type]
        quality_confidence=quality_confidence,
        suitable_for_skin=suitable_for_skin,
        suitable_for_hair=suitable_for_hair,
        quality_observations=quality_observations,
        failure_reasons=failure_reasons,
        guidance=guidance,
    )

    return PreprocessedImage(
        bgr=bgr,
        rgb=rgb,
        lab=lab,
        gray=gray,
        width=width,
        height=height,
        quality=quality,
        face_box=primary_box,
        face_regions=face_regions,
        cielab_metrics=cielab_metrics,
    )
