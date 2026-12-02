"""Search endpoints: SSE streaming + aggregated. Global kill switch."""
from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.core import state
from app.core.detect import detect_selector_type, normalize_selector
from app.core.module import Selector, SelectorType
from app.core.modulestate import disabled_keys
from app.core.runner import get_runner

router = APIRouter(prefix="/api", tags=["search"])

SENTINEL = object()


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


def _resolve_modules(selector: Selector, modules_param: str | None) -> list:
    registry = state.registry
    disabled = disabled_keys()
    accepted = [m for m in registry.accepts(selector.type) if m.key not in disabled]
    if modules_param:
        wanted = {k.strip() for k in modules_param.split(",") if k.strip()}
        accepted = [m for m in accepted if m.key in wanted]
    return accepted


@router.get("/detect")
def detect(value: str = Query(...)) -> dict:
    st = detect_selector_type(value)
    nst, normalized = normalize_selector(value, st)
    return {"type": nst, "value": normalized, "detected": st}


@router.get("/search")
async def search_stream(
    value: str = Query(..., min_length=1),
    type: str | None = Query(default=None),
    modules: str | None = Query(default=None),
) -> StreamingResponse:
    st: SelectorType = (type or detect_selector_type(value))  # type: ignore[assignment]
    nst, normalized = normalize_selector(value, st)
    selector = Selector(type=nst, value=normalized)
    chosen = _resolve_modules(selector, modules)
    runner = get_runner()

    async def event_stream():
        queue: asyncio.Queue[Any] = asyncio.Queue()

        async def emit(event: str, data: dict[str, Any]) -> None:
            await queue.put({"event": event, "data": data})

        async def run() -> None:
            try:
                if not chosen:
                    await emit("notice", {"message": f"no enabled module accepts selector type {selector.type!r}"})
                await runner.run_search(selector, chosen, emit=emit)
            except asyncio.CancelledError:
                await queue.put({"event": "killed", "data": {"message": "kill switch engaged"}})
            except Exception as exc:  # noqa: BLE001 - stream must never break
                await queue.put({"event": "error", "data": {"message": f"{type(exc).__name__}: {exc}"}})
            finally:
                await queue.put(SENTINEL)

        task = asyncio.create_task(run())
        try:
            while True:
                item = await queue.get()
                if item is SENTINEL:
                    break
                yield _sse(item["event"], item["data"])
        finally:
            if not task.done():
                task.cancel()
                try:
                    await task
                except (asyncio.CancelledError, Exception):  # noqa: BLE001
                    pass
            yield _sse("stream_closed", {})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class SearchBody(BaseModel):
    value: str
    type: SelectorType | None = None
    modules: list[str] | None = None


@router.post("/search")
async def search_aggregate(body: SearchBody) -> dict:
    st = body.type or detect_selector_type(body.value)
    nst, normalized = normalize_selector(body.value, st)
    selector = Selector(type=nst, value=normalized)
    chosen = _resolve_modules(selector, ",".join(body.modules) if body.modules else None)
    runner = get_runner()
    results = await runner.run_search(selector, chosen)
    findings: list[dict] = []
    for r in results:
        findings.extend(f.to_dict() for f in r.findings)
    return {
        "selector": {"type": selector.type, "value": selector.value},
        "modules": [r.to_dict() for r in results],
        "findings": findings,
        "count": len(findings),
    }


# ---- global kill switch ---------------------------------------------------
@router.post("/kill")
async def kill() -> dict:
    runner = get_runner()
    cancelled = runner.kill()
    return {"kill_engaged": True, "cancelled": cancelled, "active": runner.active_count}


@router.post("/kill/reset")
async def kill_reset() -> dict:
    runner = get_runner()
    runner.reset_kill()
    return {"kill_engaged": False}


@router.get("/kill/status")
def kill_status() -> dict:
    runner = get_runner()
    return {"kill_engaged": runner.kill_engaged, "active": runner.active_count}
