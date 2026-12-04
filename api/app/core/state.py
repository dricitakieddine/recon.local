"""Process-wide shared state: settings, rate limiter, registry, kill switch."""
from __future__ import annotations

import asyncio

from .ratelimit import RateLimiter
from .registry import ToolRegistry
from .settings import AppSettings
from .security import ApiKeyConfig

settings: AppSettings = AppSettings.from_env()

limiter = RateLimiter(
    rate=settings.rate_per_host,
    capacity=settings.rate_burst,
    global_rate=settings.global_rate,
    global_capacity=settings.global_burst,
)

registry = ToolRegistry()

# global kill switch: when set, no new outbound requests start and in-flight
# module tasks are cancelled by the runner.
kill_event: asyncio.Event = asyncio.Event()

# API keys (server-side only, never exposed to frontend)
api_keys: ApiKeyConfig = ApiKeyConfig.from_env()


def load_registry() -> None:
    registry.discover()


def apply_settings(new: AppSettings) -> None:
    global settings
    settings = new
    limiter.configure(
        rate=settings.rate_per_host,
        capacity=settings.rate_burst,
        global_rate=settings.global_rate,
        global_capacity=settings.global_burst,
    )
