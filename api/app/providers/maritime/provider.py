"""Maritime provider — public AIS / vessel position data.

Honest limitation: there is **no verified free, no-API-key live AIS feed**
suitable for a global vessel overlay as of this writing. The major live AIS
providers (MarineTraffic, VesselFinder, AISStream.io, etc.) require API keys
or paid subscriptions for vessel position data.

This provider therefore:
  * Documents the limitation prominently (see module docstring).
  * Returns an empty feature set with `last_error` explaining the gap,
    so the frontend can show an honest "no live AIS source available" state.
  * Is ready to accept a server-side API key (MarineTraffic / VesselFinder)
    via `ApiKeyConfig` (`VEYL_MARINE_TRAFFIC_KEY` / `VEYL_VESSEL_FINDER_KEY`)
    if an operator configures one in the future.

No vessel markers are fabricated. The map layer renders empty until a live
source is available or a key is configured.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature


@dataclass
class VesselState:
    """Normalized vessel state (placeholder for future live AIS integration)."""
    mmsi: str | None
    name: str | None
    imo: str | None
    callsign: str | None
    longitude: float | None
    latitude: float | None
    course: float | None
    speed_knots: float | None
    heading: float | None
    vessel_type: str | None
    destination: str | None
    source: str | None


class MaritimeProvider(ProviderBase):
    """Maritime vessel position provider (no live keyless source available)."""

    def __init__(self):
        config = ProviderConfig(
            name="maritime",
            base_url="",  # No public keyless AIS endpoint
            cache_ttl=300,
            rate_limit=0.5,
            requires_auth=True,
        )
        super().__init__(config)

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Return no features; record an honest limitation error."""
        api_keys = state.api_keys

        # Determine which key is configured, if any
        if api_keys.marine_traffic_key:
            self._last_error = (
                "MarineTraffic key configured but no keyless AIS endpoint "
                "implemented; live vessel positions require the keyed API path."
            )
        elif api_keys.vessel_finder_key:
            self._last_error = (
                "VesselFinder key configured but no keyless AIS endpoint "
                "implemented; live vessel positions require the keyed API path."
            )
        else:
            self._last_error = (
                "No live maritime AIS source available. MarineTraffic, "
                "VesselFinder, and AISStream.io require API keys / paid "
                "subscriptions. No vessel data is fabricated."
            )

        self._record_count = 0
        self._last_fetch = datetime.now(timezone.utc)
        return []

    def get_status(self) -> dict[str, Any]:
        """Return provider status including the honest limitation note."""
        base = super().get_status()
        base["limitation"] = (
            "No verified free, no-API-key live AIS feed. MarineTraffic / "
            "VesselFinder / AISStream.io require API keys. Vessel layer "
            "renders empty until a keyed source is configured."
        )
        base["sources_available"] = [
            {"name": "MarineTraffic", "key_env": "VEYL_MARINE_TRAFFIC_KEY", "configured": bool(state.api_keys.marine_traffic_key)},
            {"name": "VesselFinder", "key_env": "VEYL_VESSEL_FINDER_KEY", "configured": bool(state.api_keys.vessel_finder_key)},
        ]
        return base


# Singleton instance
_provider: MaritimeProvider | None = None


def get_provider() -> MaritimeProvider:
    """Get or create the singleton Maritime provider."""
    global _provider
    if _provider is None:
        _provider = MaritimeProvider()
    return _provider
