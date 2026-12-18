from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from collections import defaultdict, deque
from pathlib import Path

import jwt
from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings

SESSION_COOKIE_NAME = "skinbeauty_session"
FOUNDER_EMAIL = "jenakanhucharan20@gmail.com"


def is_founder_email(email: str | None) -> bool:
    if not isinstance(email, str):
        return False
    return email.strip().lower() == FOUNDER_EMAIL

# Simple sliding-window in-memory rate limiter per client key
_rate_window: dict[str, deque[float]] = defaultdict(deque)
_jwks_client_cache: dict[str, jwt.PyJWKClient] = {}


def _get_jwks_client(supabase_url: str) -> jwt.PyJWKClient:
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    client = _jwks_client_cache.get(jwks_url)
    if client is None:
        client = jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=300)
        _jwks_client_cache[jwks_url] = client
    return client


def verify_supabase_jwt(
    token: str,
    *,
    supabase_url: str | None = None,
    jwt_secret: str | None = None,
    jwks_client_override: jwt.PyJWKClient | None = None,
) -> dict | None:
    """
    Cryptographically verifies a Supabase Auth access token JWT.
    Supports:
    - Asymmetric ES256 / RS256 / EdDSA tokens via Supabase JWKS endpoint
    - Symmetric HS256 tokens when SUPABASE_JWT_SECRET is configured
    Strictly rejects unsigned ('none') or expired tokens.
    """
    if not token or token.count(".") != 2:
        return None

    try:
        header = jwt.get_unverified_header(token)
    except Exception:
        return None

    alg = (header.get("alg") or "").upper()
    if not alg or alg == "NONE":
        return None

    resolved_url = (supabase_url or settings.resolved_supabase_url()).rstrip("/")
    expected_issuer = f"{resolved_url}/auth/v1"
    secret = (jwt_secret if jwt_secret is not None else settings.supabase_jwt_secret).strip()

    try:
        if alg == "HS256":
            if not secret:
                return None
            claims = jwt.decode(
                token,
                secret,
                algorithms=["HS256"],
                audience="authenticated",
                issuer=expected_issuer,
                leeway=15,
                options={"require": ["exp", "sub"]},
            )
        elif alg in {"ES256", "RS256", "EDDSA"}:
            jwks_client = jwks_client_override or _get_jwks_client(resolved_url)
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
                issuer=expected_issuer,
                leeway=15,
                options={"require": ["exp", "sub"]},
            )
        else:
            return None
    except Exception:
        return None

    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub.strip():
        return None
    return claims


def _resolve_auth_secret() -> str:
    if settings.auth_secret and len(settings.auth_secret) >= 16:
        return settings.auth_secret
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
    """Verifies legacy Next.js HMAC-SHA256 `skinbeauty_session` cookie token (dev fallback)."""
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


def extract_session_user_id(request: Request) -> str:
    """
    Strictly verifies authentication:
    1. Prefers Supabase JWT bearer token (`Authorization: Bearer <jwt>` or `x-supabase-access-token`).
    2. Falls back to signed HMAC `skinbeauty_session` cookie only when no Bearer JWT is sent.
    Never trusts arbitrary unsigned tokens or client-supplied user IDs.
    """
    auth_header = request.headers.get("authorization", "")
    bearer_token = (
        auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    )
    supa_header_token = request.headers.get("x-supabase-access-token", "").strip()
    jwt_candidate = bearer_token or supa_header_token

    if jwt_candidate:
        claims = verify_supabase_jwt(jwt_candidate)
        if not claims:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Supabase authentication token.",
            )
        request.state.auth_claims = claims
        return str(claims["sub"])

    legacy_token = request.headers.get("x-skinbeauty-session") or request.cookies.get(
        SESSION_COOKIE_NAME
    )
    uid = verify_session_token(legacy_token)
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in to access AI analysis.",
        )
    return uid


def require_authenticated_user(
    request: Request,
    external_user_id: str = Depends(extract_session_user_id),
) -> str:
    enforce_rate_limit(request, external_user_id)
    return external_user_id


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
