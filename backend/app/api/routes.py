from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import check_db_health, get_db
from app.core.security import (
    AuthenticatedIdentity,
    has_unlimited_access_email,
    hash_ip,
    is_ceo_email,
    is_verified_nextjs_credit_authority,
    require_authenticated_identity,
    require_authenticated_user,
    validate_image_magic_bytes,
    verify_nextjs_charged_analysis,
)
from app.registry.model_registry import get_registered_models
import json

from app.schemas.api import (
    AnalysisTier,
    CeoVerificationMetadata,
    ConsentRequest,
    HairAnalyzeResponse,
    HairCaptureMode,
    HealthResponse,
    HistoryItem,
    ModelsStatusResponse,
    RecommendationRequest,
    RoutinePlan,
    SkinAnalyzeResponse,
    SkinProfileContext,
    SkinProgressComparison,
    UserProfileResponse,
    UserProfileUpdateRequest,
    UserRegistrationRequest,
)
from app.services.auth_service import resolve_authorized_context, resolve_authorized_user
from app.services.database_service import (
    build_hair_progress_comparison,
    build_skin_progress_comparison,
    check_user_credit_or_bypass,
    deduct_user_credit_if_needed,
    delete_owned_analysis_and_image,
    get_owned_analysis_detail,
    list_user_history,
    load_owned_image_bytes,
    record_user_consent,
    register_user_with_gender,
    save_hair_analysis_record,
    save_skin_analysis_record,
    store_private_image,
    update_authenticated_user_gender,
    verify_report_authenticity,
)
from app.services.diagnostics import (
    get_recent_diagnostic_events,
    new_request_id,
    record_diagnostic_event,
)
from app.services.hair_service import run_hair_analysis_pipeline
from app.services.image_processing import validate_and_preprocess_image
from app.services.inference_service import inference_service
from app.services.pdf_service import generate_skin_analysis_pdf
from app.services.recommendation_service import build_recommendations
from app.services.report_service import generate_domain_routine
from app.services.skin_scoring_service import compute_skin_index_and_assessment
from app.services.skin_service import run_skin_analysis_pipeline

router = APIRouter(prefix="/api")


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    db_ok, db_backend = check_db_health()
    models = get_registered_models()
    ready_count = sum(1 for m in models if m.training_status == "production_ready")
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        database_connected=db_ok,
        database_backend=db_backend,
        runtime=inference_service.runtime_summary(),
        ready_models=ready_count,
        total_registered_models=len(models),
    )


@router.get("/models/status", response_model=ModelsStatusResponse)
def models_status() -> ModelsStatusResponse:
    models = get_registered_models()
    ready_count = sum(1 for m in models if m.training_status == "production_ready")
    return ModelsStatusResponse(
        total_models=len(models),
        production_ready_count=ready_count,
        awaiting_training_count=len(models) - ready_count,
        models=models,
    )


@router.get("/admin/diagnostics")
def admin_diagnostics(
    request: Request,
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> dict:
    user, is_founder = resolve_authorized_context(
        db, identity, claims=getattr(request.state, "auth_claims", None)
    )
    if not is_founder:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Founder or CEO privileges required to view engine diagnostics.",
        )
    return {
        "status": "ok",
        "events": get_recent_diagnostic_events(30),
    }


