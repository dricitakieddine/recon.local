"""Persist runtime settings in app_setting; apply to shared state + runner."""
from __future__ import annotations

from typing import Any

from sqlmodel import select

from app.core import state
from app.core.cache import cache_clear
from app.core.db import get_session
from app.core.http import close_client
from app.core.settings import PERSISTABLE_CACHE_PREFIX, PERSISTABLE_KEYS
from app.models import AppSetting


def _upsert(session, key: str, value: str) -> None:
    existing = session.get(AppSetting, key)
    if existing is not None:
        existing.value = value
        session.add(existing)
    else:
        session.add(AppSetting(key=key, value=value))

_FLOAT_KEYS = {"module_timeout", "rate_per_host", "rate_burst", "global_rate", "global_burst"}
_INT_KEYS = {"global_concurrency", "module_concurrency", "cache_ttl"}
_BOOL_KEYS = {"cache_enabled", "stub_mode", "export_include_raw", "export_redact"}


def _coerce(key: str, raw: str) -> Any:
    if key in _BOOL_KEYS:
        return raw.strip().lower() in ("1", "true", "yes", "on")
    if key in _FLOAT_KEYS:
        return float(raw)
    if key in _INT_KEYS:
        return int(raw)
    return raw


def load_persisted() -> None:
    """Apply persisted overrides onto state.settings at startup."""
    with get_session() as session:
        rows = session.exec(select(AppSetting)).all()
    for row in rows:
        key = row.key
        if key.startswith(PERSISTABLE_CACHE_PREFIX):
            module_key = key[len(PERSISTABLE_CACHE_PREFIX):]
            try:
                state.settings.cache_ttls[module_key] = int(row.value)
            except (ValueError, TypeError):
                pass
            continue
        if key in PERSISTABLE_KEYS:
            try:
                setattr(state.settings, key, _coerce(key, row.value))
            except (ValueError, TypeError):
                pass
    state.apply_settings(state.settings)


def get_overrides() -> dict[str, Any]:
    with get_session() as session:
        rows = session.exec(select(AppSetting)).all()
    return {r.key: r.value for r in rows}


async def apply_update(updates: dict[str, Any]) -> dict[str, Any]:
    """Persist + apply a settings update. Returns the public settings dict."""
    s = state.settings
    touched_runner = False
    touched_limiter = False
    touched_client = False

    with get_session() as session:
        for key, value in updates.items():
            # per-module cache TTL: {"cache_ttls": {"domain": 600}} or cache_ttl.domain=600
            if key == "cache_ttls" and isinstance(value, dict):
                for mk, ttl in value.items():
                    s.cache_ttls[mk] = int(ttl)
                    _upsert(session, PERSISTABLE_CACHE_PREFIX + mk, str(int(ttl)))
                continue
            if key.startswith(PERSISTABLE_CACHE_PREFIX):
                mk = key[len(PERSISTABLE_CACHE_PREFIX):]
                s.cache_ttls[mk] = int(value)
                _upsert(session, key, str(int(value)))
                continue
            if key not in PERSISTABLE_KEYS:
                continue
            if isinstance(value, bool):
                stored = "true" if value else "false"
                coerced: Any = value
            else:
                stored = str(value)
                coerced = _coerce(key, stored)
            setattr(s, key, coerced)
            _upsert(session, key, stored)
            if key in ("module_timeout", "global_concurrency", "module_concurrency"):
                touched_runner = True
            if key in ("rate_per_host", "rate_burst", "global_rate", "global_burst"):
                touched_limiter = True
            if key in ("proxy", "user_agent"):
                touched_client = True
        session.commit()

    if touched_runner:
        from app.core.runner import get_runner

        get_runner().configure(
            global_concurrency=s.global_concurrency,
            module_concurrency=s.module_concurrency,
            default_timeout=s.module_timeout,
        )
    if touched_limiter:
        state.limiter.configure(
            rate=s.rate_per_host, capacity=s.rate_burst,
            global_rate=s.global_rate, global_capacity=s.global_burst,
        )
    if touched_client:
        await close_client()

    return s.to_public_dict()


def clear_cache(module: str | None = None) -> int:
    return cache_clear(module)
