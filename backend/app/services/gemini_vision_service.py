from __future__ import annotations

import base64
import json
import logging
import os
from typing import Any, Literal

import cv2
import httpx
import numpy as np
from pydantic import BaseModel, Field, ValidationError

from app.schemas.api import GeminiVisionMeta, HairCaptureMode, SkinProfileContext

logger = logging.getLogger("skinbeauty.gemini_vision")

# Verified official Google Gemini API model identifiers supporting multimodal image + JSON schema output
OFFICIAL_GEMINI_VISION_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite-preview",
    "gemini-3.8-flash",
    "gemini-flash-latest",
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-2.0-flash",
)


class GeminiCharacteristicItem(BaseModel):
    characteristic_id: str
    label: str
    status: Literal["observed", "estimated", "not_assessable", "not_enough_image_information"]
    assessment: str
    confidence: Literal["high", "moderate", "low", "unavailable"]
    supporting_evidence: str


class GeminiSkinRegionItem(BaseModel):
    region_id: Literal[
        "forehead",
        "nose",
        "left_cheek",
        "right_cheek",
        "chin",
        "jawline",
        "left_under_eye",
        "right_under_eye",
    ]
    observations: list[str] = Field(default_factory=list)
    detected_concerns: list[str] = Field(default_factory=list)
    severity: Literal["none_noted", "mild", "moderate", "notable", "insufficient_evidence"]
    confidence: Literal["high", "moderate", "low", "unavailable"]
    basis: Literal["observed", "estimated", "not_assessable", "not_enough_image_information"]
    suggested_care: str


class GeminiSkinVisionPayload(BaseModel):
    overall_appearance: str
    positive_characteristics: list[str] = Field(default_factory=list)
    main_visible_concerns: list[str] = Field(default_factory=list)
    characteristics: list[GeminiCharacteristicItem] = Field(default_factory=list)
    region_findings: list[GeminiSkinRegionItem] = Field(default_factory=list)
    cautious_ingredients: list[str] = Field(default_factory=list)
    practical_habits: list[str] = Field(default_factory=list)
    consultation_summary: str


class GeminiHairVisionPayload(BaseModel):
    overall_appearance: str
    positive_characteristics: list[str] = Field(default_factory=list)
    main_visible_concerns: list[str] = Field(default_factory=list)
    characteristics: list[GeminiCharacteristicItem] = Field(default_factory=list)
    daily_care_suggestions: list[str] = Field(default_factory=list)
    washing_guidance: list[str] = Field(default_factory=list)
    scalp_care_suggestions: list[str] = Field(default_factory=list)
    recommended_ingredient_categories: list[str] = Field(default_factory=list)
    cautious_ingredients_or_habits: list[str] = Field(default_factory=list)
    practical_habits: list[str] = Field(default_factory=list)
    consultation_summary: str


def _candidate_models() -> list[str]:
    override = os.environ.get("GEMINI_MODEL", "").strip().removeprefix("models/")
    models = list(OFFICIAL_GEMINI_VISION_MODELS)
    if override and override in OFFICIAL_GEMINI_VISION_MODELS:
        return [override, *[m for m in models if m != override]]
    if override and override.startswith("gemini-"):
        return [override, *models]
    return models


def _prepare_gemini_jpeg_b64(bgr: np.ndarray, max_edge: int = 1280) -> str:
    h, w = bgr.shape[:2]
    scale = min(1.0, float(max_edge) / float(max(h, w)))
    resized = (
        cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        if scale < 1.0
        else bgr
    )
    ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    if not ok:
        raise ValueError("Unable to prepare photograph for vision analysis.")
    return base64.b64encode(buf.tobytes()).decode("ascii")


def _format_profile_context(profile: SkinProfileContext | None) -> str:
    if profile is None:
        return "User-provided profile: None supplied. Do not assume unprovided personal details."
    parts: list[str] = []
    if profile.gender in {"male", "female"}:
        parts.append(
            f"Saved user gender context: {profile.gender} "
            "(contextual background only — use solely where biologically or cosmetically relevant to "
            "visible surface characteristics, facial hair/shaving friction, or care routine suitability; "
            "NEVER diagnose hormonal/medical conditions or assume skin type solely from gender)."
        )
    if profile.age_range:
        parts.append(f"Age range: {profile.age_range}")
    if profile.skin_type:
        parts.append(f"Self-reported skin type: {profile.skin_type}")
    if profile.hair_type:
        parts.append(f"Self-reported hair type: {profile.hair_type}")
    if profile.sensitivity:
        parts.append(f"Self-reported sensitivity: {profile.sensitivity}")
    if profile.primary_goal:
        parts.append(f"Primary goal: {profile.primary_goal}")
    if profile.hair_goals:
        parts.append(f"Hair goal: {profile.hair_goals}")
    if profile.current_routine:
        parts.append(f"Existing routine: {profile.current_routine}")
    if profile.ingredient_sensitivities:
        parts.append(f"Known ingredient sensitivities: {', '.join(profile.ingredient_sensitivities)}")
    if profile.product_reactions:
        parts.append(f"Prior product reactions: {profile.product_reactions}")
    return "\n".join(parts) if parts else "User-provided profile: None supplied."


