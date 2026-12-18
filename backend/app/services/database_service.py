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
    *,
    email_override: str | None = None,
    email_verified: bool = False,
) -> UserRecord:
    """
    Ensures the authenticated SKINBEAUTY user exists in the PostgreSQL/SQLite `users` table
    using the exact user identity stored by Next.js `.data/skinbeauty-store.json` or Supabase JWT.
    """
    user = db.scalar(
        select(UserRecord).where(UserRecord.external_user_id == external_user_id)
    )
    store_data: dict[str, Any] = {}
    store_path = Path(settings.next_store_file)
    if store_path.exists():
        try:
            raw = json.loads(store_path.read_text(encoding="utf-8"))
            for item in raw.get("users", []):
                if item.get("id") == external_user_id:
                    store_data = item
                    break
        except Exception:
            pass

    email = (
        email_override.strip().lower()
        if email_override
        else (store_data.get("email") or f"{external_user_id}@local.skinbeauty")
    )
    full_name = store_data.get("name") or "SKINBEAUTY Member"
    concerns = store_data.get("concerns") or {}

    if user is None:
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

        user = UserRecord(
            external_user_id=external_user_id,
            email=email,
            full_name=full_name,
            plan=store_data.get("plan") or "free",
            basic_credits=int(store_data.get("basicCredits", 1)),
            advanced_credits=int(store_data.get("advancedCredits", 1)),
            skin_type=concerns.get("skinType"),
            hair_type=concerns.get("hairType"),
            primary_goal=concerns.get("primaryGoal"),
            concern_notes=concerns.get("notes"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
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
                user.skin_type = concerns.get("skinType") or user.skin_type
                user.hair_type = concerns.get("hairType") or user.hair_type
                user.primary_goal = concerns.get("primaryGoal") or user.primary_goal
                user.concern_notes = concerns.get("notes") or user.concern_notes
            db.commit()
            db.refresh(user)
    return user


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
) -> tuple[SkinAnalysisRecord, RecommendationRecord, AnalysisHistoryRecord]:
    skin_rec = SkinAnalysisRecord(
        user_id=user_id,
        image_id=image_id,
        tier=tier,
        quality_metrics=quality_metrics,
        face_regions=face_regions,
        colorimetry_cielab=colorimetry_cielab,
        module_outputs={"modules": module_outputs},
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
            "recommendations": {
                "morning_routine": rec.morning_routine if rec else [],
                "evening_routine": rec.evening_routine if rec else [],
                "weekly_routine": rec.weekly_routine if rec else [],
                "type_specific": rec.type_specific if rec else [],
                "concern_specific": rec.concern_specific if rec else [],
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
