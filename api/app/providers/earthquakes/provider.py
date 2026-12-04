"""Earthquakes and global incidents provider — USGS and GDACS integration.

USGS Earthquake Feeds: https://earthquake.usgs.gov/earthquakes/feed/
- GeoJSON format, no API key required
- Multiple feeds: past hour, day, week, month
- Includes magnitude, location, depth, time, alerts

GDACS: https://www.gdacs.org/
- Global Disaster Alert and Coordination System
- Floods, tropical cyclones, earthquakes, wildfires, volcanoes, droughts
- RSS/Atom feeds and API

This provider aggregates from multiple incident sources.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core import state
from app.providers import ProviderBase, ProviderConfig, GeoJSONFeature


@dataclass
class EarthquakeEvent:
    """Normalized earthquake event from USGS."""
    id: str
    magnitude: float | None
    place: str
    time: int  # Unix timestamp in milliseconds
    updated: int | None
    longitude: float
    latitude: float
    depth: float | None  # km
    mag_type: str | None
    gap: float | None
    rms: float | None
    net: str | None
    ids: str | None
    types: str | None
    nst: int | None
    dmin: float | None
    status: str | None
    location_source: str | None
    mag_source: str | None
    alert: str | None  # green, yellow, orange, red
    tsunami: int | None  # 0 or 1
    significance: int | None
    url: str | None


@dataclass
class GDACSEvent:
    """Normalized GDACS event."""
    event_id: str
    event_type: str  # EQ, TC, FL, WF, VO, DR
    name: str
    country: str | None
    latitude: float | None
    longitude: float | None
    magnitude: float | None
    depth: float | None
    start_time: str | None
    end_time: str | None
    alert_level: str | None  # Green, Yellow, Orange, Red
    population: int | None
    url: str | None
    description: str | None


class USGSProvider(ProviderBase):
    """USGS Earthquake data provider."""

    # Alert level colors
    ALERT_COLORS = {
        "green": "#4ade80",
        "yellow": "#fbbf24",
        "orange": "#fb923c",
        "red": "#f87171",
    }

    def __init__(self):
        config = ProviderConfig(
            name="usgs",
            base_url="https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary",
            cache_ttl=120,  # 2 minutes for earthquakes
            rate_limit=1.0,
            requires_auth=False,
        )
        super().__init__(config)

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Fetch recent earthquakes from USGS."""
        # Use the past day feed for a good balance of recency and volume
        feed_url = f"{self.config.base_url}/2.5_day.geojson"

        headers = {"User-Agent": state.settings.user_agent}
        data = await self._fetch_json(feed_url, headers=headers)
        if not data:
            return []

        features: list[GeoJSONFeature] = []

        # USGS returns GeoJSON FeatureCollection
        for feature in data.get("features", []):
            eq = self._parse_feature(feature)
            if eq:
                geojson = self._earthquake_to_geojson(eq)
                features.append(geojson)

        self._record_count = len(features)
        return features

    def _parse_feature(self, feature: dict) -> EarthquakeEvent | None:
        """Parse USGS GeoJSON feature into EarthquakeEvent."""
        props = feature.get("properties", {})
        geom = feature.get("geometry", {})
        coords = geom.get("coordinates", [])

        if len(coords) < 2:
            return None

        return EarthquakeEvent(
            id=feature.get("id", ""),
            magnitude=props.get("mag"),
            place=props.get("place", "Unknown location"),
            time=props.get("time", 0),
            updated=props.get("updated"),
            longitude=coords[0],
            latitude=coords[1],
            depth=coords[2] if len(coords) > 2 else None,
            mag_type=props.get("magType"),
            gap=props.get("gap"),
            rms=props.get("rms"),
            net=props.get("net"),
            ids=props.get("ids"),
            types=props.get("types"),
            nst=props.get("nst"),
            dmin=props.get("dmin"),
            status=props.get("status"),
            location_source=props.get("locationSource"),
            mag_source=props.get("magSource"),
            alert=props.get("alert"),
            tsunami=props.get("tsunami"),
            significance=props.get("sig"),
            url=props.get("url"),
        )

    def _earthquake_to_geojson(self, eq: EarthquakeEvent) -> GeoJSONFeature:
        """Convert EarthquakeEvent to GeoJSON Feature."""
        # Magnitude-based radius for display
        mag = eq.magnitude or 0
        radius = max(4, min(20, 4 + mag * 2))

        # Time formatting
        event_time = datetime.fromtimestamp(eq.time / 1000, tz=timezone.utc)
        time_str = event_time.strftime("%Y-%m-%d %H:%M:%S UTC")

        # Alert level
        alert = eq.alert or "green"
        alert_color = self.ALERT_COLORS.get(alert, "#4ade80")

        # Depth classification
        depth = eq.depth
        if depth is not None:
            if depth < 70:
                depth_class = "Shallow"
            elif depth < 300:
                depth_class = "Intermediate"
            else:
                depth_class = "Deep"
            depth_str = f"{depth:.1f} km ({depth_class})"
        else:
            depth_str = "Unknown"

        properties = {
            "type": "earthquake",
            "id": eq.id,
            "title": f"M{mag:.1f} — {eq.place}",
            "description": (
                f"Magnitude: M{mag:.1f} ({eq.mag_type or 'unknown'})\n"
                f"Location: {eq.place}\n"
                f"Coordinates: {eq.latitude:.4f}, {eq.longitude:.4f}\n"
                f"Depth: {depth_str}\n"
                f"Time: {time_str}\n"
                f"Alert Level: {alert.upper()}\n"
                f"Tsunami: {'Yes' if eq.tsunami == 1 else 'No'}\n"
                f"Significance: {eq.significance or 'N/A'}\n"
                f"Status: {eq.status or 'N/A'}\n"
                f"Network: {eq.net or 'N/A'}\n"
                f"Source: USGS\n"
                f"Detail URL: {eq.url or 'N/A'}"
            ),
            "magnitude": mag,
            "magnitude_type": eq.mag_type,
            "place": eq.place,
            "depth_km": depth,
            "time": eq.time,
            "updated": eq.updated,
            "alert": alert,
            "alert_color": alert_color,
            "tsunami": bool(eq.tsunami),
            "significance": eq.significance,
            "status": eq.status,
            "network": eq.net,
            "url": eq.url,
            "source": "USGS",
            "confidence": "verified",
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [eq.longitude, eq.latitude]},
            properties=properties,
        )


