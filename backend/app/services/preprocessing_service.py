from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from app.core.config import settings
from app.schemas.api import ImageQualityReport


@dataclass
class PreprocessedImage:
    bgr: np.ndarray
    rgb: np.ndarray
    lab: np.ndarray
    gray: np.ndarray
    width: int
    height: int
    quality: ImageQualityReport
    face_box: tuple[int, int, int, int] | None
    face_regions: dict[str, Any]
    cielab_metrics: dict[str, Any]


# Canonical MediaPipe 468-point Face Landmarker indices per facial zone
_LANDMARK_ZONES: dict[str, list[int]] = {
    "forehead": [10, 67, 69, 104, 108, 151, 337, 333, 299, 297, 338],
    "left_cheek": [50, 101, 118, 119, 123, 187, 205, 207, 147],
    "right_cheek": [280, 330, 347, 348, 352, 411, 425, 427, 376],
    "nose": [6, 197, 195, 5, 4, 1, 19, 94, 168, 49, 279],
    "chin": [152, 148, 176, 149, 150, 136, 378, 400, 377, 175],
    "jawline": [132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361],
    "left_under_eye": [111, 117, 118, 119, 120, 121, 128, 232, 231, 230, 229, 228],
    "right_under_eye": [340, 346, 347, 348, 349, 350, 357, 452, 451, 450, 449, 448],
    "left_eye": [33, 133, 159, 145],
    "right_eye": [362, 263, 386, 374],
    "lips": [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 40, 37, 0, 267, 270],
}


