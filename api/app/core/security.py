"""Security hardening: middleware, headers, validation, and threat prevention."""

from __future__ import annotations

import html
import re
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core import state
from app.core.settings import AppSettings


# ---------- Security Headers ----------
CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    "img-src 'self' data: https:; "
    "connect-src 'self' https://api.opensky-network.org https://opensky-network.org "
    "https://api.adsb.lol https://adsb.lol https://api.airport-data.com "
    "https://api.allorigins.win https://r.jina.ai https://r.jina.ai/http* "
    "https://api.satellite.io https://celestrak.org https://n2yo.com "
    "https://api.weather.gov https://api.open-meteo.com https://earthquake.usgs.gov https://api.openweathermap.org "
    "wss: ws:; "
    "frame-ancestors 'none'; "
    "form-action 'self'; "
    "base-uri 'self'; "
    "object-src 'none';"
)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-XSS-Protection": "1; mode=block",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
    "Content-Security-Policy": CSP_POLICY,
}


# ---------- Input Validation ----------
# Patterns that may indicate injection attempts
SUSPICIOUS_PATTERNS = [
    r"(?i)(union\s+select|drop\s+table|insert\s+into|delete\s+from|update\s+set)",
    r"(?i)(<script|javascript:|onload=|onerror=|onclick=|onmouseover=)",
    r"(?i)(eval\(|document\.cookie|window\.location|alert\()",
    r"(\.\./|\.\.\\|%2e%2e%2f|%2e%2e%5c)",
    r"(?i)(exec\(|system\(|shell_exec|passthru|proc_open)",
    r"(?i)(select\s+.*\s+from|insert\s+into|update\s+.*\s+set|delete\s+from)",
]

SUSPICIOUS_REGEX = [re.compile(p) for p in SUSPICIOUS_PATTERNS]

MAX_QUERY_LENGTH = 2000
MAX_JSON_DEPTH = 10
MAX_JSON_KEYS = 100


def sanitize_html(value: str) -> str:
    """Escape HTML special characters."""
    return html.escape(value, quote=True)


def validate_selector(value: str, selector_type: str) -> tuple[bool, str | None]:
    """Validate a selector value against its type. Returns (is_valid, error_message)."""
    if not value or not value.strip():
        return False, "Empty selector"

    value = value.strip()

    if len(value) > MAX_QUERY_LENGTH:
        return False, f"Selector too long (max {MAX_QUERY_LENGTH} chars)"

    # Check for suspicious patterns
    for pattern in SUSPICIOUS_REGEX:
        if pattern.search(value):
            return False, "Selector contains potentially malicious content"

    # Type-specific validation
    if selector_type == "domain":
        # RFC 1035 / RFC 1123 - hostname validation
        if not re.match(r"^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$", value):
            return False, "Invalid domain format"
    elif selector_type == "ip":
        # IPv4 or IPv6
        ipv4_pattern = r"^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$"
        ipv6_pattern = r"^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::1$|^::$"
        if not (re.match(ipv4_pattern, value) or re.match(ipv6_pattern, value)):
            return False, "Invalid IP address format"
    elif selector_type == "email":
        if not re.match(r"^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$", value):
            return False, "Invalid email format"
    elif selector_type == "phone":
        # Basic phone validation - allow various formats
        if not re.match(r"^[\+]?[(]?[0-9]{1,4}[)]?[-\s\.]?[(]?[0-9]{1,3}[)]?[-\s\.]?[0-9]{4,10}$", value):
            return False, "Invalid phone format"
    elif selector_type == "username":
        if not re.match(r"^[a-zA-Z0-9._-]{1,50}$", value):
            return False, "Invalid username format (alphanumeric, underscore, hyphen, dot only)"
    elif selector_type == "url":
        try:
            parsed = urlparse(value)
            if not all([parsed.scheme in ("http", "https"), parsed.netloc]):
                return False, "Invalid URL format (must be http/https)"
            # Prevent SSRF - no private IPs
            host = parsed.hostname or ""
            if _is_private_host(host):
                return False, "Private/local URLs not allowed"
        except Exception:
            return False, "Invalid URL format"
    elif selector_type == "image":
        # Image selectors are base64 or URLs - handled elsewhere
        pass

    return True, None