class GDACSProvider(ProviderBase):
    """GDACS disaster alerts provider."""

    EVENT_TYPES = {
        "EQ": "Earthquake",
        "TC": "Tropical Cyclone",
        "FL": "Flood",
        "WF": "Wildfire",
        "VO": "Volcano",
        "DR": "Drought",
    }

    ALERT_COLORS = {
        "green": "#4ade80",
        "yellow": "#fbbf24",
        "orange": "#fb923c",
        "red": "#f87171",
    }

    def __init__(self):
        config = ProviderConfig(
            name="gdacs",
            base_url="https://www.gdacs.org/xml/rss.xml",
            cache_ttl=300,  # 5 minutes
            rate_limit=0.5,
            requires_auth=False,
        )
        super().__init__(config)

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Fetch GDACS events from RSS feed."""
        headers = {"User-Agent": state.settings.user_agent}
        # GDACS provides RSS, we need to parse XML
        result = await fetch(
            self.config.base_url,
            module=self.config.name,
            headers=headers,
            cache_ttl=self.config.cache_ttl,
            rate_limit=self.config.rate_limit,
            use_cache=True,
        )

        if not result.ok:
            self._last_error = result.error or f"HTTP {result.status}"
            return []

        features = self._parse_rss(result.text)
        self._record_count = len(features)
        return features

    def _parse_rss(self, xml_text: str) -> list[GeoJSONFeature]:
        """Parse GDACS RSS feed into GeoJSON features."""
        import xml.etree.ElementTree as ET

        features: list[GeoJSONFeature] = []

        try:
            root = ET.fromstring(xml_text)
            # RSS 2.0 structure: channel/item
            for item in root.findall(".//item"):
                event = self._parse_item(item)
                if event and event.latitude is not None and event.longitude is not None:
                    features.append(self._event_to_geojson(event))
        except Exception as e:
            self._last_error = f"XML parse error: {e}"

        return features

    def _parse_item(self, item) -> GDACSEvent | None:
        """Parse a single RSS item."""
        def get_text(tag: str) -> str | None:
            elem = item.find(tag)
            return elem.text if elem is not None else None

        # GDACS-specific tags
        event_type = get_text("gdacs:eventtype") or get_text("eventtype")
        event_id = get_text("gdacs:eventid") or get_text("eventid")
        name = get_text("title") or get_text("gdacs:eventname")
        country = get_text("gdacs:country")
        lat_str = get_text("gdacs:latitude") or get_text("geo:lat")
        lon_str = get_text("gdacs:longitude") or get_text("geo:long")
        magnitude_str = get_text("gdacs:magnitude")
        depth_str = get_text("gdacs:depth")
        alert_level = get_text("gdacs:alertlevel")
        population_str = get_text("gdacs:population")
        url = get_text("link") or get_text("gdacs:url")
        description = get_text("description")

        try:
            latitude = float(lat_str) if lat_str else None
            longitude = float(lon_str) if lon_str else None
            magnitude = float(magnitude_str) if magnitude_str else None
            depth = float(depth_str) if depth_str else None
            population = int(population_str) if population_str else None
        except (ValueError, TypeError):
            latitude = longitude = magnitude = depth = population = None

        return GDACSEvent(
            event_id=event_id or "",
            event_type=event_type or "UNK",
            name=name or "Unknown Event",
            country=country,
            latitude=latitude,
            longitude=longitude,
            magnitude=magnitude,
            depth=depth,
            start_time=None,
            end_time=None,
            alert_level=alert_level,
            population=population,
            url=url,
            description=description,
        )

    def _event_to_geojson(self, event: GDACSEvent) -> GeoJSONFeature:
        """Convert GDACSEvent to GeoJSON Feature."""
        event_type_name = self.EVENT_TYPES.get(event.event_type, event.event_type)
        alert = (event.alert_level or "green").lower()
        alert_color = self.ALERT_COLORS.get(alert, "#4ade80")

        magnitude_str = f"{event.magnitude:.1f}" if event.magnitude else "N/A"
        depth_str = f"{event.depth:.1f} km" if event.depth else "N/A"

        properties = {
            "type": "incident",
            "subtype": event.event_type.lower(),
            "id": event.event_id,
            "title": f"{event_type_name}: {event.name}",
            "description": (
                f"Event Type: {event_type_name}\n"
                f"Name: {event.name}\n"
                f"Country: {event.country or 'N/A'}\n"
                f"Coordinates: {event.latitude:.4f}, {event.longitude:.4f}\n"
                f"Magnitude: {magnitude_str}\n"
                f"Depth: {depth_str}\n"
                f"Alert Level: {event.alert_level or 'N/A'}\n"
                f"Population Affected: {event.population:,}" if event.population else "Population Affected: N/A\n"
                f"Source: GDACS\n"
                f"Detail URL: {event.url or 'N/A'}"
            ),
            "event_type": event.event_type,
            "event_type_name": event_type_name,
            "name": event.name,
            "country": event.country,
            "magnitude": event.magnitude,
            "depth_km": event.depth,
            "alert_level": alert,
            "alert_color": alert_color,
            "population": event.population,
            "url": event.url,
            "source": "GDACS",
            "confidence": "verified",
        }

        return GeoJSONFeature(
            geometry={"type": "Point", "coordinates": [event.longitude, event.latitude]},
            properties=properties,
        )


class IncidentsProvider(ProviderBase):
    """Aggregated incidents provider combining USGS and GDACS."""

    def __init__(self):
        config = ProviderConfig(
            name="incidents",
            base_url="",  # Aggregated
            cache_ttl=120,
            rate_limit=1.0,
            requires_auth=False,
        )
        super().__init__(config)
        self.usgs = USGSProvider()
        self.gdacs = GDACSProvider()

    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Fetch from all incident sources."""
        features: list[GeoJSONFeature] = []

        # Fetch earthquakes from USGS
        usgs_features = await self.usgs.fetch_data()
        features.extend(usgs_features)

        # Fetch multi-hazard from GDACS
        gdacs_features = await self.gdacs.fetch_data()
        features.extend(gdacs_features)

        self._record_count = len(features)
        self._last_error = self.usgs._last_error or self.gdacs._last_error
        self._last_fetch = self.usgs._last_fetch or self.gdacs._last_fetch

        return features

    def get_status(self) -> dict[str, Any]:
        """Return combined status."""
        base = super().get_status()
        base["sub_providers"] = {
            "usgs": self.usgs.get_status(),
            "gdacs": self.gdacs.get_status(),
        }
        return base


# Singleton instances
_usgs_provider: USGSProvider | None = None
_gdacs_provider: GDACSProvider | None = None
_incidents_provider: IncidentsProvider | None = None


def get_usgs_provider() -> USGSProvider:
    global _usgs_provider
    if _usgs_provider is None:
        _usgs_provider = USGSProvider()
    return _usgs_provider


def get_gdacs_provider() -> GDACSProvider:
    global _gdacs_provider
    if _gdacs_provider is None:
        _gdacs_provider = GDACSProvider()
    return _gdacs_provider


def get_incidents_provider() -> IncidentsProvider:
    global _incidents_provider
    if _incidents_provider is None:
        _incidents_provider = IncidentsProvider()
    return _incidents_provider