from __future__ import annotations

import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import PROJECT_ROOT, settings
from app.core.security import (
    compute_report_verification_code,
    has_unlimited_access_email,
    is_ceo_email,
    is_founder_email,
)
from app.db.models import (
    AnalysisHistoryRecord,
    AnalysisImageRecord,
    CreditTransactionRecord,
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


FREE_BASIC_ALLOWANCE = 2
FREE_ADVANCED_ALLOWANCE = 2
FREE_ALLOWANCE_VERSION = 2


def apply_free_allowance_upgrade(user: UserRecord) -> bool:
    """
    Idempotently upgrades pre-existing Free Plan users from the legacy 1+1 allowance
    to 2 Basic + 2 Advanced credits without resetting prior usage or altering paid/unlimited accounts.
    """
    current_version = getattr(user, "free_allowance_version", None)
    if current_version is not None and current_version >= FREE_ALLOWANCE_VERSION:
        return False

    if not has_unlimited_access_email(user.email) and user.plan == "free":
        user.basic_credits = min(
            FREE_BASIC_ALLOWANCE, max(0, int(user.basic_credits)) + 1
        )
        user.advanced_credits = min(
            FREE_ADVANCED_ALLOWANCE, max(0, int(user.advanced_credits)) + 1
        )
    user.free_allowance_version = FREE_ALLOWANCE_VERSION
    return True


def migrate_free_plan_credits(db: Session) -> int:
    """Migrates all existing Free Plan UserRecord rows cleanly to the 2+2 allowance once."""
    rows = db.scalars(
        select(UserRecord).where(UserRecord.free_allowance_version < FREE_ALLOWANCE_VERSION)
    ).all()
    updated = 0
    for row in rows:
        if apply_free_allowance_upgrade(row):
            updated += 1
    if updated > 0:
        db.commit()
    return updated


def _fetch_supabase_profile(
    external_user_id: str,
    *,
    full_name: str = "",
    is_founder: bool = False,
    is_ceo: bool = False,
) -> dict[str, Any] | None:
    """
    Fetches the authoritative user profile & credit balance from Supabase
    (`public.ensure_user_profile`) when SUPABASE_SERVICE_ROLE_KEY is configured.
    Never throws on transient network issues unless called strictly in Supabase mode.
    """
    service_key = settings.resolved_supabase_service_role_key()
    supa_url = settings.resolved_supabase_url()
    if not service_key or not supa_url:
        return None
    try:
        res = httpx.post(
            f"{supa_url}/rest/v1/rpc/ensure_user_profile",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
            },
            json={
                "p_user_id": external_user_id,
                "p_full_name": full_name or None,
                "p_is_founder": bool(is_founder),
                "p_is_ceo": bool(is_ceo),
            },
            timeout=5.0,
        )
        if res.status_code == 200:
            data = res.json()
            if isinstance(data, dict) and data.get("id"):
                return data
    except Exception:
        return None
    return None