def decode_and_normalize_image(
    raw_bytes: bytes, *, max_edge: int = 1600
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Safely decodes JPG/PNG/WebP bytes via Pillow + OpenCV:
    - guards against decompression bombs & truncated/corrupted image streams
    - applies EXIF orientation transposition so mobile portrait captures stay upright
    - composites transparent RGBA/LA/P channels onto warm ivory RGB background
    - downsamples oversized uploads cleanly while keeping sharp facial details
    """
    import io
    from PIL import Image, ImageOps, UnidentifiedImageError

    Image.MAX_IMAGE_PIXELS = 40_000_000
    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            opened.load()
            oriented = ImageOps.exif_transpose(opened)

            # Composite alpha transparency onto clean warm ivory (#FAF8F2) canvas
            if oriented.mode in ("RGBA", "LA") or (
                oriented.mode == "P" and "transparency" in oriented.info
            ):
                rgba = oriented.convert("RGBA")
                background = Image.new("RGB", rgba.size, (250, 248, 242))
                background.paste(rgba, mask=rgba.getchannel("A"))
                rgb_img = background
            else:
                rgb_img = oriented.convert("RGB")

            w, h = rgb_img.size
            if w <= 0 or h <= 0:
                raise ValueError("Decoded image has invalid dimensions.")
            if max(w, h) > max_edge:
                scale = float(max_edge) / float(max(w, h))
                new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
                rgb_img = rgb_img.resize(new_size, Image.Resampling.LANCZOS)

            rgb = np.array(rgb_img, dtype=np.uint8)
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError) as exc:
        raise ValueError(
            "Unable to decode image file safely. Please upload a valid, non-corrupted JPG, PNG, or WebP photograph."
        ) from exc

    if rgb is None or rgb.size == 0 or rgb.ndim != 3 or rgb.shape[2] != 3:
        raise ValueError(
            "Unable to normalize image channels. Please upload a valid JPG, PNG, or WebP photograph."
        )

    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    return bgr, rgb, gray, lab


def detect_face_and_landmarks(
    bgr: np.ndarray, rgb: np.ndarray
) -> tuple[list[tuple[int, int, int, int]], dict[str, dict[str, int]] | None, str]:
    """
    Executes face & landmark detection in priority order:
    1. MediaPipe FaceLandmarker (`mp.tasks.vision.FaceLandmarker` when `face_landmarker.task` exists)
    2. MediaPipe FaceDetection (`mp.solutions.face_detection` if present in wheel)
    3. OpenCV Haar FrontalFace + Eye geometry fallback
    """
    h, w = bgr.shape[:2]
    landmarker_task = Path(settings.model_weights_dir) / "face" / "face_landmarker.task"

    # 1. MediaPipe Tasks FaceLandmarker (468-pt facial landmarks)
    if landmarker_task.exists():
        try:
            import mediapipe as mp  # type: ignore
            from mediapipe.tasks import python as mp_python  # type: ignore
            from mediapipe.tasks.python import vision as mp_vision  # type: ignore

            base_options = mp_python.BaseOptions(model_asset_path=str(landmarker_task))
            options = mp_vision.FaceLandmarkerOptions(
                base_options=base_options,
                num_faces=2,
                min_face_detection_confidence=0.5,
                min_face_presence_confidence=0.5,
            )
            with mp_vision.FaceLandmarker.create_from_options(options) as landmarker:
                mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                result = landmarker.detect(mp_img)
                if result.face_landmarks:
                    boxes: list[tuple[int, int, int, int]] = []
                    primary_zones: dict[str, dict[str, int]] | None = None
                    for idx, lms in enumerate(result.face_landmarks):
                        xs = [max(0, min(w - 1, int(pt.x * w))) for pt in lms]
                        ys = [max(0, min(h - 1, int(pt.y * h))) for pt in lms]
                        x1, x2 = min(xs), max(xs)
                        y1, y2 = min(ys), max(ys)
                        boxes.append((x1, y1, max(1, x2 - x1), max(1, y2 - y1)))
                        if idx == 0:
                            zones: dict[str, dict[str, int]] = {}
                            for zone_name, indices in _LANDMARK_ZONES.items():
                                zxs = [xs[i] for i in indices if i < len(xs)]
                                zys = [ys[i] for i in indices if i < len(ys)]
                                if zxs and zys:
                                    zx1, zx2 = min(zxs), max(zxs)
                                    zy1, zy2 = min(zys), max(zys)
                                    zones[zone_name] = {
                                        "x": zx1,
                                        "y": zy1,
                                        "width": max(8, zx2 - zx1),
                                        "height": max(8, zy2 - zy1),
                                    }
                            if "nose" in zones:
                                zones["nose_t_zone"] = zones["nose"]
                            if "chin" in zones:
                                zones["chin_jaw"] = zones["chin"]
                            if "left_eye" in zones and "right_eye" in zones:
                                le, re = zones["left_eye"], zones["right_eye"]
                                ex1 = min(le["x"], re["x"])
                                ey1 = min(le["y"], re["y"])
                                ex2 = max(le["x"] + le["width"], re["x"] + re["width"])
                                ey2 = max(le["y"] + le["height"], re["y"] + re["height"])
                                zones["eyes"] = {
                                    "x": ex1,
                                    "y": ey1,
                                    "width": max(8, ex2 - ex1),
                                    "height": max(8, ey2 - ey1),
                                }
                                le_cx = le["x"] + le["width"] / 2.0
                                le_cy = le["y"] + le["height"] / 2.0
                                re_cx = re["x"] + re["width"] / 2.0
                                re_cy = re["y"] + re["height"] / 2.0
                                roll = math.degrees(math.atan2(re_cy - le_cy, max(1.0, re_cx - le_cx)))
                                zones["__landmarks__"] = {
                                    "method": "mediapipe_face_landmarker",
                                    "point_count": len(lms),
                                    "inter_ocular_px": round(math.hypot(re_cx - le_cx, re_cy - le_cy), 1),
                                    "roll_angle_deg": round(roll, 1),
                                    "key_points": {
                                        "left_eye_center": [round(le_cx), round(le_cy)],
                                        "right_eye_center": [round(re_cx), round(re_cy)],
                                    },
                                }
                            primary_zones = zones
                    return boxes, primary_zones, "mediapipe_face_landmarker"
        except Exception:
            pass

    # 2. Classic MediaPipe FaceDetection fallback (if available)
    try:
        import mediapipe as mp  # type: ignore

        if hasattr(mp, "solutions") and hasattr(mp.solutions, "face_detection"):
            with mp.solutions.face_detection.FaceDetection(
                model_selection=0, min_detection_confidence=0.5
            ) as detector:
                res = detector.process(rgb)
                if res.detections:
                    boxes = []
                    for det in res.detections:
                        rel = det.location_data.relative_bounding_box
                        x1 = max(0, int(rel.xmin * w))
                        y1 = max(0, int(rel.ymin * h))
                        bw = max(1, int(rel.width * w))
                        bh = max(1, int(rel.height * h))
                        boxes.append((x1, y1, bw, bh))
                    return boxes, None, "mediapipe_blazeface"
    except Exception:
        pass

    # 3. Deterministic OpenCV Haar FrontalFace + Eye Landmark Geometry fallback
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    cascade = cv2.CascadeClassifier(cascade_path)
    if cascade.empty():
        return [], None, "none"
    faces = cascade.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=4,
        minSize=(max(48, w // 8), max(48, h // 8)),
    )
    boxes = [(int(x), int(y), int(bw), int(bh)) for (x, y, bw, bh) in faces]
    if not boxes:
        return [], None, "none"

    primary = max(boxes, key=lambda b: b[2] * b[3])
    fx, fy, fw, fh = primary
    upper_face = gray[fy : min(h, fy + int(fh * 0.56)), fx : min(w, fx + fw)]
    eye_pairs: list[tuple[float, float, float, float]] = []
    for eye_xml in ("haarcascade_eye_tree_eyeglasses.xml", "haarcascade_eye.xml"):
        ec = cv2.CascadeClassifier(cv2.data.haarcascades + eye_xml)
        if ec.empty() or upper_face.size == 0:
            continue
        detected_eyes = ec.detectMultiScale(
            upper_face,
            scaleFactor=1.08,
            minNeighbors=4,
            minSize=(max(12, fw // 9), max(10, fh // 11)),
        )
        candidates = [
            (
                fx + float(ex) + float(ew) / 2.0,
                fy + float(ey) + float(eh) / 2.0,
                float(ew),
                float(eh),
            )
            for (ex, ey, ew, eh) in detected_eyes
        ]
        # Select plausible left/right eye pair straddling horizontal face center
        mid_x = fx + fw / 2.0
        left_cands = [c for c in candidates if c[0] < mid_x - fw * 0.06]
        right_cands = [c for c in candidates if c[0] > mid_x + fw * 0.06]
        if left_cands and right_cands:
            best_pair: tuple[tuple[float, float, float, float], tuple[float, float, float, float]] | None = None
            best_score = -1.0
            for lc in left_cands:
                for rc in right_cands:
                    iod = rc[0] - lc[0]
                    if iod < fw * 0.22 or iod > fw * 0.65:
                        continue
                    y_diff = abs(lc[1] - rc[1])
                    if y_diff > fh * 0.14:
                        continue
                    pair_score = iod - y_diff * 2.0
                    if pair_score > best_score:
                        best_score = pair_score
                        best_pair = (lc, rc)
            if best_pair is not None:
                eye_pairs = [best_pair[0], best_pair[1]]
                break

    if len(eye_pairs) == 2:
        lc, rc = eye_pairs
        iod_px = math.hypot(rc[0] - lc[0], rc[1] - lc[1])
        roll_deg = math.degrees(math.atan2(rc[1] - lc[1], max(1.0, rc[0] - lc[0])))
        eye_y_mid = (lc[1] + rc[1]) / 2.0
        nose_tip_y = min(fy + fh * 0.72, eye_y_mid + iod_px * 0.62)
        nose_tip_x = (lc[0] + rc[0]) / 2.0
        mouth_y = min(fy + fh * 0.86, eye_y_mid + iod_px * 1.02)

        def _clamp_box(bx1: float, by1: float, bw1: float, bh1: float) -> dict[str, int]:
            x1 = max(0, min(w - 16, int(round(bx1))))
            y1 = max(0, min(h - 14, int(round(by1))))
            rw1 = max(18, min(w - x1, int(round(bw1))))
            rh1 = max(14, min(h - y1, int(round(bh1))))
            return {"x": x1, "y": y1, "width": rw1, "height": rh1}

        ue_w = max(20.0, iod_px * 0.42)
        ue_h = max(14.0, iod_px * 0.22)
        cheek_w = max(22.0, iod_px * 0.56)
        cheek_h = max(22.0, iod_px * 0.52)

        eye_anchored_zones: dict[str, Any] = {
            "forehead": _clamp_box(lc[0] - iod_px * 0.20, max(fy, eye_y_mid - iod_px * 0.85), iod_px * 1.40, iod_px * 0.50),
            "left_under_eye": _clamp_box(lc[0] - ue_w * 0.50, lc[1] + lc[3] * 0.45, ue_w, ue_h),
            "right_under_eye": _clamp_box(rc[0] - ue_w * 0.50, rc[1] + rc[3] * 0.45, ue_w, ue_h),
            "left_cheek": _clamp_box(lc[0] - cheek_w * 0.55, lc[1] + iod_px * 0.36, cheek_w, cheek_h),
            "right_cheek": _clamp_box(rc[0] - cheek_w * 0.45, rc[1] + iod_px * 0.36, cheek_w, cheek_h),
            "nose": _clamp_box(nose_tip_x - iod_px * 0.24, eye_y_mid - iod_px * 0.05, iod_px * 0.48, nose_tip_y - eye_y_mid + iod_px * 0.16),
            "nose_t_zone": _clamp_box(nose_tip_x - iod_px * 0.24, eye_y_mid - iod_px * 0.05, iod_px * 0.48, nose_tip_y - eye_y_mid + iod_px * 0.16),
            "chin": _clamp_box(nose_tip_x - iod_px * 0.42, min(fy + fh * 0.90, mouth_y + iod_px * 0.10), iod_px * 0.84, max(16.0, fy + fh - (mouth_y + iod_px * 0.08))),
            "jawline": _clamp_box(fx + fw * 0.16, fy + fh * 0.72, fw * 0.68, fh * 0.22),
            "chin_jaw": _clamp_box(fx + fw * 0.20, fy + fh * 0.72, fw * 0.60, fh * 0.24),
            "eyes": _clamp_box(lc[0] - lc[2] * 0.6, min(lc[1], rc[1]) - lc[3] * 0.5, iod_px + lc[2] * 1.2, max(lc[3], rc[3]) * 1.3),
            "lips": _clamp_box(nose_tip_x - iod_px * 0.36, mouth_y - iod_px * 0.14, iod_px * 0.72, iod_px * 0.26),
            "__landmarks__": {
                "method": "opencv_haar_eye_landmarks",
                "point_count": 7,
                "inter_ocular_px": round(iod_px, 1),
                "roll_angle_deg": round(roll_deg, 1),
                "key_points": {
                    "left_eye_center": [round(lc[0]), round(lc[1])],
                    "right_eye_center": [round(rc[0]), round(rc[1])],
                    "nose_tip": [round(nose_tip_x), round(nose_tip_y)],
                    "mouth_center": [round(nose_tip_x), round(mouth_y)],
                    "chin_center": [round(nose_tip_x), round(fy + fh * 0.92)],
                },
            },
        }
        return boxes, eye_anchored_zones, "opencv_haar_eye_landmarks"

    return boxes, None, "opencv_haar_proportional"


def build_anatomical_regions(
    width: int,
    height: int,
    face_box: tuple[int, int, int, int] | None,
    landmark_zones: dict[str, Any] | None = None,
    landmark_method: str = "none",
) -> dict[str, Any]:
    """Maps forehead, cheeks, nose, chin, jawline, under-eye regions, and landmark geometry."""
    if face_box is None:
        return {
            "detected": False,
            "landmark_method": landmark_method,
            "landmarks": {"method": landmark_method, "point_count": 0},
            "regions": {},
        }

    x, y, w, h = face_box
    extracted_landmarks: dict[str, Any] | None = None
    if landmark_zones:
        regions = dict(landmark_zones)
        lm_raw = regions.pop("__landmarks__", None)
        if isinstance(lm_raw, dict):
            extracted_landmarks = lm_raw
    else:
        regions = {
            "forehead": {
                "x": x + int(0.20 * w),
                "y": y + int(0.05 * h),
                "width": max(18, int(0.60 * w)),
                "height": max(14, int(0.22 * h)),
            },
            "left_under_eye": {
                "x": x + int(0.18 * w),
                "y": y + int(0.36 * h),
                "width": max(18, int(0.22 * w)),
                "height": max(14, int(0.11 * h)),
            },
            "right_under_eye": {
                "x": x + int(0.60 * w),
                "y": y + int(0.36 * h),
                "width": max(18, int(0.22 * w)),
                "height": max(14, int(0.11 * h)),
            },
            "left_cheek": {
                "x": x + int(0.10 * w),
                "y": y + int(0.46 * h),
                "width": max(18, int(0.28 * w)),
                "height": max(16, int(0.24 * h)),
            },
            "right_cheek": {
                "x": x + int(0.62 * w),
                "y": y + int(0.46 * h),
                "width": max(18, int(0.28 * w)),
                "height": max(16, int(0.24 * h)),
            },
            "nose": {
                "x": x + int(0.38 * w),
                "y": y + int(0.30 * h),
                "width": max(18, int(0.24 * w)),
                "height": max(16, int(0.34 * h)),
            },
            "nose_t_zone": {
                "x": x + int(0.38 * w),
                "y": y + int(0.30 * h),
                "width": max(18, int(0.24 * w)),
                "height": max(16, int(0.34 * h)),
            },
            "chin": {
                "x": x + int(0.30 * w),
                "y": y + int(0.74 * h),
                "width": max(18, int(0.40 * w)),
                "height": max(14, int(0.20 * h)),
            },
            "jawline": {
                "x": x + int(0.16 * w),
                "y": y + int(0.72 * h),
                "width": max(20, int(0.68 * w)),
                "height": max(14, int(0.22 * h)),
            },
            "chin_jaw": {
                "x": x + int(0.22 * w),
                "y": y + int(0.72 * h),
                "width": max(18, int(0.56 * w)),
                "height": max(14, int(0.22 * h)),
            },
            "eyes": {
                "x": x + int(0.16 * w),
                "y": y + int(0.24 * h),
                "width": max(18, int(0.68 * w)),
                "height": max(14, int(0.18 * h)),
            },
            "lips": {
                "x": x + int(0.30 * w),
                "y": y + int(0.64 * h),
                "width": max(18, int(0.40 * w)),
                "height": max(14, int(0.14 * h)),
            },
        }

    # Ensure all 8 primary skin regions remain bounded cleanly inside image frame
    for rname, rbox in list(regions.items()):
        if not isinstance(rbox, dict):
            continue
        rx = max(0, min(width - 1, int(rbox.get("x", 0))))
        ry = max(0, min(height - 1, int(rbox.get("y", 0))))
        rw = max(1, min(width - rx, int(rbox.get("width", 18))))
        rh = max(1, min(height - ry, int(rbox.get("height", 14))))
        regions[rname] = {"x": rx, "y": ry, "width": rw, "height": rh}

    # Upper crown / hair framing proxy above forehead
    hair_y1 = max(0, y - int(0.28 * h))
    regions.setdefault(
        "hair",
        {
            "x": max(0, x - int(0.08 * w)),
            "y": hair_y1,
            "width": min(width - max(0, x - int(0.08 * w)), int(1.16 * w)),
            "height": max(8, y - hair_y1),
        },
    )

    if extracted_landmarks is None:
        extracted_landmarks = {
            "method": landmark_method,
            "point_count": 5 if landmark_method != "none" else 0,
            "key_points": {
                "forehead_center": [x + w // 2, y + int(0.16 * h)],
                "left_eye_anchor": [x + int(0.32 * w), y + int(0.33 * h)],
                "right_eye_anchor": [x + int(0.68 * w), y + int(0.33 * h)],
                "nose_anchor": [x + w // 2, y + int(0.52 * h)],
                "chin_anchor": [x + w // 2, y + int(0.84 * h)],
            },
        }

    return {
        "detected": True,
        "landmark_method": landmark_method,
        "landmarks": extracted_landmarks,
        "face_box": {"x": x, "y": y, "width": w, "height": h},
        "regions": regions,
        "image_dimensions": {"width": width, "height": height},
    }


def _zone_lab_mean(lab: np.ndarray, box: dict[str, int] | None) -> tuple[float, float, float] | None:
    if not box:
        return None
    h, w = lab.shape[:2]
    x1 = max(0, int(box.get("x", 0)))
    y1 = max(0, int(box.get("y", 0)))
    x2 = min(w, x1 + max(4, int(box.get("width", 16))))
    y2 = min(h, y1 + max(4, int(box.get("height", 16))))
    patch = lab[y1:y2, x1:x2]
    if patch.size == 0:
        return None
    L_val = float(np.mean(patch[:, :, 0]) * (100.0 / 255.0))
    a_val = float(np.mean(patch[:, :, 1]) - 128.0)
    b_val = float(np.mean(patch[:, :, 2]) - 128.0)
    return (L_val, a_val, b_val)


def delta_e_cie76(lab1: tuple[float, float, float], lab2: tuple[float, float, float]) -> float:
    return math.sqrt(
        (lab1[0] - lab2[0]) ** 2
        + (lab1[1] - lab2[1]) ** 2
        + (lab1[2] - lab2[2]) ** 2
    )


def delta_e_ciede2000(
    lab1: tuple[float, float, float], lab2: tuple[float, float, float]
) -> float:
    """Computes perceptual CIEDE2000 colour difference between two CIELAB measurements."""
    L1, a1, b1 = lab1
    L2, a2, b2 = lab2

    C1 = math.hypot(a1, b1)
    C2 = math.hypot(a2, b2)
    C_bar = 0.5 * (C1 + C2)
    C_bar7 = C_bar**7
    G = 0.5 * (1.0 - math.sqrt(C_bar7 / (C_bar7 + 25.0**7))) if C_bar > 0 else 0.0

    a1_p = (1.0 + G) * a1
    a2_p = (1.0 + G) * a2
    C1_p = math.hypot(a1_p, b1)
    C2_p = math.hypot(a2_p, b2)

    h1_p = math.degrees(math.atan2(b1, a1_p)) % 360.0 if (a1_p or b1) else 0.0
    h2_p = math.degrees(math.atan2(b2, a2_p)) % 360.0 if (a2_p or b2) else 0.0

    dL_p = L2 - L1
    dC_p = C2_p - C1_p

    if C1_p * C2_p == 0.0:
        dh_p = 0.0
    else:
        diff = h2_p - h1_p
        if abs(diff) <= 180.0:
            dh_p = diff
        elif diff > 180.0:
            dh_p = diff - 360.0
        else:
            dh_p = diff + 360.0

    dH_p = 2.0 * math.sqrt(C1_p * C2_p) * math.sin(math.radians(dh_p / 2.0))

    L_bar_p = 0.5 * (L1 + L2)
    C_bar_p = 0.5 * (C1_p + C2_p)

    if C1_p * C2_p == 0.0:
        h_bar_p = h1_p + h2_p
    else:
        if abs(h1_p - h2_p) <= 180.0:
            h_bar_p = 0.5 * (h1_p + h2_p)
        elif h1_p + h2_p < 360.0:
            h_bar_p = 0.5 * (h1_p + h2_p + 360.0)
        else:
            h_bar_p = 0.5 * (h1_p + h2_p - 360.0)

    T = (
        1.0
        - 0.17 * math.cos(math.radians(h_bar_p - 30.0))
        + 0.24 * math.cos(math.radians(2.0 * h_bar_p))
        + 0.32 * math.cos(math.radians(3.0 * h_bar_p + 6.0))
        - 0.20 * math.cos(math.radians(4.0 * h_bar_p - 63.0))
    )

    d_theta = 30.0 * math.exp(-(((h_bar_p - 275.0) / 25.0) ** 2))
    C_bar_p7 = C_bar_p**7
    R_C = 2.0 * math.sqrt(C_bar_p7 / (C_bar_p7 + 25.0**7)) if C_bar_p > 0 else 0.0

    L_term = (L_bar_p - 50.0) ** 2
    S_L = 1.0 + (0.015 * L_term) / math.sqrt(20.0 + L_term)
    S_C = 1.0 + 0.045 * C_bar_p
    S_H = 1.0 + 0.015 * C_bar_p * T
    R_T = -math.sin(math.radians(2.0 * d_theta)) * R_C

    return math.sqrt(
        (dL_p / S_L) ** 2
        + (dC_p / S_C) ** 2
        + (dH_p / S_H) ** 2
        + R_T * (dC_p / S_C) * (dH_p / S_H)
    )


def estimate_cielab_and_delta_e(
    lab: np.ndarray,
    bgr: np.ndarray,
    roi: tuple[int, int, int, int] | None,
    face_regions: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Computes deterministic CIELAB L*, a*, b*, Chardon ITA angle, white-balance ratio,
    and inter-zone perceptual Delta-E (CIE76 & CIEDE2000) across facial skin zones.
    """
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

    L_star = float(np.mean(patch_lab[:, :, 0]) * (100.0 / 255.0))
    a_star = float(np.mean(patch_lab[:, :, 1]) - 128.0)
    b_star = float(np.mean(patch_lab[:, :, 2]) - 128.0)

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

    b_mean, g_mean, r_mean = [float(np.mean(patch_bgr[:, :, idx])) for idx in range(3)]
    gray_world_cast = float((r_mean - b_mean) / max(g_mean, 1.0))

    # Inter-zone Delta-E comparison across skin zones (cheek vs forehead / symmetry / T-zone)
    regions_map = (face_regions or {}).get("regions") or {}
    zone_means: dict[str, tuple[float, float, float]] = {}
    for z_name in ("forehead", "left_cheek", "right_cheek", "nose", "chin"):
        m = _zone_lab_mean(lab, regions_map.get(z_name))
        if m is not None:
            zone_means[z_name] = m

    delta_e_pairs: dict[str, float] = {}
    delta_e_00_values: list[float] = []
    if "left_cheek" in zone_means and "forehead" in zone_means:
        de76 = delta_e_cie76(zone_means["left_cheek"], zone_means["forehead"])
        de00 = delta_e_ciede2000(zone_means["left_cheek"], zone_means["forehead"])
        delta_e_pairs["cheek_vs_forehead_de76"] = round(de76, 2)
        delta_e_pairs["cheek_vs_forehead_de00"] = round(de00, 2)
        delta_e_00_values.append(de00)
    if "left_cheek" in zone_means and "right_cheek" in zone_means:
        de00_lr = delta_e_ciede2000(zone_means["left_cheek"], zone_means["right_cheek"])
        delta_e_pairs["left_vs_right_cheek_de00"] = round(de00_lr, 2)
        delta_e_00_values.append(de00_lr)
    if "left_cheek" in zone_means and "chin" in zone_means:
        de00_lc = delta_e_ciede2000(zone_means["left_cheek"], zone_means["chin"])
        delta_e_pairs["cheek_vs_chin_de00"] = round(de00_lc, 2)
        delta_e_00_values.append(de00_lc)

    mean_inter_zone_de00 = (
        round(sum(delta_e_00_values) / len(delta_e_00_values), 2)
        if delta_e_00_values
        else 0.0
    )

    return {
        "L_star": round(L_star, 2),
        "a_star": round(a_star, 2),
        "b_star": round(b_star, 2),
        "ita_angle_deg": round(ita_deg, 2),
        "ita_tone_band": ita_band,
        "white_balance_rb_ratio": round(gray_world_cast, 3),
        "mean_inter_zone_delta_e_00": mean_inter_zone_de00,
        "zone_delta_e": delta_e_pairs,
        "roi_method": "face_box_inner" if roi is not None else "central_frame",
    }
