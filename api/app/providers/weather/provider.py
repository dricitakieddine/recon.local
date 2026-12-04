"""Weather provider — Open-Meteo integration.

Open-Meteo API: https://open-meteo.com/
- Free, no API key required
- Global weather data
- Current weather, forecasts, historical data
- Supports multiple weather models

Endpoints used:
- Current weather: https://api.open-meteo.com/v1/forecast
- Weather stations/observations can be queried by coordinates

For map overlay, we fetch weather at grid points or use their
gridded data endpoints to create a weather layer.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature


@dataclass
class WeatherObservation:
    """Normalized weather observation."""
    latitude: float
    longitude: float
    temperature: float | None  # °C
    wind_speed: float | None  # km/h
    wind_direction: float | None  # degrees
    precipitation: float | None  # mm
    cloud_cover: float | None  # %
    weather_code: int | None
    relative_humidity: float | None  # %
    pressure: float | None  # hPa
    visibility: float | None  # meters
    timestamp: int  # Unix timestamp
    is_forecast: bool = False


class OpenMeteoProvider(ProviderBase):
    """Open-Meteo weather data provider."""

    # WMO Weather interpretation codes
    WEATHER_CODES = {
        0: "Clear sky",
        1: "Mainly clear",
        2: "Partly cloudy",
        3: "Overcast",
        45: "Fog",
        48: "Depositing rime fog",
        51: "Light drizzle",
        53: "Moderate drizzle",
        55: "Dense drizzle",
        56: "Light freezing drizzle",
        57: "Dense freezing drizzle",
        61: "Slight rain",
        63: "Moderate rain",
        65: "Heavy rain",
        66: "Light freezing rain",
        67: "Heavy freezing rain",
        71: "Slight snow fall",
        73: "Moderate snow fall",
        75: "Heavy snow fall",
        77: "Snow grains",
        80: "Slight rain showers",
        81: "Moderate rain showers",
        82: "Violent rain showers",
        85: "Slight snow showers",
        86: "Heavy snow showers",
        95: "Thunderstorm",
        96: "Thunderstorm with slight hail",
        99: "Thunderstorm with heavy hail",
    }

    def __init__(self):
        config = ProviderConfig(
            name="open-meteo",
            base_url="https://api.open-meteo.com/v1/forecast",
            cache_ttl=300,  # 5 minutes cache
            rate_limit=2.0,  # 2 requests per second
            requires_auth=False,
        )
        super().__init__(config)

    async def fetch_global_grid(self, resolution: float = 2.5) -> list[GeoJSONFeature]:
        """Fetch weather for a global grid of points.

        Args:
            resolution: Grid spacing in degrees (default 2.5° ≈ 275km at equator)
        """
        # Generate grid points
        points = self._generate_grid(resolution)
        features: list[GeoJSONFeature] = []

        # Batch requests - Open-Meteo supports multiple locations per request
        # But we'll do smaller batches to stay within URL length limits
        batch_size = 50
        for i in range(0, len(points), batch_size):
            batch = points[i:i + batch_size]
            batch_features = await self._fetch_batch(batch)
            features.extend(batch_features)

        self._record_count = len(features)
        return features

    def _generate_grid(self, resolution: float) -> list[tuple[float, float]]:
        """Generate a global grid of (lat, lon) points."""
        points = []
        lat = -90
        while lat <= 90:
            lon = -180
            # Adjust longitude step based on latitude (cosine correction)
            lon_step = resolution / max(0.1, abs(__import__('math').cos(__import__('math').radians(lat))))
            while lon <= 180:
                points.append((round(lat, 2), round(lon, 2)))
                lon += lon_step
            lat += resolution
        return points

    async def _fetch_batch(self, points: list[tuple[float, float]]) -> list[GeoJSONFeature]:
        """Fetch weather for a batch of points."""
        if not points:
            return []

        # Build URL with multiple locations
        latitudes = ",".join(str(p[0]) for p in points)
        longitudes = ",".join(str(p[1]) for p in points)

        params = {
            "latitude": latitudes,
            "longitude": longitudes,
            "current": "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,visibility",
            "timezone": "UTC",
        }

        headers = {"User-Agent": state.settings.user_agent}
        data = await self._fetch_json(self.config.base_url, params=params, headers=headers)
        if not data:
            return []

        features: list[GeoJSONFeature] = []

        # Open-Meteo returns array of results for multiple locations
        results = data if isinstance(data, list) else [data]

        for idx, result in enumerate(results):
            if idx >= len(points):
                break
            lat, lon = points[idx]
            current = result.get("current", {})
            if not current:
                continue

            obs = WeatherObservation(
                latitude=lat,
                longitude=lon,
                temperature=current.get("temperature_2m"),
                wind_speed=current.get("wind_speed_10m"),
                wind_direction=current.get("wind_direction_10m"),
                precipitation=current.get("precipitation"),
                cloud_cover=current.get("cloud_cover"),
                weather_code=current.get("weather_code"),
                relative_humidity=current.get("relative_humidity_2m"),
                pressure=current.get("pressure_msl") or current.get("surface_pressure"),
                visibility=current.get("visibility"),
                timestamp=current.get("time", int(datetime.now(timezone.utc).timestamp())),
                is_forecast=False,
            )

            feature = self._observation_to_geojson(obs)
            features.append(feature)

        return features

    def _observation_to_geojson(self, obs: WeatherObservation) -> GeoJSONFeature:
        """Convert WeatherObservation to GeoJSON Feature."""
        weather_desc = self.WEATHER_CODES.get(obs.weather_code, "Unknown") if obs.weather_code is not None else "N/A"

        # Wind direction to cardinal
        wind_dir_str = self._degrees_to_cardinal(obs.wind_direction) if obs.wind_direction is not None else "—"

        # Format temperature
        temp_c = obs.temperature
        temp_f = round(temp_c * 9/5 + 32) if temp_c is not None else None

        properties = {
            "type": "weather",
            "title": f"Weather at {obs.latitude:.2f}, {obs.longitude:.2f}",
            "description": (
                f"Temperature: {temp_c}°C ({temp_f}°F)\n" if temp_c is not None else "Temperature: N/A\n"
                f"Condition: {weather_desc}\n"
                f"Wind: {obs.wind_speed} km/h {wind_dir_str}\n" if obs.wind_speed is not None else "Wind: N/A\n"
                f"Humidity: {obs.relative_humidity}%\n" if obs.relative_humidity is not None else "Humidity: N/A\n"
                f"Pressure: {obs.pressure} hPa\n" if obs.pressure is not None else "Pressure: N/A\n"
                f"Precipitation: {obs.precipitation} mm\n" if obs.precipitation is not None else "Precipitation: N/A\n"
                f"Cloud Cover: {obs.cloud_cover}%\n" if obs.cloud_cover is not None else "Cloud Cover: N/A\n"
                f"Visibility: {obs.visibility/1000:.1f} km\n" if obs.visibility is not None else "Visibility: N/A\n"
                f"Data Time: {datetime.fromtimestamp(obs.timestamp, tz=timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}\n"
                f"Source: Open-Meteo (Observation)"
            ),
            "temperature_c": temp_c,
            "temperature_f": temp_f,
            "wind_speed_kmh": obs.wind_speed,
            "wind_direction_deg": obs.wind_direction,
            "wind_direction_cardinal": wind_dir_str,
            "precipitation_mm": obs.precipitation,
            "cloud_cover_pct": obs.cloud_cover,
            "weather_code": obs.weather_code,
            "weather_description": weather_desc,
            "humidity_pct": obs.relative_humidity,
            "pressure_hpa": obs.pressure,
            "visibility_m": obs.visibility,
            "timestamp": obs.timestamp,
            "is_forecast": obs.is_forecast,
            "source": "Open-Meteo",
            "confidence": "verified",
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [obs.longitude, obs.latitude]},
            properties=properties,
        )

    def _degrees_to_cardinal(self, degrees: float) -> str:
        """Convert wind direction degrees to cardinal direction."""
        dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
                "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
        idx = round(degrees / 22.5) % 16
        return dirs[idx]

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Default fetch - returns global grid at 5° resolution for overview."""
        return await self.fetch_global_grid(resolution=5.0)


# Singleton instance
_provider: OpenMeteoProvider | None = None


def get_provider() -> OpenMeteoProvider:
    """Get or create the singleton Open-Meteo provider."""
    global _provider
    if _provider is None:
        _provider = OpenMeteoProvider()
    return _provider