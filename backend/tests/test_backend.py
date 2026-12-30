from __future__ import annotations

import io
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from fastapi.testclient import TestClient

# Ensure backend package resolves cleanly
BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Configure isolated test environment BEFORE importing app.main
_tmp_dir = Path(tempfile.mkdtemp(prefix="skinbeauty_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp_dir / 'test_ai.db').as_posix()}"
os.environ["PRIVATE_IMAGE_DIR"] = str(_tmp_dir / "private_images")
os.environ["AUTH_SECRET"] = "test-hmac-secret-at-least-32-chars-long"

from app.core.database import check_db_health, init_db  # noqa: E402
from app.core.security import verify_session_token  # noqa: E402
from app.main import app  # noqa: E402
from app.services.inference_service import inference_service  # noqa: E402
from training.datasets import validate_manifest_csv  # noqa: E402
from training.metrics import (  # noqa: E402
    compute_classification_metrics,
    compute_detection_map,
    compute_regression_mae,
    compute_segmentation_dice_iou,
    evaluate_across_subgroups,
)

import base64  # noqa: E402
import hashlib  # noqa: E402
import hmac  # noqa: E402
import json  # noqa: E402
import time  # noqa: E402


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


def _make_jpeg_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8)).save(buf, format="JPEG", quality=92)
    return buf.getvalue()


init_db()
client = TestClient(app)


def test_1_health_and_database_connection():
    ok, backend_kind = check_db_health()
    assert ok is True
    assert backend_kind == "sqlite"

    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database_connected"] is True
    assert body["total_registered_models"] >= 20
    assert body["ready_models"] == 3  # Only deterministic CV/CIELAB modules


def test_2_model_registry_never_marks_untrained_models_ready():
    res = client.get("/api/models/status")
    assert res.status_code == 200
    data = res.json()
    assert data["production_ready_count"] == 3
    by_name = {m["model_name"]: m for m in data["models"]}

    assert by_name["cielab_skin_tone_analyzer"]["training_status"] == "production_ready"
    assert by_name["opencv_quality_preprocessor"]["training_status"] == "production_ready"
    assert by_name["efficientnet_b2_skin_appearance"]["training_status"] == "training_required"
    assert by_name["unet_resnet34_skin_concerns"]["training_status"] == "training_required"
    assert by_name["bisenet_face_parser"]["training_status"] == "training_required"
    assert by_name["yolo26n_seg_hair_scalp"]["training_status"] == "training_required"
    assert by_name["unet_hair_scalp_seg"]["training_status"] == "training_required"
    assert by_name["efficientnet_b0_hair_condition"]["training_status"] == "training_required"
    assert by_name["yolo26_seg_acne"]["training_status"] == "training_required"
    assert by_name["segformer_b2_hair"]["training_status"] == "training_required"
    assert by_name["resnet50_hair_density"]["training_status"] == "training_required"

    # InferenceService refuses to fake predictions for untrained architectures
    ready, out, note = inference_service.run_onnx_if_ready(
        "yolo26_seg_acne", np.zeros((1, 3, 640, 640), dtype=np.float32)
    )
    assert ready is False
    assert out is None
    assert "training_required" in note


def test_3_auth_required_and_token_verification():
    token_a = _make_session_cookie("user-alpha")
    assert verify_session_token(token_a) == "user-alpha"
    assert verify_session_token("invalid.token") is None

    unauth = client.get("/api/analysis/history")
    assert unauth.status_code == 401


