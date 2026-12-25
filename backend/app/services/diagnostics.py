from __future__ import annotations

import json
import logging
import re
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any

logger = logging.getLogger("skinbeauty.diagnostics")

_MAX_EVENTS = 120
_events: deque[dict[str, Any]] = deque(maxlen=_MAX_EVENTS)

_SENSITIVE_RE = re.compile(
    r"(key=|api[_-]?key|bearer\s+[a-z0-9._-]+|aq\.[a-z0-9._-]+|aiza[a-z0-9_-]{10,}|sb_(?:publishable|secret)_[a-z0-9_-]+|eyj[a-z0-9_-]{10,})",
    re.IGNORECASE,
)
_EMAIL_RE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.IGNORECASE)


def sanitize_message(raw: str) -> str:
    cleaned = _SENSITIVE_RE.sub("[REDACTED]", raw)
    cleaned = _EMAIL_RE.sub("[EMAIL]", cleaned)
    return cleaned[:260]


def new_request_id() -> str:
    return f"sb4u-py-{uuid.uuid4().hex[:12]}"


def record_diagnostic_event(
    *,
    request_id: str,
    route: str,
    stage: str,
    duration_ms: int,
    ok: bool,
    http_status: int,
    error_code: str,
    error_category: str,
    safe_message: str,
    model: str | None = None,
    gemini_http_status: int | None = None,
    retry_count: int = 0,
    image_meta: dict[str, Any] | None = None,
    db_status: str = "ok",
    credit_tx_status: str = "not_started",
) -> None:
    entry = {
        "requestId": request_id,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "route": route,
        "stage": stage,
        "durationMs": int(duration_ms),
        "ok": bool(ok),
        "httpStatus": int(http_status),
        "errorCode": error_code,
        "errorCategory": error_category,
        "safeMessage": sanitize_message(safe_message),
        "model": model,
        "geminiHttpStatus": gemini_http_status,
        "retryCount": int(retry_count),
        "imageMeta": image_meta,
        "dbStatus": db_status,
        "creditTxStatus": credit_tx_status,
    }
    _events.appendleft(entry)
    try:
        logger.info("[SKINBEAUTY_PY_DIAGNOSTIC] %s", json.dumps(entry))
    except Exception:
        pass


def get_recent_diagnostic_events(limit: int = 40) -> list[dict[str, Any]]:
    bounded = max(1, min(limit, _MAX_EVENTS))
    return list(_events)[:bounded]