def _skin_response_schema() -> dict[str, Any]:
    char_schema = {
        "type": "OBJECT",
        "properties": {
            "characteristic_id": {"type": "STRING"},
            "label": {"type": "STRING"},
            "status": {
                "type": "STRING",
                "enum": ["observed", "estimated", "not_assessable", "not_enough_image_information"],
            },
            "assessment": {"type": "STRING"},
            "confidence": {
                "type": "STRING",
                "enum": ["high", "moderate", "low", "unavailable"],
            },
            "supporting_evidence": {"type": "STRING"},
        },
        "required": [
            "characteristic_id",
            "label",
            "status",
            "assessment",
            "confidence",
            "supporting_evidence",
        ],
    }
    region_schema = {
        "type": "OBJECT",
        "properties": {
            "region_id": {
                "type": "STRING",
                "enum": [
                    "forehead",
                    "nose",
                    "left_cheek",
                    "right_cheek",
                    "chin",
                    "jawline",
                    "left_under_eye",
                    "right_under_eye",
                ],
            },
            "observations": {"type": "ARRAY", "items": {"type": "STRING"}},
            "detected_concerns": {"type": "ARRAY", "items": {"type": "STRING"}},
            "severity": {
                "type": "STRING",
                "enum": ["none_noted", "mild", "moderate", "notable", "insufficient_evidence"],
            },
            "confidence": {
                "type": "STRING",
                "enum": ["high", "moderate", "low", "unavailable"],
            },
            "basis": {
                "type": "STRING",
                "enum": ["observed", "estimated", "not_assessable", "not_enough_image_information"],
            },
            "suggested_care": {"type": "STRING"},
        },
        "required": [
            "region_id",
            "observations",
            "detected_concerns",
            "severity",
            "confidence",
            "basis",
            "suggested_care",
        ],
    }
    return {
        "type": "OBJECT",
        "properties": {
            "overall_appearance": {"type": "STRING"},
            "positive_characteristics": {"type": "ARRAY", "items": {"type": "STRING"}},
            "main_visible_concerns": {"type": "ARRAY", "items": {"type": "STRING"}},
            "characteristics": {"type": "ARRAY", "items": char_schema},
            "region_findings": {"type": "ARRAY", "items": region_schema},
            "cautious_ingredients": {"type": "ARRAY", "items": {"type": "STRING"}},
            "practical_habits": {"type": "ARRAY", "items": {"type": "STRING"}},
            "consultation_summary": {"type": "STRING"},
        },
        "required": [
            "overall_appearance",
            "positive_characteristics",
            "main_visible_concerns",
            "characteristics",
            "region_findings",
            "cautious_ingredients",
            "practical_habits",
            "consultation_summary",
        ],
    }


def _hair_response_schema() -> dict[str, Any]:
    char_schema = _skin_response_schema()["properties"]["characteristics"]
    return {
        "type": "OBJECT",
        "properties": {
            "overall_appearance": {"type": "STRING"},
            "positive_characteristics": {"type": "ARRAY", "items": {"type": "STRING"}},
            "main_visible_concerns": {"type": "ARRAY", "items": {"type": "STRING"}},
            "characteristics": char_schema,
            "daily_care_suggestions": {"type": "ARRAY", "items": {"type": "STRING"}},
            "washing_guidance": {"type": "ARRAY", "items": {"type": "STRING"}},
            "scalp_care_suggestions": {"type": "ARRAY", "items": {"type": "STRING"}},
            "recommended_ingredient_categories": {"type": "ARRAY", "items": {"type": "STRING"}},
            "cautious_ingredients_or_habits": {"type": "ARRAY", "items": {"type": "STRING"}},
            "practical_habits": {"type": "ARRAY", "items": {"type": "STRING"}},
            "consultation_summary": {"type": "STRING"},
        },
        "required": [
            "overall_appearance",
            "positive_characteristics",
            "main_visible_concerns",
            "characteristics",
            "daily_care_suggestions",
            "washing_guidance",
            "scalp_care_suggestions",
            "recommended_ingredient_categories",
            "cautious_ingredients_or_habits",
            "practical_habits",
            "consultation_summary",
        ],
    }


