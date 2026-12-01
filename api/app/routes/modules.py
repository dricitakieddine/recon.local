"""Module catalog + enable toggle + rate-limit view."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.core import state
from app.core.modulestate import disabled_keys, is_enabled, set_enabled

router = APIRouter(prefix="/api/modules", tags=["modules"])


def _module_view(m, disabled: set[str]) -> dict:  # noqa: ANN001
    key = m.key
    s = state.settings
    return {
        "key": key,
        "name": m.name,
        "description": m.description,
        "version": m.version,
        "selector_types": list(m.selector_types),
        "accepts": list(m.selector_types),
        "timeout": m.timeout if m.timeout is not None else s.module_timeout,
        "concurrency": m.concurrency if m.concurrency is not None else s.module_concurrency,
        "internal_concurrency": m.internal_concurrency,
        "cache_ttl": m.cache_ttl if m.cache_ttl is not None else s.ttl_for(key),
        "rate_limit_per_host": m.rate_limit_per_host if m.rate_limit_per_host is not None else s.rate_per_host,
        "source_url": m.source_url,
        "stub_fixture": m.stub_fixture,
        "enabled": key not in disabled,
    }


@router.get("")
def list_modules() -> dict:
    disabled = disabled_keys()
    return {
        "modules": [_module_view(m, disabled) for m in state.registry.all()],
        "rate_limit": state.limiter.snapshot(),
        "kill_engaged": state.kill_event.is_set(),
    }


@router.get("/{key}")
def get_module(key: str) -> dict:
    m = state.registry.get(key)
    if m is None:
        raise HTTPException(status_code=404, detail=f"unknown module {key!r}")
    return _module_view(m, disabled_keys())


class ToggleBody(BaseModel):
    enabled: bool


@router.post("/{key}/toggle")
def toggle_module(key: str, body: ToggleBody) -> dict:
    if state.registry.get(key) is None:
        raise HTTPException(status_code=404, detail=f"unknown module {key!r}")
    enabled = set_enabled(key, body.enabled)
    return {"key": key, "enabled": enabled}


@router.post("/{key}/toggle-off")
def toggle_off(key: str) -> dict:
    if state.registry.get(key) is None:
        raise HTTPException(status_code=404, detail=f"unknown module {key!r}")
    return {"key": key, "enabled": set_enabled(key, False)}
