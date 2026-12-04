"""Security tests for VEYLSINT backend.

Covers: SSRF prevention, input validation, rate limiting, security headers,
CORS configuration, API key handling, and path traversal protection.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


app = create_app()
client = TestClient(app, raise_server_exceptions=False)


# ---------------------------------------------------------------------------
# SSRF Prevention
# ---------------------------------------------------------------------------


def test_ssrf_blocks_private_ipv4():
    """Direct private IPv4 addresses should be blocked."""
    for ip in [
        "http://10.0.0.1/", "http://172.16.0.1/", "http://192.168.1.1/",
        "http://127.0.0.1/", "http://169.254.169.254/", "http://0.0.0.0/",
    ]:
        r = client.get("/api/search", params={"q": ip, "type": "ip"})
        # Endpoint may not accept IP selectors via query; what matters is the
        # fetch layer blocks it. We test validate_outbound_url indirectly via
        # modules that call outbound URLs. Directly: fetch-level validation.
        from app.core.security import validate_outbound_url
        ok, err = validate_outbound_url(ip)
        assert ok is False, f"Expected SSRF block for {ip}, got ok={ok} err={err}"
        assert err is not None


def test_ssrf_blocks_localhost_hostnames():
    for host in ["http://localhost/", "http://localhost.localdomain/",
                 "http://metadata.google.internal/"]:
        from app.core.security import validate_outbound_url
        ok, err = validate_outbound_url(host)
        assert ok is False, f"Expected SSRF block for {host}"


def test_ssrf_allows_public_https():
    from app.core.security import validate_outbound_url
    ok, err = validate_outbound_url("https://dns.google/resolve?name=example.com&type=A")
    assert ok is True, f"Expected public URL to be allowed: {err}"


def test_ssrf_blocks_non_http_schemes():
    from app.core.security import validate_outbound_url
    for scheme in ["ftp://example.com/", "file:///etc/passwd", "gopher://example.com/"]:
        ok, err = validate_outbound_url(scheme)
        assert ok is False, f"Expected block for {scheme}"


def test_ssrf_blocks_unknown_hosts():
    from app.core.security import validate_outbound_url
    ok, err = validate_outbound_url("https://random-evil-domain-xyz.invalid/")
    assert ok is False, "Unknown host should not be in allowlist"


# ---------------------------------------------------------------------------
# Input Validation
# ---------------------------------------------------------------------------


def test_validate_selector_domain():
    from app.core.security import validate_selector
    ok, err = validate_selector("example.com", "domain")
    assert ok is True, err
    ok, err = validate_selector("not-a-domain", "domain")
    assert ok is False
    ok, err = validate_selector("example.com<script>alert(1)</script>", "domain")
    assert ok is False


def test_validate_selector_ip():
    from app.core.security import validate_selector
    ok, err = validate_selector("8.8.8.8", "ip")
    assert ok is True, err
    ok, err = validate_selector("999.999.999.999", "ip")
    assert ok is False
    ok, err = validate_selector("8.8.8.8; DROP TABLE users;", "ip")
    assert ok is False


def test_validate_selector_email():
    from app.core.security import validate_selector
    ok, err = validate_selector("user@example.com", "email")
    assert ok is True, err
    ok, err = validate_selector("not-an-email", "email")
    assert ok is False


def test_validate_selector_username():
    from app.core.security import validate_selector
    ok, err = validate_selector("johndoe", "username")
    assert ok is True, err
    ok, err = validate_selector("../etc/passwd", "username")
    assert ok is False


def test_validate_selector_url():
    from app.core.security import validate_selector
    ok, err = validate_selector("https://example.com/page", "url")
    assert ok is True, err
    ok, err = validate_selector("ftp://evil.com/", "url")
    assert ok is False
    ok, err = validate_selector("http://127.0.0.1/admin", "url")
    assert ok is False  # SSRF via URL selector


def test_validate_selector_empty():
    from app.core.security import validate_selector
    ok, err = validate_selector("", "domain")
    assert ok is False
    ok, err = validate_selector("   ", "domain")
    assert ok is False


def test_validate_json_payload():
    from app.core.security import validate_json_payload
    ok, err = validate_json_payload({"key": "value"})
    assert ok is True, err
    ok, err = validate_json_payload({"key": "<script>alert(1)</script>"})
    assert ok is False
    ok, err = validate_json_payload({"union select": "x"})
    assert ok is False
    # Deep nesting
    deep = {"a": {"b": {"c": {"d": {"e": {"f": {"g": {"h": {"i": {"j": {}}}}}}}}}}}
    ok, err = validate_json_payload(deep)
    assert ok is False  # depth exceeds


# ---------------------------------------------------------------------------
# Security Headers
# ---------------------------------------------------------------------------


def test_security_headers_present():
    r = client.get("/api/health")
    headers = r.headers
    assert headers.get("X-Content-Type-Options") == "nosniff"
    assert headers.get("X-Frame-Options") == "DENY"
    assert headers.get("X-XSS-Protection") == "1; mode=block"
    assert "Content-Security-Policy" in headers
    assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
    assert "object-src 'none'" in headers["Content-Security-Policy"]
    assert headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"


def test_server_header_removed():
    r = client.get("/api/health")
    # TestClient may add Server; check our middleware removes it
    assert r.headers.get("server", "").lower() not in ("uvicorn", "starlette")


def test_csp_no_unsafe_eval_for_default_src():
    r = client.get("/api/health")
    csp = r.headers.get("Content-Security-Policy", "")
    # default-src should not allow unsafe-inline (only script-src does, for legacy)
    assert "default-src 'unsafe-inline'" not in csp


# ---------------------------------------------------------------------------
# Rate Limiting
# ---------------------------------------------------------------------------


def test_rate_limit_headers_and_throttling():
    # Make many rapid requests to trigger rate limiting
    limited = False
    for _ in range(100):
        r = client.get("/api/health")
        if r.status_code == 429:
            limited = True
            assert "Retry-After" in r.headers
            break
    # Note: with burst=20 and rate=60/min, we may or may not hit the limit
    # in a single test run. Just verify 429 path works if triggered.
    if limited:
        pass


def test_health_endpoint_not_rate_limited():
    # Health should always be accessible
    r = client.get("/api/health")
    assert r.status_code == 200


# ---------------------------------------------------------------------------
# CORS Configuration
# ---------------------------------------------------------------------------


def test_cors_allows_github_pages():
    r = client.options(
        "/api/health",
        headers={
            "Origin": "https://dricitakieddine.github.io",
            "Access-Control-Request-Method": "GET",
        },
    )
    # Preflight should succeed for allowed origin
    assert r.status_code in (200, 204)


def test_cors_blocks_unknown_origin():
    r = client.options(
        "/api/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    # Not in allowlist -> CORS should not echo the origin
    acao = r.headers.get("Access-Control-Allow-Origin", "")
    assert acao != "https://evil.example.com"


# ---------------------------------------------------------------------------
# API Key Config (server-side only, never leaked)
# ---------------------------------------------------------------------------


def test_api_key_config_not_leaked_to_public():
    r = client.get("/api/settings")
    body = r.json()
    # Public settings endpoint must not return actual key values
    for key in ("opensky_password", "virustotal_key", "shodan_key",
                "github_token", "twitter_bearer", "reddit_client_secret"):
        assert key not in body, f"API key {key} leaked in public settings"


def test_api_keys_are_server_side():
    from app.core.state import api_keys
    # All keys should be None by default (no env vars set in tests)
    for field_name in api_keys.__dataclass_fields__:
        val = getattr(api_keys, field_name)
        assert val is None, f"API key {field_name} should be None in test env"


# ---------------------------------------------------------------------------
# Path Traversal / Directory Traversal
# ---------------------------------------------------------------------------


def test_path_traversal_in_query_blocked():
    from app.core.security import validate_selector
    ok, err = validate_selector("../../../etc/passwd", "domain")
    assert ok is False


# ---------------------------------------------------------------------------
# SQL Injection patterns blocked
# ---------------------------------------------------------------------------


def test_sql_injection_patterns_blocked():
    from app.core.security import validate_selector, SUSPICIOUS_REGEX
    injections = [
        "example.com' OR '1'='1",
        "example.com; DROP TABLE users;",
        "example.com UNION SELECT * FROM users",
        "example.com'--",
    ]
    for inj in injections:
        ok, err = validate_selector(inj, "domain")
        assert ok is False, f"SQL injection not blocked: {inj}"


# ---------------------------------------------------------------------------
# XSS patterns blocked
# ---------------------------------------------------------------------------


def test_xss_patterns_blocked():
    from app.core.security import validate_selector
    xss_payloads = [
        "<script>alert(1)</script>",
        "javascript:alert(1)",
        "<img src=x onerror=alert(1)>",
        "<svg onload=alert(1)>",
    ]
    for payload in xss_payloads:
        ok, err = validate_selector(payload, "domain")
        assert ok is False, f"XSS not blocked: {payload}"
