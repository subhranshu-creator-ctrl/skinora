"""Compatibility facade re-exporting preprocessing & validation services."""
from __future__ import annotations

from app.services.preprocessing_service import PreprocessedImage
from app.services.validation_service import (
    BLUR_REJECT_THRESHOLD,
    BLUR_SHARP_THRESHOLD,
    BRISQUE_REJECT_THRESHOLD,
    BRIGHT_MEAN_THRESHOLD,
    CLIPPED_RATIO_THRESHOLD,
    DARK_MEAN_THRESHOLD,
    MIN_HEIGHT,
    MIN_WIDTH,
    compute_brisque_assessment,
    validate_and_preprocess_image,
)

<<<<<<< HEAD
__all__ = [
    "BLUR_REJECT_THRESHOLD",
    "BLUR_SHARP_THRESHOLD",
    "BRISQUE_REJECT_THRESHOLD",
    "BRIGHT_MEAN_THRESHOLD",
    "CLIPPED_RATIO_THRESHOLD",
    "DARK_MEAN_THRESHOLD",
    "MIN_HEIGHT",
    "MIN_WIDTH",
    "PreprocessedImage",
    "compute_brisque_assessment",
    "validate_and_preprocess_image",
]
=======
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


def _nms_boxes(boxes: list[tuple[int, int, int, int]], iou_thresh: float = 0.35) -> list[tuple[int, int, int, int]]:
    if not boxes:
        return []
    ordered = sorted(boxes, key=lambda b: b[2] * b[3], reverse=True)
    kept: list[tuple[int, int, int, int]] = []
    for box in ordered:
        bx1, by1, bw, bh = box
        bx2, by2 = bx1 + bw, by1 + bh
        overlaps = False
        for kx1, ky1, kw, kh in kept:
            kx2, ky2 = kx1 + kw, ky1 + kh
            ix1, iy1 = max(bx1, kx1), max(by1, ky1)
            ix2, iy2 = min(bx2, kx2), min(by2, ky2)
            iw, ih = max(0, ix2 - ix1), max(0, iy2 - iy1)
            inter = iw * ih
            union = bw * bh + kw * kh - inter
            if union > 0 and (inter / union) > iou_thresh:
                overlaps = True
                break
        if not overlaps:
            kept.append(box)
    return kept


def _detect_face_opencv(bgr: np.ndarray) -> list[tuple[int, int, int, int]]:
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    min_dim = (max(48, bgr.shape[1] // 8), max(48, bgr.shape[0] // 8))
    all_boxes: list[tuple[int, int, int, int]] = []

    for fname in ("haarcascade_frontalface_default.xml", "haarcascade_frontalface_alt2.xml"):
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + fname)
        if cascade.empty():
            continue
        faces = cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=min_dim,
        )
        for x, y, w, h in faces:
            all_boxes.append((int(x), int(y), int(w), int(h)))
        if all_boxes:
            break

    return _nms_boxes(all_boxes)


