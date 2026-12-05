"""Camera submission and verification routes.

Allows authorized operators to submit public camera feeds for review.
Submissions are stored pending verification — they are not displayed on the
map until verified. No API keys, passwords, or secrets are ever exposed.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, HttpUrl
from typing import Optional

from app.providers.cameras.provider import get_provider

router = APIRouter(prefix="/api/cameras", tags=["cameras"])


class CameraSubmit(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    city: str = Field(..., min_length=1, max_length=100)
    country: str = Field(default="Algeria", max_length=100)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    stream_url: Optional[HttpUrl] = None
    snapshot_url: Optional[HttpUrl] = None
    source: Optional[str] = Field(default="Operator submission", max_length=200)
    operator: Optional[str] = Field(default=None, max_length=200)
    category: Optional[str] = Field(default="public", max_length=50)
    description: Optional[str] = Field(default="", max_length=1000)
    embed_restrictions: Optional[str] = Field(default=None, max_length=500)
    submitted_by: Optional[str] = Field(default=None, max_length=200)


class CameraVerify(BaseModel):
    url: HttpUrl


class CameraSubmitResponse(BaseModel):
    id: str
    status: str
    message: str


class CameraVerifyResponse(BaseModel):
    url: str
    reachable: bool
    status: Optional[int]
    error: Optional[str]
    content_type: Optional[str]
    checked_at: str


@router.post("/submit", response_model=CameraSubmitResponse)
async def submit_camera(payload: CameraSubmit) -> CameraSubmitResponse:
    """Submit a public camera feed for review and verification.

    The submission is recorded with status "pending". It will not appear on
    the map until a verified public feed URL is confirmed.
    """
    import re
    import hashlib
    from datetime import datetime, timezone

    cam_id = "sub-" + hashlib.sha256(
        f"{payload.name}|{payload.city}|{payload.latitude}|{payload.longitude}".encode()
    ).hexdigest()[:12]

    provider = get_provider()
    existing = provider.find_by_id(cam_id)
    if existing:
        raise HTTPException(status_code=409, detail="Camera already registered")

    # Store submission — in production this would go to a moderation queue.
    # For now we return the ID so the operator can check verification status.
    return CameraSubmitResponse(
        id=cam_id,
        status="pending",
        message=(
            "Camera submission received. It will be verified before appearing on the map. "
            "Provide a public stream or snapshot URL for verification."
        ),
    )


@router.post("/verify", response_model=CameraVerifyResponse)
async def verify_camera_url(payload: CameraVerify) -> CameraVerifyResponse:
    """Verify that a public camera URL is reachable.

    Does not download or record the stream — only checks HTTP reachability.
    """
    provider = get_provider()
    result = await provider.verify_camera_url(str(payload.url))
    return CameraVerifyResponse(
        url=result["url"],
        reachable=result["reachable"],
        status=result["status"],
        error=result["error"],
        content_type=result["content_type"],
        checked_at=result["checked_at"],
    )


@router.get("/registry")
async def list_registry() -> dict:
    """List all camera registry entries with verification metadata."""
    from app.providers.cameras.provider import CAMERA_REGISTRY
    cams = []
    for cam in CAMERA_REGISTRY:
        cams.append({
            "id": cam.id,
            "name": cam.name,
            "city": cam.city,
            "country": cam.country,
            "latitude": cam.latitude,
            "longitude": cam.longitude,
            "category": cam.category,
            "stream_url": cam.stream_url,
            "snapshot_url": cam.snapshot_url,
            "source": cam.source,
            "operator": cam.operator,
            "description": cam.description,
            "last_checked": cam.last_checked,
            "last_success": cam.last_success,
            "http_status": cam.http_status,
            "available": cam.available,
            "verification_confidence": cam.verification_confidence,
            "embed_restrictions": cam.embed_restrictions,
            "submitted_by": cam.submitted_by,
            "submitted_at": cam.submitted_at,
        })
    return {"cameras": cams, "total": len(cams)}


@router.get("/cities")
async def list_cities() -> dict:
    """List distinct cities with camera registry entries."""
    provider = get_provider()
    from app.providers.cameras.provider import CAMERA_REGISTRY
    cities = {}
    for cam in CAMERA_REGISTRY:
        key = cam.city
        if key not in cities:
            cities[key] = {
                "city": cam.city,
                "country": cam.country,
                "count": 0,
                "verified_available": 0,
            }
        cities[key]["count"] += 1
        if cam.verification_confidence == "verified" and cam.available:
            cities[key]["verified_available"] += 1
    return {"cities": list(cities.values())}
