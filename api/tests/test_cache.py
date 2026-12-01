"""SQLite response cache tests."""
from __future__ import annotations

import time

from app.core import cache


def test_set_get_roundtrip() -> None:
    key = cache.cache_key("GET", "https://example.com", {"a": 1})
    cache.cache_set(key, "hello", ttl=60, module="m")
    assert cache.cache_get(key) == "hello"


def test_missing_key_returns_none() -> None:
    assert cache.cache_get(cache.cache_key("GET", "https://nope.invalid")) is None


def test_ttl_expiry() -> None:
    key = cache.cache_key("GET", "https://exp.test")
    cache.cache_set(key, "v", ttl=0, module="m")   # immediately expired
    time.sleep(0.01)
    assert cache.cache_get(key) is None


def test_cache_key_stable_and_sensitive() -> None:
    k1 = cache.cache_key("GET", "https://x.test", {"a": 1, "b": 2})
    k2 = cache.cache_key("GET", "https://x.test", {"b": 2, "a": 1})   # order-insensitive
    k3 = cache.cache_key("GET", "https://x.test", {"a": 1, "b": 3})
    k4 = cache.cache_key("POST", "https://x.test", {"a": 1, "b": 2})
    assert k1 == k2
    assert k1 != k3
    assert k1 != k4


def test_clear() -> None:
    key = cache.cache_key("GET", "https://clear.test")
    cache.cache_set(key, "v", ttl=60, module="m")
    assert cache.cache_get(key) == "v"
    cache.cache_clear()
    assert cache.cache_get(key) is None


def test_overwrite() -> None:
    key = cache.cache_key("GET", "https://over.test")
    cache.cache_set(key, "one", ttl=60)
    cache.cache_set(key, "two", ttl=60)
    assert cache.cache_get(key) == "two"


def test_stats_shape() -> None:
    s = cache.cache_stats()
    for k in ("entries", "live", "expired", "bytes"):
        assert k in s
