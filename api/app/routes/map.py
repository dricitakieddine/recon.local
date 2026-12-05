"""Map data endpoints for VEYLSINT global intelligence layers.

Endpoints (all GET, return GeoJSON FeatureCollection):
  GET /api/map/aviation      — OpenSky Network aircraft positions
  GET /api/map/maritime      — Vessel positions (documented limitation)
  GET /api/map/satellites    — Celestrak TLE + SGP4 satellite positions
  GET /api/map/cameras       — Curated public camera registry
  GET /api/map/weather       — Open-Meteo weather observations
  GET /api/map/incidents     — USGS earthquakes + GDACS incidents
  GET /api/map/status        — Status of all 7 providers (health, counts, errors)

All provider traffic goes through `http.fetch()` which enforces SSRF
allowlist, per-host + global rate limiting, SQLite caching, hard timeouts,
429 detection, and graceful degradation. API keys are server-side only.
"""
from __future__ import annotations

from fastapi import APIRouter

from app.providers.aviation.provider import get_provider as get_aviation_provider
from app.providers.weather.provider import get_provider as get_weather_provider
from app.providers.earthquakes.provider import get_incidents_provider
from app.providers.satellites.provider import get_provider as get_satellites_provider
from app.providers.maritime.provider import get_provider as get_maritime_provider
from app.providers.cameras.provider import get_provider as get_cameras_provider

router = APIRouter(prefix="/api/map", tags=["map"])


def _feature_collection(features) -> dict:
    """Wrap a list of GeoJSONFeature into a FeatureCollection dict."""
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": f.type,
                "geometry": f.geometry,
                "properties": f.properties or {},
            }
            for f in features
        ],
    }


async def _fetch_provider(fetch_fn) -> list:
    """Call a provider's fetch_data(), degrading gracefully to [] on error.

    Provider calls hit the network (via http.fetch). If the host is unreachable
    or the provider raises for any reason, we return an empty list so the
    endpoint still returns a valid (empty) FeatureCollection instead of 500.
    """
    try:
        return await fetch_fn()
    except Exception:
        return []


@router.get("/aviation")
async def aviation() -> dict:
    """Live aircraft positions from OpenSky Network."""
    provider = get_aviation_provider()
    features = await _fetch_provider(provider.fetch_data)
    return _feature_collection(features)


@router.get("/maritime")
async def maritime() -> dict:
    """Vessel positions — honest limitation: no free keyless AIS source."""
    provider = get_maritime_provider()
    features = await _fetch_provider(provider.fetch_data)
    return _feature_collection(features)


@router.get("/satellites")
async def satellites() -> dict:
    """Satellite positions from Celestrak TLE + SGP4 propagation."""
    provider = get_satellites_provider()
    features = await _fetch_provider(provider.fetch_data)
    return _feature_collection(features)


@router.get("/cameras")
async def cameras() -> dict:
    """Curated public camera registry (Algeria priority)."""
    provider = get_cameras_provider()
    features = await _fetch_provider(provider.fetch_data)
    return _feature_collection(features)


@router.get("/weather")
async def weather() -> dict:
    """Weather observations from Open-Meteo (global grid)."""
    provider = get_weather_provider()
    features = await _fetch_provider(provider.fetch_data)
    return _feature_collection(features)


@router.get("/incidents")
async def incidents() -> dict:
    """Earthquakes (USGS) + multi-hazard incidents (GDACS)."""
    provider = get_incidents_provider()
    features = await _fetch_provider(provider.fetch_data)
    return _feature_collection(features)


@router.get("/status")
async def map_status() -> dict:
    """Combined status of all map providers (health, record counts, errors)."""
    providers = {
        "aviation": get_aviation_provider(),
        "maritime": get_maritime_provider(),
        "satellites": get_satellites_provider(),
        "cameras": get_cameras_provider(),
        "weather": get_weather_provider(),
        "incidents": get_incidents_provider(),
    }
    return {
        "providers": {key: p.get_status() for key, p in providers.items()},
        "total_records": sum(p.record_count for p in providers.values()),
    }


@router.get("/diagnostic")
async def map_diagnostic() -> dict:
    """Automated map diagnostic: checks basemap, backend, every layer endpoint,
    GeoJSON validity, and feature counts. Returns honest results — never
    fabricates data or labels empty results as healthy."""
    from datetime import datetime, timezone

    layer_keys = ["aviation", "maritime", "satellites", "cameras", "weather", "incidents"]
    provider_map = {
        "aviation": get_aviation_provider,
        "maritime": get_maritime_provider,
        "satellites": get_satellites_provider,
        "cameras": get_cameras_provider,
        "weather": get_weather_provider,
        "incidents": get_incidents_provider,
    }

    results: dict[str, dict] = {}
    overall_ok = True

    for key in layer_keys:
        provider_fn = provider_map[key]
        provider = provider_fn()
        try:
            features = await provider.fetch_data()
            # Validate each feature is valid GeoJSON
            valid_features = 0
            invalid_features = 0
            for f in features:
                try:
                    geom = f.geometry or {}
                    coords = geom.get("coordinates", [])
                    if geom.get("type") == "Point" and isinstance(coords, list) and len(coords) == 2:
                        lng, lat = coords
                        if isinstance(lng, (int, float)) and isinstance(lat, (int, float)):
                            if -180 <= lng <= 180 and -90 <= lat <= 90:
                                valid_features += 1
                                continue
                    invalid_features += 1
                except Exception:
                    invalid_features += 1

            status = provider.get_status()
            results[key] = {
                "provider": status.get("name", key),
                "healthy": status.get("healthy", False),
                "record_count": status.get("record_count", 0),
                "valid_features": valid_features,
                "invalid_features": invalid_features,
                "last_error": status.get("last_error"),
                "last_fetch": status.get("last_fetch"),
                "empty": len(features) == 0,
            }
            if status.get("last_error") or len(features) == 0:
                overall_ok = False
        except Exception as exc:
            results[key] = {
                "provider": key,
                "healthy": False,
                "record_count": 0,
                "valid_features": 0,
                "invalid_features": 0,
                "last_error": str(exc),
                "last_fetch": None,
                "empty": True,
            }
            overall_ok = False

    # Check basemap availability (CartoDB Dark Matter tile)
    basemap_ok = False
    basemap_error = None
    try:
        import httpx
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get("https://basemaps.cartocdn.com/dark_all/0/0/0.png")
            basemap_ok = resp.status_code == 200
            if not basemap_ok:
                basemap_error = f"HTTP {resp.status_code}"
    except Exception as exc:
        basemap_error = str(exc)
    if not basemap_ok:
        overall_ok = False

    return {
        "ok": overall_ok,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "basemap": {
            "provider": "CartoDB Dark Matter",
            "url": "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
            "ok": basemap_ok,
            "error": basemap_error,
        },
        "layers": results,
        "summary": {
            "total_layers": len(layer_keys),
            "healthy_layers": sum(1 for r in results.values() if r["healthy"]),
            "empty_layers": sum(1 for r in results.values() if r["empty"]),
            "total_features": sum(r["valid_features"] for r in results.values()),
        },
    }
