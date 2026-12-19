from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import AuthenticatedIdentity, is_ceo_email, is_founder_email
from app.db.models import UserRecord
from app.services.database_service import sync_user_from_nextjs_store


def resolve_authorized_user(
    db: Session,
    external_user_id: str,
    *,
    claims: dict[str, Any] | None = None,
    email_override: str | None = None,
    email_verified: bool = False,
) -> UserRecord:
    return sync_user_from_nextjs_store(
        db,
        external_user_id,
        claims=claims,
        email_override=email_override,
        email_verified=email_verified,
    )


def resolve_authorized_context(
    db: Session,
    identity: AuthenticatedIdentity,
    *,
    claims: dict[str, Any] | None = None,
) -> tuple[UserRecord, bool]:
    """
    Resolves the authenticated user record and strictly evaluates unlimited Founder/CEO privileges.
    Privileges are granted ONLY when:
    1. The authenticated identity has a verified email (`email_verified == True`), AND
    2. The verified email matches `FOUNDER_EMAIL` / configured `settings.founder_email` or `CEO_EMAIL`.
    """
    user = resolve_authorized_user(
        db,
        identity.external_user_id,
        claims=claims,
        email_override=identity.email,
        email_verified=identity.email_verified,
    )
    candidate_email = identity.email if identity.email else user.email
    verified = identity.email_verified
    is_founder = verified and (
        settings.is_founder_email(candidate_email, email_verified=True)
        or is_founder_email(candidate_email)
    )
    is_ceo = verified and is_ceo_email(candidate_email)
    return user, (is_founder or is_ceo)
