from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import is_founder_email
from app.db.models import (
    AnalysisHistoryRecord,
    AnalysisImageRecord,
    HairAnalysisRecord,
    ModelVersionRecord,
    RecommendationRecord,
    SkinAnalysisRecord,
    UserConsentRecord,
    UserRecord,
)
from app.registry.model_registry import get_registered_models
from app.schemas.api import RoutinePlan


def seed_model_versions(db: Session) -> None:
    """Syncs centralized ModelRegistry entries into `model_versions` table."""
    for entry in get_registered_models():
        existing = db.scalar(
            select(ModelVersionRecord).where(
                ModelVersionRecord.model_name == entry.model_name,
                ModelVersionRecord.version == entry.version,
            )
        )
        if existing is None:
            db.add(
                ModelVersionRecord(
                    model_name=entry.model_name,
                    architecture=entry.architecture,
                    domain=entry.domain,
                    task=entry.task,
                    version=entry.version,
                    weights_path=entry.weights_path,
                    dataset_used=entry.dataset_used,
                    training_status=entry.training_status,
                    deployment_status=entry.deployment_status,
                    evaluation_metrics=entry.evaluation_metrics,
                )
            )
        else:
            existing.training_status = entry.training_status
            existing.deployment_status = entry.deployment_status
            existing.evaluation_metrics = entry.evaluation_metrics
            existing.weights_path = entry.weights_path
    db.commit()


