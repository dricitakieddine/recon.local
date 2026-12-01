"""Per-module enabled-state persistence (module_state table)."""
from __future__ import annotations

from sqlmodel import select

from app.core.db import get_session
from app.models import ModuleState


def is_enabled(key: str) -> bool:
    with get_session() as session:
        row = session.get(ModuleState, key)
        return row.enabled if row else True


def set_enabled(key: str, enabled: bool) -> bool:
    with get_session() as session:
        row = session.get(ModuleState, key)
        if row is None:
            row = ModuleState(key=key, enabled=enabled)
        else:
            row.enabled = enabled
        session.add(row)
        session.commit()
        return row.enabled


def disabled_keys() -> set[str]:
    with get_session() as session:
        rows = session.exec(select(ModuleState).where(ModuleState.enabled == False)).all()  # noqa: E712
        return {r.key for r in rows}