@router.get("/auth/entitlements")
def get_auth_entitlements(
    request: Request,
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> dict:
    user, is_privileged = resolve_authorized_context(
        db, identity, claims=getattr(request.state, "auth_claims", None)
    )
    is_ceo = is_privileged and is_ceo_email(user.email)
    is_founder = is_privileged and not is_ceo
    return {
        "user_id": user.id,
        "external_user_id": user.external_user_id,
        "email_verified": identity.email_verified,
        "auth_provider": identity.auth_provider,
        "is_founder": is_founder,
        "is_ceo": is_ceo,
        "unlimited_access": is_privileged,
        "subscription_required": not is_privileged,
        "plan": "founder" if is_founder else ("premium" if is_ceo else user.plan),
        "basic_credits": "unlimited" if is_privileged else int(user.basic_credits),
        "advanced_credits": "unlimited" if is_privileged else int(user.advanced_credits),
    }


def _to_user_profile_response(user) -> UserProfileResponse:
    saved_gender = user.gender if getattr(user, "gender", None) in {"male", "female"} else None
    return UserProfileResponse(
        id=user.id,
        external_user_id=user.external_user_id,
        email=user.email,
        full_name=user.full_name,
        gender=saved_gender,  # type: ignore[arg-type]
        requires_gender_completion=(saved_gender is None),
        plan=user.plan,
        basic_credits=int(user.basic_credits),
        advanced_credits=int(user.advanced_credits),
        skin_type=user.skin_type,
        hair_type=user.hair_type,
        primary_goal=user.primary_goal,
        created_at=user.created_at.isoformat(),
    )


@router.post("/auth/register", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
def register_profile(
    payload: UserRegistrationRequest,
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    try:
        user = register_user_with_gender(
            db,
            full_name=payload.full_name,
            email=payload.email,
            gender=payload.gender,
            skin_type=payload.skin_type,
            primary_goal=payload.primary_goal,
        )
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email is already registered.",
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gender must be either 'male' or 'female'.",
        ) from exc
    return _to_user_profile_response(user)


@router.get("/profile", response_model=UserProfileResponse)
def get_authenticated_profile(
    request: Request,
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    user, _ = resolve_authorized_context(
        db, identity, claims=getattr(request.state, "auth_claims", None)
    )
    return _to_user_profile_response(user)


@router.patch("/profile", response_model=UserProfileResponse)
def update_authenticated_profile(
    payload: UserProfileUpdateRequest,
    request: Request,
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    user, _ = resolve_authorized_context(
        db, identity, claims=getattr(request.state, "auth_claims", None)
    )
    try:
        updated = update_authenticated_user_gender(
            db,
            user,
            gender=payload.gender,
            full_name=payload.full_name,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gender must be either 'male' or 'female'.",
        ) from exc
    return _to_user_profile_response(updated)


@router.post("/consents")
def save_consent(
    payload: ConsentRequest,
    request: Request,
    external_user_id: str = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
) -> dict:
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    ip_addr = request.client.host if request.client else None
    consent = record_user_consent(
        db,
        user_id=user.id,
        image_processing_consent=payload.image_processing_consent,
        image_retention_consent=payload.image_retention_consent,
        retention_days=payload.retention_days,
        ip_hash=hash_ip(ip_addr),
    )
    return {
        "consent_id": consent.id,
        "image_processing_consent": consent.image_processing_consent,
        "image_retention_consent": consent.image_retention_consent,
        "retention_days": consent.retention_days,
    }


@router.post("/skin/cv-inspect")
async def cv_inspect_skin(
    image: UploadFile = File(...),
    _identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
) -> dict:
    """
    Stateless, zero-credit Phase 1 OpenCV inspection endpoint:
    Runs image quality assessment, facial landmark extraction, 8-region mapping,
    CIELAB/ITA/Delta-E00 colorimetry, and 10 deterministic uncertainty-aware skin metrics.
    """
    raw_bytes = await image.read()
    mime_type = validate_image_magic_bytes(raw_bytes, image.content_type)
    try:
        pre = validate_and_preprocess_image(raw_bytes, mime_type, domain="skin")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not pre.quality.passed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "error": (
                    pre.quality.failure_reasons[0]
                    if pre.quality.failure_reasons
                    else "Uploaded image did not pass image quality checks. Please upload another clear front-facing photograph."
                ),
                "quality_metrics": pre.quality.model_dump(),
            },
        )

    scored = compute_skin_index_and_assessment(pre)
    return {
        "quality_metrics": pre.quality.model_dump(),
        "face_regions": pre.face_regions,
        "colorimetry_cielab": pre.cielab_metrics,
        "skin_index": scored["skin_index"].model_dump(),
        "dimension_scores": [d.model_dump() for d in scored["dimension_scores"]],
        "region_assessments": [r.model_dump() for r in scored["region_assessments"]],
        "scoring_methodology": scored["scoring_methodology"].model_dump(),
    }


@router.post("/skin/analyze", response_model=SkinAnalyzeResponse)
async def analyze_skin(
    request: Request,
    image: UploadFile = File(...),
    tier: AnalysisTier = Form("basic"),
    retain_image: bool = Form(True),
    image_consent: bool = Form(True),
    skin_type: str | None = Form(None),
    skin_profile_json: str | None = Form(None),
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> SkinAnalyzeResponse:
    if not image_consent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit image processing consent is required before running AI analysis.",
        )

    user, is_founder = resolve_authorized_context(
        db, identity, claims=getattr(request.state, "auth_claims", None)
    )
    raw_bytes = await image.read()
    mime_type = validate_image_magic_bytes(raw_bytes, image.content_type)

    ip_addr = request.client.host if request.client else None
    record_user_consent(
        db,
        user_id=user.id,
        image_processing_consent=True,
        image_retention_consent=retain_image,
        retention_days=30 if retain_image else 0,
        ip_hash=hash_ip(ip_addr),
    )

    try:
        pre = validate_and_preprocess_image(raw_bytes, mime_type, domain="skin")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not pre.quality.passed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "error": "Uploaded image did not pass image quality checks. Please upload another clear front-facing photograph.",
                "quality_metrics": pre.quality.model_dump(),
            },
        )

    nextjs_skin_charged = verify_nextjs_charged_analysis(
        request.headers.get("x-nextjs-verified-analysis"),
        identity.external_user_id,
    )
    has_credit, remaining_credit = check_user_credit_or_bypass(
        user, tier=tier, is_founder=is_founder or nextjs_skin_charged
    )
    if not has_credit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": f"Your free {tier} analysis credits are exhausted ({remaining_credit} remaining). Please upgrade your plan to continue.",
                "code": "QUOTA_EXHAUSTED",
                "basic_credits": int(user.basic_credits),
                "advanced_credits": int(user.advanced_credits),
            },
        )

    stored_img = store_private_image(
        db,
        user_id=user.id,
        domain="skin",
        capture_mode=None,
        raw_bytes=raw_bytes,
        mime_type=mime_type,
        width=pre.width,
        height=pre.height,
        quality_report=pre.quality.model_dump(),
        retain_image=retain_image,
    )

    parsed_profile_raw: dict = {}
    if skin_profile_json:
        try:
            candidate = json.loads(skin_profile_json)
            if isinstance(candidate, dict):
                parsed_profile_raw = candidate
        except Exception:
            parsed_profile_raw = {}

    effective_skin_type = (
        skin_type
        or (parsed_profile_raw.get("skin_type") if isinstance(parsed_profile_raw.get("skin_type"), str) else None)
        or user.skin_type
    )
    # Retrieve gender ONLY from the authenticated backend UserRecord — never trust request body/JSON overrides
    trusted_gender = (
        user.gender if getattr(user, "gender", None) in {"male", "female"} else None
    )
    profile_ctx = SkinProfileContext(
        gender=trusted_gender,  # type: ignore[arg-type]
        age_range=parsed_profile_raw.get("age_range") if isinstance(parsed_profile_raw.get("age_range"), str) else None,
        skin_type=effective_skin_type,
        sensitivity=parsed_profile_raw.get("sensitivity") if isinstance(parsed_profile_raw.get("sensitivity"), str) else None,
        primary_goal=(
            parsed_profile_raw.get("primary_goal")
            if isinstance(parsed_profile_raw.get("primary_goal"), str)
            else user.primary_goal
        ),
        secondary_goals=(
            [g for g in parsed_profile_raw.get("secondary_goals", []) if isinstance(g, str)]
            if isinstance(parsed_profile_raw.get("secondary_goals"), list)
            else []
        ),
        hair_type=parsed_profile_raw.get("hair_type") if isinstance(parsed_profile_raw.get("hair_type"), str) else None,
        hair_goals=parsed_profile_raw.get("hair_goals") if isinstance(parsed_profile_raw.get("hair_goals"), str) else None,
        current_routine=parsed_profile_raw.get("current_routine") if isinstance(parsed_profile_raw.get("current_routine"), str) else None,
        current_products=parsed_profile_raw.get("current_products") if isinstance(parsed_profile_raw.get("current_products"), str) else None,
        ingredient_sensitivities=(
            [s for s in parsed_profile_raw.get("ingredient_sensitivities", []) if isinstance(s, str)]
            if isinstance(parsed_profile_raw.get("ingredient_sensitivities"), list)
            else []
        ),
        product_reactions=parsed_profile_raw.get("product_reactions") if isinstance(parsed_profile_raw.get("product_reactions"), str) else user.concern_notes,
    )

    pipeline_out = run_skin_analysis_pipeline(
        pre,
        user_skin_type=effective_skin_type,
        tier=tier,
        profile=profile_ctx,
    )
    routine = pipeline_out["recommendations"]
    skin_index_dump = pipeline_out["skin_index"].model_dump()
    dims_dump = [d.model_dump() for d in pipeline_out["dimension_scores"]]
    regions_dump = [r.model_dump() for r in pipeline_out["region_assessments"]]
    concerns_dump = [c.model_dump() for c in pipeline_out["structured_concerns"]]
    ingredients_dump = [i.model_dump() for i in pipeline_out["ingredient_guidance"]]
    plan_30_dump = [p.model_dump() for p in pipeline_out["plan_30_days"]]
    detailed_findings_dump = [f.model_dump() for f in pipeline_out["detailed_findings"]]
    skin_consult_dump = (
        pipeline_out["skin_consultation"].model_dump()
        if pipeline_out.get("skin_consultation") is not None
        else None
    )
    vision_status_dump = pipeline_out["vision_status"].model_dump()

    progress_comp = build_skin_progress_comparison(
        db,
        user_id=user.id,
        current_skin_index=skin_index_dump,
        current_dimensions=dims_dump,
        current_quality=pre.quality.model_dump(),
        current_concerns=pipeline_out["detected_concerns"],
        current_regions=regions_dump,
    )

    phase1_report = {
        "skin_index": skin_index_dump,
        "dimension_scores": dims_dump,
        "region_assessments": regions_dump,
        "structured_concerns": concerns_dump,
        "ingredient_guidance": ingredients_dump,
        "plan_30_days": plan_30_dump,
        "profile_vs_observed": pipeline_out["profile_vs_observed"],
        "available_features": pipeline_out["available_features"],
        "progress_comparison": progress_comp,
        "morning_steps": [s.model_dump() for s in routine.morning_steps],
        "evening_steps": [s.model_dump() for s in routine.evening_steps],
        "detailed_findings": detailed_findings_dump,
        "surface_shine_assessment": pipeline_out["surface_shine_assessment"],
        "skin_consultation": skin_consult_dump,
        "visible_hair_assessment": (
            pipeline_out["visible_hair_assessment"].model_dump()
            if pipeline_out.get("visible_hair_assessment") is not None
            else None
        ),
        "vision_status": vision_status_dump,
    }

    try:
        skin_rec, _, _ = save_skin_analysis_record(
            db,
            user_id=user.id,
            image_id=stored_img.id,
            tier=tier,
            quality_metrics=pre.quality.model_dump(),
            face_regions=pre.face_regions,
            colorimetry_cielab=pre.cielab_metrics,
            module_outputs=[m.model_dump() for m in pipeline_out["module_outputs"]],
            detected_concerns=pipeline_out["detected_concerns"],
            confidence_summary=pipeline_out["confidence_summary"],
            summary=pipeline_out["summary"],
            routine=routine,
            phase1_report=phase1_report,
            commit=False,
        )
        credit_info = deduct_user_credit_if_needed(
            db,
            user,
            tier=tier,
            is_founder=is_founder,
            commit=False,
            analysis_id=skin_rec.id,
            already_charged_via_nextjs=nextjs_skin_charged
            or is_verified_nextjs_credit_authority(request),
        )
        db.commit()
        db.refresh(skin_rec)
        if not is_founder:
            db.refresh(user)
    except Exception as exc:
        db.rollback()
        record_diagnostic_event(
            request_id=new_request_id(),
            route="/api/skin/analyze",
            stage="persistence",
            duration_ms=0,
            ok=False,
            http_status=500,
            error_code="DB_PERSISTENCE_FAILED",
            error_category="database_error",
            safe_message=f"Skin analysis DB transaction rolled back cleanly: {type(exc).__name__}",
            db_status="error",
            credit_tx_status="not_deducted_on_error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save analysis report atomically. No credit was deducted.",
        ) from exc

    record_diagnostic_event(
        request_id=new_request_id(),
        route="/api/skin/analyze",
        stage="completed",
        duration_ms=0,
        ok=vision_status_dump.get("status") != "api_error",
        http_status=200,
        error_code="OK" if vision_status_dump.get("available") else str(vision_status_dump.get("status") or "CV_ONLY"),
        error_category="none",
        safe_message=str(vision_status_dump.get("notice") or "Skin analysis completed."),
        model=vision_status_dump.get("model_used"),
        db_status="ok",
        credit_tx_status="skipped_unlimited" if is_founder else "deducted",
    )
    stored_phase1 = (
        skin_rec.module_outputs.get("phase1_report")
        if isinstance(skin_rec.module_outputs, dict)
        else {}
    ) or {}
    ceo_meta_dict = stored_phase1.get("ceo_verification")

    return SkinAnalyzeResponse(
        analysis_id=skin_rec.id,
        image_id=stored_img.id,
        tier=tier,
        created_at=skin_rec.created_at.isoformat(),
        founder_access=bool(is_founder),
        credits_deducted=int(credit_info["credits_deducted"]),
        credits_remaining=credit_info,
        quality_metrics=pre.quality,
        face_regions=pre.face_regions,
        colorimetry_cielab=pre.cielab_metrics,
        module_outputs=pipeline_out["module_outputs"],
        detected_concerns=pipeline_out["detected_concerns"],
        confidence_summary=pipeline_out["confidence_summary"],
        summary=pipeline_out["summary"],
        recommendations=routine,
        skin_index=pipeline_out["skin_index"],
        dimension_scores=pipeline_out["dimension_scores"],
        region_assessments=pipeline_out["region_assessments"],
        structured_concerns=pipeline_out["structured_concerns"],
        ingredient_guidance=pipeline_out["ingredient_guidance"],
        plan_30_days=pipeline_out["plan_30_days"],
        profile_vs_observed=pipeline_out["profile_vs_observed"],
        progress_comparison=(
            SkinProgressComparison(**progress_comp) if progress_comp is not None else None
        ),
        available_features=pipeline_out["available_features"],
        detailed_findings=pipeline_out["detailed_findings"],
        surface_shine_assessment=pipeline_out["surface_shine_assessment"],
        skin_consultation=pipeline_out["skin_consultation"],
        visible_hair_assessment=pipeline_out["visible_hair_assessment"],
        ceo_verification=(
            CeoVerificationMetadata(**ceo_meta_dict)
            if isinstance(ceo_meta_dict, dict)
            else None
        ),
        scoring_methodology=pipeline_out["scoring_methodology"],
        vision_status=pipeline_out["vision_status"],
    )