def _extract_json_text(raw_text: str) -> Any:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        cleaned = cleaned.strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        if start == -1:
            raise
        depth = 0
        in_str = False
        esc = False
        for idx in range(start, len(cleaned)):
            ch = cleaned[idx]
            if esc:
                esc = False
                continue
            if ch == "\\" and in_str:
                esc = True
                continue
            if ch == '"':
                in_str = not in_str
                continue
            if not in_str:
                if ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0:
                        return json.loads(cleaned[start : idx + 1])
        raise


def parse_and_validate_skin_response(raw_text: str) -> GeminiSkinVisionPayload | None:
    try:
        parsed = _extract_json_text(raw_text)
        return GeminiSkinVisionPayload.model_validate(parsed)
    except (json.JSONDecodeError, ValidationError, ValueError, TypeError):
        return None


def parse_and_validate_hair_response(raw_text: str) -> GeminiHairVisionPayload | None:
    try:
        parsed = _extract_json_text(raw_text)
        return GeminiHairVisionPayload.model_validate(parsed)
    except (json.JSONDecodeError, ValidationError, ValueError, TypeError):
        return None


def _extract_non_thought_text(data: dict[str, Any]) -> str:
    candidates = data.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return ""
    parts = (candidates[0].get("content") or {}).get("parts") or []
    texts = [
        p["text"]
        for p in parts
        if isinstance(p, dict) and not p.get("thought") and isinstance(p.get("text"), str)
    ]
    return "\n".join(texts).strip()


def _call_gemini_multimodal(
    *,
    prompt: str,
    image_b64: str,
    response_schema: dict[str, Any],
    timeout_seconds: float = 28.0,
) -> tuple[str | None, GeminiVisionMeta]:
    import time

    api_key = os.environ.get("GEMINI_API_KEY", "").lstrip("\ufeff").strip()
    if not api_key:
        return None, GeminiVisionMeta(
            available=False,
            model_used=None,
            status="unconfigured",
            notice="Gemini Vision enrichment is not configured on the server; displaying deterministic CV measurements only.",
        )

    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inlineData": {"mimeType": "image/jpeg", "data": image_b64}},
                    {"text": prompt},
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.15,
            "maxOutputTokens": 8192,
            "responseMimeType": "application/json",
            "responseSchema": response_schema,
        },
    }

    last_status = "api_error"
    for model in _candidate_models():
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        }
        for attempt in range(3):
            try:
                res = httpx.post(url, json=payload, headers=headers, timeout=timeout_seconds)
                if res.status_code == 404:
                    break
                if res.status_code in (400, 401, 403):
                    logger.warning("Gemini Vision non-retryable HTTP %s on model=%s", res.status_code, model)
                    return None, GeminiVisionMeta(
                        available=False,
                        model_used=model,
                        status="api_error",
                        notice="Gemini Vision provider rejected the request credentials or format; displaying deterministic CV telemetry only.",
                    )
                if res.status_code in {429, 500, 502, 503, 504}:
                    last_status = "api_error"
                    if attempt < 2:
                        headers_obj = getattr(res, "headers", None)
                        retry_hdr = headers_obj.get("retry-after") if headers_obj else None
                        try:
                            wait_s = min(6.0, max(0.5, float(retry_hdr))) if retry_hdr else min(4.0, 0.6 * (2**attempt))
                        except ValueError:
                            wait_s = min(4.0, 0.6 * (2**attempt))
                        time.sleep(wait_s)
                        continue
                    break
                if res.status_code != 200:
                    logger.warning("Gemini Vision HTTP %s on model=%s", res.status_code, model)
                    last_status = "api_error"
                    break
                data = res.json()
                text = _extract_non_thought_text(data)
                if not text:
                    last_status = "malformed_response"
                    break
                return text, GeminiVisionMeta(
                    available=True,
                    model_used=model,
                    status="success",
                    notice=f"Visual observations enriched via Gemini ({model}) alongside deterministic CV telemetry.",
                )
            except httpx.TimeoutException:
                logger.warning("Gemini Vision timeout on model=%s attempt=%s", model, attempt + 1)
                last_status = "timeout"
                if attempt < 2:
                    time.sleep(min(3.0, 0.6 * (2**attempt)))
                    continue
                break
            except Exception as exc:
                logger.warning("Gemini Vision request error on model=%s: %s", model, type(exc).__name__)
                last_status = "api_error"
                if attempt < 2:
                    time.sleep(0.6 * (2**attempt))
                    continue
                break

    return None, GeminiVisionMeta(
        available=False,
        model_used=None,
        status=last_status,  # type: ignore[arg-type]
        notice="Gemini Vision model unavailable or temporarily throttled; displaying verified visual telemetry only.",
    )


