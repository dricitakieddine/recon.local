"""Settings endpoints: cache TTLs, concurrency, proxy, export defaults."""
from __future__ import annotations

from fastapi import APIRouter

from app.core import state
from app.core.cache import cache_stats
from app.core.settings_store import apply_update, clear_cache, get_overrides

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("")
def get_settings() -> dict:
    return {
        **state.settings.to_public_dict(),
        "overrides": get_overrides(),
        "cache_stats": cache_stats(),
        "kill_engaged": state.kill_event.is_set(),
    }


@router.patch("")
async def patch_settings(updates: dict) -> dict:
    return await apply_update(updates)


@router.post("/cache/clear")
def clear_cache_endpoint(module: str | None = None) -> dict:
    n = clear_cache(module)
    return {"cleared": n, "module": module}


@router.get("/cache/stats")
def cache_stats_endpoint() -> dict:
    return cache_stats()
