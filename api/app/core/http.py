"""Shared async HTTP layer. EVERY outbound request goes through here.

Cross-cutting concerns applied to all module traffic:
  * per-host token-bucket rate limiting + global bucket
  * SQLite response cache with per-module TTL
  * hard per-request timeout
  * 429 detection with Retry-After parsing (never retried silently into a hit)
  * raw response capture, truncated to 64 KB per fetch (raw_fetch table)
  * proxy support
  * global kill-switch checks
  * graceful degradation: never raises for network/JSON errors
"""
from __future__ import annotations

import asyncio

from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

import httpx

from . import state
from .cache import cache_get, cache_key, cache_set
from .rawstore import store_raw
from .security import validate_outbound_url

_client: httpx.AsyncClient | None = None


@dataclass
class FetchResult:
    ok: bool
    url: str
    final_url: str = ""
    status: int = 0
    headers: dict[str, str] = field(default_factory=dict)
    text: str = ""
    content: bytes = b""
    content_type: str = ""
    error: str | None = None
    error_kind: str | None = None     # timeout | http | ratelimited | killed | invalid
    raw_ref: str | None = None
    from_cache: bool = False
    retry_after: float | None = None
    truncated: bool = False

    def json(self) -> Any | None:
        """Best-effort JSON parse; returns None on malformed/empty body."""
        if not self.text:
            return None
        try:
            import json

            return json.loads(self.text)
        except (ValueError, TypeError):
            return None


def _host_of(url: str) -> str:
    try:
        return urlsplit(url).hostname or "unknown"
    except ValueError:
        return "unknown"


async def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        s = state.settings
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(s.module_timeout, connect=min(10.0, s.module_timeout)),
            follow_redirects=True,
            proxy=s.proxy or None,
            headers={"User-Agent": s.user_agent, "Accept-Language": "en-US,en;q=0.9"},
            max_redirects=5,
            verify=True,
        )
    return _client


async def close_client() -> None:
    global _client
    if _client is not None and not _client.is_closed:
        await _client.aclose()
    _client = None


def _parse_retry_after(headers: httpx.Headers) -> float | None:
    val = headers.get("retry-after")
    if not val:
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


async def fetch(
    url: str,
    *,
    module: str = "unknown",
    method: str = "GET",
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    data: Any = None,
    json_body: Any = None,
    timeout: float | None = None,
    cache_ttl: int | None = None,
    rate_limit: float | None = None,
    use_cache: bool = True,
    max_bytes: int | None = None,
) -> FetchResult:
    """Perform an HTTP request with all cross-cutting concerns. Never raises."""
    s = state.settings
    method = method.upper()

    # SSRF Protection: validate every outbound URL against the allowlist
    allowed, error = validate_outbound_url(url)
    if not allowed:
        return FetchResult(
            ok=False, url=url, error=f"SSRF blocked: {error}", error_kind="ssrf_blocked",
        )

    if state.kill_event.is_set():
        return FetchResult(ok=False, url=url, error="kill switch engaged", error_kind="killed")

    # only cache idempotent GETs
    ck = cache_key(method, url, params, json_body if json_body is not None else data)
    if use_cache and method == "GET" and s.cache_enabled and not s.stub_mode:
        cached = cache_get(ck)
        if cached is not None:
            import json as _json

            try:
                payload = _json.loads(cached)
                return FetchResult(
                    ok=payload.get("ok", True),
                    url=url,
                    final_url=payload.get("final_url", url),
                    status=payload.get("status", 200),
                    headers=payload.get("headers", {}),
                    text=payload.get("text", ""),
                    content=payload.get("text", "").encode("utf-8", "replace"),
                    content_type=payload.get("content_type", ""),
                    raw_ref=payload.get("raw_ref"),
                    from_cache=True,
                )
            except (ValueError, TypeError, KeyError):
                pass

    # rate limiting per host + global
    host = _host_of(url)
    await state.limiter.acquire(host, rate=rate_limit)

    if state.kill_event.is_set():
        return FetchResult(ok=False, url=url, error="kill switch engaged", error_kind="killed")

    timeout = timeout if timeout is not None else s.module_timeout
    client = await get_client()

    try:
        resp = await asyncio.wait_for(
            client.request(
                method,
                url,
                params=params,
                headers=headers,
                content=data if isinstance(data, (bytes, str)) else None,
                data=data if isinstance(data, dict) else None,
                json=json_body,
                timeout=timeout,
            ),
            timeout=timeout + 2.0,
        )
    except (asyncio.TimeoutError, httpx.TimeoutException):
        return FetchResult(ok=False, url=url, error="request timed out", error_kind="timeout")
    except httpx.HTTPError as exc:
        return FetchResult(ok=False, url=url, error=f"http error: {exc}", error_kind="http")
    except Exception as exc:  # noqa: BLE001 - graceful degradation
        return FetchResult(ok=False, url=url, error=f"{type(exc).__name__}: {exc}", error_kind="http")

    body = resp.content
    if max_bytes is not None and len(body) > max_bytes:
        body = body[:max_bytes]
    final_url = str(resp.url)
    content_type = resp.headers.get("content-type", "")
    resp_headers = {k: v for k, v in resp.headers.items()}

    # persist raw (truncated to 64 KB) for every fetch
    raw_ref = store_raw(
        module=module,
        url=url,
        final_url=final_url,
        status=resp.status_code,
        headers=resp_headers,
        body=body,
        content_type=content_type,
    )

    # 429 handling
    if resp.status_code == 429:
        return FetchResult(
            ok=False, url=url, final_url=final_url, status=429, headers=resp_headers,
            text=resp.text, content=body, content_type=content_type,
            error="rate limited (429)", error_kind="ratelimited", raw_ref=raw_ref,
            retry_after=_parse_retry_after(resp.headers),
        )

    ok = resp.status_code < 400
    # decode text best-effort
    try:
        text = body.decode(resp.encoding or "utf-8", "replace")
    except (LookupError, UnicodeDecodeError):
        text = body.decode("utf-8", "replace")

    result = FetchResult(
        ok=ok, url=url, final_url=final_url, status=resp.status_code, headers=resp_headers,
        text=text, content=body, content_type=content_type, raw_ref=raw_ref,
        error=None if ok else f"HTTP {resp.status_code}", error_kind=None if ok else "http",
    )

    # cache successful GETs
    if use_cache and method == "GET" and s.cache_enabled and ok:
        ttl = cache_ttl if cache_ttl is not None else s.ttl_for(module)
        import json as _json

        cache_set(
            ck,
            _json.dumps({
                "ok": ok, "final_url": final_url, "status": resp.status_code,
                "headers": resp_headers, "text": text, "content_type": content_type,
                "raw_ref": raw_ref,
            }),
            ttl=ttl, module=module,
        )

    return result


async def fetch_bytes(url: str, *, module: str = "unknown", timeout: float | None = None,
                      max_bytes: int | None = None, rate_limit: float | None = None) -> FetchResult:
    """Fetch raw bytes (e.g. an image); stores raw truncated copy separately."""
    return await fetch(
        url, module=module, timeout=timeout, max_bytes=max_bytes,
        rate_limit=rate_limit, use_cache=False,
    )
