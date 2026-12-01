"""Serve stored raw fetch responses (truncated to 64 KB per fetch)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.core.rawstore import get_raw, recent_raw

router = APIRouter(prefix="/api/raw", tags=["raw"])


@router.get("")
def list_raw(limit: int = 50) -> dict:
    return {"raw": recent_raw(limit)}


@router.get("/{raw_ref}")
def get_raw_endpoint(raw_ref: str) -> dict:
    # accept both "raw:12" and "12"
    key = raw_ref if raw_ref.startswith("raw:") else f"raw:{raw_ref}"
    data = get_raw(key)
    if data is None:
        raise HTTPException(status_code=404, detail="raw not found")
    return data
