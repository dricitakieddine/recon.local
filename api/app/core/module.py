"""Module interface for recon.local OSINT modules.

Every module is one file in ``app/modules/`` implementing :class:`Module`.
The :class:`ToolRegistry` auto-discovers subclasses; adding a module means
adding exactly one new file.

Normalized finding shape (the only thing the UI ever renders)::

    {
        "source":     str,        # module key / origin, e.g. "username", "dns"
        "category":   str,        # free-form bucket, e.g. "profile", "dns", "cert"
        "label":      str,        # human label for the fact
        "value":      str,        # the fact itself (mono in UI)
        "url":        str | None, # source URL the fact came from
        "confidence": "verified" | "unverified",
        "fetched_at": str,        # ISO-8601 UTC
        "raw_ref":    str | None, # id into raw_fetch table, e.g. "raw:12"
    }

Honesty rules baked in: anything not directly observed from an authoritative
source is marked ``unverified``; inference is never presented as fact.
"""
from __future__ import annotations

import contextvars
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Literal

SelectorType = Literal["username", "email", "domain", "ip", "phone", "image", "url"]
Confidence = Literal["verified", "unverified"]

SELECTOR_TYPES: tuple[SelectorType, ...] = (
    "username",
    "email",
    "domain",
    "ip",
    "phone",
    "image",
    "url",
)


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class Selector:
    """A single thing to investigate."""

    type: SelectorType
    value: str

    def normalized(self) -> str:
        v = self.value.strip()
        if self.type == "domain":
            v = v.lower().rstrip(".")
        if self.type == "email":
            v = v.lower()
        if self.type == "username":
            v = v.lstrip("@").strip()
        return v


@dataclass(frozen=True)
class Finding:
    """A normalized OSINT fact."""

    source: str
    category: str
    label: str
    value: str
    url: str | None = None
    confidence: Confidence = "unverified"
    fetched_at: str = field(default_factory=utcnow_iso)
    raw_ref: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "category": self.category,
            "label": self.label,
            "value": self.value,
            "url": self.url,
            "confidence": self.confidence,
            "fetched_at": self.fetched_at,
            "raw_ref": self.raw_ref,
        }

    @classmethod
    def from_dict(cls, d: dict[str, Any], *, source: str | None = None) -> "Finding":
        return cls(
            source=d.get("source", source or "unknown"),
            category=d.get("category", "misc"),
            label=d.get("label", ""),
            value=d.get("value", ""),
            url=d.get("url"),
            confidence=d.get("confidence", "unverified"),
            fetched_at=d.get("fetched_at", utcnow_iso()),
            raw_ref=d.get("raw_ref"),
        )


@dataclass
class RunContext:
    """Per-run scratch space handed implicitly to modules.

    ``partials`` accumulates findings so a hard timeout can salvage them.
    ``emit`` lets a module stream findings live (used by the SSE stream and
    for partial results on expiry) while still returning a canonical list.
    """

    module_key: str
    partials: list[Finding] = field(default_factory=list)
    emitted: list[Finding] = field(default_factory=list)
    _emit_hook: Any = None

    def emit(self, finding: Finding) -> None:
        self.emitted.append(finding)
        self.partials.append(finding)
        hook = self._emit_hook
        if hook is not None:
            try:
                hook(finding)
            except Exception:
                # streaming is best-effort; never break the module
                pass

    def add_partial(self, finding: Finding) -> None:
        self.partials.append(finding)
        self.emit(finding)


class Module(ABC):
    """Common interface every OSINT module implements."""

    #: unique stable key, also the module filename
    key: str = "module"
    #: human-readable name
    name: str = "Module"
    #: one-line description
    description: str = ""
    #: semantic version of the module
    version: str = "1.0.0"
    #: selector types this module accepts
    selector_types: tuple[SelectorType, ...] = ()
    #: hard timeout override (seconds); None -> global default (15s)
    timeout: float | None = None
    #: per-module concurrency cap override; None -> global default
    concurrency: int | None = None
    #: response-cache TTL override (seconds); None -> global default
    cache_ttl: int | None = None
    #: per-host rate limit override (requests/sec); None -> global default
    rate_limit_per_host: float | None = None
    #: per-module concurrency cap for *this module's internal* fan-out
    internal_concurrency: int = 8
    #: name of stub fixture file (in app/modules/fixtures/) for offline mode
    stub_fixture: str | None = None
    #: source homepage for the catalog
    source_url: str | None = None

    def accepts(self, selector_type: SelectorType) -> bool:
        return selector_type in self.selector_types

    @abstractmethod
    async def run(self, selector: Selector) -> list[Finding]:
        """Run the module and return a list of normalized findings.

        Implementations must never raise for ordinary upstream failures
        (timeouts, 429s, captchas, malformed JSON, empty results): convert
        those into findings or simply omit them. The runner additionally
        wraps every module in a hard timeout, a rate limiter, a cache and a
        global kill switch, and it captures any unexpected exception as an
        ``error`` finding so a search can never crash.
        """
        raise NotImplementedError

    # convenience for modules -------------------------------------------------
    def finding(
        self,
        *,
        category: str,
        label: str,
        value: str,
        url: str | None = None,
        confidence: Confidence = "unverified",
        raw_ref: str | None = None,
        source: str | None = None,
        fetched_at: str | None = None,
    ) -> Finding:
        return Finding(
            source=source or self.key,
            category=category,
            label=label,
            value=value,
            url=url,
            confidence=confidence,
            fetched_at=fetched_at or utcnow_iso(),
            raw_ref=raw_ref,
        )

    def system_finding(self, label: str, value: str, *, category: str = "system") -> Finding:
        """A finding about the module run itself (timeout, error, ...)."""
        return self.finding(category=category, label=label, value=value, confidence="unverified")


# -- live streaming hook ----------------------------------------------------
_current_ctx: contextvars.ContextVar["RunContext | None"] = contextvars.ContextVar(
    "recon_current_ctx", default=None
)


def current_ctx() -> "RunContext | None":
    return _current_ctx.get()


def emit(finding: Finding) -> None:
    """Stream a finding live from inside a module (best-effort).

    The runner collects emitted findings for partial-result salvage on
    timeout and forwards them on the SSE stream. Modules still return a
    canonical list from ``run``.
    """
    ctx = _current_ctx.get()
    if ctx is not None:
        ctx.emit(finding)
