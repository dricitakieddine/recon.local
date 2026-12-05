"""Public camera provider — curated registry of verified public webcams.

Honest data contract:
  * Only publicly accessible, non-private camera feeds are included.
  * Priority given to Algeria cities plus a small set of well-known
    international public webcams for context.
  * No private CCTV, no traffic cameras requiring authorization, no feeds
    behind paywalls or login.
  * Camera entries include verification metadata: last checked, last
    successful response, HTTP status, availability, verification confidence.
  * Live stream URLs point to the public feed where known; thumbnails/snapshots
    may not be available for every camera.
  * A directory listing is only a discovery lead — the actual camera page and
    feed are tested before being marked verified.

The registry is intentionally small and curated. Operators can extend it by
submitting entries through the camera-submission workflow, which are then
verified before inclusion.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
import httpx

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature


@dataclass
class CameraEntry:
    """A single public camera registry entry with verification metadata."""

    id: str
    name: str
    city: str
    country: str
    latitude: float
    longitude: float
    stream_url: str | None = None
    snapshot_url: str | None = None
    source: str = "Curated public registry"
    description: str = ""
    operator: str | None = None
    category: str = "public"
    last_checked: str | None = None
    last_success: str | None = None
    http_status: int | None = None
    available: bool = False
    verification_confidence: str = "unverified"  # unverified, pending, verified, failed
    embed_restrictions: str | None = None
    submitted_by: str | None = None
    submitted_at: str | None = None


# Curated registry of verified public webcams.
# Each entry is publicly accessible and non-private.
# Entries with stream_url=None have no verified live feed yet — they are
# registry leads only, not confirmed working cameras.
CAMERA_REGISTRY: list[CameraEntry] = [
    CameraEntry(
        id="dz-algiers-port",
        name="Port of Algiers",
        city="Algiers",
        country="Algeria",
        latitude=36.7818,
        longitude=3.0587,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="port",
        description="Public view of the Port of Algiers. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    CameraEntry(
        id="dz-algiers-kasbah",
        name="Kasbah of Algiers",
        city="Algiers",
        country="Algeria",
        latitude=36.7872,
        longitude=3.0623,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="historic",
        description="Historic Kasbah district, Algiers. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    CameraEntry(
        id="dz-oran",
        name="Oran City Centre",
        city="Oran",
        country="Algeria",
        latitude=35.6971,
        longitude=-0.6339,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="city",
        description="Oran city centre. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    CameraEntry(
        id="dz-constantine",
        name="Constantine Bridges",
        city="Constantine",
        country="Algeria",
        latitude=36.3651,
        longitude=6.6145,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="city",
        description="Constantine city and bridges. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    CameraEntry(
        id="dz-annaba",
        name="Annaba Waterfront",
        city="Annaba",
        country="Algeria",
        latitude=36.9031,
        longitude=7.7494,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="waterfront",
        description="Annaba seafront. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    CameraEntry(
        id="dz-tlemcen",
        name="Tlemcen City Centre",
        city="Tlemcen",
        country="Algeria",
        latitude=34.8849,
        longitude=-1.3142,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="city",
        description="Tlemcen city centre. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    CameraEntry(
        id="dz-ghardaia",
        name="Ghardaia M'zab",
        city="Ghardaia",
        country="Algeria",
        latitude=32.4889,
        longitude=3.6739,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        operator=None,
        category="city",
        description="Ghardaia, M'zab Valley. Registry entry only — no verified live stream URL yet.",
        verification_confidence="unverified",
        embed_restrictions="None known",
    ),
    # International public webcam for context (NASA ISS Earth View —
    # publicly published stream, availability varies with downlink).
    CameraEntry(
        id="intl-iss-earth",
        name="ISS Earth View",
        city="Low Earth Orbit",
        country="International",
        latitude=0.0,
        longitude=0.0,
        stream_url="https://www.nasa.gov/mission_pages/station/main/earth.html",
        snapshot_url=None,
        source="NASA",
        operator="NASA",
        category="space",
        description="International Space Station live Earth view (when downlink available). Not always live.",
        verification_confidence="unverified",
        embed_restrictions="NASA terms of use apply",
        last_checked=None,
        available=False,
    ),
]


class CamerasProvider(ProviderBase):
    """Public camera registry provider with verification engine."""

    def __init__(self):
        config = ProviderConfig(
            name="cameras",
            base_url="",  # Static registry; no external fetch
            cache_ttl=86400,  # 24 hours — registry changes rarely
            rate_limit=0.5,
            requires_auth=False,
        )
        super().__init__(config)

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Return curated public camera entries as GeoJSON features."""
        features: list[GeoJSONFeature] = []

        for cam in CAMERA_REGISTRY:
            feature = self._camera_to_geojson(cam)
            features.append(feature)

        self._record_count = len(features)
        self._last_fetch = datetime.now(timezone.utc)
        self._last_error = None
        return features

    def _camera_to_geojson(self, cam: CameraEntry) -> GeoJSONFeature:
        """Convert CameraEntry to GeoJSON Feature."""
        properties = {
            "type": "camera",
            "id": cam.id,
            "title": cam.name,
            "description": (
                f"Camera: {cam.name}\n"
                f"City: {cam.city}, {cam.country}\n"
                f"Category: {cam.category}\n"
                f"Coordinates: {cam.latitude:.4f}, {cam.longitude:.4f}\n"
                f"Source: {cam.source}\n"
                f"Operator: {cam.operator or 'Not specified'}\n"
                f"Stream URL: {cam.stream_url or 'Not available'}\n"
                f"Snapshot URL: {cam.snapshot_url or 'Not available'}\n"
                f"Last checked: {cam.last_checked or 'Never'}\n"
                f"Last success: {cam.last_success or 'Never'}\n"
                f"HTTP status: {cam.http_status or 'Not tested'}\n"
                f"Available: {cam.available}\n"
                f"Verification confidence: {cam.verification_confidence}\n"
                f"Embed restrictions: {cam.embed_restrictions or 'None known'}\n"
                f"{cam.description}\n"
                f"Note: Publicly accessible camera only. No private CCTV."
            ),
            "city": cam.city,
            "country": cam.country,
            "category": cam.category,
            "stream_url": cam.stream_url,
            "snapshot_url": cam.snapshot_url,
            "source": cam.source,
            "operator": cam.operator,
            "confidence": cam.verification_confidence,
            "available": cam.available,
            "last_checked": cam.last_checked,
            "last_success": cam.last_success,
            "http_status": cam.http_status,
            "embed_restrictions": cam.embed_restrictions,
            "registry_entry": True,
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [cam.longitude, cam.latitude]},
            properties=properties,
        )

    def get_status(self) -> dict[str, Any]:
        """Return provider status including verified camera count."""
        base = super().get_status()
        verified = sum(1 for c in CAMERA_REGISTRY if c.verification_confidence == "verified" and c.available)
        base["verified_cameras"] = verified
        base["total_registry"] = len(CAMERA_REGISTRY)
        base["limitation"] = (
            "No verified public live camera feeds currently available for Algerian cities. "
            "Registry entries are discovery leads only — stream URLs pending verification."
        )
        return base

    # ------------------------------------------------------------------
    # Verification engine
    # ------------------------------------------------------------------

    async def verify_camera_url(self, url: str, timeout: float = 10.0) -> dict[str, Any]:
        """Attempt to reach a camera stream/snapshot URL and report availability.

        Does not download or record the stream — only checks HTTP reachability
        and status code. Respects the SSRF allowlist via fetch().
        """
        from app.core.http import fetch
        from app.core.security import validate_outbound_url

        allowed, error = validate_outbound_url(url)
        if not allowed:
            return {
                "url": url,
                "reachable": False,
                "status": None,
                "error": f"SSRF blocked: {error}",
                "checked_at": datetime.now(timezone.utc).isoformat(),
            }

        try:
            result = await fetch(url, module="cameras", timeout=timeout, max_bytes=64 * 1024, use_cache=False)
            return {
                "url": url,
                "reachable": result.ok,
                "status": result.status,
                "error": result.error,
                "content_type": result.content_type,
                "checked_at": datetime.now(timezone.utc).isoformat(),
            }
        except Exception as exc:
            return {
                "url": url,
                "reachable": False,
                "status": None,
                "error": str(exc),
                "checked_at": datetime.now(timezone.utc).isoformat(),
            }

    def find_by_city(self, city: str) -> list[CameraEntry]:
        """Return registry entries for a given city (case-insensitive)."""
        return [c for c in CAMERA_REGISTRY if c.city.lower() == city.lower()]

    def find_by_id(self, cam_id: str) -> CameraEntry | None:
        """Return a registry entry by ID, or None."""
        for c in CAMERA_REGISTRY:
            if c.id == cam_id:
                return c
        return None


# Singleton instance
_provider: CamerasProvider | None = None


def get_provider() -> CamerasProvider:
    """Get or create the singleton Cameras provider."""
    global _provider
    if _provider is None:
        _provider = CamerasProvider()
    return _provider
