from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.db.models import UserRecord
from app.services.database_service import sync_user_from_nextjs_store


def resolve_authorized_user(
    db: Session, external_user_id: str, claims: dict[str, Any] | None = None
) -> UserRecord:
    return sync_user_from_nextjs_store(db, external_user_id, claims=claims)