def _detect_eye_tilt_deg(bgr: np.ndarray, face_box: tuple[int, int, int, int]) -> float | None:
    x, y, w, h = face_box
    upper_gray = cv2.cvtColor(bgr[y : y + max(24, int(h * 0.55)), x : x + w], cv2.COLOR_BGR2GRAY)
    eye_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")
    if eye_cascade.empty():
        return None
    eyes = eye_cascade.detectMultiScale(
        upper_gray,
        scaleFactor=1.1,
        minNeighbors=6,
        minSize=(max(16, w // 10), max(16, h // 12)),
    )
    if len(eyes) != 2:
        return None
    centers = sorted(
        [(ex + ew / 2.0, ey + eh / 2.0) for (ex, ey, ew, eh) in eyes],
        key=lambda p: p[0],
    )
    dx = centers[1][0] - centers[0][0]
    dy = centers[1][1] - centers[0][1]
    if dx < w * 0.18:
        return None
    return abs(math.degrees(math.atan2(dy, dx)))


def _detect_beauty_filter_and_shadows(
    bgr: np.ndarray,
    lab: np.ndarray,
    face_box: tuple[int, int, int, int],
) -> tuple[float, str, bool, float | None]:
    h_img, w_img = bgr.shape[:2]
    x, y, w, h = face_box
    x1, y1 = max(0, x), max(0, y)
    x2, y2 = min(w_img, x + w), min(h_img, y + h)
    face_lab = lab[y1:y2, x1:x2]
    face_gray = cv2.cvtColor(bgr[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY)

    if face_lab.size == 0 or face_gray.shape[0] < 40 or face_gray.shape[1] < 40:
        return 0.0, "low", False, None

    fh, fw = face_gray.shape[:2]
    l_channel = face_lab[:, :, 0].astype(np.float32) * (100.0 / 255.0)
    shadow_ratio = float(np.mean(l_channel < 16.0))

    lc_l = float(np.mean(l_channel[int(fh * 0.42) : int(fh * 0.68), int(fw * 0.12) : int(fw * 0.36)]))
    rc_l = float(np.mean(l_channel[int(fh * 0.42) : int(fh * 0.68), int(fw * 0.64) : int(fw * 0.88)]))
    lr_l_diff = abs(lc_l - rc_l)

    if shadow_ratio > 0.45:
        shadow_status = "excessive"
    elif shadow_ratio > 0.20 or lr_l_diff > 16.0:
        shadow_status = "moderate"
    else:
        shadow_status = "low"

    # Beauty filter check: sharp eye/brow zone vs abnormally smooth/plastic cheek micro-texture
    eye_band = face_gray[int(fh * 0.22) : int(fh * 0.42), int(fw * 0.18) : int(fw * 0.82)]
    cheek_l = face_gray[int(fh * 0.46) : int(fh * 0.68), int(fw * 0.12) : int(fw * 0.36)]
    cheek_r = face_gray[int(fh * 0.46) : int(fh * 0.68), int(fw * 0.64) : int(fw * 0.88)]

    eye_lap = float(cv2.Laplacian(eye_band, cv2.CV_64F).var()) if eye_band.size else 0.0
    l_lap = float(cv2.Laplacian(cheek_l, cv2.CV_64F).var()) if cheek_l.size else 0.0
    r_lap = float(cv2.Laplacian(cheek_r, cv2.CV_64F).var()) if cheek_r.size else 0.0
    cheek_lap = (l_lap + r_lap) / 2.0

    # When eyes are sharp (>45) yet cheeks are heavily flattened (<7.5) & ratio > 9x
    filter_detected = bool(eye_lap > 45.0 and cheek_lap < 7.5 and (eye_lap / max(cheek_lap, 0.5)) > 9.0)
    filter_conf = 0.78 if filter_detected else 0.15
    return round(shadow_ratio, 4), shadow_status, filter_detected, filter_conf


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

    # Scene-level gray-world white balance cast (evaluated across whole frame so deeper skin melanin does not falsely mimic warm room cast)
    fb_mean, fg_mean, fr_mean = [float(np.mean(bgr[:, :, idx])) for idx in range(3)]
    gray_world_cast = float((fr_mean - fb_mean) / max(fg_mean, 1.0))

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

    def _clamp_box(rx: int, ry: int, rw: int, rh: int) -> dict[str, int]:
        cx = max(0, min(width - 1, rx))
        cy = max(0, min(height - 1, ry))
        cw = max(1, min(width - cx, rw))
        ch = max(1, min(height - cy, rh))
        return {"x": cx, "y": cy, "width": cw, "height": ch}

    return {
        "detected": True,
        "face_box": {"x": x, "y": y, "width": w, "height": h},
        "regions": {
            "forehead": _clamp_box(x + int(0.20 * w), y + int(0.05 * h), int(0.60 * w), int(0.20 * h)),
            "nose": _clamp_box(x + int(0.39 * w), y + int(0.34 * h), int(0.22 * w), int(0.30 * h)),
            "left_under_eye": _clamp_box(x + int(0.16 * w), y + int(0.37 * h), int(0.22 * w), int(0.10 * h)),
            "right_under_eye": _clamp_box(x + int(0.62 * w), y + int(0.37 * h), int(0.22 * w), int(0.10 * h)),
            "left_cheek": _clamp_box(x + int(0.10 * w), y + int(0.48 * h), int(0.27 * w), int(0.23 * h)),
            "right_cheek": _clamp_box(x + int(0.63 * w), y + int(0.48 * h), int(0.27 * w), int(0.23 * h)),
            "chin": _clamp_box(x + int(0.33 * w), y + int(0.75 * h), int(0.34 * w), int(0.18 * h)),
            "jawline": _clamp_box(x + int(0.14 * w), y + int(0.76 * h), int(0.72 * w), int(0.18 * h)),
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

    # 2. Luminance-invariant blur detection via Laplacian variance
    raw_lap = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    mean_gray_global = float(np.mean(gray))
    std_gray_global = float(np.std(gray))
    if std_gray_global > 12.0 and mean_gray_global < 160.0:
        lum_scale = max(0.55, mean_gray_global / 160.0)
        blur_score = raw_lap / (lum_scale * lum_scale)
    else:
        blur_score = raw_lap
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
    shadow_ratio: float | None = None
    shadow_status = "not_applicable"
    beauty_filter_detected = False
    beauty_filter_confidence: float | None = None
    face_positioning_issue: str | None = None

    if domain == "skin":
        skin_region_visible = face_detected
        if not face_detected:
            alignment_status = "no_face_detected"
            face_positioning_issue = "No uncovered front-facing face detected"
            failure_reasons.append(
                "No clear front-facing face was detected in the photograph."
            )
            guidance.append("Center your uncovered face facing forward without sunglasses or obstructions.")
        elif len(boxes) > 1:
            alignment_status = "multiple_faces"
            face_positioning_issue = f"{len(boxes)} faces detected"
            failure_reasons.append(
                f"Multiple faces detected ({len(boxes)}). Please upload a photograph showing only one face."
            )
            guidance.append("Frame only your own face clearly against a simple background.")
        else:
            bx, by, bw, bh = primary_box  # type: ignore[misc]
            center_x = (bx + bw / 2.0) / width
            center_y = (by + bh / 2.0) / height
            area_ratio = (bw * bh) / float(width * height)
            edge_clipped = bx <= 1 or by <= 1 or (bx + bw) >= width - 1 or (by + bh) >= height - 1
            tilt_deg = _detect_eye_tilt_deg(bgr, (bx, by, bw, bh))

            if area_ratio < 0.04:
                alignment_status = "face_too_distant"
                face_positioning_issue = "Face is too far from camera"
                failure_reasons.append("Face is too small or far from the camera.")
                guidance.append("Move closer so your face fills at least 25-50% of the frame.")
            elif edge_clipped and (bw < width * 0.35 or bh < height * 0.35):
                alignment_status = "face_clipped"
                face_positioning_issue = "Part of the face extends outside the frame"
                failure_reasons.append("Part of your face appears cropped at the edge of the frame.")
                guidance.append("Step back slightly so your full forehead, cheeks, and chin sit cleanly inside the frame.")
            elif center_x < 0.18 or center_x > 0.82 or center_y < 0.15 or center_y > 0.85:
                alignment_status = "off_center"
                face_positioning_issue = "Face positioned off-center"
                guidance.append("Center your face vertically and horizontally in the frame.")
            elif tilt_deg is not None and tilt_deg > 18.0:
                alignment_status = "tilted"
                face_positioning_issue = f"Head tilted ({tilt_deg:.0f} deg)"
                guidance.append("Hold the camera level with your face looking straight ahead.")
            else:
                alignment_status = "centered"

            shadow_ratio, shadow_status, beauty_filter_detected, beauty_filter_confidence = (
                _detect_beauty_filter_and_shadows(bgr, lab, (bx, by, bw, bh))
            )
            if shadow_status == "excessive":
                failure_reasons.append(
                    "Excessive facial shadows obscure key skin regions for accurate tone and spot inspection."
                )
                guidance.append("Move toward soft, even front daylight facing a window so both sides of your face are illuminated.")
            elif shadow_status == "moderate":
                guidance.append("Moderate side shadows detected; even front lighting improves tone evenness readings.")

            if beauty_filter_detected:
                guidance.append(
                    "Skin-smoothing or beauty filter characteristics detected; pore and fine-texture dimensions will remain unavailable until an unfiltered photo is uploaded."
                )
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
        shadow_ratio=shadow_ratio,
        shadow_status=shadow_status,
        beauty_filter_detected=beauty_filter_detected,
        beauty_filter_confidence=beauty_filter_confidence,
        face_positioning_issue=face_positioning_issue,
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
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
