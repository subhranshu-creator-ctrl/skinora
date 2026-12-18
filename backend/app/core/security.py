from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import httpx
from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings

SESSION_COOKIE_NAME = "skinbeauty_session"

# Simple sliding-window in-memory rate limiter per client key
_rate_window: dict[str, deque[float]] = defaultdict(deque)


@dataclass(frozen=True)
class AuthenticatedIdentity:
    external_user_id: str
    email: str | None = None
    email_verified: bool = False
    auth_provider: Literal["supabase", "session_cookie"] = "session_cookie"


def _resolve_auth_secret() -> str:
    if settings.auth_secret and len(settings.auth_secret) >= 16:
        return settings.auth_secret
    env_secret = ""
    try:
        import os

        env_secret = os.environ.get("AUTH_SECRET", "").strip()
    except Exception:
        env_secret = ""
    if len(env_secret) >= 16:
        return env_secret
    secret_path = Path(settings.next_auth_secret_file)
    if secret_path.exists():
        content = secret_path.read_text(encoding="utf-8").strip()
        if len(content) >= 16:
            return content
    return ""


def _b64url_decode(data: str) -> bytes:
    padding = "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))


def verify_session_token(token: str | None) -> str | None:
    """Verifies the Next.js HMAC-SHA256 `skinbeauty_session` cookie token."""
    if not token or "." not in token:
        return None
    parts = token.split(".")
    if len(parts) != 2:
        return None
    encoded, sig = parts
    secret = _resolve_auth_secret()
    if not secret:
        return None

    expected_digest = hmac.new(
        secret.encode("utf-8"), encoded.encode("utf-8"), hashlib.sha256
    ).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_digest).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig, expected_b64):
        return None

    try:
        payload = json.loads(_b64url_decode(encoded).decode("utf-8"))
    except Exception:
        return None

    uid = payload.get("uid")
    exp = payload.get("exp")
    if not isinstance(uid, str) or not uid or not isinstance(exp, (int, float)):
        return None
    if exp < time.time():
        return None
    return uid


def verify_supabase_access_token(token: str) -> AuthenticatedIdentity | None:
    """
    Verifies a Supabase user access JWT directly with Supabase Auth (`/auth/v1/user`)
    so the signature, expiration, user ID, email, and `email_confirmed_at` / verified state
    are authoritatively confirmed by Supabase before any privilege (like founder access) is evaluated.
    """
    if not token or token.count(".") != 2:
        return None

    supabase_url = settings.resolved_supabase_url()
    supabase_key = settings.resolved_supabase_key()
    if not supabase_url or not supabase_key:
        return None

    try:
        res = httpx.get(
            f"{supabase_url}/auth/v1/user",
            headers={
                "Authorization": f"Bearer {token}",
                "apikey": supabase_key,
            },
            timeout=6.0,
        )
    except Exception:
        return None

    if res.status_code != 200:
        return None

    try:
        data = res.json()
    except Exception:
        return None

    uid = data.get("id")
    email_raw = data.get("email")
    if not isinstance(uid, str) or not uid or not isinstance(email_raw, str) or not email_raw:
        return None

    user_meta = data.get("user_metadata") if isinstance(data.get("user_metadata"), dict) else {}
    email_verified = bool(
        data.get("email_confirmed_at")
        or data.get("confirmed_at")
        or user_meta.get("email_verified") is True
    )

    return AuthenticatedIdentity(
        external_user_id=uid,
        email=email_raw.strip().lower(),
        email_verified=email_verified,
        auth_provider="supabase",
    )


def enforce_rate_limit(request: Request, key_suffix: str = "") -> None:
    client_host = request.client.host if request.client else "unknown"
    bucket_key = f"{client_host}:{key_suffix}"
    now = time.monotonic()
    q = _rate_window[bucket_key]
    while q and now - q[0] > 60.0:
        q.popleft()
    if len(q) >= settings.rate_limit_requests_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait before submitting another request.",
        )
    q.append(now)


def extract_authenticated_identity(request: Request) -> AuthenticatedIdentity:
    """
    Extracts and verifies either:
    1. A Supabase Bearer JWT verified via Supabase Auth `/auth/v1/user` (with `email_verified`), OR
    2. An HMAC-signed `skinbeauty_session` cookie / `x-skinbeauty-session` token.
    """
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        bearer_token = auth_header[7:].strip()
        if bearer_token.count(".") == 2:
            supa_identity = verify_supabase_access_token(bearer_token)
            if supa_identity is not None:
                return supa_identity
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Supabase session token.",
            )
        uid = verify_session_token(bearer_token)
        if uid:
            return AuthenticatedIdentity(external_user_id=uid, auth_provider="session_cookie")

    cookie_or_header = request.cookies.get(SESSION_COOKIE_NAME) or request.headers.get(
        "x-skinbeauty-session"
    )
    uid = verify_session_token(cookie_or_header)
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in to access AI analysis.",
        )
    return AuthenticatedIdentity(external_user_id=uid, auth_provider="session_cookie")


def extract_session_user_id(request: Request) -> str:
    return extract_authenticated_identity(request).external_user_id


def require_authenticated_identity(
    request: Request,
    identity: AuthenticatedIdentity = Depends(extract_authenticated_identity),
) -> AuthenticatedIdentity:
    enforce_rate_limit(request, identity.external_user_id)
    return identity


def require_authenticated_user(
    identity: AuthenticatedIdentity = Depends(require_authenticated_identity),
) -> str:
    return identity.external_user_id


def validate_image_magic_bytes(raw_bytes: bytes, content_type: str | None) -> str:
    """Validates actual image file signature (JPG/PNG/WebP) and size limits."""
    if len(raw_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(raw_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds maximum allowed size of {settings.max_upload_bytes // (1024 * 1024)} MB.",
        )

    detected_mime: str | None = None
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        detected_mime = "image/jpeg"
    elif raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        detected_mime = "image/png"
    elif raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        detected_mime = "image/webp"

    if not detected_mime:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload a valid JPG, PNG, or WebP photograph.",
        )

    if content_type and content_type.startswith("image/"):
        norm = "image/jpeg" if content_type == "image/jpg" else content_type
        if norm != detected_mime:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File content does not match the declared image MIME type.",
            )

    return detected_mime


def hash_ip(ip: str | None) -> str | None:
    if not ip:
        return None
    return hashlib.sha256(ip.encode("utf-8")).hexdigest()
