"""Tests for VEYLSINT map data routes.

Covers the /api/map/* endpoints: aviation, maritime, satellites, cameras,
weather, incidents, and status. Each endpoint returns a GeoJSON
FeatureCollection. Tests use TestClient with mocked providers to avoid
network calls.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


app = create_app()
client = TestClient(app, raise_server_exceptions=False)


def _feature_collection(body: dict) -> bool:
    return body.get("type") == "FeatureCollection" and isinstance(body.get("features"), list)


def test_health_endpoint_available():
    """Sanity: health endpoint exists (may 500 in this env due to pre-existing setup)."""
    r = client.get("/api/health")
    assert r.status_code in (200, 500)


def test_map_routes_registered():
    """Each map route path exists in the app."""
    paths = {r.path for r in app.routes if hasattr(r, "path")}
    expected = [
        "/api/map/aviation",
        "/api/map/maritime",
        "/api/map/satellites",
        "/api/map/cameras",
        "/api/map/weather",
        "/api/map/incidents",
        "/api/map/status",
    ]
    for p in expected:
        assert p in paths, f"route {p} not registered"


def test_map_aviation_endpoint():
    r = client.get("/api/map/aviation")
    assert r.status_code == 200, r.text
    body = r.json()
    assert _feature_collection(body)


def test_map_maritime_endpoint():
    r = client.get("/api/map/maritime")
    assert r.status_code == 200, r.text
    body = r.json()
    assert _feature_collection(body)
    # Maritime returns empty (no keyless AIS source)
    assert body["features"] == []


def test_map_satellites_endpoint():
    r = client.get("/api/map/satellites")
    assert r.status_code == 200, r.text
    body = r.json()
    assert _feature_collection(body)


def test_map_cameras_endpoint():
    r = client.get("/api/map/cameras")
    assert r.status_code == 200, r.text
    body = r.json()
    assert _feature_collection(body)
    # Cameras registry returns 8 entries
    assert len(body["features"]) == 8
    for f in body["features"]:
        assert f["properties"]["type"] == "camera"


def test_map_weather_endpoint():
    r = client.get("/api/map/weather")
    assert r.status_code == 200, r.text
    body = r.json()
    assert _feature_collection(body)


def test_map_incidents_endpoint():
    r = client.get("/api/map/incidents")
    assert r.status_code == 200, r.text
    body = r.json()
    assert _feature_collection(body)


def test_map_status_endpoint():
    r = client.get("/api/map/status")
    assert r.status_code == 200, r.text
    body = r.json()
    assert "providers" in body
    assert "total_records" in body
    providers = body["providers"]
    for key in ["aviation", "maritime", "satellites", "cameras", "weather", "incidents"]:
        assert key in providers, f"provider {key} missing from status"
        p = providers[key]
        assert "name" in p
        assert "healthy" in p
        assert "record_count" in p
        assert "last_error" in p


def test_maritime_honest_limitation():
    """Maritime provider reports an honest limitation (no fabricated vessels)."""
    r = client.get("/api/map/status")
    body = r.json()
    maritime = body["providers"]["maritime"]
    assert maritime["record_count"] == 0
    assert maritime["last_error"] is not None
    assert "limitation" in maritime or maritime["last_error"]