@router.post("/hair/analyze", response_model=HairAnalyzeResponse)
async def analyze_hair(
    request: Request,
    image: UploadFile = File(...),
    tier: AnalysisTier = Form("basic"),
    capture_mode: HairCaptureMode = Form("general_hair"),
    retain_image: bool = Form(True),
    image_consent: bool = Form(True),
    hair_type: str | None = Form(None),
    hair_goals: str | None = Form(None),
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> HairAnalyzeResponse:
    if not image_consent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit image processing consent is required before running AI analysis.",
        )

    user, is_founder = resolve_authorized_context(
        db, identity, claims=getattr(request.state, "auth_claims", None)
    )
    raw_bytes = await image.read()
    mime_type = validate_image_magic_bytes(raw_bytes, image.content_type)

    ip_addr = request.client.host if request.client else None
    record_user_consent(
        db,
        user_id=user.id,
        image_processing_consent=True,
        image_retention_consent=retain_image,
        retention_days=30 if retain_image else 0,
        ip_hash=hash_ip(ip_addr),
    )

    try:
        pre = validate_and_preprocess_image(
            raw_bytes, mime_type, domain="hair", capture_mode=capture_mode
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not pre.quality.passed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "error": "Uploaded hair/scalp image did not pass quality validation. Please upload another clear photograph.",
                "quality_metrics": pre.quality.model_dump(),
            },
        )

    nextjs_hair_charged = verify_nextjs_charged_analysis(
        request.headers.get("x-nextjs-verified-analysis"),
        identity.external_user_id,
    )
    has_credit, remaining_credit = check_user_credit_or_bypass(
        user, tier=tier, is_founder=is_founder or nextjs_hair_charged
    )
    if not has_credit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": f"Your free {tier} analysis credits are exhausted ({remaining_credit} remaining). Please upgrade your plan to continue.",
                "code": "QUOTA_EXHAUSTED",
                "basic_credits": int(user.basic_credits),
                "advanced_credits": int(user.advanced_credits),
            },
        )

    stored_img = store_private_image(
        db,
        user_id=user.id,
        domain="hair",
        capture_mode=capture_mode,
        raw_bytes=raw_bytes,
        mime_type=mime_type,
        width=pre.width,
        height=pre.height,
        quality_report=pre.quality.model_dump(),
        retain_image=retain_image,
    )

    effective_hair_type = hair_type or user.hair_type
    pipeline_out = run_hair_analysis_pipeline(
        pre,
        capture_mode=capture_mode,
        user_hair_type=effective_hair_type,
        user_hair_goals=hair_goals or user.primary_goal,
        tier=tier,
    )
    routine = generate_domain_routine(
        domain="hair",
        hair_type=effective_hair_type,
        primary_goal=hair_goals or user.primary_goal,
        detected_concerns=pipeline_out["detected_concerns"],
    )

    hair_scores_dump = [s.model_dump() for s in pipeline_out["hair_scores"]]
    hair_findings_dump = [f.model_dump() for f in pipeline_out["detailed_findings"]]
    hair_consult_dump = (
        pipeline_out["hair_consultation"].model_dump()
        if pipeline_out.get("hair_consultation") is not None
        else None
    )
    vision_status_dump = pipeline_out["vision_status"].model_dump()

    hair_progress = build_hair_progress_comparison(
        db,
        user_id=user.id,
        capture_mode=capture_mode,
        current_overall_score=pipeline_out["overall_hair_score"],
        current_hair_scores=hair_scores_dump,
        current_quality=pre.quality.model_dump(),
        current_concerns=pipeline_out["detected_concerns"],
    )
    hair_report = {
        "hair_scores": hair_scores_dump,
        "overall_hair_score": pipeline_out["overall_hair_score"],
        "hair_scoring_version": pipeline_out["hair_scoring_version"],
        "detailed_findings": hair_findings_dump,
        "hair_consultation": hair_consult_dump,
        "vision_status": vision_status_dump,
        "progress_comparison": hair_progress,
    }

    try:
        hair_rec, _, _ = save_hair_analysis_record(
            db,
            user_id=user.id,
            image_id=stored_img.id,
            tier=tier,
            capture_mode=capture_mode,
            density_allowed=pipeline_out["density_allowed"],
            quality_metrics=pre.quality.model_dump(),
            module_outputs=[m.model_dump() for m in pipeline_out["module_outputs"]],
            detected_concerns=pipeline_out["detected_concerns"],
            confidence_summary=pipeline_out["confidence_summary"],
            summary=pipeline_out["summary"],
            routine=routine,
            hair_report=hair_report,
            commit=False,
        )
        credit_info = deduct_user_credit_if_needed(
            db,
            user,
            tier=tier,
            is_founder=is_founder,
            commit=False,
            analysis_id=hair_rec.id,
            already_charged_via_nextjs=nextjs_hair_charged
            or is_verified_nextjs_credit_authority(request),
        )
        db.commit()
        db.refresh(hair_rec)
        if not is_founder:
            db.refresh(user)
    except Exception as exc:
        db.rollback()
        record_diagnostic_event(
            request_id=new_request_id(),
            route="/api/hair/analyze",
            stage="persistence",
            duration_ms=0,
            ok=False,
            http_status=500,
            error_code="DB_PERSISTENCE_FAILED",
            error_category="database_error",
            safe_message=f"Hair analysis DB transaction rolled back cleanly: {type(exc).__name__}",
            db_status="error",
            credit_tx_status="not_deducted_on_error",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save hair analysis report atomically. No credit was deducted.",
        ) from exc

    record_diagnostic_event(
        request_id=new_request_id(),
        route="/api/hair/analyze",
        stage="completed",
        duration_ms=0,
        ok=True,
        http_status=200,
        error_code="OK" if vision_status_dump.get("available") else str(vision_status_dump.get("status") or "CV_ONLY"),
        error_category="none",
        safe_message=str(vision_status_dump.get("notice") or "Hair analysis completed."),
        model=vision_status_dump.get("model_used"),
        db_status="ok",
        credit_tx_status="skipped_unlimited" if is_founder else "deducted",
    )

    return HairAnalyzeResponse(
        analysis_id=hair_rec.id,
        image_id=stored_img.id,
        capture_mode=capture_mode,
        density_allowed=pipeline_out["density_allowed"],
        tier=tier,
        created_at=hair_rec.created_at.isoformat(),
        founder_access=bool(is_founder),
        credits_deducted=int(credit_info["credits_deducted"]),
        credits_remaining=credit_info,
        quality_metrics=pre.quality,
        module_outputs=pipeline_out["module_outputs"],
        detected_concerns=pipeline_out["detected_concerns"],
        confidence_summary=pipeline_out["confidence_summary"],
        summary=pipeline_out["summary"],
        upload_guidelines=pipeline_out["upload_guidelines"],
        recommendations=routine,
        hair_scores=pipeline_out["hair_scores"],
        overall_hair_score=pipeline_out["overall_hair_score"],
        hair_scoring_version=pipeline_out["hair_scoring_version"],
        detailed_findings=pipeline_out["detailed_findings"],
        hair_consultation=pipeline_out["hair_consultation"],
        progress_comparison=(
            SkinProgressComparison(**hair_progress) if hair_progress is not None else None
        ),
        vision_status=pipeline_out["vision_status"],
    )


