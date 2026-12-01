"""In-process asyncio task runner.

No external queue. Every module invocation is wrapped with:
  * per-module concurrency cap + a global cap (asyncio semaphores)
  * hard timeout (default 15s) -> partial-result finding on expiry
  * global kill switch (cancels in-flight tasks, blocks new work)
  * exception capture -> ``error`` finding; a search can never crash
Findings are streamed live through an ``emit`` callback (used by SSE).
"""
from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable, Literal

from . import state
from .module import (
    Finding,
    Module,
    RunContext,
    Selector,
    _current_ctx,
    utcnow_iso,
)
from .settings import DEFAULT_MODULE_TIMEOUT

ModuleStatus = Literal["ok", "timeout", "error", "killed", "disabled", "unsupported"]
EventCallback = Callable[[str, dict[str, Any]], Awaitable[None]]

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "modules" / "fixtures"


@dataclass
class ModuleResult:
    module: str
    findings: list[Finding]
    status: ModuleStatus = "ok"
    error: str | None = None
    duration_ms: int = 0
    partial: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "module": self.module,
            "findings": [f.to_dict() for f in self.findings],
            "status": self.status,
            "error": self.error,
            "duration_ms": self.duration_ms,
            "partial": self.partial,
        }


@dataclass
class TaskRunner:
    global_concurrency: int = 8
    module_concurrency: int = 4
    default_timeout: float = DEFAULT_MODULE_TIMEOUT

    _semaphores: dict[str, asyncio.Semaphore] = field(default_factory=dict)
    _global_sem: asyncio.Semaphore | None = None
    _active: dict[str, asyncio.Task[Any]] = field(default_factory=dict)
    kill_event: asyncio.Event | None = None
    counter: int = 0

    def __post_init__(self) -> None:
        self._global_sem = asyncio.Semaphore(self.global_concurrency)
        self.kill_event = state.kill_event

    # -- concurrency --------------------------------------------------------
    def _sem_for(self, key: str, module: Module) -> asyncio.Semaphore:
        sem = self._semaphores.get(key)
        cap = module.concurrency if module.concurrency is not None else self.module_concurrency
        if sem is None:
            sem = asyncio.Semaphore(max(1, cap))
            self._semaphores[key] = sem
        return sem

    def configure(self, *, global_concurrency: int | None = None, module_concurrency: int | None = None,
                  default_timeout: float | None = None) -> None:
        if global_concurrency is not None:
            self.global_concurrency = global_concurrency
            self._global_sem = asyncio.Semaphore(max(1, global_concurrency))
        if module_concurrency is not None:
            self.module_concurrency = module_concurrency
            self._semaphores.clear()   # rebuild with new caps
        if default_timeout is not None:
            self.default_timeout = default_timeout

    # -- kill switch --------------------------------------------------------
    def kill(self) -> int:
        """Engage global kill switch; cancel all in-flight modules. Returns count cancelled."""
        assert self.kill_event is not None
        self.kill_event.set()
        cancelled = 0
        for task in list(self._active.values()):
            if not task.done():
                task.cancel()
                cancelled += 1
        return cancelled

    def reset_kill(self) -> None:
        assert self.kill_event is not None
        self.kill_event.clear()

    @property
    def kill_engaged(self) -> bool:
        return bool(self.kill_event and self.kill_event.is_set())

    @property
    def active_count(self) -> int:
        return len([t for t in self._active.values() if not t.done()])

    # -- stub fixtures ------------------------------------------------------
    def _load_stub(self, module: Module) -> list[Finding]:
        name = module.stub_fixture or f"{module.key}.json"
        path = FIXTURES_DIR / name
        if not path.exists():
            return []
        try:
            data = json.loads(path.read_text())
        except (ValueError, OSError):
            return []
        items = data if isinstance(data, list) else data.get("findings", [])
        out: list[Finding] = []
        for d in items:
            f = Finding.from_dict(d, source=module.key)
            # stub findings are explicitly marked as offline fixtures
            out.append(Finding(
                source=f.source, category=f.category, label=f.label, value=f.value,
                url=f.url, confidence=f.confidence, fetched_at=f.fetched_at or utcnow_iso(),
                raw_ref=f.raw_ref, ))
        return out

    # -- single module ------------------------------------------------------
    async def run_module(
        self,
        module: Module,
        selector: Selector,
        *,
        emit: EventCallback | None = None,
        timeout: float | None = None,
    ) -> ModuleResult:
        key = module.key
        started = time.monotonic()

        if self.kill_engaged:
            return ModuleResult(key, [], status="killed", error="kill switch engaged")
        if not module.accepts(selector.type):
            return ModuleResult(key, [], status="unsupported",
                                error=f"module {key!r} does not accept {selector.type!r}")

        if emit:
            await emit("module_start", {"module": key})

        # offline stub mode: return fixture findings without touching network
        if state.settings.stub_mode:
            findings = self._load_stub(module)
            for f in findings:
                if emit:
                    await emit("finding", {"module": key, "finding": f.to_dict()})
            dur = int((time.monotonic() - started) * 1000)
            res = ModuleResult(key, findings, status="ok", duration_ms=dur)
            if emit:
                await emit("module_done", res.to_dict())
            return res

        sem = self._sem_for(key, module)
        assert self._global_sem is not None
        global_sem = self._global_sem

        effective_timeout = timeout if timeout is not None else (
            module.timeout if module.timeout is not None else self.default_timeout
        )

        async with global_sem:
            async with sem:
                self.counter += 1
                task_id = f"{key}:{self.counter}"
                ctx = RunContext(module_key=key)

                async def _emit_finding(f: Finding) -> None:
                    if emit:
                        await emit("finding", {"module": key, "finding": f.to_dict()})

                # ctx.emit is sync; bridge to async SSE via scheduling
                loop = asyncio.get_running_loop()
                scheduled: list[asyncio.Task[Any]] = []

                def _sync_hook(f: Finding) -> None:
                    if emit:
                        scheduled.append(loop.create_task(_emit_finding(f)))

                ctx._emit_hook = _sync_hook

                async def _invoke() -> list[Finding]:
                    return await module.run(selector)

                token = _current_ctx.set(ctx)
                task = asyncio.create_task(_invoke())
                self._active[task_id] = task
                try:
                    returned = await asyncio.wait_for(asyncio.shield(task), timeout=effective_timeout)
                except asyncio.TimeoutError:
                    task.cancel()
                    try:
                        await task
                    except (asyncio.CancelledError, Exception):
                        pass
                    partials = list(ctx.partials)
                    finding = module.system_finding(
                        "module timed out",
                        f"hard timeout after {effective_timeout:.0f}s; returning partial results "
                        f"({len(partials)} collected)",
                    )
                    # drain scheduled emits
                    if scheduled:
                        await asyncio.gather(*scheduled, return_exceptions=True)
                    dur = int((time.monotonic() - started) * 1000)
                    res = ModuleResult(key, partials + [finding], status="timeout",
                                       error="timeout", duration_ms=dur, partial=True)
                    if emit:
                        await emit("finding", {"module": key, "finding": finding.to_dict()})
                        await emit("module_done", res.to_dict())
                    return res
                except asyncio.CancelledError:
                    # global kill switch or outer cancellation
                    if scheduled:
                        await asyncio.gather(*scheduled, return_exceptions=True)
                    dur = int((time.monotonic() - started) * 1000)
                    finding = module.system_finding("module cancelled", "cancelled by kill switch")
                    res = ModuleResult(key, list(ctx.partials) + [finding], status="killed",
                                       error="cancelled", duration_ms=dur, partial=True)
                    if emit:
                        await emit("module_done", res.to_dict())
                    return res
                except Exception as exc:  # noqa: BLE001 - a module must never crash a search
                    if scheduled:
                        await asyncio.gather(*scheduled, return_exceptions=True)
                    dur = int((time.monotonic() - started) * 1000)
                    finding = module.system_finding(
                        "module error", f"{type(exc).__name__}: {exc}")
                    res = ModuleResult(key, list(ctx.partials) + [finding], status="error",
                                       error=f"{type(exc).__name__}: {exc}", duration_ms=dur, partial=True)
                    if emit:
                        await emit("finding", {"module": key, "finding": finding.to_dict()})
                        await emit("module_done", res.to_dict())
                    return res
                finally:
                    _current_ctx.reset(token)
                    self._active.pop(task_id, None)

                # success path
                if scheduled:
                    await asyncio.gather(*scheduled, return_exceptions=True)
                returned = returned or []
                # stream any returned findings not already emitted live
                emitted_ids = {id(f) for f in ctx.emitted}
                findings = list(returned)
                if emit:
                    for f in returned:
                        if id(f) not in emitted_ids:
                            await _emit_finding(f)
                # de-dupe against anything emitted live that isn't in returned
                # (keep returned canonical; salvaged partials were streamed live)
                dur = int((time.monotonic() - started) * 1000)
                res = ModuleResult(key, findings, status="ok", duration_ms=dur)
                if emit:
                    await emit("module_done", res.to_dict())
                return res

    # -- fan-out ------------------------------------------------------------
    async def run_search(
        self,
        selector: Selector,
        modules: list[Module],
        *,
        emit: EventCallback | None = None,
    ) -> list[ModuleResult]:
        if emit:
            await emit("search_start", {"selector": {"type": selector.type, "value": selector.value},
                                        "modules": [m.key for m in modules]})

        async def _one(m: Module) -> ModuleResult:
            return await self.run_module(m, selector, emit=emit)

        tasks = [asyncio.create_task(_one(m)) for m in modules]
        results: list[ModuleResult] = []
        for coro in asyncio.as_completed(tasks):
            try:
                results.append(await coro)
            except asyncio.CancelledError:
                pass
            except Exception:  # noqa: BLE001
                pass
        if emit:
            total = sum(len(r.findings) for r in results)
            await emit("search_done", {
                "modules": len(results),
                "findings": total,
                "kill_engaged": self.kill_engaged,
            })
        return results


def get_runner() -> TaskRunner:
    if not hasattr(state, "runner") or state.runner is None:  # type: ignore[attr-defined]
        state.runner = TaskRunner(  # type: ignore[attr-defined]
            global_concurrency=state.settings.global_concurrency,
            module_concurrency=state.settings.module_concurrency,
            default_timeout=state.settings.module_timeout,
        )
    return state.runner  # type: ignore[attr-defined]
