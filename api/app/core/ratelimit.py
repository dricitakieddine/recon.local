"""Async token-bucket rate limiter, per host (and a global bucket).

Cross-cutting concern applied by the shared HTTP layer to *every* outbound
request. Tokens refill continuously at ``rate`` per second up to ``capacity``.
Concurrency-safe: a token is only ever spent while holding the bucket lock,
and sleeping happens with the lock released so waiters can't double-spend.
"""
from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass, field


@dataclass
class TokenBucket:
    rate: float                 # tokens added per second
    capacity: float             # max tokens
    tokens: float = field(init=False)
    _last: float = field(init=False, default_factory=time.monotonic)
    _lock: asyncio.Lock = field(init=False, default_factory=asyncio.Lock)

    def __post_init__(self) -> None:
        self.tokens = float(self.capacity)
        self._last = time.monotonic()

    def _refill(self) -> None:
        now = time.monotonic()
        elapsed = now - self._last
        if elapsed > 0:
            self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)
            self._last = now

    async def try_acquire(self, n: float = 1.0) -> bool:
        async with self._lock:
            self._refill()
            if self.tokens >= n:
                self.tokens -= n
                return True
            return False

    async def acquire(self, n: float = 1.0) -> float:
        """Wait until ``n`` tokens are available; return seconds slept."""
        slept = 0.0
        while True:
            async with self._lock:
                self._refill()
                if self.tokens >= n:
                    self.tokens -= n
                    return slept
                deficit = n - self.tokens
                wait = deficit / self.rate if self.rate > 0 else 0.05
            await asyncio.sleep(wait)
            slept += wait

    def snapshot(self) -> dict[str, float]:
        return {"tokens": round(self.tokens, 3), "rate": self.rate, "capacity": self.capacity}


class RateLimiter:
    """A set of token buckets keyed by host, plus a shared global bucket."""

    def __init__(self, *, rate: float = 2.0, capacity: float = 4.0,
                 global_rate: float = 8.0, global_capacity: float = 16.0) -> None:
        self.rate = rate
        self.capacity = capacity
        self._buckets: dict[str, TokenBucket] = {}
        self._global = TokenBucket(rate=global_rate, capacity=global_capacity)
        self._lock = asyncio.Lock()
        self.stats: dict[str, int] = {}   # host -> number of times we had to wait

    def configure(self, *, rate: float | None = None, capacity: float | None = None,
                  global_rate: float | None = None, global_capacity: float | None = None) -> None:
        if rate is not None:
            self.rate = rate
        if capacity is not None:
            self.capacity = capacity
        if global_rate is not None:
            self._global.rate = global_rate
        if global_capacity is not None:
            self._global.capacity = global_capacity

    async def _bucket(self, host: str, rate: float | None = None) -> TokenBucket:
        async with self._lock:
            b = self._buckets.get(host)
            if b is None:
                b = TokenBucket(rate=rate if rate is not None else self.rate, capacity=self.capacity)
                self._buckets[host] = b
            elif rate is not None:
                b.rate = rate
            return b

    async def acquire(self, host: str, n: float = 1.0, *, rate: float | None = None) -> float:
        """Block until a token is available for ``host`` and globally.

        Returns total seconds slept. ``stats`` records how often we throttled.
        """
        slept = 0.0
        # shared global bucket first
        while not await self._global.try_acquire(n):
            self.stats["*"] = self.stats.get("*", 0) + 1
            await asyncio.sleep(0.005)
            slept += 0.005
        # per-host bucket
        bucket = await self._bucket(host, rate=rate)
        while not await bucket.try_acquire(n):
            self.stats[host] = self.stats.get(host, 0) + 1
            await asyncio.sleep(0.005)
            slept += 0.005
        return slept

    def snapshot(self) -> dict[str, object]:
        return {
            "rate_per_host_per_sec": self.rate,
            "burst_capacity": self.capacity,
            "global_rate_per_sec": self._global.rate,
            "global_capacity": self._global.capacity,
            "hosts": {h: b.snapshot() for h, b in sorted(self._buckets.items())},
            "throttled_counts": dict(sorted(self.stats.items())),
        }
