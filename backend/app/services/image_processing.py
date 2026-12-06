from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np

from app.schemas.api import HairCaptureMode, ImageQualityReport

MIN_WIDTH = 320
MIN_HEIGHT = 320
BLUR_REJECT_THRESHOLD = 32.0
BLUR_SHARP_THRESHOLD = 95.0
DARK_MEAN_THRESHOLD = 52.0
BRIGHT_MEAN_THRESHOLD = 220.0
CLIPPED_RATIO_THRESHOLD = 0.35


@dataclass
class PreprocessedImage:
    bgr: np.ndarray
    rgb: np.ndarray
    lab: np.ndarray
    width: int
    height: int
    quality: ImageQualityReport
    face_box: tuple[int, int, int, int] | None
    face_regions: dict[str, Any]
    cielab_metrics: dict[str, Any]


def _detect_face_mediapipe(rgb: np.ndarray) -> tuple[bool, list[tuple[int, int, int, int]], str]:
    """Attempts MediaPipe BlazeFace detection if installed and model task/solutions API is present."""
    try:
        import mediapipe as mp  # type: ignore

        h, w = rgb.shape[:2]
        # Classic solutions API (if included in wheel)
        if hasattr(mp, "solutions") and hasattr(mp.solutions, "face_detection"):
            with mp.solutions.face_detection.FaceDetection(
                model_selection=0, min_detection_confidence=0.5
            ) as detector:
                res = detector.process(rgb)
                boxes: list[tuple[int, int, int, int]] = []
                if res.detections:
                    for det in res.detections:
                        rel = det.location_data.relative_bounding_box
                        x1 = max(0, int(rel.xmin * w))
                        y1 = max(0, int(rel.ymin * h))
                        bw = max(1, int(rel.width * w))
                        bh = max(1, int(rel.height * h))
                        boxes.append((x1, y1, bw, bh))
                return True, boxes, "mediapipe_blazeface"
    except Exception:
        pass
    return False, [], "unavailable"


