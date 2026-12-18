from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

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
    failure_reasons: list[str] = Field(default_factory=list)
    guidance: list[str] = Field(default_factory=list)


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
