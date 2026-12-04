"""Satellite provider — Celestrak TLE + SGP4 orbital propagation.

Celestrak TLE data: https://celestrak.org/NORAD/elements/
- Free, no API key required
- Two-Line Element (TLE) sets for thousands of satellites
- SGP4 propagation computes position/velocity at any time

Endpoints used:
- TLE data: https://celestrak.org/NORAD/elements/gp.php?GROUP=<group>&FORMAT=tle

Honest limitations:
- SGP4 is an analytical propagator; accuracy degrades over time from epoch
  (typically usable for days to a few weeks depending on object).
- Positions are computed server-side at request time; not real-time tracking.
- Large satellite counts (>200) are expensive to propagate; we cap the fetch
  to keep response times reasonable.
- Celestrak may rate-limit anonymous TLE downloads; caching mitigates this.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from math import asin, atan2, cos, radians, sin, sqrt
from typing import Any

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature

# Earth equatorial radius (km) for ECF->geodetic approximation
EARTH_RADIUS_KM = 6378.137


def degrees(x: float) -> float:
    """Radians to degrees."""
    return x * 180.0 / 3.141592653589793


@dataclass
class SatelliteState:
    """Normalized satellite state from TLE + SGP4."""
    name: str
    norad_id: str | None
    international_designator: str | None
    epoch: str | None
    longitude: float
    latitude: float
    altitude_km: float
    velocity_km_s: float | None
    tle_line1: str
    tle_line2: str


class CelestrakSatelliteProvider(ProviderBase):
    """Celestrak TLE + SGP4 satellite position provider."""

    # Groups to fetch. Each returns TLE data. We cap total satellites processed.
    GROUPS = [
        "active",        # active payloads (large, capped)
        "starlink",      # Starlink constellation
        "iss",           # International Space Station
        "noaa",          # NOAA weather satellites
    ]

    # Max satellites to process per group to keep propagation bounded.
    MAX_PER_GROUP = 60

    def __init__(self):
        config = ProviderConfig(
            name="celestrak",
            base_url="https://celestrak.org/NORAD/elements/gp.php",
            cache_ttl=900,  # 15 minutes — TLEs don't change that fast
            rate_limit=0.5,  # Conservative for anonymous TLE downloads
            requires_auth=False,
        )
        super().__init__(config)

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Fetch TLEs from Celestrak, propagate to now, return GeoJSON features."""
        features: list[GeoJSONFeature] = []

        for group in self.GROUPS:
            group_features = await self._fetch_group(group)
            features.extend(group_features)

        self._record_count = len(features)
        return features

    async def _fetch_group(self, group: str) -> list[GeoJSONFeature]:
        """Fetch one TLE group and propagate all satellites in it."""
        params = {"GROUP": group, "FORMAT": "tle"}
        headers = {"User-Agent": state.settings.user_agent}

        data = await self._fetch_json(self.config.base_url, params=params, headers=headers)
        if not data:
            return []

        # Celestrak TLE text format: name\nline1\nline2\n repeated
        text = data if isinstance(data, str) else str(data)
        satellites = self._parse_tle_text(text)

        features: list[GeoJSONFeature] = []
        now = datetime.now(timezone.utc)

        for sat in satellites[: self.MAX_PER_GROUP]:
            state_obj = self._propagate(sat, now)
            if state_obj is None:
                continue
            feature = self._satellite_to_geojson(state_obj)
            features.append(feature)

        return features

    def _parse_tle_text(self, text: str) -> list[dict[str, str]]:
        """Parse TLE text into a list of {name, line1, line2} dicts."""
        satellites: list[dict[str, str]] = []
        lines = [ln.rstrip("\n") for ln in text.splitlines() if ln.strip()]

        i = 0
        while i + 2 < len(lines):
            name = lines[i].strip()
            line1 = lines[i + 1].strip()
            line2 = lines[i + 2].strip()

            # Validate TLE line structure: line1 starts with "1 ", line2 with "2 "
            if line1.startswith("1 ") and line2.startswith("2 "):
                satellites.append({
                    "name": name,
                    "line1": line1,
                    "line2": line2,
                })
                i += 3
            else:
                i += 1

        return satellites

    def _propagate(self, sat: dict[str, str], now: datetime) -> SatelliteState | None:
        """Propagate a TLE to the given time using SGP4."""
        try:
            from sgp4.earth_gravity import wgs72
            from sgp4.io import twoline2rv

            satellite = twoline2rv(sat["line1"], sat["line2"], wgs72)

            # SGP4 propagate accepts (year, mon, day, hr, minute, sec)
            position, velocity = satellite.propagate(
                now.year, now.month, now.day,
                now.hour, now.minute, now.second,
            )

            if position is None:
                return None

            x, y, z = position  # km, Earth-Centered Fixed
            lat, lon, alt = self._ecf_to_geodetic(x, y, z)

            # Parse NORAD id and designator from line1
            # Line 1 format: 1 NNNNNU NNNNNNAAA ...
            norad_id = None
            intl_designator = None
            try:
                # Columns: 1 25544U 98067A   ...
                parts = sat["line1"].split()
                if len(parts) >= 3:
                    norad_id = parts[1].replace("U", "").replace(" ", "")
                    intl_designator = parts[2].strip()
            except (IndexError, ValueError):
                pass

            velocity_km_s = None
            if velocity is not None:
                vx, vy, vz = velocity
                velocity_km_s = round(sqrt(vx * vx + vy * vy + vz * vz), 3)

            return SatelliteState(
                name=sat["name"],
                norad_id=norad_id,
                international_designator=intl_designator,
                epoch=None,  # not parsed from TLE text
                longitude=lon,
                latitude=lat,
                altitude_km=round(alt, 2),
                velocity_km_s=velocity_km_s,
                tle_line1=sat["line1"],
                tle_line2=sat["line2"],
            )
        except Exception as e:
            self._last_error = f"SGP4 propagate error for {sat.get('name', '?')}: {e}"
            return None

    def _ecf_to_geodetic(self, x: float, y: float, z: float) -> tuple[float, float, float]:
        """Convert Earth-Centered Fixed (km) to (lat_deg, lon_deg, alt_km).

        Spherical approximation — sufficient for map visualization.
        """
        r = sqrt(x * x + y * y + z * z)
        if r == 0:
            return 0.0, 0.0, 0.0

        lat = degrees(asin(z / r))
        lon = degrees(atan2(y, x))
        # Normalize longitude to [-180, 180]
        lon = ((lon + 180) % 360) - 180
        alt = max(0.0, r - EARTH_RADIUS_KM)
        return lat, lon, alt

    def _satellite_to_geojson(self, sat: SatelliteState) -> GeoJSONFeature:
        """Convert SatelliteState to GeoJSON Feature."""
        altitude_m = sat.altitude_km * 1000
        velocity_kts = round(sat.velocity_km_s * 1943.84) if sat.velocity_km_s else 0

        properties = {
            "type": "satellite",
            "id": sat.norad_id or sat.name.replace(" ", "_").upper(),
            "title": sat.name,
            "description": (
                f"Name: {sat.name}\n"
                f"NORAD ID: {sat.norad_id or 'N/A'}\n"
                f"Intl. Designator: {sat.international_designator or 'N/A'}\n"
                f"Position: {sat.latitude:.4f}°, {sat.longitude:.4f}°\n"
                f"Altitude: {sat.altitude_km:.1f} km ({round(altitude_m):,} m)\n"
                f"Velocity: {sat.velocity_km_s} km/s ({velocity_kts} kt)\n"
                f"Source: Celestrak TLE + SGP4 propagation\n"
                f"Note: Position computed from TLE; not real-time tracking."
            ),
            "norad_id": sat.norad_id,
            "international_designator": sat.international_designator,
            "altitude_km": sat.altitude_km,
            "altitude_m": round(altitude_m),
            "velocity_km_s": sat.velocity_km_s,
            "velocity_kts": velocity_kts,
            "tle_line1": sat.tle_line1,
            "tle_line2": sat.tle_line2,
            "source": "Celestrak",
            "confidence": "verified",
            "computed_at": datetime.now(timezone.utc).isoformat(),
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [sat.longitude, sat.latitude]},
            properties=properties,
        )


# Singleton instance
_provider: CelestrakSatelliteProvider | None = None


def get_provider() -> CelestrakSatelliteProvider:
    """Get or create the singleton Celestrak satellite provider."""
    global _provider
    if _provider is None:
        _provider = CelestrakSatelliteProvider()
    return _provider
