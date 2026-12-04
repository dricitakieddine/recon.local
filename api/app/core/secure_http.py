"""Secure HTTP client wrapper with SSRF protection, API key injection, and audit logging."""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse, urlunparse

import httpx

from app.core import state
from app.core.http import FetchResult, fetch, get_client
from app.core.security import validate_outbound_url, ALLOWED_HOSTS


@dataclass
class SecureFetchResult:
    """Result from a secure fetch operation."""
    ok: bool
    url: str
    final_url: str = ""
    status: int = 0
    headers: dict[str, str] = None
    text: str = ""
    content: bytes = b""
    content_type: str = ""
    error: str | None = None
    error_kind: str | None = None
    raw_ref: str | None = None
    from_cache: bool = False
    retry_after: float | None = None
    truncated: bool = False

    def __post_init__(self):
        if self.headers is None:
            self.headers = {}

    def json(self) -> Any | None:
        """Best-effort JSON parse; returns None on malformed/empty body."""
        if not self.text:
            return None
        try:
            import json
            return json.loads(self.text)
        except (ValueError, TypeError):
            return None


async def secure_fetch(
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
    require_auth: bool = False,
    auth_type: str | None = None,
) -> SecureFetchResult:
    """
    Perform an HTTP request with SSRF protection, API key injection, and audit logging.
    
    Args:
        url: Target URL
        module: Module name for logging/rate limiting
        method: HTTP method
        params: Query parameters
        headers: Request headers
        data: Form data
        json_body: JSON body
        timeout: Request timeout
        cache_ttl: Cache TTL override
        rate_limit: Rate limit override
        use_cache: Whether to use cache
        max_bytes: Max response bytes
        require_auth: Whether this endpoint requires authentication
        auth_type: Type of auth to inject (opensky, adsb_lol, aviationstack, marine_traffic, 
                   vessel_finder, n2yo, satellite, weather, shodan, censys, virustotal,
                   abuseipdb, greynoise, github, twitter, reddit, youtube)
    
    Returns:
        SecureFetchResult with the response
    """
    # SSRF Protection: Validate outbound URL
    allowed, error = validate_outbound_url(url)
    if not allowed:
        return SecureFetchResult(
            ok=False,
            url=url,
            error=f"SSRF blocked: {error}",
            error_kind="ssrf_blocked",
        )

    # Check kill switch
    if state.kill_event.is_set():
        return SecureFetchResult(
            ok=False,
            url=url,
            error="kill switch engaged",
            error_kind="killed",
        )

    # Prepare headers
    request_headers = dict(headers) if headers else {}
    
    # Inject API keys based on auth_type
    if auth_type and require_auth:
        api_keys = state.api_keys
        auth_header = _get_auth_header(auth_type, api_keys, url)
        if auth_header:
            request_headers.update(auth_header)
        elif require_auth:
            return SecureFetchResult(
                ok=False,
                url=url,
                error=f"Authentication required for {auth_type} but no credentials configured",
                error_kind="auth_missing",
            )

    # Add request ID for tracing
    import uuid
    request_id = str(uuid.uuid4())[:8]
    request_headers["X-Request-ID"] = request_id

    # Log the request (audit)
    _audit_log(module, method, url, request_id, "request")

    try:
        # Use the existing fetch function which handles rate limiting, caching, etc.
        result = await fetch(
            url,
            module=module,
            method=method,
            params=params,
            headers=request_headers,
            data=data,
            json_body=json_body,
            timeout=timeout,
            cache_ttl=cache_ttl,
            rate_limit=rate_limit,
            use_cache=use_cache,
            max_bytes=max_bytes,
        )

        # Convert to SecureFetchResult
        secure_result = SecureFetchResult(
            ok=result.ok,
            url=result.url,
            final_url=result.final_url,
            status=result.status,
            headers=result.headers,
            text=result.text,
            content=result.content,
            content_type=result.content_type,
            error=result.error,
            error_kind=result.error_kind,
            raw_ref=result.raw_ref,
            from_cache=result.from_cache,
            retry_after=result.retry_after,
            truncated=result.truncated,
        )

        # Audit log response
        _audit_log(module, method, url, request_id, "response", result.status, result.error_kind)
        
        return secure_result

    except Exception as e:
        _audit_log(module, method, url, request_id, "error", error=str(e))
        return SecureFetchResult(
            ok=False,
            url=url,
            error=f"{type(e).__name__}: {e}",
            error_kind="http",
        )


