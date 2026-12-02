"""SQLModel tables for cases, findings, raw fetches, module state, settings."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Optional

from sqlmodel import Field, SQLModel


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _jloads(s: str | None, default: Any) -> Any:
    if not s:
        return default
    try:
        return json.loads(s)
    except (ValueError, TypeError):
        return default


class Case(SQLModel, table=True):
    __tablename__ = "cases"
    id: int | None = Field(default=None, primary_key=True)
    title: str = Field(default="Untitled case", index=True)
    query: str = Field(default="")
    selector_type: str = Field(default="username", index=True)
    notes: str = Field(default="")
    archived: bool = Field(default=False, index=True)
    modules_used: str = Field(default="[]")        # JSON list[str]
    created_at: datetime = Field(default_factory=_utcnow, index=True)
    updated_at: datetime = Field(default_factory=_utcnow)

    def modules_used_list(self) -> list[str]:
        return _jloads(self.modules_used, [])


class StoredFinding(SQLModel, table=True):
    __tablename__ = "stored_finding"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    source: str = Field(default="", index=True)
    category: str = Field(default="misc", index=True)
    label: str = Field(default="")
    value: str = Field(default="")
    url: str | None = Field(default=None)
    confidence: str = Field(default="unverified")
    fetched_at: str = Field(default="")
    raw_ref: str | None = Field(default=None)
    # analyst annotations
    note: str = Field(default="")
    starred: bool = Field(default=False, index=True)
    tags: str = Field(default="[]")                # JSON list[str]
    added_at: datetime = Field(default_factory=_utcnow, index=True)

    def tags_list(self) -> list[str]:
        return _jloads(self.tags, [])

    def to_public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "case_id": self.case_id,
            "source": self.source,
            "category": self.category,
            "label": self.label,
            "value": self.value,
            "url": self.url,
            "confidence": self.confidence,
            "fetched_at": self.fetched_at,
            "raw_ref": self.raw_ref,
            "note": self.note,
            "starred": self.starred,
            "tags": self.tags_list(),
            "added_at": self.added_at.isoformat() if isinstance(self.added_at, datetime) else str(self.added_at),
        }


class RawFetch(SQLModel, table=True):
    __tablename__ = "raw_fetch"
    id: int | None = Field(default=None, primary_key=True)
    module: str = Field(default="", index=True)
    url: str = Field(default="")
    final_url: str = Field(default="")
    status: int = Field(default=0)
    headers: str = Field(default="{}")            # JSON
    body: str = Field(default="")                 # truncated to 64 KB
    encoding: str = Field(default="text")         # text | base64
    truncated: bool = Field(default=False)
    content_type: str = Field(default="")
    fetched_at: datetime = Field(default_factory=_utcnow, index=True)
    error: str | None = Field(default=None)

    def to_public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "module": self.module,
            "url": self.url,
            "final_url": self.final_url,
            "status": self.status,
            "headers": _jloads(self.headers, {}),
            "body": self.body,
            "encoding": self.encoding,
            "truncated": self.truncated,
            "content_type": self.content_type,
            "fetched_at": self.fetched_at.isoformat() if isinstance(self.fetched_at, datetime) else str(self.fetched_at),
            "error": self.error,
            "raw_ref": f"raw:{self.id}",
        }


class ModuleState(SQLModel, table=True):
    __tablename__ = "module_state"
    key: str = Field(primary_key=True)
    enabled: bool = Field(default=True)
    note: str = Field(default="")


class AppSetting(SQLModel, table=True):
    __tablename__ = "app_setting"
    key: str = Field(primary_key=True)
    value: str = Field(default="")