def analyze_skin_with_gemini_vision(
    *,
    bgr: np.ndarray,
    profile: SkinProfileContext | None,
    quality_summary: str,
    tier: str,
) -> tuple[GeminiSkinVisionPayload | None, GeminiVisionMeta]:
    image_b64 = _prepare_gemini_jpeg_b64(bgr)
    prompt = (
        "You are Skinbeauty4u's cosmetic AI visual skin & visible hair consultant analyzing ONE SINGLE UPLOADED FACE PHOTOGRAPH.\n"
        "STRICT SAFETY, SCOPE & HONESTY RULES:\n"
        "1. NEVER diagnose medical skin/hair conditions or claim physiological measurements.\n"
        "2. A single photograph CANNOT establish actual skin hydration level or whether the skin barrier is intact. NEVER write 'adequately moisturised', 'skin barrier is intact', or physiological hydration/barrier diagnoses. Describe ONLY visible surface traits (e.g., surface sheen, matte areas, dry-looking flaking cues, redness, uneven tone).\n"
        "3. You have ONLY this single face photograph. NEVER pretend you inspected separate scalp, crown, or back-of-head photos.\n"
        "4. Do NOT invent findings when lighting, framing, or resolution do not support them — set status='not_assessable' and confidence='unavailable'.\n"
        "5. Distinguish direct visible observations ('observed') from cosmetic estimates ('estimated') and unassessable traits ('not_assessable').\n"
        "6. Include characteristics with IDs:\n"
        "   Skin: skin_tone_unevenness, surface_shine, visible_pigmentation_dark_spots, visible_blemishes, visible_texture, pore_appearance, redness_indicators, under_eye_appearance, dry_or_oily_zones.\n"
        "   Visible Hair from same photo (only if visible, else status='not_assessable'): facial_hair, visible_hair_color_texture, frontal_hairline_appearance, apparent_frontal_hair_coverage.\n"
        "7. Inspect facial regions independently: forehead, nose, left_cheek, right_cheek, chin, jawline (plus left_under_eye, right_under_eye). Only report concerns clearly supported by the image.\n"
        "8. If saved user gender is provided, use it only where scientifically relevant to visible surface assessment and product formulation guidance; never assume a skin condition, skin type, hormonal state, or medical diagnosis based solely on gender.\n"
        f"Analysis Depth Tier: {tier}\n"
        f"Measured Image Quality Summary: {quality_summary}\n"
        f"{_format_profile_context(profile)}\n"
    )
    raw_text, meta = _call_gemini_multimodal(
        prompt=prompt,
        image_b64=image_b64,
        response_schema=_skin_response_schema(),
    )
    if not raw_text:
        return None, meta
    validated = parse_and_validate_skin_response(raw_text)
    if validated is None:
        logger.warning("Gemini Skin Vision returned malformed JSON/schema")
        return None, GeminiVisionMeta(
            available=False,
            model_used=meta.model_used,
            status="malformed_response",
            notice="Gemini Vision output failed schema validation; showing verified CV telemetry only.",
        )
    return validated, meta


def analyze_hair_with_gemini_vision(
    *,
    bgr: np.ndarray,
    capture_mode: HairCaptureMode,
    hair_type: str | None,
    hair_goals: str | None,
    tier: str,
    quality_summary: str,
) -> tuple[GeminiHairVisionPayload | None, GeminiVisionMeta]:
    image_b64 = _prepare_gemini_jpeg_b64(bgr)
    prompt = (
        "You are Skinbeauty4u's cosmetic AI hair & scalp consultant. Inspect ONLY clearly visible hair/scalp cosmetic characteristics.\n"
        "STRICT RULES:\n"
        "1. NEVER diagnose hair loss, alopecia, or scalp diseases.\n"
        "2. Do NOT claim accurate hair density from ordinary portraits or general_hair photos: if capture_mode != 'scalp_closeup', set visible_hair_density status='not_enough_image_information'.\n"
        "3. Include characteristics with IDs: visible_hair_density, hairline_appearance, scalp_visibility, hair_texture, visible_dryness_or_frizz, hair_condition, scalp_characteristics, capture_mode_notes.\n"
        "4. Explain differences between general hair photos and close-up scalp photos under capture_mode_notes.\n"
        f"Capture Mode: {capture_mode}\n"
        f"Analysis Depth Tier: {tier}\n"
        f"Measured Image Quality Summary: {quality_summary}\n"
        f"User Hair Type: {hair_type or 'Not provided'}\n"
        f"User Hair Goals: {hair_goals or 'Not provided'}\n"
    )
    raw_text, meta = _call_gemini_multimodal(
        prompt=prompt,
        image_b64=image_b64,
        response_schema=_hair_response_schema(),
    )
    if not raw_text:
        return None, meta
    validated = parse_and_validate_hair_response(raw_text)
    if validated is None:
        logger.warning("Gemini Hair Vision returned malformed JSON/schema")
        return None, GeminiVisionMeta(
            available=False,
            model_used=meta.model_used,
            status="malformed_response",
            notice="Gemini Vision output failed schema validation; showing verified CV telemetry only.",
        )
    return validated, meta
