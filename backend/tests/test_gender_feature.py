from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import os
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

_tmp_dir = Path(tempfile.mkdtemp(prefix="sb4u_gender_pytest_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp_dir / 'test_gender.db').as_posix()}"
os.environ["PRIVATE_IMAGE_DIR"] = str(_tmp_dir / "private_images")
os.environ["AUTH_SECRET"] = "test-hmac-secret-at-least-32-chars-long"

from app.core.database import SessionLocal, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.api import (  # noqa: E402
    SkinProfileContext,
    UserProfileUpdateRequest,
    UserRegistrationRequest,
)
from app.services import database_service, gemini_vision_service  # noqa: E402


def _make_session_cookie(user_id: str) -> str:
    payload = json.dumps({"uid": user_id, "exp": int(time.time()) + 3600}).encode("utf-8")
    encoded = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    digest = hmac.new(
        os.environ["AUTH_SECRET"].encode("utf-8"),
        encoded.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    sig = base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")
    return f"{encoded}.{sig}"


def _make_valid_jpeg() -> bytes:
    arr = np.full((320, 320, 3), 155, dtype=np.uint8)
    arr[80:240, 80:240, 0] = 175
    arr[100:220, 100:220, 1] = 138
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="JPEG", quality=92)
    return buf.getvalue()


init_db()
client = TestClient(app)


def test_pydantic_gender_schemas_enforce_male_or_female():
    ok_reg = UserRegistrationRequest(
        full_name="Riya Kapoor",
        email="riya.kapoor@example.com",
        gender="female",
    )
    assert ok_reg.gender == "female"

    with pytest.raises(ValidationError):
        UserRegistrationRequest(
            full_name="Missing Gender",
            email="missing@example.com",
        )  # type: ignore[call-arg]

    with pytest.raises(ValidationError):
        UserRegistrationRequest(
            full_name="Bad Gender",
            email="bad@example.com",
            gender="other",  # type: ignore[arg-type]
        )

    with pytest.raises(ValidationError):
        UserProfileUpdateRequest(gender="male", user_id="spoof-other")  # type: ignore[call-arg]

    profile_ctx = SkinProfileContext(skin_type="Oily", gender="male")
    assert profile_ctx.gender == "male"


def test_auth_register_and_profile_endpoints_persist_and_protect_gender():
    # Missing gender -> 422
    bad_reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "No Gender",
            "email": "no.gender@example.com",
        },
    )
    assert bad_reg.status_code == 422

    # Invalid gender -> 422
    bad_val = client.post(
        "/api/auth/register",
        json={
            "full_name": "Wrong Gender",
            "email": "wrong.gender@example.com",
            "gender": "unspecified",
        },
    )
    assert bad_val.status_code == 422

    # Valid male registration
    reg_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Vikram Singh",
            "email": "vikram.singh@example.com",
            "gender": "male",
        },
    )
    assert reg_res.status_code == 201
    reg_body = reg_res.json()
    ext_id = reg_body["external_user_id"]
    assert reg_body["gender"] == "male"
    assert reg_body["email"] == "vikram.singh@example.com"
    assert reg_body["requires_gender_completion"] is False

    # Unauthenticated profile access -> 401
    unauth_profile = client.get("/api/profile")
    assert unauth_profile.status_code == 401

    # Authenticated profile read & update
    cookies = {"skinbeauty_session": _make_session_cookie(ext_id)}
    get_res = client.get("/api/profile", cookies=cookies)
    assert get_res.status_code == 200
    assert get_res.json()["gender"] == "male"

    patch_invalid = client.patch(
        "/api/profile",
        cookies=cookies,
        json={"gender": "other"},
    )
    assert patch_invalid.status_code == 422

    patch_ok = client.patch(
        "/api/profile",
        cookies=cookies,
        json={"full_name": "Vikram S.", "gender": "female"},
    )
    assert patch_ok.status_code == 200
    assert patch_ok.json()["gender"] == "female"
    assert patch_ok.json()["full_name"] == "Vikram S."


def test_skin_analyze_uses_trusted_db_gender_and_ignores_client_spoof(monkeypatch):
    from app.schemas.api import GeminiVisionMeta

    with SessionLocal() as db:
        male_user = database_service.register_user_with_gender(
            db,
            external_user_id="pytest-male-user",
            email="pytest.male@example.com",
            full_name="Pytest Male",
            gender="male",
        )
        male_ext_id = male_user.external_user_id
        legacy_user = database_service.sync_user_from_nextjs_store(
            db,
            external_user_id="pytest-legacy-supabase",
            claims={"email": "legacy.sb@example.com"},
        )
        assert legacy_user.gender is None

    captured_prompts: list[str] = []

    def fake_gemini_call(*, prompt: str, **_kwargs):
        captured_prompts.append(prompt)
        return None, GeminiVisionMeta(
            available=False,
            model_used=None,
            status="unconfigured",
            notice="Mocked Gemini call in pytest",
        )

    monkeypatch.setattr(
        gemini_vision_service,
        "_call_gemini_multimodal",
        fake_gemini_call,
    )

    jpeg_bytes = (BACKEND_DIR.parent / "public" / "images" / "ai-face-analysis-preview.jpg").read_bytes()
    cookies = {"skinbeauty_session": _make_session_cookie(male_ext_id)}

    # Send spoofed gender="female" inside skin_profile_json — backend MUST use male_user.gender == "male"
    res = client.post(
        "/api/skin/analyze",
        cookies=cookies,
        files={"image": ("face.jpg", jpeg_bytes, "image/jpeg")},
        data={
            "tier": "basic",
            "skin_type": "Oily",
            "image_consent": "true",
            "skin_profile_json": json.dumps({"gender": "female", "skin_type": "Oily"}),
        },
    )
    assert res.status_code == 200
    assert len(captured_prompts) == 1
    assert "Saved user gender context: male" in captured_prompts[0]
    assert "Saved user gender context: female" not in captured_prompts[0]
    assert "NEVER diagnose" in captured_prompts[0]

    # Direct context formatter test for female profile
    ctx_female = gemini_vision_service._format_profile_context(
        SkinProfileContext(gender="female", skin_type="Balanced")
    )
    assert "Saved user gender context: female" in ctx_female
    assert "NEVER diagnose" in ctx_female
