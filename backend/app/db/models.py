from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _uuid_str() -> str:
    return str(uuid.uuid4())


class UserRecord(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    external_user_id: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    gender: Mapped[str | None] = mapped_column(String(16), nullable=True)
    plan: Mapped[str] = mapped_column(String(32), default="free")
    basic_credits: Mapped[int] = mapped_column(Integer, default=2)
    advanced_credits: Mapped[int] = mapped_column(Integer, default=2)
    free_allowance_version: Mapped[int] = mapped_column(Integer, default=2)
    skin_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    hair_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    primary_goal: Mapped[str | None] = mapped_column(String(200), nullable=True)
    concern_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now
    )


class UserConsentRecord(Base):
    __tablename__ = "user_consents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    image_processing_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    image_retention_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_version: Mapped[str] = mapped_column(String(32), default="1.0")
    retention_days: Mapped[int] = mapped_column(Integer, default=30)
    ip_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    consented_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ModelVersionRecord(Base):
    __tablename__ = "model_versions"
    __table_args__ = (
        UniqueConstraint("model_name", "version", name="uq_model_name_version"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    model_name: Mapped[str] = mapped_column(String(128), index=True)
    architecture: Mapped[str] = mapped_column(String(128))
    domain: Mapped[str] = mapped_column(String(32))
    task: Mapped[str] = mapped_column(String(200))
    version: Mapped[str] = mapped_column(String(64))
    weights_path: Mapped[str] = mapped_column(String(500))
    dataset_used: Mapped[str | None] = mapped_column(String(256), nullable=True)
    training_status: Mapped[str] = mapped_column(String(64))
    deployment_status: Mapped[str] = mapped_column(String(64))
    evaluation_metrics: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now
    )


class AnalysisImageRecord(Base):
    __tablename__ = "analysis_images"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    analysis_domain: Mapped[str] = mapped_column(String(32))
    capture_mode: Mapped[str | None] = mapped_column(String(64), nullable=True)
    storage_key: Mapped[str] = mapped_column(String(300), unique=True)
    mime_type: Mapped[str] = mapped_column(String(64))
    file_size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    sha256_hash: Mapped[str] = mapped_column(String(64))
    quality_report: Mapped[dict] = mapped_column(JSON, default=dict)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    retention_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class SkinAnalysisRecord(Base):
    __tablename__ = "skin_analyses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    image_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("analysis_images.id", ondelete="SET NULL"), nullable=True
    )
    tier: Mapped[str] = mapped_column(String(32), default="basic")
    quality_metrics: Mapped[dict] = mapped_column(JSON, default=dict)
    face_regions: Mapped[dict] = mapped_column(JSON, default=dict)
    colorimetry_cielab: Mapped[dict] = mapped_column(JSON, default=dict)
    module_outputs: Mapped[dict] = mapped_column(JSON, default=dict)
    detected_concerns: Mapped[list] = mapped_column(JSON, default=list)
    confidence_summary: Mapped[dict] = mapped_column(JSON, default=dict)
    summary: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class HairAnalysisRecord(Base):
    __tablename__ = "hair_analyses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    image_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("analysis_images.id", ondelete="SET NULL"), nullable=True
    )
    tier: Mapped[str] = mapped_column(String(32), default="basic")
    capture_mode: Mapped[str] = mapped_column(String(64), default="general_hair")
    quality_metrics: Mapped[dict] = mapped_column(JSON, default=dict)
    module_outputs: Mapped[dict] = mapped_column(JSON, default=dict)
    detected_concerns: Mapped[list] = mapped_column(JSON, default=list)
    confidence_summary: Mapped[dict] = mapped_column(JSON, default=dict)
    density_allowed: Mapped[bool] = mapped_column(Boolean, default=False)
    summary: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class RecommendationRecord(Base):
    __tablename__ = "recommendations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    analysis_id: Mapped[str] = mapped_column(String(64), index=True)
    domain: Mapped[str] = mapped_column(String(32))
    morning_routine: Mapped[list] = mapped_column(JSON, default=list)
    evening_routine: Mapped[list] = mapped_column(JSON, default=list)
    weekly_routine: Mapped[list] = mapped_column(JSON, default=list)
    type_specific: Mapped[list] = mapped_column(JSON, default=list)
    concern_specific: Mapped[list] = mapped_column(JSON, default=list)
    disclaimer: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class AnalysisHistoryRecord(Base):
    __tablename__ = "analysis_history"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    domain: Mapped[str] = mapped_column(String(32))
    analysis_record_id: Mapped[str] = mapped_column(String(64), index=True)
    image_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("analysis_images.id", ondelete="SET NULL"), nullable=True
    )
    recommendation_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("recommendations.id", ondelete="SET NULL"), nullable=True
    )
    tier: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(200))
    summary: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class CreditTransactionRecord(Base):
    __tablename__ = "credit_transactions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    analysis_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    credit_tier: Mapped[str] = mapped_column(String(32))
    transaction_type: Mapped[str] = mapped_column(String(32))
    credit_amount: Mapped[int] = mapped_column(Integer)
    previous_balance: Mapped[int] = mapped_column(Integer)
    new_balance: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(32), default="completed")
    reason: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
