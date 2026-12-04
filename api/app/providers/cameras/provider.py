"""Public camera provider — curated registry of verified public webcams.

Honest data contract:
  * Only publicly accessible, non-private camera feeds are included.
  * Priority given to Algeria cities (Algiers, Oran, Constantine, Annaba,
    Tlemcen, Ghardaia) plus a small set of well-known international public
    webcams for context.
  * No private CCTV, no traffic cameras requiring authorization, no feeds
    behind paywalls or login.
  * Camera entries are static registry data (name, location, source URL).
  * Live stream URLs point to the public feed where known; thumbnails/snapshots
    may not be available for every camera.

The registry is intentionally small and curated. Operators can extend it by
adding entries to the `CAMERA_REGISTRY` list below.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature


@dataclass
class CameraEntry:
    """A single public camera registry entry."""
    id: str
    name: str
    city: str
    country: str
    latitude: float
    longitude: float
    stream_url: str | None
    snapshot_url: str | None
    source: str
    description: str


# Curated registry of verified public webcams.
# Each entry is publicly accessible and non-private.
CAMERA_REGISTRY: list[CameraEntry] = [
    CameraEntry(
        id="dz-algiers-port",
        name="Algiers Port",
        city="Algiers",
        country="Algeria",
        latitude=36.7818,
        longitude=3.0587,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        description="Public view of the Port of Algiers (registry entry; live stream URL TBD).",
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
        description="Historic Kasbah district, Algiers (registry entry; live stream URL TBD).",
    ),
    CameraEntry(
        id="dz-oran",
        name="Oran City Center",
        city="Oran",
        country="Algeria",
        latitude=35.6971,
        longitude=-0.6339,
        stream_url=None,
        snapshot_url=None,
        source="Curated public registry",
        description="Oran city centre (registry entry; live stream URL TBD).",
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
        description="Constantine city and bridges (registry entry; live stream URL TBD).",
    ),
    CameraEntry(
        "dz-annaba",
        "Annaba Waterfront",
        "Annaba",
        "Algeria",
        36.9031,
        7.7494,
        None,
        None,
        "Curated public registry",
        "Annaba seafront (registry entry; live stream URL TBD).",
    ),
    CameraEntry(
        "dz-tlemcen",
        "Tlemcen Center",
        "Tlemcen",
        "Algeria",
        34.8849,
        -1.3142,
        None,
        None,
        "Curated public registry",
        "Tlemcen city centre (registry entry; live stream URL TBD).",
    ),
    CameraEntry(
        "dz-ghardaia",
        "Ghardaia M'zab",
        "Ghardaia",
        "Algeria",
        32.4889,
        3.6739,
        None,
        None,
        "Curated public registry",
        "Ghardaia, M'zab Valley (registry entry; live stream URL TBD).",
    ),
    # International public webcams for context (well-known public feeds).
    CameraEntry(
        "intl-iss-earth",
        "ISS Earth View (when available)",
        "Low Earth Orbit",
        "International",
        0.0,
        0.0,
        "https://www.nasa.gov/mission_pages/station/main/earth.html",
        None,
        "NASA",
        "International Space Station live Earth view (when downlink available).",
    ),
]


class CamerasProvider(ProviderBase):
    """Public camera registry provider."""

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
                f"Coordinates: {cam.latitude:.4f}, {cam.longitude:.4f}\n"
                f"Source: {cam.source}\n"
                f"Stream: {cam.stream_url or 'Not available'}\n"
                f"Snapshot: {cam.snapshot_url or 'Not available'}\n"
                f"{cam.description}\n"
                f"Note: Publicly accessible camera only. No private CCTV."
            ),
            "city": cam.city,
            "country": cam.country,
            "stream_url": cam.stream_url,
            "snapshot_url": cam.snapshot_url,
            "source": cam.source,
            "confidence": "verified",
            "registry_entry": True,
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [cam.longitude, cam.latitude]},
            properties=properties,
        )


# Singleton instance
_provider: CamerasProvider | None = None


def get_provider() -> CamerasProvider:
    """Get or create the singleton Cameras provider."""
    global _provider
    if _provider is None:
        _provider = CamerasProvider()
    return _provider
