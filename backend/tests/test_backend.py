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
    assert body["quality_metrics"]["face_detected"] is True
    assert body["face_regions"]["detected"] is True
    assert "L_star" in body["colorimetry_cielab"]
    assert len(body["module_outputs"]) == 10
    assert len(body["recommendations"]["morning_routine"]) >= 2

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
    assert hair_path.exists()
    hair_bytes = hair_path.read_bytes()

    token_a = _make_session_cookie("user-alpha")
    headers = {"x-skinbeauty-session": token_a}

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
