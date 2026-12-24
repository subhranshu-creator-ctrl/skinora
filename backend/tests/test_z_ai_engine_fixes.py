from __future__ import annotations

import io
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch

import httpx
import numpy as np
from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from backend.tests.test_backend import _make_session_cookie, client  # noqa: E402
from app.db.models import UserRecord  # noqa: E402
from app.services.gemini_vision_service import (  # noqa: E402
    _call_gemini_multimodal,
    parse_and_validate_skin_response,
)
from app.services.preprocessing_service import decode_and_normalize_image  # noqa: E402


def _encode_image(mode: str, size: tuple[int, int], fmt: str, exif_orientation: int | None = None) -> bytes:
    arr = np.full((size[1], size[0], 4 if mode == "RGBA" else 3), 185, dtype=np.uint8)
    rng = np.random.default_rng(42)
    noise = rng.integers(-28, 28, size=(size[1], size[0], arr.shape[2]))
    arr = np.clip(arr.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    if mode == "RGBA":
        arr[:, :, 3] = 180
    img = Image.fromarray(arr, mode=mode)
    buf = io.BytesIO()
    if exif_orientation is not None and fmt == "JPEG":
        exif = img.getexif()
        exif[0x0112] = exif_orientation
        img.save(buf, format=fmt, quality=92, exif=exif.tobytes())
    else:
        img.save(buf, format=fmt)
    return buf.getvalue()


def test_preprocessing_formats_exif_rgba_and_resize():
    png_bytes = _encode_image("RGBA", (640, 480), "PNG")
    _, rgb, _, _ = decode_and_normalize_image(png_bytes)
    assert rgb.shape == (480, 640, 3)

    webp_bytes = _encode_image("RGB", (600, 400), "WEBP")
    _, rgb_w, _, _ = decode_and_normalize_image(webp_bytes)
    assert rgb_w.shape == (400, 600, 3)

    exif_jpg = _encode_image("RGB", (800, 500), "JPEG", exif_orientation=6)
    _, rgb_exif, _, _ = decode_and_normalize_image(exif_jpg)
    assert rgb_exif.shape == (800, 500, 3)

    huge_jpg = _encode_image("RGB", (3200, 2000), "JPEG")
    _, rgb_big, _, _ = decode_and_normalize_image(huge_jpg)
    assert max(rgb_big.shape[:2]) == 1600
    assert rgb_big.shape[0] == 1000 and rgb_big.shape[1] == 1600


def test_preprocessing_rejects_corrupted_bytes():
    corrupt_jpg = b"\xff\xd8\xff\xe0\x00\x10JFIF_corrupted_truncated"
    try:
        decode_and_normalize_image(corrupt_jpg)
        assert False, "Expected ValueError on corrupted bytes"
    except ValueError as exc:
        assert "Unable to decode image file safely" in str(exc)


def test_gemini_vision_retries_on_429_and_404_fallback_and_stops_on_401():
    valid_json_text = json.dumps(
        {
            "overall_appearance": "Even cosmetic surface appearance observed.",
            "positive_characteristics": ["Balanced sheen"],
            "main_visible_concerns": ["Mild texture variation"],
            "characteristics": [],
            "region_findings": [],
            "cautious_ingredients": [],
            "practical_habits": ["Daily sunscreen"],
            "consultation_summary": "Summary text.",
        }
    )

    calls = []

    def fake_post(url, json=None, headers=None, timeout=None):  # noqa: A002
        calls.append(url)
        req = httpx.Request("POST", url)
        if "gemini-3.5-flash-lite" in url:
            return httpx.Response(404, request=req, json={"error": {"code": 404}})
        if len([c for c in calls if "gemini-3-flash-preview" in c]) == 1:
            return httpx.Response(429, request=req, headers={"retry-after": "0.1"})
        return httpx.Response(
            200,
            request=req,
            json={"candidates": [{"content": {"parts": [{"text": valid_json_text}]}}]},
        )

    with patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key"}), patch(
        "httpx.post", side_effect=fake_post
    ):
        text, meta = _call_gemini_multimodal(
            prompt="Inspect", image_b64="AAAA", response_schema={}
        )
        assert text is not None
        assert meta.available is True
        assert meta.model_used == "gemini-3-flash-preview"
        assert len(calls) == 3

    auth_calls = []

    def fake_401(url, json=None, headers=None, timeout=None):  # noqa: A002
        auth_calls.append(url)
        return httpx.Response(401, request=httpx.Request("POST", url))

    with patch.dict(os.environ, {"GEMINI_API_KEY": "bad-key"}), patch(
        "httpx.post", side_effect=fake_401
    ):
        text, meta = _call_gemini_multimodal(
            prompt="Inspect", image_b64="AAAA", response_schema={}
        )
        assert text is None
        assert meta.status == "api_error"
        assert len(auth_calls) == 1

    fenced = f"Here is the report:\n```json\n{valid_json_text}\n```"
    parsed = parse_and_validate_skin_response(fenced)
    assert parsed is not None
    assert parsed.consultation_summary == "Summary text."