def test_4_invalid_and_poor_quality_image_rejection():
    token_a = _make_session_cookie("user-alpha")
    headers = {"x-skinbeauty-session": token_a}

    # Invalid file bytes (non-image)
    res_bad = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("bad.jpg", b"not-an-image", "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert res_bad.status_code == 400

    # Too dark & uniform (no face, blurry, dark) -> 422 rejection
    dark_img = _make_jpeg_bytes(np.full((400, 400, 3), 8, dtype=np.uint8))
    res_dark = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("dark.jpg", dark_img, "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert res_dark.status_code == 422
    detail = res_dark.json()["detail"]
    assert detail["quality_metrics"]["passed"] is False
    assert len(detail["quality_metrics"]["failure_reasons"]) >= 2


def test_5_skin_analysis_with_real_face_portrait_storage_history_and_authz():
    face_path = PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg"
    assert face_path.exists()
    face_bytes = face_path.read_bytes()

    token_a = _make_session_cookie("user-alpha")
    token_b = _make_session_cookie("user-beta")

    res = client.post(
        "/api/skin/analyze",
        headers={"x-skinbeauty-session": token_a},
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={
            "tier": "advanced",
            "skin_type": "Combination",
            "retain_image": "true",
            "image_consent": "true",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["domain"] == "skin"
    assert body["quality_metrics"]["passed"] is True
    assert isinstance(body["quality_metrics"]["brisque_score"], float)
    assert body["quality_metrics"]["face_detected"] is True
    assert body["face_regions"]["detected"] is True
    for zone in ("forehead", "left_cheek", "right_cheek", "nose", "chin", "eyes", "lips", "hair"):
        assert zone in body["face_regions"]["regions"]
    assert "L_star" in body["colorimetry_cielab"]
    assert "mean_inter_zone_delta_e_00" in body["colorimetry_cielab"]
    assert len(body["module_outputs"]) == 12
    assert len(body["recommendations"]["morning_routine"]) >= 2
    assert len(body["recommendations"]["matched_ingredients"]) >= 1
    assert len(body["recommendations"]["matched_products"]) >= 1

    analysis_id = body["analysis_id"]
    image_id = body["image_id"]

    # Stored image exists privately on disk under user's internal UUID
    saved_matches = list((_tmp_dir / "private_images").rglob(f"{image_id}.jpg"))
    assert len(saved_matches) == 1
    saved_file = saved_matches[0]
    assert saved_file.exists()

    # History visible to User A, hidden from User B
    hist_a = client.get("/api/analysis/history", headers={"x-skinbeauty-session": token_a})
    assert hist_a.status_code == 200
    assert any(item["analysis_record_id"] == analysis_id for item in hist_a.json())

    hist_b = client.get("/api/analysis/history", headers={"x-skinbeauty-session": token_b})
    assert hist_b.status_code == 200
    assert all(item["analysis_record_id"] != analysis_id for item in hist_b.json())

    # Cross-user access denied (404)
    cross_get = client.get(
        f"/api/analysis/{analysis_id}", headers={"x-skinbeauty-session": token_b}
    )
    assert cross_get.status_code == 404

    cross_del = client.delete(
        f"/api/analysis/{analysis_id}", headers={"x-skinbeauty-session": token_b}
    )
    assert cross_del.status_code == 404

    # Owner detail retrieval works
    own_get = client.get(
        f"/api/analysis/{analysis_id}", headers={"x-skinbeauty-session": token_a}
    )
    assert own_get.status_code == 200
    assert own_get.json()["id"] == analysis_id

    # Owner deletion hard-deletes image file & DB record
    own_del = client.delete(
        f"/api/analysis/{analysis_id}", headers={"x-skinbeauty-session": token_a}
    )
    assert own_del.status_code == 200
    assert own_del.json()["deleted"] is True
    assert not saved_file.exists()

    after_del = client.get(
        f"/api/analysis/{analysis_id}", headers={"x-skinbeauty-session": token_a}
    )
    assert after_del.status_code == 404


def test_6_hair_analysis_modes_density_rule_and_recommendations():
    hair_path = PROJECT_ROOT / "public" / "images" / "hair-mapping-3d.jpg"
    face_path = PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg"
    assert hair_path.exists()
    assert face_path.exists()
    hair_bytes = hair_path.read_bytes()
    face_bytes = face_path.read_bytes()

    token_hair = _make_session_cookie("user-hair-beta")
    headers = {"x-skinbeauty-session": token_hair}

    # Face-only portrait submitted to scalp close-up / hair MUST be rejected (422) — never report scalp findings from a face-only photo
    res_face_on_hair = client.post(
        "/api/hair/analyze",
        headers=headers,
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={"tier": "basic", "capture_mode": "scalp_closeup", "image_consent": "true"},
    )
    assert res_face_on_hair.status_code == 422
    assert res_face_on_hair.json()["detail"]["quality_metrics"]["hair_region_visible"] is False

    # General hair mode MUST block hair density estimation
    res_gen = client.post(
        "/api/hair/analyze",
        headers=headers,
        files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
        data={"tier": "basic", "capture_mode": "general_hair", "image_consent": "true"},
    )
    assert res_gen.status_code == 200
    gen_body = res_gen.json()
    assert gen_body["domain"] == "hair"
    assert gen_body["density_allowed"] is False
    assert "scalp_closeup" in gen_body["upload_guidelines"]
    density_mod = next(m for m in gen_body["module_outputs"] if m["module_id"] == "hair_density")
    assert "disabled" in density_mod["note"].lower()

    # Clean up first hair analysis
    client.delete(f"/api/analysis/{gen_body['analysis_id']}", headers=headers)

    # Close-up scalp mode allows density gating when >= 480x480
    res_scalp = client.post(
        "/api/hair/analyze",
        headers=headers,
        files={"image": ("scalp.jpg", hair_bytes, "image/jpeg")},
        data={"tier": "advanced", "capture_mode": "scalp_closeup", "image_consent": "true"},
    )
    assert res_scalp.status_code == 200
    scalp_body = res_scalp.json()
    assert scalp_body["density_allowed"] is True
    assert len(scalp_body["recommendations"]["matched_ingredients"]) >= 1
    assert len(scalp_body["recommendations"]["matched_products"]) >= 1

    # Recommendations endpoint
    rec_res = client.post(
        "/api/recommendations",
        headers=headers,
        json={
            "domain": "hair",
            "hair_type": "Dry or flaky scalp",
            "detected_concerns": ["frizz"],
            "analysis_id": scalp_body["analysis_id"],
        },
    )
    assert rec_res.status_code == 200
    assert len(rec_res.json()["weekly_routine"]) >= 2

    client.delete(f"/api/analysis/{scalp_body['analysis_id']}", headers=headers)


def test_7_training_dataset_validation_and_metrics():
    # Validate metrics math cleanly
    cm_metrics = compute_classification_metrics([0, 1, 1, 2], [0, 1, 0, 2], 3)
    assert cm_metrics["accuracy"] == 0.75
    assert len(cm_metrics["confusion_matrix"]) == 3

    seg_metrics = compute_segmentation_dice_iou(
        np.array([[1, 0], [1, 0]], dtype=np.float32),
        np.array([[1, 0], [0, 0]], dtype=np.float32),
    )
    assert 0.6 <= seg_metrics["dice"] <= 0.7
    assert compute_regression_mae([10.0, 20.0], [12.0, 18.0]) == 2.0
    assert compute_detection_map([1.0, 0.5], [0.5, 1.0]) >= 0.75

    subgroups = evaluate_across_subgroups(
        [0, 1],
        [0, 1],
        [
            {"fitzpatrick_tone": "II", "age_group": "25-34", "hair_type": "wavy", "lighting_condition": "daylight"},
            {"fitzpatrick_tone": "V", "age_group": "35-44", "hair_type": "curly", "lighting_condition": "daylight"},
        ],
        2,
    )
    assert "II" in subgroups["fitzpatrick_tone"]
    assert "V" in subgroups["fitzpatrick_tone"]

    # Reject internet-scraped unreviewed manifests
    bad_csv = _tmp_dir / "bad_manifest.csv"
    bad_csv.write_text(
        "image_path,label,split,dataset_license,expert_reviewed\nx.jpg,0,train,internet,false\n",
        encoding="utf-8",
    )
    try:
        validate_manifest_csv(bad_csv, _tmp_dir)
        assert False, "Should reject internet-scraped dataset"
    except ValueError as err:
        assert "prohibited" in str(err).lower()


def test_8_skin_tones_lighting_delta_e_and_confidence_gating():
    from app.schemas.api import ModuleAnalysisOutput
    from app.services.postprocessing_service import apply_confidence_gate
    from app.services.preprocessing_service import delta_e_ciede2000, estimate_cielab_and_delta_e

    import cv2

    # Different skin tones yield distinct ITA bands + non-zero Delta-E across uneven patches
    light_bgr = np.full((360, 360, 3), (178, 194, 224), dtype=np.uint8)
    deep_bgr = np.full((360, 360, 3), (52, 68, 96), dtype=np.uint8)
    light_lab = cv2.cvtColor(light_bgr, cv2.COLOR_BGR2LAB)
    deep_lab = cv2.cvtColor(deep_bgr, cv2.COLOR_BGR2LAB)

    m_light = estimate_cielab_and_delta_e(light_lab, light_bgr, None)
    m_deep = estimate_cielab_and_delta_e(deep_lab, deep_bgr, None)
    assert m_light["L_star"] > m_deep["L_star"]
    assert m_light["ita_angle_deg"] > m_deep["ita_angle_deg"]
    assert delta_e_ciede2000((75.0, 6.0, 14.0), (40.0, 8.0, 18.0)) > 20.0

    # Low-confidence predictions trigger insufficient-evidence gating
    uncertain = ModuleAnalysisOutput(
        module_id="test_uncertain",
        task="test",
        architecture="TestNet",
        model_status="production_ready",
        executed_mode="trained_model",
        prediction={"class": "example"},
        confidence=0.42,
        note="low conf",
    )
    gated = apply_confidence_gate(uncertain)
    assert gated.executed_mode == "awaiting_trained_weights"
    assert gated.prediction is None
    assert gated.measurable_signals.get("insufficient_evidence") is True
    assert "insufficient visual evidence" in gated.note.lower()


def test_9_founder_email_supabase_verification_and_credit_bypass(monkeypatch):
    from app.core.config import settings

    face_bytes = (PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg").read_bytes()
    hair_bytes = (PROJECT_ROOT / "public" / "images" / "hair-mapping-3d.jpg").read_bytes()

    monkeypatch.setenv("FOUNDER_EMAIL", "founder.verified@example.com")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "test-anon-key")
    monkeypatch.setattr(settings, "founder_email", "founder.verified@example.com")
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_anon_key", "test-anon-key")

    class _FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    token_map = {
        "a.b.verified_founder": {
            "id": "supa-founder-001",
            "email": "Founder.Verified@example.com",
            "email_confirmed_at": "2026-01-01T00:00:00Z",
        },
        "a.b.unverified_founder": {
            "id": "supa-unverified-002",
            "email": "founder.verified@example.com",
            "email_confirmed_at": None,
        },
        "a.b.normal_user": {
            "id": "supa-normal-003",
            "email": "normal.member@example.com",
            "email_confirmed_at": "2026-01-01T00:00:00Z",
        },
    }

    def _fake_httpx_get(url, headers=None, timeout=None):
        auth = (headers or {}).get("Authorization", "")
        tok = auth.replace("Bearer ", "").strip()
        if tok in token_map:
            return _FakeResp(200, token_map[tok])
        return _FakeResp(401, {"error": "unauthorized"})

    import httpx

    monkeypatch.setattr(httpx, "get", _fake_httpx_get)

    # 1. Verified founder gets unlimited access with 0 credit deductions across Basic & Advanced Skin + Hair
    founder_headers = {"Authorization": "Bearer a.b.verified_founder"}
    ent = client.get("/api/auth/entitlements", headers=founder_headers)
    assert ent.status_code == 200
    assert ent.json()["is_founder"] is True
    assert ent.json()["unlimited_access"] is True
    assert ent.json()["subscription_required"] is False

    for tier in ("basic", "advanced", "advanced"):
        r_skin = client.post(
            "/api/skin/analyze",
            headers=founder_headers,
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": tier, "image_consent": "true", "retain_image": "false"},
        )
        assert r_skin.status_code == 200
        assert r_skin.json()["founder_access"] is True
        assert r_skin.json()["credits_deducted"] == 0

    for tier in ("basic", "advanced", "advanced"):
        r_hair = client.post(
            "/api/hair/analyze",
            headers=founder_headers,
            files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
            data={"tier": tier, "capture_mode": "general_hair", "image_consent": "true", "retain_image": "false"},
        )
        assert r_hair.status_code == 200
        assert r_hair.json()["founder_access"] is True
        assert r_hair.json()["credits_deducted"] == 0

    # 2. Unverified account with matching email MUST NOT receive founder privileges
    unverified_headers = {"Authorization": "Bearer a.b.unverified_founder"}
    ent_unv = client.get("/api/auth/entitlements", headers=unverified_headers)
    assert ent_unv.status_code == 200
    assert ent_unv.json()["is_founder"] is False
    assert ent_unv.json()["email_verified"] is False
    assert ent_unv.json()["subscription_required"] is True

    # 3. Normal verified user receives 2 Basic + 2 Advanced credits and hits 403 QUOTA_EXHAUSTED afterward
    normal_headers = {"Authorization": "Bearer a.b.normal_user"}
    ent_norm = client.get("/api/auth/entitlements", headers=normal_headers)
    assert ent_norm.status_code == 200
    assert ent_norm.json()["is_founder"] is False
    assert ent_norm.json()["basic_credits"] == 2
    assert ent_norm.json()["advanced_credits"] == 2

    for _ in range(2):
        n_basic = client.post(
            "/api/skin/analyze",
            headers=normal_headers,
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": "basic", "image_consent": "true", "retain_image": "false"},
        )
        assert n_basic.status_code == 200
        assert n_basic.json()["founder_access"] is False
        assert n_basic.json()["credits_deducted"] == 1

    n2_blocked = client.post(
        "/api/hair/analyze",
        headers=normal_headers,
        files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
        data={"tier": "basic", "capture_mode": "general_hair", "image_consent": "true", "retain_image": "false"},
    )
    assert n2_blocked.status_code == 403
    assert n2_blocked.json()["detail"]["code"] == "QUOTA_EXHAUSTED"

    for _ in range(2):
        n3_adv = client.post(
            "/api/hair/analyze",
            headers=normal_headers,
            files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
            data={"tier": "advanced", "capture_mode": "scalp_closeup", "image_consent": "true", "retain_image": "false"},
        )
        assert n3_adv.status_code == 200
        assert n3_adv.json()["credits_deducted"] == 1

    n4_adv_blocked = client.post(
        "/api/skin/analyze",
        headers=normal_headers,
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={"tier": "advanced", "image_consent": "true", "retain_image": "false"},
    )
    assert n4_adv_blocked.status_code == 403
    assert n4_adv_blocked.json()["detail"]["code"] == "QUOTA_EXHAUSTED"


def test_10_supabase_jwt_authentication_and_rejection():
    import jwt as pyjwt
    from cryptography.hazmat.primitives.asymmetric import rsa

    # Generate ephemeral RSA keypair to verify PyJWKClient / asymmetric JWT path
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    issuer = "https://kjweccrnrldmhbemnbjc.supabase.co/auth/v1"
    now = int(time.time())

    # Valid RS256 Supabase-shaped JWT
    valid_rs256 = pyjwt.encode(
        {
            "sub": "11111111-1111-4111-8111-111111111111",
            "email": "verified@example.com",
            "aud": "authenticated",
            "iss": issuer,
            "iat": now,
            "exp": now + 3600,
        },
        private_key,
        algorithm="RS256",
        headers={"kid": "test-kid-1"},
    )

    class _FakeSigningKey:
        def __init__(self, key):
            self.key = key

    class _FakeJWKClient:
        def get_signing_key_from_jwt(self, _token: str):
            return _FakeSigningKey(public_key)

    from app.core.security import verify_supabase_jwt

    claims = verify_supabase_jwt(
        valid_rs256,
        supabase_url="https://kjweccrnrldmhbemnbjc.supabase.co",
        jwks_client_override=_FakeJWKClient(),  # type: ignore[arg-type]
    )
    assert claims is not None
    assert claims["sub"] == "11111111-1111-4111-8111-111111111111"

    # Reject expired token
    expired_rs256 = pyjwt.encode(
        {
            "sub": "11111111-1111-4111-8111-111111111111",
            "aud": "authenticated",
            "iss": issuer,
            "exp": now - 60,
        },
        private_key,
        algorithm="RS256",
    )
    assert (
        verify_supabase_jwt(
            expired_rs256,
            supabase_url="https://kjweccrnrldmhbemnbjc.supabase.co",
            jwks_client_override=_FakeJWKClient(),  # type: ignore[arg-type]
        )
        is None
    )

    # Reject unsigned alg='none' token
    header_none = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').decode().rstrip("=")
    payload_none = (
        base64.urlsafe_b64encode(
            json.dumps({"sub": "attacker", "aud": "authenticated", "exp": now + 3600}).encode()
        )
        .decode()
        .rstrip("=")
    )
    unsigned_token = f"{header_none}.{payload_none}."
    assert verify_supabase_jwt(unsigned_token) is None

    # End-to-end FastAPI endpoint check with HS256 secret configured
    os.environ["SUPABASE_URL"] = "https://kjweccrnrldmhbemnbjc.supabase.co"
    from app.core.config import settings

    old_secret = settings.supabase_jwt_secret
    settings.supabase_jwt_secret = "super-secret-supabase-jwt-test-key-32bytes"
    try:
        valid_hs256 = pyjwt.encode(
            {
                "sub": "22222222-2222-4222-8222-222222222222",
                "email": "user2@example.com",
                "aud": "authenticated",
                "iss": issuer,
                "exp": now + 3600,
            },
            settings.supabase_jwt_secret,
            algorithm="HS256",
        )
        ok_res = client.get(
            "/api/analysis/history",
            headers={"Authorization": f"Bearer {valid_hs256}"},
        )
        assert ok_res.status_code == 200

        bad_res = client.get(
            "/api/analysis/history",
            headers={"Authorization": f"Bearer {unsigned_token}"},
        )
        assert bad_res.status_code == 401

        tampered = valid_hs256[:-4] + "AAAA"
        tampered_res = client.get(
            "/api/analysis/history",
            headers={"Authorization": f"Bearer {tampered}"},
        )
        assert tampered_res.status_code == 401
    finally:
        settings.supabase_jwt_secret = old_secret


def test_9_founder_unlimited_and_normal_credit_deduction():
    import jwt as pyjwt
    from sqlalchemy import select
    from app.core.config import settings
    from app.core.database import SessionLocal
    from app.db.models import UserRecord
    from app.services.database_service import ensure_and_consume_credit, sync_user_from_nextjs_store

    face_path = PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg"
    hair_path = PROJECT_ROOT / "public" / "images" / "hair-mapping-3d.jpg"
    face_bytes = face_path.read_bytes()
    hair_bytes = hair_path.read_bytes()

    issuer = "https://kjweccrnrldmhbemnbjc.supabase.co/auth/v1"
    now = int(time.time())
    old_secret = settings.supabase_jwt_secret
    settings.supabase_jwt_secret = "super-secret-supabase-jwt-test-key-32bytes"

    try:
        founder_jwt = pyjwt.encode(
            {
                "sub": "99999999-9999-4999-8999-999999999999",
                "email": "jenakanhucharan20@gmail.com",
                "user_metadata": {"full_name": "Founder"},
                "aud": "authenticated",
                "iss": issuer,
                "exp": now + 3600,
            },
            settings.supabase_jwt_secret,
            algorithm="HS256",
        )
        founder_headers = {"Authorization": f"Bearer {founder_jwt}"}

        # Founder runs 2 Advanced Skin scans + 2 Advanced Hair scans (would exceed 1 credit for normal users!)
        for _ in range(2):
            r_skin = client.post(
                "/api/skin/analyze",
                headers=founder_headers,
                files={"image": ("face.jpg", face_bytes, "image/jpeg")},
                data={"tier": "advanced", "image_consent": "true"},
            )
            assert r_skin.status_code == 200
            client.delete(f"/api/analysis/{r_skin.json()['analysis_id']}", headers=founder_headers)

            r_hair = client.post(
                "/api/hair/analyze",
                headers=founder_headers,
                files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
                data={"tier": "advanced", "capture_mode": "scalp_closeup", "image_consent": "true"},
            )
            assert r_hair.status_code == 200
            client.delete(f"/api/analysis/{r_hair.json()['analysis_id']}", headers=founder_headers)

        # Normal user receives 2 Basic + 2 Advanced credits (4 total) tracked independently
        normal_jwt = pyjwt.encode(
            {
                "sub": "33333333-3333-4333-8333-333333333333",
                "email": "normal.customer@example.com",
                "user_metadata": {"full_name": "Normal Customer"},
                "aud": "authenticated",
                "iss": issuer,
                "exp": now + 3600,
            },
            settings.supabase_jwt_secret,
            algorithm="HS256",
        )
        normal_headers = {"Authorization": f"Bearer {normal_jwt}"}

        # Basic tier: 2 scans succeed, 3rd blocked (403); Advanced credits stay intact at 2
        for _ in range(2):
            r_basic = client.post(
                "/api/skin/analyze",
                headers=normal_headers,
                files={"image": ("face.jpg", face_bytes, "image/jpeg")},
                data={"tier": "basic", "image_consent": "true"},
            )
            assert r_basic.status_code == 200
            client.delete(f"/api/analysis/{r_basic.json()['analysis_id']}", headers=normal_headers)

        r_basic_3 = client.post(
            "/api/skin/analyze",
            headers=normal_headers,
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": "basic", "image_consent": "true"},
        )
        assert r_basic_3.status_code == 403

        with SessionLocal() as db:
            norm_mid = db.scalar(select(UserRecord).where(UserRecord.email == "normal.customer@example.com"))
            assert norm_mid is not None
            assert norm_mid.basic_credits == 0
            assert norm_mid.advanced_credits == 2

        # Advanced tier: 2 scans succeed independently even with 0 Basic credits; 3rd blocked (403)
        for _ in range(2):
            r_adv = client.post(
                "/api/skin/analyze",
                headers=normal_headers,
                files={"image": ("face.jpg", face_bytes, "image/jpeg")},
                data={"tier": "advanced", "image_consent": "true"},
            )
            assert r_adv.status_code == 200
            client.delete(f"/api/analysis/{r_adv.json()['analysis_id']}", headers=normal_headers)

        r_adv_3 = client.post(
            "/api/skin/analyze",
            headers=normal_headers,
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": "advanced", "image_consent": "true"},
        )
        assert r_adv_3.status_code == 403

        # Existing legacy Free user migration (consumed previous 1 Basic, 0 Advanced -> gets 1 Basic + 2 Advanced)
        from app.services.database_service import migrate_free_plan_credits

        with SessionLocal() as db:
            legacy_user = UserRecord(
                external_user_id="66666666-6666-4666-8666-666666666666",
                email="legacy.free@example.com",
                full_name="Legacy Free",
                plan="free",
                basic_credits=0,
                advanced_credits=1,
                free_allowance_version=1,
            )
            db.add(legacy_user)
            db.commit()

            migrated_count = migrate_free_plan_credits(db)
            assert migrated_count >= 1
            migrated_again = migrate_free_plan_credits(db)
            assert migrated_again == 0

            reloaded_legacy = db.scalar(select(UserRecord).where(UserRecord.email == "legacy.free@example.com"))
            assert reloaded_legacy is not None
            assert reloaded_legacy.basic_credits == 1
            assert reloaded_legacy.advanced_credits == 2
            assert reloaded_legacy.free_allowance_version == 2

        # Paid subscriber retains purchased benefits and never gets downgraded or founder privileges
        with SessionLocal() as db:
            paid = sync_user_from_nextjs_store(
                db,
                "44444444-4444-4444-8444-444444444444",
                claims={"email": "paid.customer@example.com", "user_metadata": {"full_name": "Paid"}},
            )
            paid.plan = "premium"
            paid.basic_credits = 40
            paid.advanced_credits = 25
            db.commit()

            paid_reloaded = sync_user_from_nextjs_store(
                db,
                "44444444-4444-4444-8444-444444444444",
                claims={"email": "paid.customer@example.com"},
            )
            assert paid_reloaded.plan == "premium"
            assert paid_reloaded.basic_credits == 40
            ok, remaining = ensure_and_consume_credit(db, user=paid_reloaded, tier="advanced", deduct=True)
            assert ok is True
            assert remaining == 24
            # Confirm normal user row never gets founder/premium status
            norm_row = db.scalar(select(UserRecord).where(UserRecord.email == "normal.customer@example.com"))
            assert norm_row is not None and norm_row.plan == "free"

        # CEO account (skinbeauty.support@gmail.com) gets automatic unlimited Premium access across Skin, Hair & PDF
        ceo_jwt = pyjwt.encode(
            {
                "sub": "88888888-8888-4888-8888-888888888888",
                "email": "skinbeauty.support@gmail.com",
                "user_metadata": {"full_name": "Skinbeauty CEO"},
                "aud": "authenticated",
                "iss": issuer,
                "exp": now + 3600,
            },
            settings.supabase_jwt_secret,
            algorithm="HS256",
        )
        ceo_headers = {"Authorization": f"Bearer {ceo_jwt}"}

        for scan_tier in ("basic", "advanced"):
            r_ceo_skin = client.post(
                "/api/skin/analyze",
                headers=ceo_headers,
                files={"image": ("face.jpg", face_bytes, "image/jpeg")},
                data={"tier": scan_tier, "image_consent": "true"},
            )
            assert r_ceo_skin.status_code == 200
            skin_id = r_ceo_skin.json()["analysis_id"]

            r_ceo_pdf = client.get(f"/api/analysis/{skin_id}/pdf", headers=ceo_headers)
            assert r_ceo_pdf.status_code == 200
            assert r_ceo_pdf.headers.get("content-type", "").startswith("application/pdf")

            client.delete(f"/api/analysis/{skin_id}", headers=ceo_headers)

            r_ceo_hair = client.post(
                "/api/hair/analyze",
                headers=ceo_headers,
                files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
                data={"tier": scan_tier, "capture_mode": "scalp_closeup", "image_consent": "true"},
            )
            assert r_ceo_hair.status_code == 200
            client.delete(f"/api/analysis/{r_ceo_hair.json()['analysis_id']}", headers=ceo_headers)

        with SessionLocal() as db:
            ceo_row = db.scalar(select(UserRecord).where(UserRecord.email == "skinbeauty.support@gmail.com"))
            assert ceo_row is not None
            assert ceo_row.plan == "premium"
            assert ceo_row.basic_credits == 999999
            assert ceo_row.advanced_credits == 999999

            # Client-supplied spoofed metadata must never grant CEO/Founder privileges to another email
            spoof = sync_user_from_nextjs_store(
                db,
                "77777777-7777-4777-8777-777777777777",
                claims={
                    "email": "attacker@example.com",
                    "user_metadata": {"full_name": "Attacker", "plan": "premium", "isCeo": True},
                },
            )
            assert spoof.plan == "free"
            assert spoof.basic_credits == 2
            assert spoof.advanced_credits == 2
    finally:
        settings.supabase_jwt_secret = old_secret


def test_10_phase1_skin_index_dimensions_regions_and_unavailability_gating():
    face_path = PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg"
    assert face_path.exists()
    face_bytes = face_path.read_bytes()

    import cv2

    bgr_orig = cv2.imread(str(face_path))
    assert bgr_orig is not None

    # 1. Multiple faces check -> must reject cleanly (422)
    h_f, w_f = bgr_orig.shape[:2]
    side_by_side = np.hstack([bgr_orig, bgr_orig])
    multi_bytes = _make_jpeg_bytes(cv2.cvtColor(side_by_side, cv2.COLOR_BGR2RGB))

    token_u = _make_session_cookie("user-phase1-checks")
    headers = {"x-skinbeauty-session": token_u}

    res_multi = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("multi.jpg", multi_bytes, "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert res_multi.status_code == 422
    assert "multiple faces" in res_multi.json()["detail"]["quality_metrics"]["failure_reasons"][0].lower()

    # 2. Warm white-balance cast -> passes quality gate, MUST withhold redness_appearance honestly
    warm_bgr = bgr_orig.copy().astype(np.float32)
    warm_bgr[:, :, 2] = np.clip(warm_bgr[:, :, 2] * 1.45, 0, 255)
    warm_bgr[:, :, 0] = np.clip(warm_bgr[:, :, 0] * 0.45, 0, 255)
    warm_bytes = _make_jpeg_bytes(cv2.cvtColor(warm_bgr.astype(np.uint8), cv2.COLOR_BGR2RGB))
    res_warm = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("warm.jpg", warm_bytes, "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert res_warm.status_code == 200
    warm_body = res_warm.json()
    dims_by_id = {d["dimension_id"]: d for d in warm_body["dimension_scores"]}
    red_dim = dims_by_id["redness_appearance"]
    assert red_dim["available"] is False
    assert red_dim["score"] is None
    assert "white-balance" in (red_dim["unavailable_reason"] or "").lower()
    client.delete(f"/api/analysis/{warm_body['analysis_id']}", headers=headers)

    # 3. Darker skin-tone simulation keeps skin-tone-invariant scoring fair & avoids false collapse
    lab_dark = cv2.cvtColor(bgr_orig, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_dark[:, :, 0] = np.clip(lab_dark[:, :, 0] * 0.62, 32, 255)
    bgr_dark_tone = cv2.cvtColor(lab_dark.astype(np.uint8), cv2.COLOR_LAB2BGR)
    dark_tone_bytes = _make_jpeg_bytes(cv2.cvtColor(bgr_dark_tone, cv2.COLOR_BGR2RGB))
    res_dark_tone = client.post(
        "/api/skin/analyze",
        headers={"x-skinbeauty-session": _make_session_cookie("user-phase1-darktone")},
        files={"image": ("darktone.jpg", dark_tone_bytes, "image/jpeg")},
        data={"tier": "advanced", "image_consent": "true"},
    )
    assert res_dark_tone.status_code == 200
    dt_body = res_dark_tone.json()
    assert dt_body["skin_index"]["available"] is True
    assert dt_body["skin_index"]["score"] >= 50.0
    assert dt_body["skin_index"]["scoring_version"] == "skin-index-v2.0.0"
    client.delete(f"/api/analysis/{dt_body['analysis_id']}", headers={"x-skinbeauty-session": _make_session_cookie("user-phase1-darktone")})

    # 4. Full Phase 1 structured outputs (10 metrics, landmarks, methodology, uncertainty) + sensitivity safety gating
    profile_payload = json.dumps(
        {
            "skin_type": "Combination",
            "sensitivity": "High / Reactive",
            "primary_goal": "Redness & barrier balance",
            "current_routine": "Minimal",
            "ingredient_sensitivities": ["Salicylic Acid / BHAs", "Retinoids", "Vitamin C"],
            "product_reactions": "Stinging from exfoliating acids",
        }
    )
    res_adv = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={
            "tier": "advanced",
            "skin_type": "Combination",
            "skin_profile_json": profile_payload,
            "image_consent": "true",
        },
    )
    assert res_adv.status_code == 200
    adv = res_adv.json()
    assert adv["skin_index"]["available"] is True
    assert 0 <= adv["skin_index"]["score"] <= 100
    assert len(adv["dimension_scores"]) == 10
    dim_ids = {d["dimension_id"] for d in adv["dimension_scores"]}
    assert "surface_shine" in dim_ids
    assert "fine_lines_appearance" in dim_ids
    assert adv["scoring_methodology"]["version"] == "skin-index-v2.0.0"
    assert abs(sum(adv["scoring_methodology"]["weights"].values()) - 1.0) < 0.01
    assert adv["face_regions"]["landmarks"]["point_count"] >= 5
    assert len(adv["region_assessments"]) == 8

    # 5. Stateless OpenCV /api/skin/cv-inspect returns 10 metrics without charging credits
    res_cv = client.post(
        "/api/skin/cv-inspect",
        headers=headers,
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
    )
    assert res_cv.status_code == 200
    cv_body = res_cv.json()
    assert len(cv_body["dimension_scores"]) == 10
    assert cv_body["face_regions"]["detected"] is True
    assert cv_body["scoring_methodology"]["version"] == "skin-index-v2.0.0"
    assert len(adv["region_assessments"]) == 8
    region_ids = {r["region_id"] for r in adv["region_assessments"]}
    assert region_ids == {
        "forehead",
        "nose",
        "left_cheek",
        "right_cheek",
        "chin",
        "left_under_eye",
        "right_under_eye",
        "jawline",
    }
    assert len(adv["ingredient_guidance"]) == 8
    ing_by_id = {i["ingredient_id"]: i for i in adv["ingredient_guidance"]}
    assert ing_by_id["salicylic_acid"]["avoid_due_to_sensitivity"] is True
    assert ing_by_id["retinoids"]["avoid_due_to_sensitivity"] is True
    assert ing_by_id["niacinamide"]["avoid_due_to_sensitivity"] is False
    assert len(adv["recommendations"]["morning_steps"]) == 4
    assert len(adv["recommendations"]["evening_steps"]) == 4
    assert len(adv["plan_30_days"]) == 4
    client.delete(f"/api/analysis/{adv['analysis_id']}", headers=headers)


def test_11_basic_vs_advanced_tier_and_progress_comparison_and_pdf():
    face_path = PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg"
    face_bytes = face_path.read_bytes()

    token_p = _make_session_cookie("user-phase1-progress")
    token_other = _make_session_cookie("user-phase1-other")
    headers = {"x-skinbeauty-session": token_p}

    # First scan: Basic tier
    r1 = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("scan1.jpg", face_bytes, "image/jpeg")},
        data={"tier": "basic", "image_consent": "true"},
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert len(b1["structured_concerns"]) <= 3
    assert b1["plan_30_days"] == []
    assert b1["progress_comparison"] is None

    # Basic user cannot export PDF (403)
    pdf_basic = client.get(f"/api/analysis/{b1['analysis_id']}/pdf", headers=headers)
    assert pdf_basic.status_code == 403

    # Second scan: Advanced tier -> unlocks comparison + 30-day plan + PDF
    r2 = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("scan2.jpg", face_bytes, "image/jpeg")},
        data={"tier": "advanced", "image_consent": "true"},
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["progress_comparison"] is not None
    assert b2["progress_comparison"]["previous_analysis_id"] == b1["analysis_id"]
    assert len(b2["plan_30_days"]) == 4

    # PDF generation succeeds for owner
    pdf_ok = client.get(f"/api/analysis/{b2['analysis_id']}/pdf", headers=headers)
    assert pdf_ok.status_code == 200
    assert "application/pdf" in pdf_ok.headers["content-type"]
    assert pdf_ok.content.startswith(b"%PDF-")

    # Another user gets 404 on PDF
    pdf_other = client.get(
        f"/api/analysis/{b2['analysis_id']}/pdf",
        headers={"x-skinbeauty-session": token_other},
    )
    assert pdf_other.status_code == 404

    client.delete(f"/api/analysis/{b1['analysis_id']}", headers=headers)
    client.delete(f"/api/analysis/{b2['analysis_id']}", headers=headers)


def test_12_gemini_vision_malformed_and_api_failure_and_hair_scores(monkeypatch):
    import httpx
    from app.services import gemini_vision_service as gv

    # 1. Malformed / schema-invalid JSON never crashes or fabricates outputs
    assert gv.parse_and_validate_skin_response("{invalid json") is None
    assert gv.parse_and_validate_hair_response("{invalid json") is None
    assert gv.parse_and_validate_skin_response('{"overall_appearance": 42}') is None

    # 2. HTTP / Timeout handling never leaks key or crashes
    monkeypatch.setenv("GEMINI_API_KEY", "secret-dummy-test-key-xyz")

    def _timeout_post(*args, **kwargs):
        raise httpx.ReadTimeout("simulated timeout")

    monkeypatch.setattr(httpx, "post", _timeout_post)
    sample_bgr = np.full((520, 520, 3), 130, dtype=np.uint8)
    payload_timeout, meta_timeout = gv.analyze_skin_with_gemini_vision(
        bgr=sample_bgr, profile=None, quality_summary="Quality=Good", tier="basic"
    )
    assert payload_timeout is None
    assert meta_timeout.available is False
    assert meta_timeout.status == "timeout"
    assert "secret-dummy-test-key-xyz" not in meta_timeout.notice

    class _FakeResp:
        def __init__(self, status_code: int, body: dict):
            self.status_code = status_code
            self._body = body

        def json(self):
            return self._body

    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FakeResp(503, {"error": "down"}))
    payload_err, meta_err = gv.analyze_hair_with_gemini_vision(
        bgr=sample_bgr, capture_mode="general_hair", quality_summary="Quality=Good", hair_type="Wavy", hair_goals=None, tier="basic"
    )
    assert payload_err is None
    assert meta_err.available is False
    assert meta_err.status == "api_error"

    # 3. Valid mocked Gemini Skin + Hair Vision structured JSON
    skin_vision_json = {
        "overall_appearance": "Balanced skin clarity with subtle mid-facial shine.",
        "positive_characteristics": ["Even cheek tone transitions", "Calm outer jawline"],
        "main_visible_concerns": ["Mild T-zone surface shine", "Mild under-eye shadowing"],
        "characteristics": [
            {
                "characteristic_id": "surface_shine",
                "label": "Surface Shine",
                "status": "observed",
                "assessment": "Mild sebum sheen along nasal bridge.",
                "confidence": "high",
                "supporting_evidence": "Specular highlight along nose and central forehead",
            }
        ],
        "region_findings": [
            {
                "region_id": "forehead",
                "observations": ["Mild central shine"],
                "detected_concerns": ["Surface shine"],
                "severity": "mild",
                "confidence": "high",
                "basis": "observed",
                "suggested_care": "Use lightweight niacinamide gel moisturizer.",
            },
            {
                "region_id": "nose",
                "observations": ["Visible nasal pores with light shine"],
                "detected_concerns": ["Pore prominence"],
                "severity": "mild",
                "confidence": "moderate",
                "basis": "observed",
                "suggested_care": "Apply gentle BHA 1-2x weekly on nose.",
            },
        ],
        "cautious_ingredients": ["Avoid layering high-percentage scrubs with retinoids."],
        "practical_habits": ["Change pillowcases twice weekly.", "Apply broad-spectrum SPF daily."],
        "consultation_summary": "Cosmetic observation notes mild T-zone shine while cheeks appear balanced.",
    }
    hair_vision_json = {
        "overall_appearance": "Medium-coarse hair lengths showing mild surface frizz.",
        "positive_characteristics": ["Uniform wave pattern", "Minimal visible breakage at mid-lengths"],
        "main_visible_concerns": ["Mild outer length dryness"],
        "characteristics": [
            {
                "characteristic_id": "hair_texture",
                "label": "Hair Texture & Strand Uniformity",
                "status": "observed",
                "assessment": "Wavy strands with mild surface halo frizz.",
                "confidence": "high",
                "supporting_evidence": "High-contrast strand edges along outer silhouette",
            },
            {
                "characteristic_id": "visible_density",
                "label": "Visible Hair Density",
                "status": "not_enough_image_information",
                "assessment": "Not enough image information from full-length framing.",
                "confidence": "unavailable",
                "supporting_evidence": "Non-closeup capture",
            },
        ],
        "daily_care_suggestions": ["Detangle gently from ends upward with wide-tooth comb."],
        "washing_guidance": ["Focus gentle surfactant cleanser on scalp rather than lengths."],
        "scalp_care_suggestions": ["Avoid tight high-tension styles at the temples."],
        "recommended_ingredient_categories": ["Panthenol & glycerin humectants", "Lightweight squalane"],
        "cautious_ingredients_or_habits": ["Avoid high heat without heat protectant."],
        "practical_habits": ["Use microfiber towel to reduce friction."],
        "consultation_summary": "Visible lengths suggest focusing on moisture retention and low-friction detangling.",
    }

    def _smart_gemini_post(url, json=None, timeout=None, headers=None):
        prompt_text = json["contents"][0]["parts"][1]["text"]
        chosen = hair_vision_json if "hair & scalp consultant" in prompt_text.lower() else skin_vision_json
        return _FakeResp(
            200,
            {"candidates": [{"content": {"parts": [{"text": __import__("json").dumps(chosen)}]}}]},
        )

    monkeypatch.setattr(httpx, "post", _smart_gemini_post)

    # Use dedicated test user tokens within Free 2+2 allowance to verify credit integrity too
    skin_headers = {"x-skinbeauty-session": _make_session_cookie("vision-skin-tester")}
    hair_headers = {"x-skinbeauty-session": _make_session_cookie("vision-hair-tester")}
    face_bytes = (PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg").read_bytes()

    skin_res = client.post(
        "/api/skin/analyze",
        headers=skin_headers,
        files={"image": ("vision_skin.jpg", face_bytes, "image/jpeg")},
        data={
            "tier": "advanced",
            "skin_profile_json": '{"age_range":"25-34","skin_type":"Combination","hair_goals":"Reduce frizz"}',
            "image_consent": "true",
        },
    )
    assert skin_res.status_code == 200
    sbody = skin_res.json()
    assert sbody["vision_status"]["available"] is True
    assert sbody["vision_status"]["status"] == "success"
    assert sbody["quality_metrics"]["quality_status"] in {"Good", "Acceptable"}
    assert sbody["surface_shine_assessment"] is not None
    assert sbody["skin_consultation"] is not None
    assert len(sbody["detailed_findings"]) >= 7
    assert any(r["region_id"] == "forehead" and "Mild central shine" in r["observations"] for r in sbody["region_assessments"])

    # Create high-texture crisp synthetic hair/scalp test photo (>= 600x600)
    rng = np.random.default_rng(7)
    hair_arr = np.zeros((640, 640, 3), dtype=np.uint8)
    hair_arr[:, :] = [148, 128, 110]
    for x in range(10, 630, 8):
        cv2_color = (58, 45, 36) if x % 16 == 0 else (92, 74, 58)
        hair_arr[20:620, x : x + 2] = cv2_color
    noise = rng.integers(-14, 15, size=hair_arr.shape, dtype=np.int16)
    hair_arr = np.clip(hair_arr.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    hair_bytes = _make_jpeg_bytes(hair_arr)

    h1_res = client.post(
        "/api/hair/analyze",
        headers=hair_headers,
        files={"image": ("general_hair.jpg", hair_bytes, "image/jpeg")},
        data={
            "tier": "advanced",
            "capture_mode": "general_hair",
            "hair_type": "Wavy",
            "hair_goals": "Reduce frizz and support scalp comfort",
            "image_consent": "true",
        },
    )
    assert h1_res.status_code == 200
    h1 = h1_res.json()
    assert h1["vision_status"]["available"] is True
    assert h1["density_allowed"] is False
    scores_by_id = {s["metric_id"]: s for s in h1["hair_scores"]}
    assert scores_by_id["visible_density"]["available"] is False
    assert scores_by_id["visible_density"]["score"] is None
    assert "Not enough image information" in scores_by_id["visible_density"]["unavailable_reason"]
    assert scores_by_id["hair_texture"]["available"] is True
    assert h1["hair_consultation"] is not None
    assert len(h1["detailed_findings"]) >= 6

    # Second general_hair scan triggers Hair progress_comparison + stored retrieval check
    h2_res = client.post(
        "/api/hair/analyze",
        headers=hair_headers,
        files={"image": ("general_hair_2.jpg", hair_bytes, "image/jpeg")},
        data={"tier": "advanced", "capture_mode": "general_hair", "image_consent": "true"},
    )
    assert h2_res.status_code == 200
    h2 = h2_res.json()
    assert h2["progress_comparison"] is not None
    assert h2["progress_comparison"]["previous_analysis_id"] == h1["analysis_id"]

    # Scalp closeup (using Basic credit on same user) unlocks visible_density score
    h3_res = client.post(
        "/api/hair/analyze",
        headers=hair_headers,
        files={"image": ("scalp_closeup.jpg", hair_bytes, "image/jpeg")},
        data={"tier": "basic", "capture_mode": "scalp_closeup", "image_consent": "true"},
    )
    assert h3_res.status_code == 200
    h3 = h3_res.json()
    assert h3["density_allowed"] is True
    h3_scores = {s["metric_id"]: s for s in h3["hair_scores"]}
    assert h3_scores["visible_density"]["available"] is True
    assert h3_scores["visible_density"]["score"] is not None

    # Persisted GET /api/analysis/{id} returns enriched skin + hair fields cleanly
    det_skin = client.get(f"/api/analysis/{sbody['analysis_id']}", headers=skin_headers)
    assert det_skin.status_code == 200
    assert det_skin.json()["skin_consultation"] is not None
    det_hair = client.get(f"/api/analysis/{h2['analysis_id']}", headers=hair_headers)
    assert det_hair.status_code == 200
    assert det_hair.json()["hair_consultation"] is not None
    assert len(det_hair.json()["hair_scores"]) >= 4

    client.delete(f"/api/analysis/{sbody['analysis_id']}", headers=skin_headers)
    for aid in (h1["analysis_id"], h2["analysis_id"], h3["analysis_id"]):
        client.delete(f"/api/analysis/{aid}", headers=hair_headers)


def test_13_official_pdf_ceo_verification_and_single_photo_visible_hair(monkeypatch, tmp_path):
    face_bytes = (PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg").read_bytes()
    headers = {"x-skinbeauty-session": _make_session_cookie("official-report-tester")}

    r = client.post(
        "/api/skin/analyze",
        headers=headers,
        files={"image": ("portrait.jpg", face_bytes, "image/jpeg")},
        data={"tier": "advanced", "retain_image": "true", "image_consent": "true"},
    )
    assert r.status_code == 200
    body = r.json()

    # 1. Image quality score & single-photo visible hair assessment + 6 required regions
    assert 0 <= body["quality_metrics"]["image_quality_score"] <= 100
    vh = body["visible_hair_assessment"]
    assert vh is not None
    assert "single uploaded face photograph" in vh["single_photo_scope_note"].lower()
    assert len(vh["findings"]) >= 4

    regions_by_id = {reg["region_id"]: reg for reg in body["region_assessments"]}
    for required_zone in ("forehead", "nose", "left_cheek", "right_cheek", "chin", "jawline"):
        assert required_zone in regions_by_id
        assert regions_by_id[required_zone]["severity_label"] in {
            "None",
            "Mild",
            "Moderate",
            "Prominent",
            "Not assessable",
        }

    # 2. Routine steps include observation linkage, characteristics, frequency
    am_steps = body["recommendations"]["morning_steps"]
    pm_steps = body["recommendations"]["evening_steps"]
    assert len(am_steps) >= 3
    assert len(pm_steps) >= 3
    assert all(s["identified_observation"] and s["product_characteristics"] and s["frequency_of_use"] for s in am_steps)
    assert all(s["identified_observation"] and s["product_characteristics"] and s["frequency_of_use"] for s in pm_steps)

    # 3. Digital verification metadata stored consistently on response + DB detail
    ceo = body["ceo_verification"]
    assert ceo is not None
    assert ceo["report_title"] == "Official AI Report Verification"
    assert ceo["issued_by"] == "Skinbeauty4u AI analysis system"
    assert ceo["authorized_by"] is None
    assert ceo["verified_by"] == "Subhranshu Sekhar"
    assert ceo["designation"] == "Chief Executive Officer"
    assert ceo["organization"] == "Skinbeauty4u"
    assert ceo["report_id"] == body["analysis_id"]
    assert ceo["verification_code"].startswith("SB4U-")
    assert ceo["signature_asset_available"] is True

    # 4. Multi-page PDF export includes cover, photo thumbnail, and CEO verification page
    pdf_res = client.get(f"/api/analysis/{body['analysis_id']}/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert "application/pdf" in pdf_res.headers["content-type"]
    assert pdf_res.content.startswith(b"%PDF-")
    assert len(pdf_res.content) > 10000

    # Also test automatic signature asset pickup when CEO_SIGNATURE_PATH is supplied
    sig_file = tmp_path / "ceo_sig.png"
    sig_arr = np.full((80, 240, 3), 245, dtype=np.uint8)
    sig_arr[35:45, 20:220] = [41, 39, 33]
    Image.fromarray(sig_arr).save(sig_file, format="PNG")
    monkeypatch.setenv("CEO_SIGNATURE_PATH", str(sig_file))
    pdf_signed = client.get(f"/api/analysis/{body['analysis_id']}/pdf", headers=headers)
    assert pdf_signed.status_code == 200
    assert pdf_signed.content.startswith(b"%PDF-")
    monkeypatch.delenv("CEO_SIGNATURE_PATH", raising=False)

    # 5. Server-side report verification endpoint confirms authenticity without leaking PII
    v_ok = client.get(
        f"/api/reports/verify/{body['analysis_id']}?code={ceo['verification_code']}"
    )
    assert v_ok.status_code == 200
    v_body = v_ok.json()
    assert v_body["verified"] is True
    assert v_body["code_valid"] is True
    assert v_body["report_title"] == "Official AI Report Verification"
    assert v_body["issued_by"] == "Skinbeauty4u AI analysis system"
    assert v_body["authorized_by"] is None
    assert v_body["verified_by"] == "Subhranshu Sekhar"
    assert v_body["report_status"] == "System Generated"
    assert "email" not in v_body

    v_bad = client.get(f"/api/reports/verify/{body['analysis_id']}?code=SB4U-INVALIDCODE000")
    assert v_bad.status_code == 200
    assert v_bad.json()["verified"] is False
    assert v_bad.json()["code_valid"] is False

    v_missing = client.get("/api/reports/verify/00000000-0000-0000-0000-000000000000")
    assert v_missing.status_code == 404

    # 6. User isolation & missing photo resilience: another user gets 404; retain_image=false still renders PDF
    other_headers = {"x-skinbeauty-session": _make_session_cookie("other-user-pdf-check")}
    cross_pdf = client.get(f"/api/analysis/{body['analysis_id']}/pdf", headers=other_headers)
    assert cross_pdf.status_code == 404

    no_retain = client.post(
        "/api/skin/analyze",
        headers=other_headers,
        files={"image": ("portrait.jpg", face_bytes, "image/jpeg")},
        data={"tier": "advanced", "retain_image": "false", "image_consent": "true"},
    )
    assert no_retain.status_code == 200
    no_ret_id = no_retain.json()["analysis_id"]
    pdf_no_img = client.get(f"/api/analysis/{no_ret_id}/pdf", headers=other_headers)
    assert pdf_no_img.status_code == 200
    assert pdf_no_img.content.startswith(b"%PDF-")

    client.delete(f"/api/analysis/{body['analysis_id']}", headers=headers)
    client.delete(f"/api/analysis/{no_ret_id}", headers=other_headers)


def test_16_nextjs_credit_authority_prevents_double_deduction_and_rejects_spoof():
    import base64
    import hashlib
    import hmac
    from app.core.security import _resolve_auth_secret

    face_path = PROJECT_ROOT / "public" / "images" / "ai-face-analysis-preview.jpg"
    face_bytes = face_path.read_bytes()

    token = _make_session_cookie("proxy-authority-user")
    secret = _resolve_auth_secret()
    authority = "nextjs-supabase"
    valid_sig = (
        base64.urlsafe_b64encode(
            hmac.new(secret.encode("utf-8"), authority.encode("utf-8"), hashlib.sha256).digest()
        )
        .decode("ascii")
        .rstrip("=")
    )

    # 1. Verified Next.js proxy CV-enrichment header skips local FastAPI deduction (Supabase handles deduction)
    r_proxied = client.post(
        "/api/skin/analyze",
        headers={
            "x-skinbeauty-session": token,
            "x-skinbeauty-credit-authority": authority,
            "x-skinbeauty-credit-sig": valid_sig,
        },
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={"tier": "basic", "retain_image": "false", "image_consent": "true"},
    )
    assert r_proxied.status_code == 200
    assert r_proxied.json()["credits_deducted"] == 0
    assert r_proxied.json()["credits_remaining"]["basic_credits"] == 2
    client.delete(f"/api/analysis/{r_proxied.json()['analysis_id']}", headers={"x-skinbeauty-session": token})

    # 2. Spoofed credit-authority header with invalid signature MUST still deduct
    r_spoof = client.post(
        "/api/skin/analyze",
        headers={
            "x-skinbeauty-session": token,
            "x-skinbeauty-credit-authority": authority,
            "x-skinbeauty-credit-sig": "invalid-forged-signature",
        },
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={"tier": "basic", "retain_image": "false", "image_consent": "true"},
    )
    assert r_spoof.status_code == 200
    assert r_spoof.json()["credits_deducted"] == 1
    assert r_spoof.json()["credits_remaining"]["basic_credits"] == 1
    client.delete(f"/api/analysis/{r_spoof.json()['analysis_id']}", headers={"x-skinbeauty-session": token})
