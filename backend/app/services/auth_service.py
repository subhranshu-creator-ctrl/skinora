from __future__ import annotations

from sqlalchemy.orm import Session

from app.db.models import UserRecord
from app.services.database_service import sync_user_from_nextjs_store


def resolve_authorized_user(db: Session, external_user_id: str) -> UserRecord:
    return sync_user_from_nextjs_store(db, external_user_id)
