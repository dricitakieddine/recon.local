"""Provider infrastructure for VEYLSINT global intelligence modules.

Each provider wraps an external data source and exposes a consistent interface
for the map frontend to consume via GeoJSON.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import httpx

from app.core import state
from app.core.http import fetch
from app.core.security import validate_outbound_url


@dataclass
class ProviderConfig:
    """Configuration for a provider."""
    name: str
    base_url: str
    cache_ttl: int = 300  # seconds
    rate_limit: float = 1.0  # requests per second
    requires_auth: bool = False


@dataclass
class GeoJSONFeature:
    """A GeoJSON Feature with intelligence metadata."""
    type: str = "Feature"
    geometry: dict = None
    properties: dict = None

    def __post_init__(self):
        if self.geometry is None:
            self.geometry = {"type": "Point", "coordinates": []}
        if self.properties is None:
            self.properties = {}


class ProviderBase(ABC):
    """Base class for all intelligence providers."""

    def __init__(self, config: ProviderConfig):
        self.config = config
        self._last_fetch: datetime | None = None
        self._last_error: str | None = None
        self._record_count: int = 0

    @property
    def last_fetch(self) -> datetime | None:
        return self._last_fetch

    @property
    def last_error(self) -> str | None:
        return self._last_error

    @property
    def record_count(self) -> int:
        return self._record_count

    @property
    def is_healthy(self) -> bool:
        return self._last_error is None

    @abstractmethod
    async def fetch_data(self) -> list[GeoJSONFeature]:
        """Fetch live data and return GeoJSON features."""
        pass

    async def _fetch_json(self, url: str, params: dict | None = None, headers: dict | None = None) -> dict | None:
        """Fetch JSON from an external API with validation, caching, and error handling."""
        # Validate URL against SSRF allowlist
        allowed, error = validate_outbound_url(url)
        if not allowed:
            self._last_error = f"SSRF blocked: {error}"
            return None

        full_url = url
        if params:
            full_url = f"{url}?{urlencode(params)}"

        result = await fetch(
            full_url,
            module=self.config.name,
            headers=headers,
            cache_ttl=self.config.cache_ttl,
            rate_limit=self.config.rate_limit,
            use_cache=True,
        )

        if not result.ok:
            self._last_error = result.error or f"HTTP {result.status}"
            return None

        self._last_error = None
        self._last_fetch = datetime.now(timezone.utc)

        try:
            return result.json()
        except Exception as e:
            self._last_error = f"JSON parse error: {e}"
            return None

    def get_status(self) -> dict[str, Any]:
        """Return provider status for the map UI."""
        return {
            "name": self.config.name,
            "healthy": self.is_healthy,
            "last_fetch": self._last_fetch.isoformat() if self._last_fetch else None,
            "last_error": self._last_error,
            "record_count": self._record_count,
            "cache_ttl": self.config.cache_ttl,
            "rate_limit": self.config.rate_limit,
        }