def sync_user_from_nextjs_store(
    db: Session,
    external_user_id: str,
    *,
    claims: dict[str, Any] | None = None,
    email_override: str | None = None,
    email_verified: bool = False,
) -> UserRecord:
    """
    Ensures the authenticated SKINBEAUTY user exists once in the PostgreSQL/SQLite `users` table.
    When Supabase service-role credentials are configured, mirrors Supabase `public.user_profiles`
    as the single authoritative source of truth instead of `.data/skinbeauty-store.json`.
    """
    claim_email = ""
    claim_name = ""
    claim_gender: str | None = None
    if isinstance(claims, dict):
        raw_email = claims.get("email")
        if isinstance(raw_email, str):
            claim_email = raw_email.strip().lower()
        meta = claims.get("user_metadata")
        if isinstance(meta, dict):
            raw_name = meta.get("full_name") or meta.get("name")
            if isinstance(raw_name, str):
                claim_name = raw_name.strip()
            raw_gender = meta.get("gender")
            if isinstance(raw_gender, str) and raw_gender.strip().lower() in {"male", "female"}:
                claim_gender = raw_gender.strip().lower()
        if not email_verified:
            email_verified = bool(
                claims.get("email_confirmed_at")
                or claims.get("confirmed_at")
                or claims.get("email_verified") is True
                or (isinstance(meta, dict) and meta.get("email_verified") is True)
            )

    user = db.scalar(
        select(UserRecord).where(UserRecord.external_user_id == external_user_id)
    )
    store_data: dict[str, Any] = {}
    lookup_email = (email_override or claim_email or "").strip().lower()
    use_json_fallback = (
        settings.app_env != "production"
        and not settings.resolved_supabase_service_role_key()
    )
    if use_json_fallback:
        store_path = Path(settings.next_store_file)
        if store_path.exists():
            try:
                raw = json.loads(store_path.read_text(encoding="utf-8"))
                for item in raw.get("users", []):
                    if item.get("id") == external_user_id or (
                        lookup_email and str(item.get("email", "")).strip().lower() == lookup_email
                    ):
                        store_data = item
                        break
            except Exception:
                pass

    email = (
        (email_override.strip().lower() if email_override else "")
        or claim_email
        or str(store_data.get("email") or "").strip().lower()
        or f"{external_user_id}@local.skinbeauty"
    )
    full_name = claim_name or store_data.get("name") or "SKINBEAUTY Member"
    raw_store_gender = store_data.get("gender")
    store_gender = (
        raw_store_gender.strip().lower()
        if isinstance(raw_store_gender, str) and raw_store_gender.strip().lower() in {"male", "female"}
        else None
    )
    resolved_gender = claim_gender or store_gender
    concerns = store_data.get("concerns") or {}
    user_meta = (
        claims.get("user_metadata")
        if isinstance(claims, dict) and isinstance(claims.get("user_metadata"), dict)
        else {}
    )
    verified_identity = bool(
        email_verified
        or (
            isinstance(claims, dict)
            and bool(claim_email)
            and claims.get("email_verified") is not False
            and not ("email_confirmed_at" in claims and not claims.get("email_confirmed_at"))
            and user_meta.get("email_verified") is not False
        )
    )
    founder = settings.is_founder_email(email, email_verified=verified_identity) or (
        verified_identity and is_founder_email(email)
    )
    ceo = verified_identity and is_ceo_email(email)
    unlimited = founder or ceo

    supa_profile = (
        _fetch_supabase_profile(
            external_user_id,
            full_name=full_name,
            is_founder=founder,
            is_ceo=ceo,
        )
        if settings.resolved_supabase_service_role_key()
        else None
    )
    if supa_profile is not None:
        store_data = {
            "plan": supa_profile.get("plan") or "free",
            "basicCredits": int(supa_profile.get("basic_credits", FREE_BASIC_ALLOWANCE)),
            "advancedCredits": int(supa_profile.get("advanced_credits", FREE_ADVANCED_ALLOWANCE)),
            "freeAllowanceVersion": int(supa_profile.get("free_allowance_version", FREE_ALLOWANCE_VERSION)),
            "concerns": supa_profile.get("concerns") or {},
        }

    if user is None:
        if email:
            existing_by_email = db.scalar(
                select(UserRecord).where(UserRecord.email == email)
            )
            if existing_by_email is not None:
                if verified_identity:
                    existing_by_email.external_user_id = external_user_id
                    apply_free_allowance_upgrade(existing_by_email)
                    if founder and existing_by_email.plan != "founder":
                        existing_by_email.plan = "founder"
                        existing_by_email.basic_credits = 999999
                        existing_by_email.advanced_credits = 999999
                    elif ceo and existing_by_email.plan != "premium":
                        existing_by_email.plan = "premium"
                        existing_by_email.basic_credits = 999999
                        existing_by_email.advanced_credits = 999999
                    db.commit()
                    db.refresh(existing_by_email)
                    return existing_by_email
                # Never let an unverified account collide with or hijack an existing user's email
                email = f"{external_user_id}@unverified.skinbeauty"
                founder = False
                ceo = False
                unlimited = False

        resolved_plan = (
            "founder"
            if founder
            else ("premium" if ceo else (store_data.get("plan") or "free"))
        )
        if resolved_plan == "founder" and not founder:
            resolved_plan = "free"
        store_version = int(store_data.get("freeAllowanceVersion", 1))
        if unlimited:
            default_basic = 999999
            default_adv = 999999
        elif store_data and resolved_plan == "free" and store_version < FREE_ALLOWANCE_VERSION:
            default_basic = min(
                FREE_BASIC_ALLOWANCE,
                max(0, int(store_data.get("basicCredits", 1))) + 1,
            )
            default_adv = min(
                FREE_ADVANCED_ALLOWANCE,
                max(0, int(store_data.get("advancedCredits", 1))) + 1,
            )
        else:
            default_basic = int(store_data.get("basicCredits", FREE_BASIC_ALLOWANCE))
            default_adv = int(store_data.get("advancedCredits", FREE_ADVANCED_ALLOWANCE))
        user = UserRecord(
            external_user_id=external_user_id,
            email=email,
            full_name=full_name,
            gender=resolved_gender,
            plan=resolved_plan,
            basic_credits=default_basic,
            advanced_credits=default_adv,
            free_allowance_version=FREE_ALLOWANCE_VERSION,
            skin_type=concerns.get("skinType"),
            hair_type=concerns.get("hairType"),
            primary_goal=concerns.get("primaryGoal"),
            concern_notes=concerns.get("notes"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        dirty = apply_free_allowance_upgrade(user)
        if email and (store_data or email_override or claim_email) and email != user.email:
            conflict = db.scalar(
                select(UserRecord).where(
                    UserRecord.email == email,
                    UserRecord.id != user.id,
                )
            )
            if conflict is None:
                user.email = email
                dirty = True
        if full_name and (store_data or claim_name) and user.full_name != full_name:
            user.full_name = full_name
            dirty = True
        if resolved_gender and getattr(user, "gender", None) is None:
            user.gender = resolved_gender
            dirty = True
        if founder and (
            user.plan != "founder"
            or user.basic_credits < 999999
            or user.advanced_credits < 999999
        ):
            user.plan = "founder"
            user.basic_credits = 999999
            user.advanced_credits = 999999
            dirty = True
        elif ceo and (
            user.plan != "premium"
            or user.basic_credits < 999999
            or user.advanced_credits < 999999
        ):
            user.plan = "premium"
            user.basic_credits = 999999
            user.advanced_credits = 999999
            dirty = True
        elif store_data:
            store_version = int(store_data.get("freeAllowanceVersion", 1))
            store_plan = store_data.get("plan")
            if store_plan and store_plan != "free" and (store_plan != "founder" or founder):
                user.plan = store_plan
                dirty = True
            if store_version >= FREE_ALLOWANCE_VERSION or user.plan != "free":
                if "basicCredits" in store_data:
                    user.basic_credits = int(store_data["basicCredits"])
                    dirty = True
                if "advancedCredits" in store_data:
                    user.advanced_credits = int(store_data["advancedCredits"])
                    dirty = True
            if concerns:
                user.skin_type = concerns.get("skinType") or user.skin_type
                user.hair_type = concerns.get("hairType") or user.hair_type
                user.primary_goal = concerns.get("primaryGoal") or user.primary_goal
                user.concern_notes = concerns.get("notes") or user.concern_notes
                dirty = True
        if dirty:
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
    Verified Founder and CEO accounts bypass credit & subscription checks completely.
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
    commit: bool = True,
    analysis_id: str | None = None,
    idempotency_key: str | None = None,
    already_charged_via_nextjs: bool = False,
    skip_deduction: bool = False,
) -> dict[str, Any]:
    """
    Atomically deducts 1 tier credit for normal accounts inside the caller's DB transaction
    and writes a persistent `credit_transactions` ledger record.
    Never deducts credits for verified Founder/CEO accounts or Next.js-verified charges.
    """
    if is_founder:
        is_ceo = is_ceo_email(user.email)
        return {
            "founder_access": not is_ceo,
            "ceo_access": is_ceo,
            "unlimited": True,
            "credits_deducted": 0,
            "basic_credits": "unlimited",
            "advanced_credits": "unlimited",
            "plan": "premium" if is_ceo else "founder",
        }

    if skip_deduction or already_charged_via_nextjs:
        return {
            "founder_access": False,
            "ceo_access": False,
            "unlimited": False,
            "credits_deducted": 0,
            "basic_credits": int(user.basic_credits),
            "advanced_credits": int(user.advanced_credits),
            "plan": user.plan,
        }

    cost = 1
    prev_bal = int(user.advanced_credits if tier == "advanced" else user.basic_credits)
    if prev_bal < cost:
        raise ValueError("QUOTA_EXHAUSTED")

    credit_col = (
        UserRecord.advanced_credits if tier == "advanced" else UserRecord.basic_credits
    )
    res = db.execute(
        update(UserRecord)
        .where(UserRecord.id == user.id, credit_col >= cost)
        .values(
            {
                "advanced_credits"
                if tier == "advanced"
                else "basic_credits": credit_col - cost
            }
        )
    )
    if res.rowcount != 1:
        raise ValueError("QUOTA_EXHAUSTED")

    db.expire(user)
    new_bal = int(user.advanced_credits if tier == "advanced" else user.basic_credits)
    db.add(
        CreditTransactionRecord(
            user_id=user.id,
            analysis_id=analysis_id,
            idempotency_key=idempotency_key,
            credit_tier="advanced" if tier == "advanced" else "basic",
            transaction_type="charge",
            credit_amount=-cost,
            previous_balance=prev_bal,
            new_balance=new_bal,
            status="completed",
            reason=f"FastAPI {tier} analysis completed",
        )
    )
    if commit:
        db.commit()
        db.refresh(user)
    else:
        db.flush()
    return {
        "founder_access": False,
        "ceo_access": False,
        "unlimited": False,
        "credits_deducted": cost,
        "basic_credits": int(user.basic_credits),
        "advanced_credits": int(user.advanced_credits),
        "plan": user.plan,
    }


def ensure_and_consume_credit(
    db: Session, *, user: UserRecord, tier: str, deduct: bool = False, is_founder: bool = False
) -> tuple[bool, int]:
    """Checks credit eligibility; Founder and CEO accounts bypass limits and deductions."""
    if is_founder or has_unlimited_access_email(user.email):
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
    current_concerns: list[str] | None = None,
    current_regions: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    """
    Objective 9 & Upgrade Section 9: Compares the current scan against the user's most recent previous skin scan.
    Explicitly flags capture condition mismatches so lighting/blur/angle changes are not mistaken for clinical improvement.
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
        "Capture conditions differed (" + ", ".join(warnings) + "); visual deltas may reflect lighting, camera quality, angle, or image conditions rather than skin change, and do not show clinical improvement."
        if warnings
        else "Capture conditions matched cleanly. Remember changes in lighting, camera angle, and distance can still affect cosmetic comparisons."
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

    # Concern changes & regional changes
    prev_conc_set = set(prev.detected_concerns or [])
    curr_conc_set = set(current_concerns or [])
    concern_changes: list[str] = []
    for c in sorted(curr_conc_set - prev_conc_set):
        concern_changes.append(f"Newly noted: {c}")
    for c in sorted(prev_conc_set - curr_conc_set):
        concern_changes.append(f"No longer prominent in this frame: {c}")

    region_changes: list[str] = []
    prev_regs = {
        r.get("region_id"): r
        for r in (prev_phase1.get("region_assessments") or [])
        if isinstance(r, dict) and r.get("region_id")
    }
    for r in current_regions or []:
        rid = r.get("region_id")
        pr = prev_regs.get(rid)
        if not pr or not r.get("visible") or not pr.get("visible"):
            continue
        if r.get("score") is not None and pr.get("score") is not None:
            diff = round(float(r["score"]) - float(pr["score"]), 1)
            if abs(diff) >= 4.0:
                sign = "+" if diff > 0 else ""
                region_changes.append(f"{r.get('label', rid)}: {sign}{diff} pts vs previous capture")

    routine_suggestions: list[str] = []
    if not comparable:
        routine_suggestions.append(
            "Re-capture in consistent window daylight before modifying active treatments based on visual score shifts."
        )
    elif any("shine" in c.lower() or "blemish" in c.lower() for c in (curr_conc_set - prev_conc_set)):
        routine_suggestions.append(
            "New T-zone shine/congestion noted: consider lightweight non-comedogenic hydration and gentle BHA 1-2x/week if tolerated."
        )
    elif any("dry" in c.lower() or "flak" in c.lower() for c in (curr_conc_set - prev_conc_set)):
        routine_suggestions.append(
            "New dryness cues observed: prioritize ceramide moisturizer and pause exfoliating actives temporarily."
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
        "concern_changes": concern_changes[:5],
        "region_changes": region_changes[:5],
        "routine_adjustment_suggestions": routine_suggestions[:3],
    }


def build_hair_progress_comparison(
    db: Session,
    *,
    user_id: str,
    capture_mode: str,
    current_overall_score: float | None,
    current_hair_scores: list[dict[str, Any]],
    current_quality: dict[str, Any],
    current_concerns: list[str] | None = None,
) -> dict[str, Any] | None:
    """Compares compatible previous HairAnalysisRecord rows (matching capture_mode preferred)."""
    prev = db.scalar(
        select(HairAnalysisRecord)
        .where(
            HairAnalysisRecord.user_id == user_id,
            HairAnalysisRecord.capture_mode == capture_mode,
        )
        .order_by(HairAnalysisRecord.created_at.desc())
    )
    if prev is None:
        return None

    prev_report = (
        prev.module_outputs.get("hair_report")
        if isinstance(prev.module_outputs, dict)
        else None
    ) or {}
    prev_overall = prev_report.get("overall_hair_score")
    delta = (
        round(float(current_overall_score) - float(prev_overall), 1)
        if prev_overall is not None and current_overall_score is not None
        else None
    )

    prev_q = prev.quality_metrics or {}
    warnings: list[str] = []
    if prev_q.get("lighting_status") != current_quality.get("lighting_status"):
        warnings.append(f"lighting changed ({prev_q.get('lighting_status')} -> {current_quality.get('lighting_status')})")
    if prev_q.get("blur_status") != current_quality.get("blur_status"):
        warnings.append(f"sharpness changed ({prev_q.get('blur_status')} -> {current_quality.get('blur_status')})")

    prev_scores_map = {
        s.get("metric_id"): s
        for s in (prev_report.get("hair_scores") or [])
        if isinstance(s, dict) and s.get("metric_id")
    }
    dim_deltas: list[dict[str, Any]] = []
    for s in current_hair_scores:
        mid = s.get("metric_id")
        if mid == "overall_hair_appearance":
            continue
        ps_item = prev_scores_map.get(mid) or {}
        ps = ps_item.get("score") if ps_item.get("available") else None
        cs = s.get("score") if s.get("available") else None
        dim_deltas.append(
            {
                "dimension_id": mid,
                "label": s.get("label", mid),
                "previous_score": ps,
                "current_score": cs,
                "delta": round(float(cs) - float(ps), 1) if ps is not None and cs is not None else None,
            }
        )

    prev_conc = set(prev.detected_concerns or [])
    curr_conc = set(current_concerns or [])
    concern_changes = [f"Newly noted: {c}" for c in sorted(curr_conc - prev_conc)][:3] + [
        f"Resolved vs prior frame: {c}" for c in sorted(prev_conc - curr_conc)
    ][:3]

    return {
        "previous_analysis_id": prev.id,
        "previous_created_at": prev.created_at.isoformat(),
        "previous_skin_index": prev_overall,
        "current_skin_index": current_overall_score,
        "skin_index_delta": delta,
        "comparable_conditions": len(warnings) == 0,
        "comparability_warning": (
            f"Compatible {capture_mode.replace('_', ' ')} capture; note lighting, hair parting, styling products, and distance can affect cosmetic appearance comparisons."
            if not warnings
            else f"Capture conditions differed ({', '.join(warnings)}); avoid attributing visual differences solely to products."
        ),
        "dimension_deltas": dim_deltas,
        "concern_changes": concern_changes,
        "region_changes": [],
        "routine_adjustment_suggestions": [
            "Keep parting line and daylight direction identical across monthly hair/scalp check-ins."
        ],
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
    commit: bool = True,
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
    db.flush()

    if isinstance(skin_rec.module_outputs, dict) and isinstance(
        skin_rec.module_outputs.get("phase1_report"), dict
    ):
        created_iso = (
            skin_rec.created_at.isoformat()
            if skin_rec.created_at is not None
            else datetime.now(timezone.utc).isoformat()
        )
        ceo_meta = build_ceo_verification_metadata(skin_rec.id, created_iso)
        updated_modules = dict(skin_rec.module_outputs)
        updated_phase1 = dict(updated_modules["phase1_report"])
        updated_phase1["ceo_verification"] = ceo_meta
        updated_modules["phase1_report"] = updated_phase1
        skin_rec.module_outputs = updated_modules

    if commit:
        db.commit()
        db.refresh(skin_rec)
        db.refresh(rec_row)
        db.refresh(hist_row)
    else:
        db.flush()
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
    hair_report: dict[str, Any] | None = None,
    commit: bool = True,
) -> tuple[HairAnalysisRecord, RecommendationRecord, AnalysisHistoryRecord]:
    stored_modules: dict[str, Any] = {"modules": module_outputs}
    if hair_report is not None:
        stored_modules["hair_report"] = hair_report

    hair_rec = HairAnalysisRecord(
        user_id=user_id,
        image_id=image_id,
        tier=tier,
        capture_mode=capture_mode,
        quality_metrics=quality_metrics,
        module_outputs=stored_modules,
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
    if commit:
        db.commit()
        db.refresh(hair_rec)
        db.refresh(rec_row)
        db.refresh(hist_row)
    else:
        db.flush()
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
    resolved_id = analysis_id
    hist_lookup = db.scalar(
        select(AnalysisHistoryRecord).where(
            AnalysisHistoryRecord.id == analysis_id,
            AnalysisHistoryRecord.user_id == user_id,
        )
    )
    if hist_lookup is not None and hist_lookup.analysis_record_id:
        resolved_id = hist_lookup.analysis_record_id

    skin = db.scalar(
        select(SkinAnalysisRecord).where(
            SkinAnalysisRecord.id == resolved_id,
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
        ceo_meta = phase1.get("ceo_verification") or build_ceo_verification_metadata(
            skin.id, skin.created_at.isoformat()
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
            "detailed_findings": phase1.get("detailed_findings", []),
            "surface_shine_assessment": phase1.get("surface_shine_assessment"),
            "skin_consultation": phase1.get("skin_consultation"),
            "visible_hair_assessment": phase1.get("visible_hair_assessment"),
            "ceo_verification": ceo_meta,
            "vision_status": phase1.get("vision_status", {}),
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
        hair_report = (
            hair.module_outputs.get("hair_report")
            if isinstance(hair.module_outputs, dict)
            else None
        ) or {}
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
            "hair_scores": hair_report.get("hair_scores", []),
            "overall_hair_score": hair_report.get("overall_hair_score"),
            "hair_scoring_version": hair_report.get("hair_scoring_version", "hair-index-v1.0.0"),
            "detailed_findings": hair_report.get("detailed_findings", []),
            "hair_consultation": hair_report.get("hair_consultation"),
            "progress_comparison": hair_report.get("progress_comparison"),
            "vision_status": hair_report.get("vision_status", {}),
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


def resolve_ceo_signature_asset_path() -> Path | None:
    """Returns authorized CEO signature image path if supplied on disk; never fabricates one."""
    candidates: list[Path] = []
    env_sig = os.environ.get("CEO_SIGNATURE_PATH", "").strip()
    if env_sig:
        candidates.append(Path(env_sig))
    candidates.extend(
        [
            PROJECT_ROOT / "public" / "images" / "ceo-signature.png",
            PROJECT_ROOT / "backend" / "assets" / "ceo-signature.png",
        ]
    )
    for path in candidates:
        if path.exists() and path.is_file() and path.stat().st_size > 0:
            return path
    return None


def build_ceo_verification_metadata(report_id: str, issued_at_iso: str) -> dict[str, Any]:
    sig_path = resolve_ceo_signature_asset_path()
    return {
        "report_title": "Official AI Report Verification",
        "issued_by": "Skinbeauty4u AI analysis system",
        "authorized_by": None,
        "verified_by": "Subhranshu Sekhar",
        "designation": "Chief Executive Officer",
        "organization": "Skinbeauty4u",
        "report_id": report_id,
        "verification_date": issued_at_iso,
        "verification_code": compute_report_verification_code(report_id, issued_at_iso),
        "verification_endpoint": f"/api/reports/verify/{report_id}",
        "signature_asset_available": sig_path is not None,
        "signature_placeholder_notice": (
            "Official CEO signature image available for leadership message."
            if sig_path is not None
            else "Clean signature placeholder rendered (no handwritten signature fabricated)."
        ),
        "verification_statement": (
            "This report has been automatically generated by the Skinbeauty4u AI analysis system "
            "using the information and images submitted by the user. It provides general skincare "
            "observations and recommendations and does not constitute a medical diagnosis or "
            "professional medical approval."
        ),
    }


def load_owned_image_bytes(
    db: Session, *, user_id: str, image_id: str | None
) -> bytes | None:
    if not image_id:
        return None
    img = db.scalar(
        select(AnalysisImageRecord).where(
            AnalysisImageRecord.id == image_id,
            AnalysisImageRecord.user_id == user_id,
            AnalysisImageRecord.is_deleted.is_(False),
        )
    )
    if img is None:
        return None
    file_path = Path(settings.private_image_dir) / img.storage_key
    if not file_path.exists() or not file_path.is_file():
        return None
    return file_path.read_bytes()


def verify_report_authenticity(
    db: Session, *, report_id: str, code: str | None = None
) -> dict[str, Any] | None:
    """Server-side authenticity verification against real issued analysis records (no PII leaked)."""
    rec: SkinAnalysisRecord | HairAnalysisRecord | None = db.scalar(
        select(SkinAnalysisRecord).where(SkinAnalysisRecord.id == report_id)
    )
    domain = "skin"
    if rec is None:
        rec = db.scalar(
            select(HairAnalysisRecord).where(HairAnalysisRecord.id == report_id)
        )
        domain = "hair"
    if rec is None:
        return None

    issued_iso = rec.created_at.isoformat()
    meta = build_ceo_verification_metadata(rec.id, issued_iso)
    expected = meta["verification_code"]
    code_valid = (
        hmac.compare_digest(code.strip().upper(), expected)
        if code and code.strip()
        else None
    )
    return {
        "verified": True if code_valid is None else bool(code_valid),
        "issued": True,
        "code_valid": code_valid,
        "report_title": meta["report_title"],
        "report_id": rec.id,
        "analysis_id": rec.id,
        "report_status": "System Generated",
        "domain": domain,
        "tier": rec.tier,
        "issued_at": issued_iso,
        "issued_by": meta["issued_by"],
        "authorized_by": None,
        "verified_by": meta["verified_by"],
        "designation": meta["designation"],
        "organization": meta["organization"],
        "verification_code_prefix": expected[:11] + "...",
        "verification_statement": meta["verification_statement"],
    }


def _sync_gender_to_supabase_if_configured(external_user_id: str, gender: str) -> None:
    """Best-effort server-only sync of `gender` into Supabase `public.user_profiles`."""
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    supa_url = settings.resolved_supabase_url()
    if not service_key or not supa_url or not external_user_id:
        return
    try:
        import httpx

        httpx.patch(
            f"{supa_url}/rest/v1/user_profiles?user_id=eq.{external_user_id}",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
            json={"gender": gender},
            timeout=6.0,
        )
    except Exception:
        pass


def register_user_with_gender(
    db: Session,
    *,
    external_user_id: str | None = None,
    full_name: str,
    email: str,
    gender: str,
    skin_type: str | None = None,
    primary_goal: str | None = None,
) -> UserRecord:
    clean_email = email.strip().lower()
    clean_gender = gender.strip().lower()
    if clean_gender not in {"male", "female"}:
        raise ValueError("INVALID_GENDER")

    existing = db.scalar(select(UserRecord).where(UserRecord.email == clean_email))
    if existing is not None:
        if external_user_id and existing.external_user_id != external_user_id:
            raise PermissionError("EMAIL_ALREADY_REGISTERED")
        existing.full_name = full_name.strip()
        existing.gender = clean_gender
        if skin_type is not None:
            existing.skin_type = skin_type
        if primary_goal is not None:
            existing.primary_goal = primary_goal
        db.commit()
        db.refresh(existing)
        _sync_gender_to_supabase_if_configured(existing.external_user_id, clean_gender)
        return existing

    ext_id = external_user_id or str(uuid.uuid4())
    user = UserRecord(
        external_user_id=ext_id,
        email=clean_email,
        full_name=full_name.strip(),
        gender=clean_gender,
        plan="free",
        basic_credits=FREE_BASIC_ALLOWANCE,
        advanced_credits=FREE_ADVANCED_ALLOWANCE,
        free_allowance_version=FREE_ALLOWANCE_VERSION,
        skin_type=skin_type,
        primary_goal=primary_goal,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    _sync_gender_to_supabase_if_configured(user.external_user_id, clean_gender)
    return user


def update_authenticated_user_gender(
    db: Session,
    user: UserRecord,
    *,
    gender: str,
    full_name: str | None = None,
) -> UserRecord:
    clean_gender = gender.strip().lower()
    if clean_gender not in {"male", "female"}:
        raise ValueError("INVALID_GENDER")

    user.gender = clean_gender
    if full_name and len(full_name.strip()) >= 2:
        user.full_name = full_name.strip()
    db.commit()
    db.refresh(user)
    _sync_gender_to_supabase_if_configured(user.external_user_id, clean_gender)
    return user
