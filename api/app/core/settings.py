"""Application settings: environment + a SQLite-backed key/value override layer.

Environment variables (see ``.env.example``) set defaults; values persisted in
the ``app_setting`` table (set from the /settings page) override them at runtime.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from .module import SELECTOR_TYPES

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = Path(os.environ.get("VEYL_DATA_DIR", os.environ.get("RECON_DATA_DIR", BASE_DIR / "data")))
DB_PATH = Path(os.environ.get("VEYL_DB_PATH", os.environ.get("RECON_DB_PATH", DATA_DIR / "veylsint.db")))
CACHE_DB_PATH = Path(os.environ.get("VEYL_CACHE_DB_PATH", os.environ.get("RECON_CACHE_DB_PATH", DATA_DIR / "cache.db")))

RAW_TRUNCATE_BYTES = 64 * 1024          # store at most 64 KB per fetch
DEFAULT_MODULE_TIMEOUT = 15.0           # seconds, hard timeout per module
DEFAULT_CACHE_TTL = 3600                # seconds
MAX_DOWNLOAD_BYTES = 16 * 1024 * 1024   # cap on bytes pulled for image analysis

# default per-module cache TTLs (seconds); overridable in settings
DEFAULT_CACHE_TTLS: dict[str, int] = {
    "username": 1800,
    "email": 3600,
    "domain": 21600,
    "ip": 21600,
    "phone": 86400,
    "image": 86400,
    "metadata": 3600,
}


def _env_bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    if v is None:
        return default
    return v.strip().lower() in ("1", "true", "yes", "on")


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


@dataclass
class AppSettings:
    # server
    host: str = "127.0.0.1"
    port: int = 8000
    # outbound
    proxy: str | None = None
    user_agent: str = "VEYLSINT/1.0 (+https://dricitakieddine.github.io/veylsint/; OSINT research)"
    module_timeout: float = DEFAULT_MODULE_TIMEOUT
    # concurrency
    global_concurrency: int = 8
    module_concurrency: int = 4
    # rate limiting (token bucket per host)
    rate_per_host: float = 2.0
    rate_burst: float = 4.0
    global_rate: float = 8.0
    global_burst: float = 16.0
    # cache
    cache_ttl: int = DEFAULT_CACHE_TTL
    cache_ttls: dict[str, int] = field(default_factory=lambda: dict(DEFAULT_CACHE_TTLS))
    cache_enabled: bool = True
    # stub / offline
    stub_mode: bool = False
    # export defaults
    export_format: str = "json"          # json | csv | html
    export_include_raw: bool = False
    export_redact: bool = False

    @classmethod
    def from_env(cls) -> "AppSettings":
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        return cls(
            host=os.environ.get("VEYL_HOST", os.environ.get("RECON_HOST", "127.0.0.1")),
            port=_env_int("VEYL_PORT", _env_int("RECON_PORT", 8000)),
            proxy=os.environ.get("RECON_PROXY") or None,
            user_agent=os.environ.get("RECON_USER_AGENT", cls.user_agent),
            module_timeout=_env_float("RECON_MODULE_TIMEOUT", DEFAULT_MODULE_TIMEOUT),
            global_concurrency=_env_int("RECON_GLOBAL_CONCURRENCY", 8),
            module_concurrency=_env_int("RECON_MODULE_CONCURRENCY", 4),
            rate_per_host=_env_float("RECON_RATE_PER_HOST", 2.0),
            rate_burst=_env_float("RECON_RATE_BURST", 4.0),
            global_rate=_env_float("RECON_GLOBAL_RATE", 8.0),
            global_burst=_env_float("RECON_GLOBAL_BURST", 16.0),
            cache_ttl=_env_int("RECON_CACHE_TTL", DEFAULT_CACHE_TTL),
            cache_enabled=_env_bool("RECON_CACHE_ENABLED", True),
            stub_mode=_env_bool("RECON_STUB", False),
            export_format=os.environ.get("RECON_EXPORT_FORMAT", "json"),
            export_include_raw=_env_bool("RECON_EXPORT_INCLUDE_RAW", False),
            export_redact=_env_bool("RECON_EXPORT_REDACT", False),
        )

    def ttl_for(self, module_key: str) -> int:
        return self.cache_ttls.get(module_key, self.cache_ttl)

    def to_public_dict(self) -> dict[str, object]:
        return {
            "host": self.host,
            "port": self.port,
            "proxy": self.proxy,
            "user_agent": self.user_agent,
            "module_timeout": self.module_timeout,
            "global_concurrency": self.global_concurrency,
            "module_concurrency": self.module_concurrency,
            "rate_per_host": self.rate_per_host,
            "rate_burst": self.rate_burst,
            "global_rate": self.global_rate,
            "global_burst": self.global_burst,
            "cache_ttl": self.cache_ttl,
            "cache_ttls": dict(self.cache_ttls),
            "cache_enabled": self.cache_enabled,
            "stub_mode": self.stub_mode,
            "export_format": self.export_format,
            "export_include_raw": self.export_include_raw,
            "export_redact": self.export_redact,
            "selector_types": list(SELECTOR_TYPES),
        }


# known mutable keys persisted in app_setting; everything else stays env-only
PERSISTABLE_KEYS = {
    "proxy", "user_agent", "module_timeout",
    "global_concurrency", "module_concurrency",
    "rate_per_host", "rate_burst", "global_rate", "global_burst",
    "cache_ttl", "cache_enabled", "stub_mode",
    "export_format", "export_include_raw", "export_redact",
}
PERSISTABLE_CACHE_PREFIX = "cache_ttl."   # cache_ttl.<module_key>