def _detect_face_opencv(bgr: np.ndarray) -> list[tuple[int, int, int, int]]:
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    cascade = cv2.CascadeClassifier(cascade_path)
    if cascade.empty():
        return []
    faces = cascade.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=4,
        minSize=(max(48, bgr.shape[1] // 8), max(48, bgr.shape[0] // 8)),
    )
    return [(int(x), int(y), int(w), int(h)) for (x, y, w, h) in faces]


def _estimate_cielab_metrics(lab: np.ndarray, bgr: np.ndarray, roi: tuple[int, int, int, int] | None) -> dict[str, Any]:
    h, w = lab.shape[:2]
    if roi is not None:
        x, y, rw, rh = roi
        x1 = max(0, x + int(rw * 0.15))
        y1 = max(0, y + int(rh * 0.15))
        x2 = min(w, x + int(rw * 0.85))
        y2 = min(h, y + int(rh * 0.85))
        patch_lab = lab[y1:y2, x1:x2]
        patch_bgr = bgr[y1:y2, x1:x2]
    else:
        patch_lab = lab[int(h * 0.25) : int(h * 0.75), int(w * 0.25) : int(w * 0.75)]
        patch_bgr = bgr[int(h * 0.25) : int(h * 0.75), int(w * 0.25) : int(w * 0.75)]

    if patch_lab.size == 0:
        patch_lab = lab
        patch_bgr = bgr

    # OpenCV uint8 LAB -> standard CIE L* [0,100], a* [-128,127], b* [-128,127]
    L_star = float(np.mean(patch_lab[:, :, 0]) * (100.0 / 255.0))
    a_star = float(np.mean(patch_lab[:, :, 1]) - 128.0)
    b_star = float(np.mean(patch_lab[:, :, 2]) - 128.0)

    # Chardon Individual Typology Angle (ITA degrees)
    denom = max(abs(b_star), 1e-3) * (1.0 if b_star >= 0 else -1.0)
    ita_deg = math.degrees(math.atan((L_star - 50.0) / denom))

    if ita_deg > 55:
        ita_band = "Very Light"
    elif ita_deg > 41:
        ita_band = "Light"
    elif ita_deg > 28:
        ita_band = "Intermediate"
    elif ita_deg > 10:
        ita_band = "Tan"
    elif ita_deg > -30:
        ita_band = "Brown"
    else:
        ita_band = "Dark"

    # Normalized white balance cast (difference between R and B channels)
    b_mean, g_mean, r_mean = [float(np.mean(patch_bgr[:, :, idx])) for idx in range(3)]
    gray_world_cast = float((r_mean - b_mean) / max(g_mean, 1.0))

    return {
        "L_star": round(L_star, 2),
        "a_star": round(a_star, 2),
        "b_star": round(b_star, 2),
        "ita_angle_deg": round(ita_deg, 2),
        "ita_tone_band": ita_band,
        "white_balance_rb_ratio": round(gray_world_cast, 3),
        "roi_method": "face_box_inner" if roi is not None else "central_frame",
    }


def _build_anatomical_regions(
    width: int, height: int, face_box: tuple[int, int, int, int] | None
) -> dict[str, Any]:
    if face_box is None:
        return {"detected": False, "regions": {}}

    x, y, w, h = face_box
    return {
        "detected": True,
        "face_box": {"x": x, "y": y, "width": w, "height": h},
        "regions": {
            "forehead": {
                "x": x + int(0.2 * w),
                "y": y + int(0.05 * h),
                "width": int(0.6 * w),
                "height": int(0.22 * h),
            },
            "left_cheek": {
                "x": x + int(0.1 * w),
                "y": y + int(0.45 * h),
                "width": int(0.28 * w),
                "height": int(0.25 * h),
            },
            "right_cheek": {
                "x": x + int(0.62 * w),
                "y": y + int(0.45 * h),
                "width": int(0.28 * w),
                "height": int(0.25 * h),
            },
            "nose_t_zone": {
                "x": x + int(0.38 * w),
                "y": y + int(0.30 * h),
                "width": int(0.24 * w),
                "height": int(0.35 * h),
            },
            "chin_jaw": {
                "x": x + int(0.25 * w),
                "y": y + int(0.74 * h),
                "width": int(0.5 * w),
                "height": int(0.22 * h),
            },
        },
        "image_dimensions": {"width": width, "height": height},
    }


def validate_and_preprocess_image(
    raw_bytes: bytes,
    mime_type: str,
    domain: str,
    capture_mode: HairCaptureMode = "general_hair",
) -> PreprocessedImage:
    """
    Phase 5 Image Quality Engine:
    Checks format decoding, resolution, blur (Laplacian variance), lighting/exposure,
    white balance cast, face visibility & alignment (for skin), and hair/scalp visibility.
    Rejects unsuitable photographs cleanly without fabricating outputs.
    """
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        raise ValueError("Unable to decode image bytes. Please upload a valid JPG, PNG, or WebP file.")

    height, width = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)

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

    # 2. Blur detection via Laplacian variance
    blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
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

    # 3 & 4. Lighting & Exposure validation
    mean_brightness = float(np.mean(gray))
    underexposed_ratio = float(np.mean(gray < 20))
    overexposed_ratio = float(np.mean(gray > 245))

    if mean_brightness < DARK_MEAN_THRESHOLD or underexposed_ratio > CLIPPED_RATIO_THRESHOLD:
        lighting_status = "too_dark"
        failure_reasons.append("Photograph is too dark or underexposed.")
        guidance.append("Move into bright, even natural daylight facing a window.")
    elif mean_brightness > BRIGHT_MEAN_THRESHOLD or overexposed_ratio > CLIPPED_RATIO_THRESHOLD:
        lighting_status = "too_bright"
        failure_reasons.append("Photograph is overexposed or washed out by glare.")
        guidance.append("Avoid direct flash or harsh overhead spotlights.")
    else:
        # Check left/right brightness imbalance
        left_mean = float(np.mean(gray[:, : width // 2]))
        right_mean = float(np.mean(gray[:, width // 2 :]))
        if abs(left_mean - right_mean) > 65.0:
            lighting_status = "uneven"
            guidance.append("Even front lighting across both sides yields more reliable tone readings.")
        else:
            lighting_status = "even"

    # 5 & 6. Face visibility & alignment
    used_mp, mp_boxes, _ = _detect_face_mediapipe(rgb)
    boxes = mp_boxes if used_mp and len(mp_boxes) > 0 else _detect_face_opencv(bgr)
    face_detected = len(boxes) > 0
    primary_box = max(boxes, key=lambda b: b[2] * b[3]) if face_detected else None

    alignment_status = "not_applicable"
    skin_region_visible: bool | None = None
    hair_region_visible: bool | None = None

    if domain == "skin":
        skin_region_visible = face_detected
        if not face_detected:
            alignment_status = "no_face_detected"
            failure_reasons.append(
                "No clear front-facing face was detected in the photograph."
            )
            guidance.append("Center your uncovered face facing forward without sunglasses or obstructions.")
        else:
            bx, by, bw, bh = primary_box  # type: ignore[misc]
            center_x = (bx + bw / 2.0) / width
            area_ratio = (bw * bh) / float(width * height)
            if area_ratio < 0.04:
                alignment_status = "face_too_distant"
                failure_reasons.append("Face is too small or far from the camera.")
                guidance.append("Move closer so your face fills at least 25-50% of the frame.")
            elif center_x < 0.2 or center_x > 0.8:
                alignment_status = "off_center"
                guidance.append("Keep your face centered vertically and horizontally.")
            else:
                alignment_status = "centered"
    else:
        # Hair domain: validate non-uniform organic detail (reject blank/solid walls)
        std_intensity = float(np.std(gray))
        hair_region_visible = std_intensity > 12.0
        alignment_status = f"hair_capture_{capture_mode}"
        if not hair_region_visible:
            failure_reasons.append(
                "No clear hair or scalp detail detected (frame appears nearly uniform or blank)."
            )
            guidance.append("Ensure your hair, hairline, or scalp clearly fills the center of the photo.")

    cielab_metrics = _estimate_cielab_metrics(lab, bgr, primary_box)
    rb_ratio = abs(float(cielab_metrics["white_balance_rb_ratio"]))
    if rb_ratio > 0.35:
        wb_status = "warm_cast" if cielab_metrics["white_balance_rb_ratio"] > 0 else "cool_cast"
        guidance.append("Noticeable color cast detected; neutral daylight improves color consistency.")
    else:
        wb_status = "balanced"

    quality = ImageQualityReport(
        passed=len(failure_reasons) == 0,
        format=mime_type,
        width=width,
        height=height,
        blur_score=round(blur_score, 2),
        blur_status=blur_status,
        mean_brightness=round(mean_brightness, 2),
        lighting_status=lighting_status,
        overexposed_ratio=round(overexposed_ratio, 4),
        underexposed_ratio=round(underexposed_ratio, 4),
        white_balance_cast=round(float(cielab_metrics["white_balance_rb_ratio"]), 3),
        white_balance_status=wb_status,
        face_detected=face_detected if domain == "skin" else None,
        face_count=len(boxes) if domain == "skin" else 0,
        alignment_status=alignment_status,
        skin_region_visible=skin_region_visible,
        hair_region_visible=hair_region_visible,
        failure_reasons=failure_reasons,
        guidance=guidance,
    )

    face_regions = (
        _build_anatomical_regions(width, height, primary_box)
        if domain == "skin"
        else {}
    )

    return PreprocessedImage(
        bgr=bgr,
        rgb=rgb,
        lab=lab,
        width=width,
        height=height,
        quality=quality,
        face_box=primary_box,
        face_regions=face_regions,
        cielab_metrics=cielab_metrics,
    )