def test_atomic_db_rollback_preserves_credit_and_diagnostics_rbac():
    cookie = _make_session_cookie("py_atomic_credit_user")
    ent = client.get("/api/auth/entitlements", cookies={"skinbeauty_session": cookie})
    assert ent.status_code == 200
    assert ent.json()["basic_credits"] == 2

    bad_upload = client.post(
        "/api/skin/analyze",
        cookies={"skinbeauty_session": cookie},
        files={"image": ("fake.jpg", b"%PDF-1.4\nnot-an-image", "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert bad_upload.status_code == 400
    assert client.get("/api/auth/entitlements", cookies={"skinbeauty_session": cookie}).json()["basic_credits"] == 2

    blurry = np.full((360, 360, 3), 140, dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(blurry).save(buf, format="JPEG")
    blur_res = client.post(
        "/api/skin/analyze",
        cookies={"skinbeauty_session": cookie},
        files={"image": ("blurry.jpg", buf.getvalue(), "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert blur_res.status_code == 422
    assert client.get("/api/auth/entitlements", cookies={"skinbeauty_session": cookie}).json()["basic_credits"] == 2

    diag_user = client.get("/api/admin/diagnostics", cookies={"skinbeauty_session": cookie})
    assert diag_user.status_code == 403

    with patch(
        "app.api.routes.resolve_authorized_context",
        side_effect=lambda db, ident, claims=None: (
            db.query(UserRecord).filter(UserRecord.external_user_id == "py_atomic_credit_user").first(),
            True,
        ),
    ):
        diag_ceo = client.get("/api/admin/diagnostics", cookies={"skinbeauty_session": cookie})
        assert diag_ceo.status_code == 200
        assert diag_ceo.json()["status"] == "ok"


def test_db_persistence_error_rolls_back_credit_deduction():
    cookie = _make_session_cookie("py_db_rollback_user")
    ent_before = client.get("/api/auth/entitlements", cookies={"skinbeauty_session": cookie})
    assert ent_before.status_code == 200
    assert ent_before.json()["basic_credits"] == 2

    face_bytes = (BACKEND_DIR.parent / "public" / "images" / "ai-face-analysis-preview.jpg").read_bytes()
    with patch("app.api.routes.deduct_user_credit_if_needed", side_effect=RuntimeError("simulated commit failure")):
        res = client.post(
            "/api/skin/analyze",
            cookies={"skinbeauty_session": cookie},
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": "basic", "image_consent": "true"},
        )
        assert res.status_code == 500

    ent_after = client.get("/api/auth/entitlements", cookies={"skinbeauty_session": cookie})
    assert ent_after.status_code == 200
    assert ent_after.json()["basic_credits"] == 2
    history_after = client.get("/api/analysis/history?domain=skin", cookies={"skinbeauty_session": cookie})
    assert history_after.status_code == 200
    assert len(history_after.json()) == 0