def _is_private_host(host: str) -> bool:
    """Check if hostname resolves to private/internal IP ranges (SSRF prevention)."""
    # Direct IP check
    ipv4_pattern = r"^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$"
    if re.match(ipv4_pattern, host):
        octets = list(map(int, host.split(".")))
        # Private ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8, 169.254.0.0/16
        if octets[0] == 10:
            return True
        if octets[0] == 172 and 16 <= octets[1] <= 31:
            return True
        if octets[0] == 192 and octets[1] == 168:
            return True
        if octets[0] == 127:
            return True
        if octets[0] == 169 and octets[1] == 254:
            return True
        if octets[0] == 0:
            return True
    # Localhost and metadata endpoints
    if host in ("localhost", "localhost.localdomain", "metadata.google.internal", "169.254.169.254"):
        return True
    return False


def validate_json_payload(data: Any, max_depth: int = MAX_JSON_DEPTH, max_keys: int = MAX_JSON_KEYS) -> tuple[bool, str | None]:
    """Validate JSON payload for depth, key count, and suspicious content."""
    def _check(obj: Any, depth: int = 0) -> tuple[bool, str | None]:
        if depth > max_depth:
            return False, f"JSON depth exceeds maximum ({max_depth})"
        if isinstance(obj, dict):
            if len(obj) > max_keys:
                return False, f"Too many keys in object (max {max_keys})"
            for k, v in obj.items():
                if not isinstance(k, str):
                    return False, "Non-string keys not allowed"
                if any(p.search(k) for p in SUSPICIOUS_REGEX):
                    return False, "Suspicious content in key"
                valid, err = _check(v, depth + 1)
                if not valid:
                    return False, err
        elif isinstance(obj, list):
            if len(obj) > max_keys:
                return False, f"Array too large (max {max_keys})"
            for item in obj:
                valid, err = _check(item, depth + 1)
                if not valid:
                    return False, err
        elif isinstance(obj, str):
            if len(obj) > MAX_QUERY_LENGTH:
                return False, f"String value too long (max {MAX_QUERY_LENGTH})"
            for pattern in SUSPICIOUS_REGEX:
                if pattern.search(obj):
                    return False, "Suspicious content in string value"
        return True, None

    return _check(data)


# ---------- Security Middleware ----------
class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Apply security headers to all responses."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        for header, value in SECURITY_HEADERS.items():
            response.headers[header] = value
        # Remove server header
        if "server" in response.headers:
            del response.headers["server"]
        return response