@router.get("/analysis/history", response_model=list[HistoryItem])
def get_analysis_history(
    request: Request,
    domain: Literal["skin", "hair"] | None = None,
    external_user_id: str = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
) -> list[HistoryItem]:
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    rows = list_user_history(db, user.id)
    if domain is not None:
        rows = [r for r in rows if r.domain == domain]
    return [
        HistoryItem(
            id=r.id,
            domain="hair" if r.domain == "hair" else "skin",
            analysis_record_id=r.analysis_record_id,
            image_id=r.image_id,
            tier=r.tier,
            title=r.title,
            summary=r.summary,
            created_at=r.created_at.isoformat(),
        )
        for r in rows
    ]


@router.get("/analysis/{analysis_id}")
def get_analysis_detail(
    analysis_id: str,
    request: Request,
    external_user_id: str = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
) -> dict:
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    detail = get_owned_analysis_detail(db, user_id=user.id, analysis_id=analysis_id)
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis record not found or access denied.",
        )
    return detail


@router.get("/analysis/{analysis_id}/pdf")
def download_analysis_pdf(
    analysis_id: str,
    request: Request,
    external_user_id: str = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
) -> Response:
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    detail = get_owned_analysis_detail(db, user_id=user.id, analysis_id=analysis_id)
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis record not found or access denied.",
        )
    if (
        detail.get("tier") != "advanced"
        and not has_unlimited_access_email(user.email)
        and user.plan not in {"founder", "premium"}
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Downloadable PDF reports are included with Advanced AI Analysis.",
        )

    user_image_bytes = load_owned_image_bytes(
        db, user_id=user.id, image_id=detail.get("image_id")
    )
    pdf_bytes = generate_skin_analysis_pdf(
        detail,
        user.full_name or user.email,
        user_image_bytes=user_image_bytes,
    )
    download_filename = (
        "Skinbeauty4u_Hair_Analysis_Report.pdf"
        if detail.get("domain") == "hair"
        else "Skinbeauty4u_Skin_Analysis_Report.pdf"
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{download_filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/reports/verify/{report_id}")
def verify_official_report(
    report_id: str,
    code: str | None = None,
    db: Session = Depends(get_db),
) -> dict:
    """
    Genuine server-side report authenticity verification endpoint.
    Checks real issued record existence and HMAC verification code without exposing private user data.
    """
    result = verify_report_authenticity(db, report_id=report_id, code=code)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report ID not found in verified issuance registry.",
        )
    return result


@router.delete("/analysis/{analysis_id}")
def delete_analysis(
    analysis_id: str,
    request: Request,
    external_user_id: str = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
) -> dict:
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    deleted = delete_owned_analysis_and_image(
        db, user_id=user.id, analysis_id=analysis_id
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis record not found or access denied.",
        )
    return {"deleted": True, "analysis_id": analysis_id}


@router.post("/recommendations", response_model=RoutinePlan)
def compute_recommendations(
    payload: RecommendationRequest,
    request: Request,
    external_user_id: str = Depends(require_authenticated_user),
    db: Session = Depends(get_db),
) -> RoutinePlan:
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    if payload.analysis_id:
        detail = get_owned_analysis_detail(
            db, user_id=user.id, analysis_id=payload.analysis_id
        )
        if detail is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced analysis not found or access denied.",
            )
    merged = RecommendationRequest(
        domain=payload.domain,
        skin_type=payload.skin_type or user.skin_type,
        hair_type=payload.hair_type or user.hair_type,
        primary_goal=payload.primary_goal or user.primary_goal,
        detected_concerns=payload.detected_concerns,
        analysis_id=payload.analysis_id,
    )
    return build_recommendations(merged)