def _get_auth_header(auth_type: str, api_keys: 'state.ApiKeyConfig', url: str) -> dict[str, str] | None:
    """Get authentication headers for a specific provider."""
    headers = {}
    
    if auth_type == "opensky" and api_keys.opensky_username and api_keys.opensky_password:
        import base64
        creds = base64.b64encode(f"{api_keys.opensky_username}:{api_keys.opensky_password}".encode()).decode()
        headers["Authorization"] = f"Basic {creds}"
    
    elif auth_type == "adsb_lol" and api_keys.adsb_lol_key:
        headers["Authorization"] = f"Bearer {api_keys.adsb_lol_key}"
    
    elif auth_type == "aviationstack" and api_keys.aviationstack_key:
        # AviationStack uses query param
        return None  # Handled via params
    
    elif auth_type == "marine_traffic" and api_keys.marine_traffic_key:
        headers["Authorization"] = f"Bearer {api_keys.marine_traffic_key}"
    
    elif auth_type == "vessel_finder" and api_keys.vessel_finder_key:
        headers["X-API-Key"] = api_keys.vessel_finder_key
    
    elif auth_type == "n2yo" and api_keys.n2yo_key:
        # N2YO uses query param
        return None
    
    elif auth_type == "satellite" and api_keys.satellite_api_key:
        headers["Authorization"] = f"Bearer {api_keys.satellite_api_key}"
    
    elif auth_type == "weather" and api_keys.weather_api_key:
        # OpenWeatherMap uses query param
        return None
    
    elif auth_type == "shodan" and api_keys.shodan_key:
        headers["Authorization"] = f"Bearer {api_keys.shodan_key}"
    
    elif auth_type == "censys" and api_keys.censys_id and api_keys.censys_secret:
        import base64
        creds = base64.b64encode(f"{api_keys.censys_id}:{api_keys.censys_secret}".encode()).decode()
        headers["Authorization"] = f"Basic {creds}"
    
    elif auth_type == "virustotal" and api_keys.virustotal_key:
        headers["x-apikey"] = api_keys.virustotal_key
    
    elif auth_type == "abuseipdb" and api_keys.abuseipdb_key:
        headers["Key"] = api_keys.abuseipdb_key
        headers["Accept"] = "application/json"
    
    elif auth_type == "greynoise" and api_keys.greynoise_key:
        headers["key"] = api_keys.greynoise_key
    
    elif auth_type == "github" and api_keys.github_token:
        headers["Authorization"] = f"Bearer {api_keys.github_token}"
    
    elif auth_type == "twitter" and api_keys.twitter_bearer:
        headers["Authorization"] = f"Bearer {api_keys.twitter_bearer}"
    
    elif auth_type == "reddit" and api_keys.reddit_client_id and api_keys.reddit_client_secret:
        # Reddit uses OAuth2 - would need token exchange
        return None
    
    elif auth_type == "youtube" and api_keys.youtube_api_key:
        # YouTube uses query param
        return None
    
    return headers if headers else None


def _audit_log(module: str, method: str, url: str, request_id: str, event: str, status: int | None = None, error: str | None = None) -> None:
    """Log API request for audit trail (no sensitive data)."""
    import logging
    logger = logging.getLogger("veylsint.audit")
    
    # Parse URL to get host only (no path/query)
    try:
        parsed = urlparse(url)
        host = parsed.hostname or "unknown"
    except Exception:
        host = "unknown"
    
    log_data = {
        "request_id": request_id,
        "module": module,
        "method": method,
        "host": host,
        "event": event,
    }
    
    if status is not None:
        log_data["status"] = status
    if error:
        log_data["error"] = error
    
    logger.info(log_data)


async def fetch_with_auth(
    url: str,
    *,
    module: str = "unknown",
    auth_type: str,
    params: dict[str, Any] | None = None,
    **kwargs,
) -> SecureFetchResult:
    """
    Convenience wrapper that automatically adds API key to query params for providers
    that use query-based authentication.
    """
    api_keys = state.api_keys
    
    # Add API key to params for query-based auth providers
    if params is None:
        params = {}
    
    if auth_type == "aviationstack" and api_keys.aviationstack_key:
        params["access_key"] = api_keys.aviationstack_key
    elif auth_type == "n2yo" and api_keys.n2yo_key:
        params["apiKey"] = api_keys.n2yo_key
    elif auth_type == "weather" and api_keys.weather_api_key:
        params["appid"] = api_keys.weather_api_key
    elif auth_type == "youtube" and api_keys.youtube_api_key:
        params["key"] = api_keys.youtube_api_key
    
    return await secure_fetch(
        url,
        module=module,
        params=params,
        auth_type=auth_type,
        require_auth=True,
        **kwargs,
    )


# Export commonly used functions
__all__ = [
    "secure_fetch",
    "fetch_with_auth",
    "SecureFetchResult",
    "validate_outbound_url",
    "ALLOWED_HOSTS",
]