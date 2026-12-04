"""Aviation provider — OpenSky Network integration.

OpenSky Network API: https://opensky-network.org/api/states/all
- Anonymous access: limited to 1000 requests/day, no auth
- Authenticated: higher limits, requires account
- Returns all current aircraft states as JSON array

Data fields per aircraft:
- icao24: ICAO 24-bit address (hex string)
- callsign: Flight callsign (may be empty)
- origin_country: Country of registration
- time_position: Unix timestamp of last position update
- last_contact: Unix timestamp of last contact
- longitude: Decimal degrees
- latitude: Decimal degrees
- baro_altitude: Barometric altitude in meters
- on_ground: Boolean
- velocity: Speed in m/s
- true_track: True track in degrees (0-360)
- vertical_rate: Vertical rate in m/s
- sensors: List of sensor IDs that contributed
- geo_altitude: Geometric altitude in meters
- squawk: Transponder code
- spi: Special position indicator
- position_source: Position source type
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature


@dataclass
class AircraftState:
    """Normalized aircraft state from OpenSky."""
    icao24: str
    callsign: str | None
    origin_country: str | None
    time_position: int | None
    last_contact: int
    longitude: float | None
    latitude: float | None
    baro_altitude: float | None
    on_ground: bool
    velocity: float | None
    true_track: float | None
    vertical_rate: float | None
    geo_altitude: float | None
    squawk: str | None
    spi: bool
    position_source: int | None


class OpenSkyProvider(ProviderBase):
    """OpenSky Network aviation data provider."""

    def __init__(self):
        config = ProviderConfig(
            name="opensky",
            base_url="https://opensky-network.org/api/states/all",
            cache_ttl=30,  # 30 seconds cache for live tracking
            rate_limit=0.5,  # Conservative: 1 request per 2 seconds
            requires_auth=False,
        )
        super().__init__(config)
        self._auth_headers: dict[str, str] | None = None

    def _configure_auth(self) -> None:
        """Configure authentication headers if credentials available."""
        api_keys = state.api_keys
        if api_keys.opensky_username and api_keys.opensky_password:
            import base64
            credentials = f"{api_keys.opensky_username}:{api_keys.opensky_password}"
            encoded = base64.b64encode(credentials.encode()).decode()
            self._auth_headers = {"Authorization": f"Basic {encoded}"}
            self.config.requires_auth = True
        # Check for adsb.lol key as alternative
        elif api_keys.adsb_lol_key:
            self._auth_headers = {"X-API-Key": api_keys.adsb_lol_key}
            self.config.base_url = "https://api.adsb.lol/v2/states/all"
            self.config.requires_auth = True

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Fetch live aircraft states from OpenSky."""
        if self._auth_headers is None:
            self._configure_auth()

        headers = self._auth_headers or {}
        headers["User-Agent"] = state.settings.user_agent

        # OpenSky allows bounding box filtering to reduce payload
        # For global view, we fetch all (heavy but comprehensive)
        params = {
            "extended": 1,  # Include additional fields
        }

        data = await self._fetch_json(self.config.base_url, params=params, headers=headers)
        if not data:
            return []

        # OpenSky returns: { "time": int, "states": [ [field1, field2, ...], ... ] }
        states = data.get("states", [])
        if not states:
            self._record_count = 0
            return []

        features: list[GeoJSONFeature] = []
        for state_array in states:
            if len(state_array) < 17:
                continue

            aircraft = AircraftState(
                icao24=state_array[0] or "",
                callsign=state_array[1].strip() if state_array[1] else None,
                origin_country=state_array[2] if state_array[2] else None,
                time_position=state_array[3] if state_array[3] is not None else None,
                last_contact=state_array[4] or 0,
                longitude=state_array[5] if state_array[5] is not None else None,
                latitude=state_array[6] if state_array[6] is not None else None,
                baro_altitude=state_array[7] if state_array[7] is not None else None,
                on_ground=bool(state_array[8]),
                velocity=state_array[9] if state_array[9] is not None else None,
                true_track=state_array[10] if state_array[10] is not None else None,
                vertical_rate=state_array[11] if state_array[11] is not None else None,
                geo_altitude=state_array[13] if len(state_array) > 13 and state_array[13] is not None else None,
                squawk=state_array[14] if len(state_array) > 14 else None,
                spi=bool(state_array[15]) if len(state_array) > 15 else False,
                position_source=state_array[16] if len(state_array) > 16 else None,
            )

            # Skip aircraft without valid position
            if aircraft.longitude is None or aircraft.latitude is None:
                continue

            # Build GeoJSON feature
            feature = self._aircraft_to_geojson(aircraft, data.get("time"))
            features.append(feature)

        self._record_count = len(features)
        return features

    def _aircraft_to_geojson(self, aircraft: AircraftState, fetch_time: int | None) -> GeoJSONFeature:
        """Convert AircraftState to GeoJSON Feature."""
        # Format altitude
        altitude_m = aircraft.baro_altitude or aircraft.geo_altitude or 0
        altitude_ft = round(altitude_m * 3.28084) if altitude_m else 0

        # Format speed
        speed_kts = round(aircraft.velocity * 1.94384) if aircraft.velocity else 0  # m/s to knots

        # Format vertical rate
        vrate_fpm = round(aircraft.vertical_rate * 196.85) if aircraft.vertical_rate else 0  # m/s to ft/min

        # Heading arrow
        heading = aircraft.true_track
        heading_str = f"{heading:.0f}°" if heading is not None else "—"

        # Time since last contact
        now = int(datetime.now(timezone.utc).timestamp())
        last_contact_ago = now - aircraft.last_contact if aircraft.last_contact else None
        contact_str = self._format_duration(last_contact_ago) if last_contact_ago is not None else "unknown"

        properties = {
            "type": "aircraft",
            "id": aircraft.icao24.upper(),
            "title": aircraft.callsign.strip() if aircraft.callsign else f"ICAO {aircraft.icao24.upper()}",
            "description": (
                f"ICAO24: {aircraft.icao24.upper()}\n"
                f"Callsign: {aircraft.callsign.strip() if aircraft.callsign else 'N/A'}\n"
                f"Country: {aircraft.origin_country or 'N/A'}\n"
                f"Altitude: {altitude_ft:,} ft ({altitude_m:,.0f} m)\n"
                f"Speed: {speed_kts} kt ({round(aircraft.velocity or 0, 1)} m/s)\n"
                f"Heading: {heading_str}\n"
                f"Vertical Rate: {vrate_fpm:+d} ft/min\n"
                f"On Ground: {'Yes' if aircraft.on_ground else 'No'}\n"
                f"Squawk: {aircraft.squawk or 'N/A'}\n"
                f"Last Contact: {contact_str} ago\n"
                f"Source: OpenSky Network"
            ),
            "icao24": aircraft.icao24.upper(),
            "callsign": aircraft.callsign.strip() if aircraft.callsign else None,
            "origin_country": aircraft.origin_country,
            "altitude_ft": altitude_ft,
            "altitude_m": round(altitude_m) if altitude_m else None,
            "speed_kts": speed_kts,
            "heading": heading,
            "vertical_rate_fpm": vrate_fpm,
            "on_ground": aircraft.on_ground,
            "squawk": aircraft.squawk,
            "last_contact_seconds": last_contact_ago,
            "fetch_time": fetch_time,
            "source": "OpenSky Network",
            "confidence": "verified",
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [aircraft.longitude, aircraft.latitude]},
            properties=properties,
        )

    def _format_duration(self, seconds: int) -> str:
        """Format seconds as human-readable duration."""
        if seconds < 60:
            return f"{seconds}s"
        elif seconds < 3600:
            return f"{seconds // 60}m {seconds % 60}s"
        elif seconds < 86400:
            return f"{seconds // 3600}h {(seconds % 3600) // 60}m"
        else:
            return f"{seconds // 86400}d {(seconds % 86400) // 3600}h"


# Singleton instance
_provider: OpenSkyProvider | None = None


def get_provider() -> OpenSkyProvider:
    """Get or create the singleton OpenSky provider."""
    global _provider
    if _provider is None:
        _provider = OpenSkyProvider()
    return _provider