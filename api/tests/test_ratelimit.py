"""Token-bucket rate limiter tests."""
from __future__ import annotations

import asyncio
import time

import pytest

from app.core.ratelimit import RateLimiter, TokenBucket


@pytest.mark.asyncio
async def test_bucket_starts_full_and_drains() -> None:
    b = TokenBucket(rate=1.0, capacity=3.0)
    assert await b.try_acquire() and await b.try_acquire() and await b.try_acquire()
    assert not await b.try_acquire()          # empty


@pytest.mark.asyncio
async def test_bucket_refills_over_time() -> None:
    b = TokenBucket(rate=100.0, capacity=1.0)
    assert await b.try_acquire()
    assert not await b.try_acquire()
    await asyncio.sleep(0.02)                 # ~2 tokens at rate=100/s
    assert await b.try_acquire()


@pytest.mark.asyncio
async def test_acquire_blocks_until_token() -> None:
    b = TokenBucket(rate=50.0, capacity=1.0)
    await b.try_acquire()                     # drain
    start = time.monotonic()
    await b.acquire()                         # must wait ~0.02s for refill
    assert time.monotonic() - start >= 0.01


@pytest.mark.asyncio
async def test_concurrent_callers_cannot_double_spend() -> None:
    b = TokenBucket(rate=1.0, capacity=5.0)
    # 10 concurrent attempts, only 5 tokens available initially
    results = await asyncio.gather(*[b.try_acquire() for _ in range(10)])
    assert sum(1 for r in results if r) == 5


@pytest.mark.asyncio
async def test_per_host_isolation() -> None:
    lim = RateLimiter(rate=1.0, capacity=1.0, global_rate=1000.0, global_capacity=1000.0)
    assert await lim.acquire("a.example") == 0.0
    # host 'a' now empty but host 'b' independent
    start = time.monotonic()
    await lim.acquire("b.example")
    assert time.monotonic() - start < 0.05


@pytest.mark.asyncio
async def test_global_bucket_caps_total() -> None:
    lim = RateLimiter(rate=1000.0, capacity=1000.0, global_rate=1.0, global_capacity=1.0)
    await lim.acquire("h1")                   # uses the single global token
    start = time.monotonic()
    await lim.acquire("h2")                   # must wait for global refill
    assert time.monotonic() - start >= 0.01


def test_snapshot_shape() -> None:
    lim = RateLimiter()
    snap = lim.snapshot()
    for k in ("rate_per_host_per_sec", "burst_capacity", "global_rate_per_sec", "hosts", "throttled_counts"):
        assert k in snap
