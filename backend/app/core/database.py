from __future__ import annotations

from collections.abc import Generator
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


def _build_engine():
    db_url = settings.resolved_database_url()
    connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}
    return create_engine(
        db_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        future=True,
    )


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def init_db() -> None:
    from app.db import models  # noqa: F401
    from app.services.database_service import migrate_free_plan_credits, seed_model_versions

    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    if "users" in inspector.get_table_names():
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        if "free_allowance_version" not in user_cols:
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE users ADD COLUMN free_allowance_version INTEGER NOT NULL DEFAULT 1"
                    )
                )
        if "gender" not in user_cols:
            with engine.begin() as conn:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN gender VARCHAR(16) NULL")
                )
    with SessionLocal() as db:
        seed_model_versions(db)
        migrate_free_plan_credits(db)


def check_db_health() -> tuple[bool, str]:
    db_url = settings.resolved_database_url()
    backend_kind = "postgresql" if "postgresql" in db_url else "sqlite"
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        return True, backend_kind
    except Exception:
        return False, backend_kind


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
