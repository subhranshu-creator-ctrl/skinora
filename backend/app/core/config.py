from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_ROOT.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000

    # Supports PostgreSQL / Supabase URLs; defaults to private SQLite file in .data/
    database_url: str = ""

    auth_secret: str = ""
    supabase_jwt_secret: str = ""
    next_auth_secret_file: str = str(PROJECT_ROOT / ".data" / ".auth-secret")
    next_store_file: str = str(PROJECT_ROOT / ".data" / "skinbeauty-store.json")

    private_image_dir: str = str(PROJECT_ROOT / ".data" / "private_images")
    model_weights_dir: str = str(BACKEND_ROOT / "weights")
    image_retention_days: int = 30
    max_upload_bytes: int = 8 * 1024 * 1024

    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    rate_limit_requests_per_minute: int = 30

    # Founder & CEO privilege & Supabase JWT verification (server-side only; read from env)
    founder_email: str = ""
    ceo_email: str = ""
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    def resolved_founder_email(self) -> str | None:
        raw = (self.founder_email or os.environ.get("FOUNDER_EMAIL") or "").strip().lower()
        return raw if raw else None

    def resolved_ceo_email(self) -> str | None:
        raw = (self.ceo_email or os.environ.get("CEO_EMAIL") or "").strip().lower()
        return raw if raw else None

    def is_founder_email(self, email: str | None, *, email_verified: bool = False) -> bool:
        founder = self.resolved_founder_email() or "jenakanhucharan20@gmail.com"
        if not email_verified or not email:
            return False
        return email.strip().lower() == founder

    def is_ceo_email(self, email: str | None, *, email_verified: bool = False) -> bool:
        ceo = self.resolved_ceo_email() or "skinbeauty.support@gmail.com"
        if not email_verified or not email:
            return False
        return email.strip().lower() == ceo

    def resolved_supabase_url(self) -> str:
        raw = (
            self.supabase_url
            or os.environ.get("SUPABASE_URL")
            or os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
            or "https://kjweccrnrldmhbemnbjc.supabase.co"
        ).strip()
        return raw.rstrip("/")

    def resolved_supabase_key(self) -> str:
        return (
            self.supabase_anon_key
            or os.environ.get("SUPABASE_ANON_KEY")
            or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
            or ""
        ).strip()

    def resolved_supabase_service_role_key(self) -> str:
        return (
            self.supabase_service_role_key
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
            or ""
        ).strip()

    def resolved_database_url(self) -> str:
        raw = (self.database_url or os.environ.get("DATABASE_URL") or "").strip()
        if raw:
            # Normalize postgres:// -> postgresql+psycopg:// for SQLAlchemy 2
            if raw.startswith("postgres://"):
                return "postgresql+psycopg://" + raw[len("postgres://") :]
            if raw.startswith("postgresql://") and "+psycopg" not in raw:
                return "postgresql+psycopg://" + raw[len("postgresql://") :]
            return raw
        db_path = PROJECT_ROOT / ".data" / "skinbeauty_ai.db"
        db_path.parent.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{db_path.as_posix()}"

    def resolved_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
