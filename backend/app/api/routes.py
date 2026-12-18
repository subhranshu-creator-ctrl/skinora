from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import check_db_health, get_db
from app.core.security import (
    AuthenticatedIdentity,
    hash_ip,
    require_authenticated_identity,
    require_authenticated_user,
    validate_image_magic_bytes,
)
from app.registry.model_registry import get_registered_models
import json

from app.schemas.api import (
    AnalysisTier,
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
)
from app.services.auth_service import resolve_authorized_context, resolve_authorized_user
from app.services.database_service import (
<<<<<<< HEAD
    check_user_credit_or_bypass,
    deduct_user_credit_if_needed,
=======
    build_skin_progress_comparison,
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
    delete_owned_analysis_and_image,
    ensure_and_consume_credit,
    get_owned_analysis_detail,
    list_user_history,
    record_user_consent,
    save_hair_analysis_record,
    save_skin_analysis_record,
    store_private_image,
)
from app.services.hair_service import run_hair_analysis_pipeline
from app.services.image_processing import validate_and_preprocess_image
from app.services.inference_service import inference_service
from app.services.pdf_service import generate_skin_analysis_pdf
from app.services.recommendation_service import build_recommendations
from app.services.report_service import generate_domain_routine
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


@router.get("/auth/entitlements")
def get_auth_entitlements(
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> dict:
    user, is_founder = resolve_authorized_context(db, identity)
    return {
        "user_id": user.id,
        "external_user_id": user.external_user_id,
        "email_verified": identity.email_verified,
        "auth_provider": identity.auth_provider,
        "is_founder": is_founder,
        "unlimited_access": is_founder,
        "subscription_required": not is_founder,
        "plan": "founder" if is_founder else user.plan,
        "basic_credits": "unlimited" if is_founder else int(user.basic_credits),
        "advanced_credits": "unlimited" if is_founder else int(user.advanced_credits),
    }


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


@router.post("/skin/analyze", response_model=SkinAnalyzeResponse)
async def analyze_skin(
    request: Request,
    image: UploadFile = File(...),
    tier: AnalysisTier = Form("basic"),
    retain_image: bool = Form(True),
    image_consent: bool = Form(True),
    skin_type: str | None = Form(None),
<<<<<<< HEAD
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
=======
    skin_profile_json: str | None = Form(None),
    external_user_id: str = Depends(require_authenticated_user),
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
    db: Session = Depends(get_db),
) -> SkinAnalyzeResponse:
    if not image_consent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit image processing consent is required before running AI analysis.",
        )

<<<<<<< HEAD
    user, is_founder = resolve_authorized_context(db, identity)
=======
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    allowed, _ = ensure_and_consume_credit(db, user=user, tier=tier, deduct=False)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your {user.plan} plan {tier} analysis credits are exhausted.",
        )

>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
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

    has_credit, remaining_credit = check_user_credit_or_bypass(
        user, tier=tier, is_founder=is_founder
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
    profile_ctx = SkinProfileContext(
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

    progress_comp = build_skin_progress_comparison(
        db,
        user_id=user.id,
        current_skin_index=skin_index_dump,
        current_dimensions=dims_dump,
        current_quality=pre.quality.model_dump(),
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
    }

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
    )
    ensure_and_consume_credit(db, user=user, tier=tier, deduct=True)

    credit_info = deduct_user_credit_if_needed(
        db, user, tier=tier, is_founder=is_founder
    )

    return SkinAnalyzeResponse(
        analysis_id=skin_rec.id,
        image_id=stored_img.id,
        tier=tier,
        created_at=skin_rec.created_at.isoformat(),
        founder_access=bool(credit_info["founder_access"]),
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
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
    db: Session = Depends(get_db),
) -> HairAnalyzeResponse:
    if not image_consent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit image processing consent is required before running AI analysis.",
        )

<<<<<<< HEAD
    user, is_founder = resolve_authorized_context(db, identity)
=======
    user = resolve_authorized_user(
        db, external_user_id, claims=getattr(request.state, "auth_claims", None)
    )
    allowed, _ = ensure_and_consume_credit(db, user=user, tier=tier, deduct=False)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your {user.plan} plan {tier} analysis credits are exhausted.",
        )

>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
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

    has_credit, remaining_credit = check_user_credit_or_bypass(
        user, tier=tier, is_founder=is_founder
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
        pre, capture_mode=capture_mode, user_hair_type=effective_hair_type
    )
    routine = generate_domain_routine(
        domain="hair",
        hair_type=effective_hair_type,
        primary_goal=user.primary_goal,
        detected_concerns=pipeline_out["detected_concerns"],
    )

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
    )
    ensure_and_consume_credit(db, user=user, tier=tier, deduct=True)

    credit_info = deduct_user_credit_if_needed(
        db, user, tier=tier, is_founder=is_founder
    )

    return HairAnalyzeResponse(
        analysis_id=hair_rec.id,
        image_id=stored_img.id,
        capture_mode=capture_mode,
        density_allowed=pipeline_out["density_allowed"],
        tier=tier,
        created_at=hair_rec.created_at.isoformat(),
        founder_access=bool(credit_info["founder_access"]),
        credits_deducted=int(credit_info["credits_deducted"]),
        credits_remaining=credit_info,
        quality_metrics=pre.quality,
        module_outputs=pipeline_out["module_outputs"],
        detected_concerns=pipeline_out["detected_concerns"],
        confidence_summary=pipeline_out["confidence_summary"],
        summary=pipeline_out["summary"],
        upload_guidelines=pipeline_out["upload_guidelines"],
        recommendations=routine,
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
    if detail.get("domain") != "skin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Detailed PDF export is currently available for Skin Analysis reports.",
        )
    if detail.get("tier") != "advanced" and user.plan != "founder":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Downloadable PDF reports are included with Advanced AI Analysis.",
        )

    pdf_bytes = generate_skin_analysis_pdf(detail, user.full_name or user.email)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="skinbeauty-skin-report-{analysis_id[:8]}.pdf"',
            "Cache-Control": "no-store",
        },
    )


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
