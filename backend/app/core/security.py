from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings

SESSION_COOKIE_NAME = "skinbeauty_session"

# Simple sliding-window in-memory rate limiter per client key
_rate_window: dict[str, deque[float]] = defaultdict(deque)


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
    """Extracts and verifies the authenticated external user ID from session cookie or X-Session-Token."""
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()
    if not token:
        token = request.headers.get("x-skinbeauty-session")

    uid = verify_session_token(token)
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
        # Allow jpeg alias image/jpg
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
