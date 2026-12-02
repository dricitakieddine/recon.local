"""Runner cross-cutting concerns: timeout, kill, error capture, graceful degradation."""
from __future__ import annotations

import asyncio

import pytest

from app.core.module import Finding, Module, Selector, emit
from app.core.runner import TaskRunner

SEL = Selector(type="username", value="alice")


class _Slow(Module):
    key = "slow"; name = "Slow"; selector_types = ("username",)
    async def run(self, selector):  # noqa: ANN001
        await asyncio.sleep(5); return []


class _Boom(Module):
    key = "boom"; name = "Boom"; selector_types = ("username",)
    async def run(self, selector):  # noqa: ANN001
        raise RuntimeError("kaboom")


class _EmitPartial(Module):
    key = "emitpartial"; name = "EP"; selector_types = ("username",)
    async def run(self, selector):  # noqa: ANN001
        emit(Finding(source="emitpartial", category="x", label="partial", value="1"))
        await asyncio.sleep(5); return []


@pytest.mark.asyncio
async def test_hard_timeout_yields_partial_finding() -> None:
    r = TaskRunner(default_timeout=0.1)
    res = await r.run_module(_Slow(), SEL)
    assert res.status == "timeout" and res.partial
    assert any(f.label == "module timed out" for f in res.findings)


@pytest.mark.asyncio
async def test_timeout_salvages_emitted_partials() -> None:
    r = TaskRunner(default_timeout=0.1)
    res = await r.run_module(_EmitPartial(), SEL)
    labels = [f.label for f in res.findings]
    assert "partial" in labels and "module timed out" in labels


@pytest.mark.asyncio
async def test_module_exception_captured_as_finding() -> None:
    r = TaskRunner(default_timeout=5)
    res = await r.run_module(_Boom(), SEL)
    assert res.status == "error"
    assert any(f.category == "system" for f in res.findings)
    # no exception escapes


@pytest.mark.asyncio
async def test_kill_switch_cancels_inflight() -> None:
    r = TaskRunner(default_timeout=5)
    task = asyncio.create_task(r.run_module(_Slow(), SEL))
    await asyncio.sleep(0.05)
    assert r.kill() == 1
    res = await task
    assert res.status == "killed"
    assert r.kill_engaged
    r.reset_kill()
    assert not r.kill_engaged


@pytest.mark.asyncio
async def test_kill_blocks_new_work() -> None:
    r = TaskRunner(default_timeout=5)
    r.kill()
    try:
        res = await r.run_module(_Boom(), SEL)
    finally:
        r.reset_kill()
    assert res.status == "killed"


@pytest.mark.asyncio
async def test_unsupported_selector_not_crash() -> None:
    r = TaskRunner()
    res = await r.run_module(_Boom(), Selector(type="email", value="a@b.com"))
    assert res.status == "unsupported"


@pytest.mark.asyncio
async def test_search_fanout_collects_results() -> None:
    r = TaskRunner(default_timeout=0.1)
    results = await r.run_search(SEL, [_Slow(), _Boom(), _EmitPartial()])
    statuses = {res.module: res.status for res in results}
    assert statuses["slow"] == "timeout"
    assert statuses["boom"] == "error"
    assert statuses["emitpartial"] == "timeout"
    assert len(results) == 3
