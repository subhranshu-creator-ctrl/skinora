from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import AuthenticatedIdentity
from app.db.models import UserRecord
from app.services.database_service import sync_user_from_nextjs_store


def resolve_authorized_user(
<<<<<<< HEAD
    db: Session,
    external_user_id: str,
    *,
    email_override: str | None = None,
    email_verified: bool = False,
) -> UserRecord:
    return sync_user_from_nextjs_store(
        db,
        external_user_id,
        email_override=email_override,
        email_verified=email_verified,
    )


def resolve_authorized_context(
    db: Session, identity: AuthenticatedIdentity
) -> tuple[UserRecord, bool]:
    """
    Resolves the authenticated user record and strictly evaluates founder status.
    Founder privileges are granted ONLY when:
    1. `FOUNDER_EMAIL` is configured on the server, AND
    2. The authenticated identity has a verified email (`email_verified == True`), AND
    3. The verified email matches `FOUNDER_EMAIL` case-insensitively.
    """
    user = resolve_authorized_user(
        db,
        identity.external_user_id,
        email_override=identity.email,
        email_verified=identity.email_verified,
    )
    candidate_email = identity.email if identity.email else user.email
    is_founder = settings.is_founder_email(
        candidate_email, email_verified=identity.email_verified
    )
    return user, is_founder
=======
    db: Session, external_user_id: str, claims: dict[str, Any] | None = None
) -> UserRecord:
    return sync_user_from_nextjs_store(db, external_user_id, claims=claims)
>>>>>>> 3c061b6be4c9614a38369cdfc8ea2d7a8d2147f8