class RequestValidationMiddleware(BaseHTTPMiddleware):
    """Validate and sanitize incoming requests."""

    async def dispatch(self, request: Request, call_next):
        # Skip validation for health checks and static assets
        if request.url.path in ("/api/health", "/docs", "/openapi.json", "/redoc"):
            return await call_next(request)

        # Validate content-type for POST/PUT/PATCH
        if request.method in ("POST", "PUT", "PATCH"):
            content_type = request.headers.get("content-type", "")
            if content_type and "application/json" not in content_type and "application/x-www-form-urlencoded" not in content_type:
                return JSONResponse(
                    {"detail": "Unsupported content type"},
                    status_code=415,
                )

        # Validate query parameters
        for key, value in request.query_params.multi_items():
            if len(value) > MAX_QUERY_LENGTH:
                return JSONResponse(
                    {"detail": f"Query parameter '{key}' too long"},
                    status_code=400,
                )
            for pattern in SUSPICIOUS_REGEX:
                if pattern.search(value):
                    return JSONResponse(
                        {"detail": "Invalid query parameter"},
                        status_code=400,
                    )

        return await call_next(request)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Per-IP rate limiting for API endpoints."""

    def __init__(self, app: FastAPI, requests_per_minute: int = 60, burst: int = 20):
        super().__init__(app)
        self.requests_per_minute = requests_per_minute
        self.burst = burst
        self._buckets: dict[str, tuple[float, int]] = {}  # ip -> (window_start, count)
        import asyncio
        self._lock = asyncio.Lock()

    async def dispatch(self, request: Request, call_next):
        # Skip rate limiting for health checks
        if request.url.path in ("/api/health", "/docs", "/openapi.json", "/redoc"):
            return await call_next(request)

        # Get client IP
        forwarded = request.headers.get("x-forwarded-for")
        client_ip = forwarded.split(",")[0].strip() if forwarded else request.client.host if request.client else "unknown"

        # Check rate limit
        now = time.time()
        async with self._lock:
            window_start, count = self._buckets.get(client_ip, (now, 0))
            if now - window_start >= 60:
                window_start = now
                count = 0
            if count >= self.burst:
                return JSONResponse(
                    {"detail": "Rate limit exceeded. Please slow down."},
                    status_code=429,
                    headers={"Retry-After": "60"},
                )
            count += 1
            self._buckets[client_ip] = (window_start, count)

        return await call_next(request)


# ---------- API Key Management ----------
@dataclass
class ApiKeyConfig:
    """Configuration for external API keys (server-side only)."""
    opensky_username: str | None = None
    opensky_password: str | None = None
    adsb_lol_key: str | None = None
    aviationstack_key: str | None = None
    marine_traffic_key: str | None = None
    vessel_finder_key: str | None = None
    n2yo_key: str | None = None
    satellite_api_key: str | None = None
    weather_api_key: str | None = None
    shodan_key: str | None = None
    censys_id: str | None = None
    censys_secret: str | None = None
    virustotal_key: str | None = None
    abuseipdb_key: str | None = None
    greynoise_key: str | None = None
    github_token: str | None = None
    twitter_bearer: str | None = None
    reddit_client_id: str | None = None
    reddit_client_secret: str | None = None
    youtube_api_key: str | None = None

    @classmethod
    def from_env(cls) -> "ApiKeyConfig":
        import os
        return cls(
            opensky_username=os.environ.get("VEYL_OPENSKY_USERNAME") or os.environ.get("OPENSKY_USERNAME"),
            opensky_password=os.environ.get("VEYL_OPENSKY_PASSWORD") or os.environ.get("OPENSKY_PASSWORD"),
            adsb_lol_key=os.environ.get("VEYL_ADSB_LOL_KEY") or os.environ.get("ADSB_LOL_KEY"),
            aviationstack_key=os.environ.get("VEYL_AVIATIONSTACK_KEY") or os.environ.get("AVIATIONSTACK_KEY"),
            marine_traffic_key=os.environ.get("VEYL_MARINE_TRAFFIC_KEY") or os.environ.get("MARINE_TRAFFIC_KEY"),
            vessel_finder_key=os.environ.get("VEYL_VESSEL_FINDER_KEY") or os.environ.get("VESSEL_FINDER_KEY"),
            n2yo_key=os.environ.get("VEYL_N2YO_KEY") or os.environ.get("N2YO_KEY"),
            satellite_api_key=os.environ.get("VEYL_SATELLITE_API_KEY") or os.environ.get("SATELLITE_API_KEY"),
            weather_api_key=os.environ.get("VEYL_WEATHER_API_KEY") or os.environ.get("WEATHER_API_KEY"),
            shodan_key=os.environ.get("VEYL_SHODAN_KEY") or os.environ.get("SHODAN_KEY"),
            censys_id=os.environ.get("VEYL_CENSYS_ID") or os.environ.get("CENSYS_ID"),
            censys_secret=os.environ.get("VEYL_CENSYS_SECRET") or os.environ.get("CENSYS_SECRET"),
            virustotal_key=os.environ.get("VEYL_VIRUSTOTAL_KEY") or os.environ.get("VIRUSTOTAL_KEY"),
            abuseipdb_key=os.environ.get("VEYL_ABUSEIPDB_KEY") or os.environ.get("ABUSEIPDB_KEY"),
            greynoise_key=os.environ.get("VEYL_GREYNOISE_KEY") or os.environ.get("GREYNOISE_KEY"),
            github_token=os.environ.get("VEYL_GITHUB_TOKEN") or os.environ.get("GITHUB_TOKEN"),
            twitter_bearer=os.environ.get("VEYL_TWITTER_BEARER") or os.environ.get("TWITTER_BEARER"),
            reddit_client_id=os.environ.get("VEYL_REDDIT_CLIENT_ID") or os.environ.get("REDDIT_CLIENT_ID"),
            reddit_client_secret=os.environ.get("VEYL_REDDIT_CLIENT_SECRET") or os.environ.get("REDDIT_CLIENT_SECRET"),
            youtube_api_key=os.environ.get("VEYL_YOUTUBE_API_KEY") or os.environ.get("YOUTUBE_API_KEY"),
        )

    def to_public_dict(self) -> dict[str, bool]:
        """Return only which keys are configured (no values)."""
        return {k: bool(v) for k, v in self.__dict__.items()}


# ---------- SSRF Protection ----------
ALLOWED_HOSTS = {
    # Aviation
    "opensky-network.org", "api.opensky-network.org",
    "adsb.lol", "api.adsb.lol",
    "airport-data.com", "api.airport-data.com",
    "aviationstack.com", "api.aviationstack.com",
    # Maritime
    "marinetraffic.com", "api.marinetraffic.com",
    "vesselfinder.com", "api.vesselfinder.com",
    "aisstream.io", "api.aisstream.io",
    # Satellites
    "n2yo.com", "api.n2yo.com",
    "celestrak.org", "api.celestrak.org",
    "satellite.io", "api.satellite.io",
    "space-track.org", "www.space-track.org",
    # Weather/Events
    "api.weather.gov", "api.openweathermap.org", "openweathermap.org",
    "api.open-meteo.com", "open-meteo.com",
    "earthquake.usgs.gov", "api.gdacs.org",
    "api.noaa.gov", "tidesandcurrents.noaa.gov",
    # Cybersecurity
    "api.shodan.io", "search.censys.io",
    "www.virustotal.com", "api.abuseipdb.com",
    "api.greynoise.io", "api.pulsedive.com",
    # Social/Code
    "api.twitter.com", "api.x.com",
    "www.reddit.com", "oauth.reddit.com",
    "www.googleapis.com", "youtube.googleapis.com",
    "api.github.com",
    # General OSINT
    "rdap.org", "api.ipify.org", "ipinfo.io",
    "dns.google", "cloudflare-dns.com",
    "api.allorigins.win", "r.jina.ai",
    "web.archive.org", "crt.sh",
    "wikidata.org", "wikipedia.org",
}


def validate_outbound_url(url: str) -> tuple[bool, str | None]:
    """Validate that an outbound URL is allowed (SSRF protection)."""
    try:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            return False, "Only HTTP/HTTPS allowed"
        host = parsed.hostname or ""
        if not host:
            return False, "No hostname"

        # Check against allowed list
        allowed = False
        for allowed_host in ALLOWED_HOSTS:
            if host == allowed_host or host.endswith("." + allowed_host):
                allowed = True
                break

        if not allowed:
            return False, f"Host '{host}' not in allowlist"

        # Block private IPs
        if _is_private_host(host):
            return False, "Private/local addresses not allowed"

        return True, None
    except Exception as e:
        return False, f"Invalid URL: {e}"


# ---------- CSP Nonce Generation ----------
def generate_csp_nonce() -> str:
    """Generate a cryptographically secure nonce for inline scripts."""
    import secrets
    return secrets.token_urlsafe(16)


# ---------- Security Configuration Helper ----------
def apply_security_middleware(app: FastAPI, settings: AppSettings) -> None:
    """Apply all security middleware to the FastAPI app."""
    # Order matters: rate limit -> validation -> security headers
    app.add_middleware(RateLimitMiddleware, requests_per_minute=60, burst=20)
    app.add_middleware(RequestValidationMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)

    # Store API key config in state for modules to use
    state.api_keys = ApiKeyConfig.from_env()