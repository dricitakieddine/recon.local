"""Response cache: SQLite, keyed by request, TTL per module.

A separate lightweight sqlite3 connection (WAL) keeps cache traffic off the
case database and is safe to call from the async event loop; calls are short.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import time
from typing import Any

from .settings import CACHE_DB_PATH, DATA_DIR

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None


def _connect() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(CACHE_DB_PATH), check_same_thread=False, timeout=30.0)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA busy_timeout=30000")
        conn.execute(
            """CREATE TABLE IF NOT EXISTS cache (
                   key TEXT PRIMARY KEY,
                   value TEXT NOT NULL,
                   module TEXT,
                   stored_at REAL NOT NULL,
                   expires_at REAL NOT NULL
               )"""
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_cache_expires ON cache(expires_at)")
        conn.commit()
        _conn = conn
    return _conn


def cache_key(method: str, url: str, params: Any = None, body: Any = None) -> str:
    h = hashlib.sha256()
    h.update(method.upper().encode())
    h.update(b"\x00")
    h.update(url.encode())
    h.update(b"\x00")
    h.update(json.dumps(params, sort_keys=True, default=str).encode() if params is not None else b"")
    h.update(b"\x00")
    h.update(json.dumps(body, sort_keys=True, default=str).encode() if body is not None else b"")
    return h.hexdigest()


def cache_get(key: str) -> str | None:
    with _lock:
        conn = _connect()
        row = conn.execute("SELECT value, expires_at FROM cache WHERE key=?", (key,)).fetchone()
        if row is None:
            return None
        value, expires_at = row
        if expires_at < time.time():
            conn.execute("DELETE FROM cache WHERE key=?", (key,))
            conn.commit()
            return None
        return value


def cache_set(key: str, value: str, ttl: int, module: str | None = None) -> None:
    now = time.time()
    with _lock:
        conn = _connect()
        conn.execute(
            "INSERT INTO cache(key,value,module,stored_at,expires_at) VALUES(?,?,?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value, module=excluded.module, "
            "stored_at=excluded.stored_at, expires_at=excluded.expires_at",
            (key, value, module, now, now + max(0, ttl)),
        )
        conn.commit()


def cache_clear(module: str | None = None) -> int:
    with _lock:
        conn = _connect()
        if module is None:
            cur = conn.execute("DELETE FROM cache")
        else:
            cur = conn.execute("DELETE FROM cache WHERE module=?", (module,))
        conn.commit()
        return cur.rowcount


def cache_purge_expired() -> int:
    with _lock:
        conn = _connect()
        cur = conn.execute("DELETE FROM cache WHERE expires_at < ?", (time.time(),))
        conn.commit()
        return cur.rowcount


def cache_stats() -> dict[str, Any]:
    with _lock:
        conn = _connect()
        total = conn.execute("SELECT COUNT(*) FROM cache").fetchone()[0]
        live = conn.execute("SELECT COUNT(*) FROM cache WHERE expires_at >= ?", (time.time(),)).fetchone()[0]
        size = conn.execute("SELECT COALESCE(SUM(LENGTH(value)),0) FROM cache").fetchone()[0]
    return {"entries": total, "live": live, "expired": total - live, "bytes": size}
