from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

ModelTrainingStatus = Literal[
    "not_implemented",
    "architecture_implemented",
    "dataset_required",
    "training_required",
    "validation_required",
    "production_ready",
]

ModelDeploymentStatus = Literal[
    "not_deployed",
    "architecture_only",
    "awaiting_training",
    "awaiting_validation",
    "production_ready",
]

HairCaptureMode = Literal["general_hair", "scalp_closeup", "hairline"]
AnalysisTier = Literal["basic", "advanced"]
GenderType = Literal["male", "female"]


class UserRegistrationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=320)
    gender: GenderType
    skin_type: str | None = Field(default=None, max_length=64)
    primary_goal: str | None = Field(default=None, max_length=200)

    @field_validator("full_name", "email", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("gender", mode="before")
    @classmethod
    def _normalize_gender(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        lower = value.lower()
        if "@" not in lower or "." not in lower.split("@", 1)[-1]:
            raise ValueError("Enter a valid email address.")
        return lower


class UserProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    gender: GenderType

    @field_validator("full_name", mode="before")
    @classmethod
    def _strip_optional_name(cls, value: Any) -> Any:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped if stripped else None
        return value

    @field_validator("gender", mode="before")
    @classmethod
    def _normalize_update_gender(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value


class UserProfileResponse(BaseModel):
    id: str
    external_user_id: str
    email: str
    full_name: str
    gender: GenderType | None = None
    requires_gender_completion: bool = False
    plan: str
    basic_credits: int
    advanced_credits: int
    skin_type: str | None = None
    hair_type: str | None = None
    primary_goal: str | None = None
    created_at: str


class ImageQualityReport(BaseModel):
    passed: bool
    format: str
    width: int
    height: int
    blur_score: float
    blur_status: Literal["sharp", "acceptable", "blurry"]
    brisque_score: float | None = None
    brisque_status: Literal["good", "acceptable", "poor"] = "acceptable"
    brisque_method: str = "mscn_nss_deterministic"
    mean_brightness: float
    lighting_status: Literal["even", "too_dark", "too_bright", "uneven"]
    overexposed_ratio: float
    underexposed_ratio: float
    white_balance_cast: float
    white_balance_status: Literal["balanced", "warm_cast", "cool_cast"]
    face_detected: bool | None = None
    face_count: int = 0
    alignment_status: str
    landmark_method: str = "none"
    skin_region_visible: bool | None = None
    hair_region_visible: bool | None = None
    shadow_ratio: float | None = None
    shadow_status: Literal["low", "moderate", "excessive", "not_applicable"] = "not_applicable"
    beauty_filter_detected: bool = False
    beauty_filter_confidence: float | None = None
    face_positioning_issue: str | None = None
    image_quality_score: int = 0
    quality_status: Literal["Good", "Acceptable", "Poor"] = "Acceptable"
    quality_confidence: float = 0.0
    suitable_for_skin: bool = False
    suitable_for_hair: bool = False
    quality_observations: list[str] = Field(default_factory=list)
    failure_reasons: list[str] = Field(default_factory=list)
    guidance: list[str] = Field(default_factory=list)


class ScoringMethodologyDoc(BaseModel):
    version: str = "skin-index-v2.0.0"
    summary: str
    weights: dict[str, float] = Field(default_factory=dict)
    metric_scale: str = "0-100 cosmetic appearance index (higher scores reflect calmer, more uniform visible appearance)"
    normalization: list[str] = Field(default_factory=list)
    confidence_gating: list[str] = Field(default_factory=list)
    uncertainty_model: str = ""
    limitations: list[str] = Field(default_factory=list)


class SkinDimensionScore(BaseModel):
    dimension_id: str
    label: str
    score: float | None = None
    available: bool
    weight: float
    confidence: float
    uncertainty_margin: float | None = None
    uncertainty_note: str = ""
    status_label: str
    unavailable_reason: str | None = None
    signal_basis: str
    measurable_signals: dict[str, Any] = Field(default_factory=dict)


class SkinIndexResult(BaseModel):
    score: float | None = None
    available: bool
    scoring_version: str = "skin-index-v2.0.0"
    confidence: float
    methodology_summary: str
    weights_used: dict[str, float] = Field(default_factory=dict)
    available_dimensions: int
    total_dimensions: int
    unavailable_dimensions: list[str] = Field(default_factory=list)
    notice: str
    scoring_methodology: ScoringMethodologyDoc | None = None


class FacialRegionAssessment(BaseModel):
    region_id: str
    label: str
    visible: bool
    score: float | None = None
    concern_prominence: Literal["low", "moderate", "elevated", "unavailable"]
    severity_label: Literal["None", "Mild", "Moderate", "Prominent", "Not assessable"] = "None"
    basis: Literal["observed", "estimated", "not_assessable"] = "estimated"
    confidence: float
    observations: list[str] = Field(default_factory=list)
    detected_concerns: list[str] = Field(default_factory=list)
    evidence: str
    suggested_care: str
    unavailable_reason: str | None = None
    bounds: dict[str, int] | None = None


class SkinConcernDetail(BaseModel):
    concern_id: str
    concern_name: str
    location: str
    severity: Literal["mild", "moderate", "notable"]
    why_identified: str
    visual_evidence: str
    confidence: float
    contributing_factors: list[str] = Field(default_factory=list)
    recommended_care: str
    what_to_monitor: str
    goal_aligned: bool = False


class RoutineStepDetail(BaseModel):
    step_number: int
    step_name: str
    category: str
    identified_observation: str = ""
    what_it_does: str
    why_recommended: str
    product_characteristics: str = ""
    how_to_use: str
    frequency_of_use: str = ""
    precautions: str


class IngredientGuidanceItem(BaseModel):
    ingredient_id: str
    name: str
    purpose: str
    potential_benefits: str
    suitable_goals: list[str] = Field(default_factory=list)
    how_to_introduce: str
    potential_irritation: str
    compatibility_notes: str
    personalized_relevance: str
    avoid_due_to_sensitivity: bool = False


class ThirtyDayPhase(BaseModel):
    week_range: str
    title: str
    focus: str
    actions: list[str] = Field(default_factory=list)
    watch_for: str


class ProgressDimensionDelta(BaseModel):
    dimension_id: str
    label: str
    previous_score: float | None = None
    current_score: float | None = None
    delta: float | None = None


class SkinProgressComparison(BaseModel):
    previous_analysis_id: str
    previous_created_at: str
    previous_skin_index: float | None = None
    current_skin_index: float | None = None
    skin_index_delta: float | None = None
    comparable_conditions: bool
    comparability_warning: str | None = None
    dimension_deltas: list[ProgressDimensionDelta] = Field(default_factory=list)
    concern_changes: list[str] = Field(default_factory=list)
    region_changes: list[str] = Field(default_factory=list)
    routine_adjustment_suggestions: list[str] = Field(default_factory=list)


class SkinProfileContext(BaseModel):
    gender: GenderType | None = None
    age_range: str | None = None
    skin_type: str | None = None
    hair_type: str | None = None
    hair_goals: str | None = None
    sensitivity: str | None = None
    primary_goal: str | None = None
    secondary_goals: list[str] = Field(default_factory=list)
    current_routine: str | None = None
    current_products: str | None = None
    ingredient_sensitivities: list[str] = Field(default_factory=list)
    product_reactions: str | None = None


class VisionCharacteristicFinding(BaseModel):
    characteristic_id: str
    label: str
    status: Literal["observed", "estimated", "not_assessable", "not_enough_image_information"]
    assessment: str
    confidence: Literal["high", "moderate", "low", "unavailable"]
    confidence_score: float | None = None
    supporting_evidence: str


class VisibleHairAssessment(BaseModel):
    score: float | None = None
    available: bool = False
    scoring_version: str = "visible-hair-single-photo-v1.0.0"
    confidence: float = 0.0
    status_label: str = "Not enough visual information"
    single_photo_scope_note: str = (
        "Assessed exclusively from visible hair and frontal hairline framing inside the single uploaded face photograph. "
        "Separate scalp, crown, or back-of-head photographs were not captured."
    )
    unavailable_reason: str | None = None
    findings: list[VisionCharacteristicFinding] = Field(default_factory=list)


class CeoVerificationMetadata(BaseModel):
    report_title: str = "Official AI Report Verification"
    issued_by: str = "Skinbeauty4u AI analysis system"
    authorized_by: str | None = None
    verified_by: str = "Subhranshu Sekhar"
    designation: str = "Chief Executive Officer"
    organization: str = "Skinbeauty4u"
    report_id: str
    verification_date: str
    verification_code: str
    verification_endpoint: str
    signature_asset_available: bool = False
    signature_placeholder_notice: str
    verification_statement: str


class HairAssessmentScore(BaseModel):
    metric_id: str
    label: str
    score: float | None = None
    available: bool
    confidence: float
    status_label: str
    explanation: str
    supporting_observations: str
    unavailable_reason: str | None = None


class SkinConsultation(BaseModel):
    assessment_summary: str
    main_visible_concerns: list[str] = Field(default_factory=list)
    positive_characteristics: list[str] = Field(default_factory=list)
    morning_routine: list[RoutineStepDetail] = Field(default_factory=list)
    evening_routine: list[RoutineStepDetail] = Field(default_factory=list)
    recommended_ingredients: list[str] = Field(default_factory=list)
    cautious_ingredients: list[str] = Field(default_factory=list)
    practical_habits: list[str] = Field(default_factory=list)
    professional_guidance_note: str


class HairConsultation(BaseModel):
    assessment_summary: str
    main_visible_concerns: list[str] = Field(default_factory=list)
    positive_characteristics: list[str] = Field(default_factory=list)
    daily_care_suggestions: list[str] = Field(default_factory=list)
    washing_guidance: list[str] = Field(default_factory=list)
    scalp_care_suggestions: list[str] = Field(default_factory=list)
    recommended_ingredient_categories: list[str] = Field(default_factory=list)
    cautious_ingredients_or_habits: list[str] = Field(default_factory=list)
    practical_habits: list[str] = Field(default_factory=list)
    capture_mode_note: str
    professional_guidance_note: str


class GeminiVisionMeta(BaseModel):
    available: bool = False
    model_used: str | None = None
    status: Literal["success", "unconfigured", "api_error", "malformed_response", "timeout"] = "unconfigured"
    notice: str = ""


class ModuleAnalysisOutput(BaseModel):
    module_id: str
    task: str
    architecture: str
    model_status: ModelTrainingStatus
    executed_mode: Literal["trained_model", "cv_telemetry_only", "awaiting_trained_weights"]
    measurable_signals: dict[str, Any] = Field(default_factory=dict)
    prediction: dict[str, Any] | None = None
    confidence: float | None = None
    note: str


class RoutinePlan(BaseModel):
    morning_routine: list[str] = Field(default_factory=list)
    evening_routine: list[str] = Field(default_factory=list)
    weekly_routine: list[str] = Field(default_factory=list)
    type_specific: list[str] = Field(default_factory=list)
    concern_specific: list[str] = Field(default_factory=list)
    matched_ingredients: list[dict[str, Any]] = Field(default_factory=list)
    matched_products: list[dict[str, Any]] = Field(default_factory=list)
    llm_explanation: str | None = None
    morning_steps: list[RoutineStepDetail] = Field(default_factory=list)
    evening_steps: list[RoutineStepDetail] = Field(default_factory=list)
    disclaimer: str


class ModelRegistryEntry(BaseModel):
    model_name: str
    architecture: str
    domain: Literal["skin", "hair", "shared"]
    task: str
    version: str
    weights_path: str
    weights_present_on_disk: bool
    dataset_used: str
    training_status: ModelTrainingStatus
    deployment_status: ModelDeploymentStatus
    evaluation_metrics: dict[str, float | None] = Field(default_factory=dict)
    notes: str


class ModelsStatusResponse(BaseModel):
    total_models: int
    production_ready_count: int
    awaiting_training_count: int
    models: list[ModelRegistryEntry]


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database_connected: bool
    database_backend: str
    runtime: dict[str, Any]
    ready_models: int
    total_registered_models: int


class SkinAnalyzeResponse(BaseModel):
    analysis_id: str
    image_id: str
    domain: Literal["skin"] = "skin"
    tier: AnalysisTier
    created_at: str
    founder_access: bool = False
    credits_deducted: int = 0
    credits_remaining: dict[str, Any] = Field(default_factory=dict)
    quality_metrics: ImageQualityReport
    face_regions: dict[str, Any]
    colorimetry_cielab: dict[str, Any]
    module_outputs: list[ModuleAnalysisOutput]
    detected_concerns: list[str]
    confidence_summary: dict[str, Any]
    summary: str
    recommendations: RoutinePlan
    skin_index: SkinIndexResult | None = None
    dimension_scores: list[SkinDimensionScore] = Field(default_factory=list)
    region_assessments: list[FacialRegionAssessment] = Field(default_factory=list)
    structured_concerns: list[SkinConcernDetail] = Field(default_factory=list)
    ingredient_guidance: list[IngredientGuidanceItem] = Field(default_factory=list)
    plan_30_days: list[ThirtyDayPhase] = Field(default_factory=list)
    profile_vs_observed: dict[str, Any] = Field(default_factory=dict)
    progress_comparison: SkinProgressComparison | None = None
    available_features: list[str] = Field(default_factory=list)
    detailed_findings: list[VisionCharacteristicFinding] = Field(default_factory=list)
    surface_shine_assessment: dict[str, Any] | None = None
    skin_consultation: SkinConsultation | None = None
    visible_hair_assessment: VisibleHairAssessment | None = None
    ceo_verification: CeoVerificationMetadata | None = None
    scoring_methodology: ScoringMethodologyDoc | None = None
    vision_status: GeminiVisionMeta = Field(default_factory=GeminiVisionMeta)


class HairAnalyzeResponse(BaseModel):
    analysis_id: str
    image_id: str
    domain: Literal["hair"] = "hair"
    capture_mode: HairCaptureMode
    density_allowed: bool
    tier: AnalysisTier
    created_at: str
    founder_access: bool = False
    credits_deducted: int = 0
    credits_remaining: dict[str, Any] = Field(default_factory=dict)
    quality_metrics: ImageQualityReport
    module_outputs: list[ModuleAnalysisOutput]
    detected_concerns: list[str]
    confidence_summary: dict[str, Any]
    summary: str
    upload_guidelines: dict[str, list[str]]
    recommendations: RoutinePlan
    hair_scores: list[HairAssessmentScore] = Field(default_factory=list)
    overall_hair_score: float | None = None
    hair_scoring_version: str = "hair-index-v1.0.0"
    detailed_findings: list[VisionCharacteristicFinding] = Field(default_factory=list)
    hair_consultation: HairConsultation | None = None
    progress_comparison: SkinProgressComparison | None = None
    vision_status: GeminiVisionMeta = Field(default_factory=GeminiVisionMeta)


class HistoryItem(BaseModel):
    id: str
    domain: Literal["skin", "hair"]
    analysis_record_id: str
    image_id: str | None = None
    tier: str
    title: str
    summary: str
    created_at: str


class RecommendationRequest(BaseModel):
    domain: Literal["skin", "hair"]
    skin_type: str | None = None
    hair_type: str | None = None
    primary_goal: str | None = None
    detected_concerns: list[str] = Field(default_factory=list)
    analysis_id: str | None = None


class ConsentRequest(BaseModel):
    image_processing_consent: bool
    image_retention_consent: bool
    retention_days: int = Field(default=30, ge=0, le=365)
