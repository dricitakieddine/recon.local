"""Persist raw fetch responses, truncated to 64 KB per fetch.

Findings carry ``raw_ref`` (e.g. ``raw:12``) pointing at a :class:`RawFetch`
row so every fact can be traced back to exactly what was on the wire.
"""
from __future__ import annotations

import base64
import json
from typing import Any

from sqlmodel import select

from app.core.db import get_session
from app.core.settings import RAW_TRUNCATE_BYTES
from app.models import RawFetch


def store_raw(
    *,
    module: str,
    url: str,
    final_url: str = "",
    status: int = 0,
    headers: dict[str, str] | None = None,
    body: bytes | str = b"",
    content_type: str = "",
    error: str | None = None,
) -> str:
    """Store a raw response truncated to RAW_TRUNCATE_BYTES. Returns raw_ref."""
    headers = headers or {}
    if isinstance(body, str):
        raw_bytes = body.encode("utf-8", "replace")
    else:
        raw_bytes = body

    truncated = len(raw_bytes) > RAW_TRUNCATE_BYTES
    clipped = raw_bytes[:RAW_TRUNCATE_BYTES]

    # try text first; fall back to base64 for binary
    try:
        text = clipped.decode("utf-8")
        encoding = "text"
    except UnicodeDecodeError:
        text = base64.b64encode(clipped).decode("ascii")
        encoding = "base64"

    row = RawFetch(
        module=module,
        url=url,
        final_url=final_url or url,
        status=status,
        headers=json.dumps(headers, default=str),
        body=text,
        encoding=encoding,
        truncated=truncated,
        content_type=content_type,
        error=error,
    )
    with get_session() as session:
        session.add(row)
        session.commit()
        session.refresh(row)
        return f"raw:{row.id}"


def get_raw(raw_ref: str) -> dict[str, Any] | None:
    if not raw_ref or not raw_ref.startswith("raw:"):
        return None
    try:
        raw_id = int(raw_ref.split(":", 1)[1])
    except (ValueError, IndexError):
        return None
    with get_session() as session:
        row = session.get(RawFetch, raw_id)
        return row.to_public() if row else None


def recent_raw(limit: int = 50) -> list[dict[str, Any]]:
    with get_session() as session:
        rows = session.exec(select(RawFetch).order_by(RawFetch.id.desc()).limit(limit)).all()  # type: ignore[arg-type]
        return [r.to_public() for r in rows]
