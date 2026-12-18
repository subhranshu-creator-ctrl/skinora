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

<<<<<<< HEAD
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
=======
    token_a = _make_session_cookie("user-hair-tester")
    headers = {"x-skinbeauty-session": token_a}
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8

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


<<<<<<< HEAD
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

    # 3. Normal verified user receives 1 Basic + 1 Advanced credit and hits 403 QUOTA_EXHAUSTED afterward
    normal_headers = {"Authorization": "Bearer a.b.normal_user"}
    ent_norm = client.get("/api/auth/entitlements", headers=normal_headers)
    assert ent_norm.status_code == 200
    assert ent_norm.json()["is_founder"] is False
    assert ent_norm.json()["basic_credits"] == 1
    assert ent_norm.json()["advanced_credits"] == 1

    n1 = client.post(
        "/api/skin/analyze",
        headers=normal_headers,
        files={"image": ("face.jpg", face_bytes, "image/jpeg")},
        data={"tier": "basic", "image_consent": "true", "retain_image": "false"},
    )
    assert n1.status_code == 200
    assert n1.json()["founder_access"] is False
    assert n1.json()["credits_deducted"] == 1

    n2_blocked = client.post(
        "/api/hair/analyze",
        headers=normal_headers,
        files={"image": ("hair.jpg", hair_bytes, "image/jpeg")},
        data={"tier": "basic", "capture_mode": "general_hair", "image_consent": "true", "retain_image": "false"},
    )
    assert n2_blocked.status_code == 403
    assert n2_blocked.json()["detail"]["code"] == "QUOTA_EXHAUSTED"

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
=======
def test_8_supabase_jwt_authentication_and_rejection():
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

        # Normal user receives 1 Basic credit; deducts cleanly on 1st scan and blocks 2nd scan (403)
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

        r1 = client.post(
            "/api/skin/analyze",
            headers=normal_headers,
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": "basic", "image_consent": "true"},
        )
        assert r1.status_code == 200
        client.delete(f"/api/analysis/{r1.json()['analysis_id']}", headers=normal_headers)

        r2 = client.post(
            "/api/skin/analyze",
            headers=normal_headers,
            files={"image": ("face.jpg", face_bytes, "image/jpeg")},
            data={"tier": "basic", "image_consent": "true"},
        )
        assert r2.status_code == 403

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
            # Confirm normal user row never gets founder status
            norm_row = db.scalar(select(UserRecord).where(UserRecord.email == "normal.customer@example.com"))
            assert norm_row is not None and norm_row.plan == "free"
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
    assert dt_body["skin_index"]["scoring_version"] == "skin-index-v1.0.0"
    client.delete(f"/api/analysis/{dt_body['analysis_id']}", headers={"x-skinbeauty-session": _make_session_cookie("user-phase1-darktone")})

    # 4. Full Phase 1 structured outputs + sensitivity safety gating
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
    assert len(adv["dimension_scores"]) == 8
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
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