def sync_user_from_nextjs_store(
    db: Session,
    external_user_id: str,
<<<<<<< HEAD
    *,
    email_override: str | None = None,
    email_verified: bool = False,
) -> UserRecord:
    """
    Ensures the authenticated SKINBEAUTY user exists in the PostgreSQL/SQLite `users` table
    using the exact user identity stored by Next.js `.data/skinbeauty-store.json` or Supabase JWT.
=======
    claims: dict[str, Any] | None = None,
) -> UserRecord:
    """
    Ensures the authenticated SKINBEAUTY user exists once in the `users` table.
    Uses verified Supabase JWT claims + `.data/skinbeauty-store.json` without creating duplicates,
    preserving existing paid plans/credits, and granting Founder privileges strictly to FOUNDER_EMAIL.
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
    """
    claim_email = ""
    claim_name = ""
    if isinstance(claims, dict):
        raw_email = claims.get("email")
        if isinstance(raw_email, str):
            claim_email = raw_email.strip().lower()
        meta = claims.get("user_metadata")
        if isinstance(meta, dict):
            raw_name = meta.get("full_name") or meta.get("name")
            if isinstance(raw_name, str):
                claim_name = raw_name.strip()

    user = db.scalar(
        select(UserRecord).where(UserRecord.external_user_id == external_user_id)
    )
    store_data: dict[str, Any] = {}
    store_path = Path(settings.next_store_file)
    if store_path.exists():
        try:
            raw = json.loads(store_path.read_text(encoding="utf-8"))
            for item in raw.get("users", []):
                if item.get("id") == external_user_id or (
                    claim_email and str(item.get("email", "")).strip().lower() == claim_email
                ):
                    store_data = item
                    break
        except Exception:
            pass

    email = (
<<<<<<< HEAD
        email_override.strip().lower()
        if email_override
        else (store_data.get("email") or f"{external_user_id}@local.skinbeauty")
    )
    full_name = store_data.get("name") or "SKINBEAUTY Member"
=======
        claim_email
        or str(store_data.get("email") or "").strip().lower()
        or f"{external_user_id}@local.skinbeauty"
    )
    full_name = claim_name or store_data.get("name") or "SKINBEAUTY Member"
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
    concerns = store_data.get("concerns") or {}
    founder = is_founder_email(email)

    if user is None and email:
        # Match existing account by verified email so no duplicate user row is created
        user = db.scalar(select(UserRecord).where(UserRecord.email == email))
        if user is not None:
            user.external_user_id = external_user_id

    if user is None:
<<<<<<< HEAD
        existing_by_email = db.scalar(
            select(UserRecord).where(UserRecord.email == email)
        )
        if existing_by_email is not None:
            if email_verified:
                existing_by_email.external_user_id = external_user_id
                db.commit()
                db.refresh(existing_by_email)
                return existing_by_email
            # Never let an unverified account collide with or hijack an existing user's email
            email = f"{external_user_id}@unverified.skinbeauty"

=======
        resolved_plan = "founder" if founder else (store_data.get("plan") or "free")
        default_basic = 999999 if founder else int(store_data.get("basicCredits", 1))
        default_adv = 999999 if founder else int(store_data.get("advancedCredits", 1))
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
        user = UserRecord(
            external_user_id=external_user_id,
            email=email,
            full_name=full_name,
            plan=resolved_plan,
            basic_credits=default_basic,
            advanced_credits=default_adv,
            skin_type=concerns.get("skinType"),
            hair_type=concerns.get("hairType"),
            primary_goal=concerns.get("primaryGoal"),
            concern_notes=concerns.get("notes"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
<<<<<<< HEAD
        if store_data or email_override:
            if email != user.email:
                conflict = db.scalar(
                    select(UserRecord).where(
                        UserRecord.email == email,
                        UserRecord.id != user.id,
                    )
                )
                if conflict is None:
                    user.email = email
            if store_data:
                user.full_name = full_name
=======
        dirty = False
        if email and user.email != email:
            user.email = email
            dirty = True
        if full_name and user.full_name != full_name:
            user.full_name = full_name
            dirty = True
        if founder and user.plan != "founder":
            user.plan = "founder"
            user.basic_credits = 999999
            user.advanced_credits = 999999
            dirty = True
        elif store_data:
            if store_data.get("plan") and store_data.get("plan") != "free":
                user.plan = store_data["plan"]
                dirty = True
            if "basicCredits" in store_data:
                user.basic_credits = int(store_data["basicCredits"])
                dirty = True
            if "advancedCredits" in store_data:
                user.advanced_credits = int(store_data["advancedCredits"])
                dirty = True
            if concerns:
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
                user.skin_type = concerns.get("skinType") or user.skin_type
                user.hair_type = concerns.get("hairType") or user.hair_type
                user.primary_goal = concerns.get("primaryGoal") or user.primary_goal
                user.concern_notes = concerns.get("notes") or user.concern_notes
<<<<<<< HEAD
=======
                dirty = True
        if dirty:
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
            db.commit()
            db.refresh(user)
    return user


<<<<<<< HEAD
def check_user_credit_or_bypass(
    user: UserRecord,
    *,
    tier: str,
    is_founder: bool,
) -> tuple[bool, int | None]:
    """
    Checks whether the user can execute the requested analysis tier.
    Verified founder accounts bypass credit & subscription checks completely.
    Normal accounts follow `basic_credits` and `advanced_credits` quotas.
    """
    if is_founder:
        return True, None
    remaining = user.advanced_credits if tier == "advanced" else user.basic_credits
    return remaining > 0, remaining


def deduct_user_credit_if_needed(
    db: Session,
    user: UserRecord,
    *,
    tier: str,
    is_founder: bool,
) -> dict[str, Any]:
    """
    Deducts 1 tier credit for normal accounts after successful analysis.
    Never deducts credits for a verified founder account.
    """
    if is_founder:
        return {
            "founder_access": True,
            "unlimited": True,
            "credits_deducted": 0,
            "basic_credits": "unlimited",
            "advanced_credits": "unlimited",
            "plan": "founder",
        }

    if tier == "advanced":
        user.advanced_credits = max(0, int(user.advanced_credits) - 1)
    else:
        user.basic_credits = max(0, int(user.basic_credits) - 1)
    db.commit()
    db.refresh(user)
    return {
        "founder_access": False,
        "unlimited": False,
        "credits_deducted": 1,
        "basic_credits": int(user.basic_credits),
        "advanced_credits": int(user.advanced_credits),
        "plan": user.plan,
    }
=======
def ensure_and_consume_credit(
    db: Session, *, user: UserRecord, tier: str, deduct: bool = False
) -> tuple[bool, int]:
    """Checks credit eligibility; Founder bypasses limits and deductions."""
    if is_founder_email(user.email):
        return True, 999999
    current = user.advanced_credits if tier == "advanced" else user.basic_credits
    if current <= 0:
        return False, 0
    if deduct:
        if tier == "advanced":
            user.advanced_credits = max(0, user.advanced_credits - 1)
            current = user.advanced_credits
        else:
            user.basic_credits = max(0, user.basic_credits - 1)
            current = user.basic_credits
        db.commit()
        db.refresh(user)
    return True, current
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8


def record_user_consent(
    db: Session,
    *,
    user_id: str,
    image_processing_consent: bool,
    image_retention_consent: bool,
    retention_days: int,
    ip_hash: str | None,
) -> UserConsentRecord:
    consent = UserConsentRecord(
        user_id=user_id,
        image_processing_consent=image_processing_consent,
        image_retention_consent=image_retention_consent,
        retention_days=retention_days,
        ip_hash=ip_hash,
    )
    db.add(consent)
    db.commit()
    db.refresh(consent)
    return consent


def store_private_image(
    db: Session,
    *,
    user_id: str,
    domain: str,
    capture_mode: str | None,
    raw_bytes: bytes,
    mime_type: str,
    width: int,
    height: int,
    quality_report: dict[str, Any],
    retain_image: bool = True,
) -> AnalysisImageRecord:
    """
    Stores uploaded photograph privately outside `public/` with strict user-scoped key
    and retention expiration metadata. Never exposed on any public URL.
    """
    ext = ".jpg" if mime_type == "image/jpeg" else ".png" if mime_type == "image/png" else ".webp"
    image_id = str(uuid.uuid4())
    storage_key = f"{user_id}/{image_id}{ext}"

    private_root = Path(settings.private_image_dir)
    dest_path = private_root / user_id / f"{image_id}{ext}"
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if retain_image:
        dest_path.write_bytes(raw_bytes)

    retention_expires = (
        datetime.now(timezone.utc) + timedelta(days=settings.image_retention_days)
        if retain_image
        else datetime.now(timezone.utc)
    )
    sha256_hash = hashlib.sha256(raw_bytes).hexdigest()

    rec = AnalysisImageRecord(
        id=image_id,
        user_id=user_id,
        analysis_domain=domain,
        capture_mode=capture_mode,
        storage_key=storage_key,
        mime_type=mime_type,
        file_size_bytes=len(raw_bytes),
        width=width,
        height=height,
        sha256_hash=sha256_hash,
        quality_report=quality_report,
        is_deleted=not retain_image,
        retention_expires_at=retention_expires,
        deleted_at=None if retain_image else datetime.now(timezone.utc),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def build_skin_progress_comparison(
    db: Session,
    *,
    user_id: str,
    current_skin_index: dict[str, Any] | None,
    current_dimensions: list[dict[str, Any]],
    current_quality: dict[str, Any],
) -> dict[str, Any] | None:
    """
    Objective 9: Compares the current scan against the user's most recent previous skin scan.
    Explicitly flags capture condition mismatches so lighting/blur changes are not mistaken for progress.
    """
    prev = db.scalar(
        select(SkinAnalysisRecord)
        .where(SkinAnalysisRecord.user_id == user_id)
        .order_by(SkinAnalysisRecord.created_at.desc())
    )
    if prev is None:
        return None

    prev_phase1 = (
        prev.module_outputs.get("phase1_report")
        if isinstance(prev.module_outputs, dict)
        else None
    ) or {}
    prev_skin_index = prev_phase1.get("skin_index") or {}
    prev_dims = {
        d.get("dimension_id"): d
        for d in (prev_phase1.get("dimension_scores") or [])
        if isinstance(d, dict) and d.get("dimension_id")
    }
    prev_quality = prev.quality_metrics or {}

    prev_idx_score = prev_skin_index.get("score")
    curr_idx_score = current_skin_index.get("score") if current_skin_index else None
    idx_delta = (
        round(float(curr_idx_score) - float(prev_idx_score), 1)
        if prev_idx_score is not None and curr_idx_score is not None
        else None
    )

    warnings: list[str] = []
    if prev_quality.get("lighting_status") != current_quality.get("lighting_status"):
        warnings.append(
            f"lighting changed ({prev_quality.get('lighting_status')} -> {current_quality.get('lighting_status')})"
        )
    if prev_quality.get("white_balance_status") != current_quality.get("white_balance_status"):
        warnings.append(
            f"white balance changed ({prev_quality.get('white_balance_status')} -> {current_quality.get('white_balance_status')})"
        )
    if prev_quality.get("blur_status") != current_quality.get("blur_status"):
        warnings.append(
            f"sharpness changed ({prev_quality.get('blur_status')} -> {current_quality.get('blur_status')})"
        )
    if prev_quality.get("shadow_status") != current_quality.get("shadow_status"):
        warnings.append("facial shadow conditions differed")

    comparable = len(warnings) == 0
    warning_text = (
        "Capture conditions differed (" + ", ".join(warnings) + "); visual deltas may reflect environment rather than skin change, and cannot attribute results to a single product."
        if warnings
        else "Capture conditions matched cleanly. Visual trends are informational and do not prove specific product causality."
    )

    dim_deltas: list[dict[str, Any]] = []
    for d in current_dimensions:
        did = d.get("dimension_id")
        pd = prev_dims.get(did) or {}
        ps = pd.get("score") if pd.get("available") else None
        cs = d.get("score") if d.get("available") else None
        dim_deltas.append(
            {
                "dimension_id": did,
                "label": d.get("label", did),
                "previous_score": ps,
                "current_score": cs,
                "delta": round(float(cs) - float(ps), 1) if ps is not None and cs is not None else None,
            }
        )

    return {
        "previous_analysis_id": prev.id,
        "previous_created_at": prev.created_at.isoformat(),
        "previous_skin_index": prev_idx_score,
        "current_skin_index": curr_idx_score,
        "skin_index_delta": idx_delta,
        "comparable_conditions": comparable,
        "comparability_warning": warning_text,
        "dimension_deltas": dim_deltas,
    }


def save_skin_analysis_record(
    db: Session,
    *,
    user_id: str,
    image_id: str,
    tier: str,
    quality_metrics: dict[str, Any],
    face_regions: dict[str, Any],
    colorimetry_cielab: dict[str, Any],
    module_outputs: list[dict[str, Any]],
    detected_concerns: list[str],
    confidence_summary: dict[str, Any],
    summary: str,
    routine: RoutinePlan,
    phase1_report: dict[str, Any] | None = None,
) -> tuple[SkinAnalysisRecord, RecommendationRecord, AnalysisHistoryRecord]:
    stored_modules: dict[str, Any] = {"modules": module_outputs}
    if phase1_report is not None:
        stored_modules["phase1_report"] = phase1_report

    skin_rec = SkinAnalysisRecord(
        user_id=user_id,
        image_id=image_id,
        tier=tier,
        quality_metrics=quality_metrics,
        face_regions=face_regions,
        colorimetry_cielab=colorimetry_cielab,
        module_outputs=stored_modules,
        detected_concerns=detected_concerns,
        confidence_summary=confidence_summary,
        summary=summary,
    )
    db.add(skin_rec)
    db.flush()

    rec_row = RecommendationRecord(
        user_id=user_id,
        analysis_id=skin_rec.id,
        domain="skin",
        morning_routine=routine.morning_routine,
        evening_routine=routine.evening_routine,
        weekly_routine=routine.weekly_routine,
        type_specific=routine.type_specific,
        concern_specific=routine.concern_specific,
        disclaimer=routine.disclaimer,
    )
    db.add(rec_row)
    db.flush()

    hist_row = AnalysisHistoryRecord(
        user_id=user_id,
        domain="skin",
        analysis_record_id=skin_rec.id,
        image_id=image_id,
        recommendation_id=rec_row.id,
        tier=tier,
        title=f"{tier.title()} Skin Analysis",
        summary=summary,
    )
    db.add(hist_row)
    db.commit()
    db.refresh(skin_rec)
    db.refresh(rec_row)
    db.refresh(hist_row)
    return skin_rec, rec_row, hist_row


def save_hair_analysis_record(
    db: Session,
    *,
    user_id: str,
    image_id: str,
    tier: str,
    capture_mode: str,
    density_allowed: bool,
    quality_metrics: dict[str, Any],
    module_outputs: list[dict[str, Any]],
    detected_concerns: list[str],
    confidence_summary: dict[str, Any],
    summary: str,
    routine: RoutinePlan,
) -> tuple[HairAnalysisRecord, RecommendationRecord, AnalysisHistoryRecord]:
    hair_rec = HairAnalysisRecord(
        user_id=user_id,
        image_id=image_id,
        tier=tier,
        capture_mode=capture_mode,
        quality_metrics=quality_metrics,
        module_outputs={"modules": module_outputs},
        detected_concerns=detected_concerns,
        confidence_summary=confidence_summary,
        density_allowed=density_allowed,
        summary=summary,
    )
    db.add(hair_rec)
    db.flush()

    rec_row = RecommendationRecord(
        user_id=user_id,
        analysis_id=hair_rec.id,
        domain="hair",
        morning_routine=routine.morning_routine,
        evening_routine=routine.evening_routine,
        weekly_routine=routine.weekly_routine,
        type_specific=routine.type_specific,
        concern_specific=routine.concern_specific,
        disclaimer=routine.disclaimer,
    )
    db.add(rec_row)
    db.flush()

    hist_row = AnalysisHistoryRecord(
        user_id=user_id,
        domain="hair",
        analysis_record_id=hair_rec.id,
        image_id=image_id,
        recommendation_id=rec_row.id,
        tier=tier,
        title=f"{tier.title()} Hair Analysis ({capture_mode.replace('_', ' ')})",
        summary=summary,
    )
    db.add(hist_row)
    db.commit()
    db.refresh(hair_rec)
    db.refresh(rec_row)
    db.refresh(hist_row)
    return hair_rec, rec_row, hist_row


def list_user_history(db: Session, user_id: str) -> list[AnalysisHistoryRecord]:
    return list(
        db.scalars(
            select(AnalysisHistoryRecord)
            .where(AnalysisHistoryRecord.user_id == user_id)
            .order_by(AnalysisHistoryRecord.created_at.desc())
        )
    )


def get_owned_analysis_detail(
    db: Session, *, user_id: str, analysis_id: str
) -> dict[str, Any] | None:
    skin = db.scalar(
        select(SkinAnalysisRecord).where(
            SkinAnalysisRecord.id == analysis_id,
            SkinAnalysisRecord.user_id == user_id,
        )
    )
    if skin is not None:
        rec = db.scalar(
            select(RecommendationRecord).where(
                RecommendationRecord.analysis_id == skin.id,
                RecommendationRecord.user_id == user_id,
            )
        )
        phase1 = (
            skin.module_outputs.get("phase1_report")
            if isinstance(skin.module_outputs, dict)
            else None
        ) or {}
        return {
            "id": skin.id,
            "domain": "skin",
            "tier": skin.tier,
            "image_id": skin.image_id,
            "quality_metrics": skin.quality_metrics,
            "face_regions": skin.face_regions,
            "colorimetry_cielab": skin.colorimetry_cielab,
            "module_outputs": skin.module_outputs.get("modules", []),
            "detected_concerns": skin.detected_concerns,
            "confidence_summary": skin.confidence_summary,
            "summary": skin.summary,
            "phase1_report": phase1,
            "skin_index": phase1.get("skin_index"),
            "dimension_scores": phase1.get("dimension_scores", []),
            "region_assessments": phase1.get("region_assessments", []),
            "structured_concerns": phase1.get("structured_concerns", []),
            "ingredient_guidance": phase1.get("ingredient_guidance", []),
            "plan_30_days": phase1.get("plan_30_days", []),
            "profile_vs_observed": phase1.get("profile_vs_observed", {}),
            "progress_comparison": phase1.get("progress_comparison"),
            "available_features": phase1.get("available_features", []),
            "recommendations": {
                "morning_routine": rec.morning_routine if rec else [],
                "evening_routine": rec.evening_routine if rec else [],
                "weekly_routine": rec.weekly_routine if rec else [],
                "type_specific": rec.type_specific if rec else [],
                "concern_specific": rec.concern_specific if rec else [],
                "morning_steps": phase1.get("morning_steps", []),
                "evening_steps": phase1.get("evening_steps", []),
                "disclaimer": rec.disclaimer if rec else "",
            },
            "created_at": skin.created_at.isoformat(),
        }

    hair = db.scalar(
        select(HairAnalysisRecord).where(
            HairAnalysisRecord.id == analysis_id,
            HairAnalysisRecord.user_id == user_id,
        )
    )
    if hair is not None:
        rec = db.scalar(
            select(RecommendationRecord).where(
                RecommendationRecord.analysis_id == hair.id,
                RecommendationRecord.user_id == user_id,
            )
        )
        return {
            "id": hair.id,
            "domain": "hair",
            "tier": hair.tier,
            "capture_mode": hair.capture_mode,
            "density_allowed": hair.density_allowed,
            "image_id": hair.image_id,
            "quality_metrics": hair.quality_metrics,
            "module_outputs": hair.module_outputs.get("modules", []),
            "detected_concerns": hair.detected_concerns,
            "confidence_summary": hair.confidence_summary,
            "summary": hair.summary,
            "recommendations": {
                "morning_routine": rec.morning_routine if rec else [],
                "evening_routine": rec.evening_routine if rec else [],
                "weekly_routine": rec.weekly_routine if rec else [],
                "type_specific": rec.type_specific if rec else [],
                "concern_specific": rec.concern_specific if rec else [],
                "disclaimer": rec.disclaimer if rec else "",
            },
            "created_at": hair.created_at.isoformat(),
        }
    return None


def delete_owned_analysis_and_image(
    db: Session, *, user_id: str, analysis_id: str
) -> bool:
    """
    Strictly verifies ownership (`user_id`), hard-deletes the private image file on disk,
    marks `analysis_images` deleted, and deletes analysis, recommendation, and history rows.
    """
    image_id: str | None = None
    skin = db.scalar(
        select(SkinAnalysisRecord).where(
            SkinAnalysisRecord.id == analysis_id,
            SkinAnalysisRecord.user_id == user_id,
        )
    )
    if skin is not None:
        image_id = skin.image_id
        db.delete(skin)
    else:
        hair = db.scalar(
            select(HairAnalysisRecord).where(
                HairAnalysisRecord.id == analysis_id,
                HairAnalysisRecord.user_id == user_id,
            )
        )
        if hair is None:
            return False
        image_id = hair.image_id
        db.delete(hair)

    for hist in db.scalars(
        select(AnalysisHistoryRecord).where(
            AnalysisHistoryRecord.analysis_record_id == analysis_id,
            AnalysisHistoryRecord.user_id == user_id,
        )
    ):
        db.delete(hist)

    for rec in db.scalars(
        select(RecommendationRecord).where(
            RecommendationRecord.analysis_id == analysis_id,
            RecommendationRecord.user_id == user_id,
        )
    ):
        db.delete(rec)

    if image_id:
        img = db.scalar(
            select(AnalysisImageRecord).where(
                AnalysisImageRecord.id == image_id,
                AnalysisImageRecord.user_id == user_id,
            )
        )
        if img is not None:
            file_path = Path(settings.private_image_dir) / img.storage_key
            if file_path.exists():
                file_path.unlink()
            img.is_deleted = True
            img.deleted_at = datetime.now(timezone.utc)
            db.delete(img)

    db.commit()
    return True
