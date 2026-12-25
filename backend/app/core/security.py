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
import jwt
from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings

SESSION_COOKIE_NAME = "skinbeauty_session"
FOUNDER_EMAIL = "jenakanhucharan20@gmail.com"
CEO_EMAIL = "skinbeauty.support@gmail.com"


def is_founder_email(email: str | None) -> bool:
    if not isinstance(email, str):
        return False
    expected = settings.resolved_founder_email() or FOUNDER_EMAIL
    return email.strip().lower() == expected


def is_ceo_email(email: str | None) -> bool:
    if not isinstance(email, str):
        return False
    expected = settings.resolved_ceo_email() or CEO_EMAIL
    return email.strip().lower() == expected


def has_unlimited_access_email(email: str | None) -> bool:
    return is_founder_email(email) or is_ceo_email(email)


def compute_report_verification_code(report_id: str, issued_at_iso: str) -> str:
    """Computes a verifiable HMAC-SHA256 authenticity tag for an issued consultation report."""
    secret = _resolve_auth_secret() or "skinbeauty4u-report-integrity-key"
    msg = f"skinbeauty4u|{report_id}|{issued_at_iso[:19]}|Subhranshu Sekhar".encode("utf-8")
    digest = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return f"SB4U-{digest[:16].upper()}"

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


def verify_nextjs_charged_analysis(
    header_value: str | None,
    expected_external_user_id: str,
) -> bool:
    """
    Verifies a short-lived HMAC token issued exclusively by the Next.js proxy
    when Next.js/Supabase has already finalized the credit charge for this scan.
    """
    if not header_value or not expected_external_user_id:
        return False
    parts = header_value.strip().split(":")
    if len(parts) != 4:
        return False
    uid, analysis_id, exp_str, sig = parts
    if uid != expected_external_user_id or not analysis_id:
        return False
    try:
        exp = int(exp_str)
    except ValueError:
        return False
    if exp < int(time.time()):
        return False
    secret = _resolve_auth_secret()
    if not secret:
        return False
    payload = f"{uid}:{analysis_id}:{exp}".encode("utf-8")
    expected_sig = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected_sig)


def _b64url_decode(data: str) -> bytes:
    padding = "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))


def is_verified_nextjs_credit_authority(request: Request) -> bool:
    """
    Verifies whether the request was proxied by the Next.js server after Supabase
    credit enforcement (`x-skinbeauty-credit-authority: nextjs-supabase`), preventing
    double credit deduction between FastAPI CV enrichment and Next.js `/api/analysis`.
    """
    authority = request.headers.get("x-skinbeauty-credit-authority", "").strip()
    sig = request.headers.get("x-skinbeauty-credit-sig", "").strip()
    if authority != "nextjs-supabase" or not sig:
        return False
    secret = _resolve_auth_secret()
    if not secret:
        return False
    expected_digest = hmac.new(
        secret.encode("utf-8"), authority.encode("utf-8"), hashlib.sha256
    ).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_digest).decode("ascii").rstrip("=")
    return hmac.compare_digest(sig, expected_b64)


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
    Strictly verifies authentication:
    1. Supabase JWT Bearer token (`Authorization: Bearer <jwt>` or `x-supabase-access-token`),
       verified either cryptographically via `verify_supabase_jwt` (PyJWT/JWKS) or via
       Supabase Auth `/auth/v1/user` (`verify_supabase_access_token`).
    2. HMAC-signed `skinbeauty_session` cookie / `x-skinbeauty-session` token (dev fallback).
    Never trusts arbitrary unsigned tokens or client-supplied user IDs.
    """
    auth_header = request.headers.get("authorization", "")
    bearer_token = (
        auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    )
    supa_header_token = request.headers.get("x-supabase-access-token", "").strip()
    jwt_candidate = bearer_token or supa_header_token

    if jwt_candidate:
        if jwt_candidate.count(".") == 2:
            claims = verify_supabase_jwt(jwt_candidate)
            if claims:
                request.state.auth_claims = claims
                raw_email = claims.get("email")
                email = raw_email.strip().lower() if isinstance(raw_email, str) and raw_email.strip() else None
                user_meta = claims.get("user_metadata") if isinstance(claims.get("user_metadata"), dict) else {}
                explicitly_unverified = (
                    claims.get("email_verified") is False
                    or ("email_confirmed_at" in claims and not claims.get("email_confirmed_at"))
                    or user_meta.get("email_verified") is False
                )
                email_verified = bool(email and not explicitly_unverified)
                return AuthenticatedIdentity(
                    external_user_id=str(claims["sub"]),
                    email=email,
                    email_verified=email_verified,
                    auth_provider="supabase",
                )
            supa_identity = verify_supabase_access_token(jwt_candidate)
            if supa_identity is not None:
                return supa_identity
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Supabase authentication token.",
            )

        uid = verify_session_token(jwt_candidate)
        if uid:
            return AuthenticatedIdentity(external_user_id=uid, auth_provider="session_cookie")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        )

    legacy_token = request.headers.get("x-skinbeauty-session") or request.cookies.get(
        SESSION_COOKIE_NAME
    )
    uid = verify_session_token(legacy_token)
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
