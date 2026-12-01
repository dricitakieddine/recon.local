"""Metadata module: any URL — HTTP headers, TLS cert subject/issuer, tech fingerprint.

Headers + TLS cert fields are verified-from-source; tech fingerprinting is
heuristic inference -> unverified. Keyless.
"""
from __future__ import annotations

import asyncio
import re
import ssl
from typing import Any
from urllib.parse import urlsplit

from app.core.http import fetch
from app.core.module import Finding, Module, Selector

# header -> tech signal
HEADER_SIGNS: list[tuple[str, re.Pattern[str], str]] = [
    ("server", re.compile(r"apache", re.I), "Apache"),
    ("server", re.compile(r"nginx", re.I), "nginx"),
    ("server", re.compile(r"cloudflare", re.I), "Cloudflare"),
    ("server", re.compile(r"microsoft-iis", re.I), "Microsoft IIS"),
    ("server", re.compile(r"openresty", re.I), "OpenResty"),
    ("server", re.compile(r"caddy", re.I), "Caddy"),
    ("server", re.compile(r"gunicorn", re.I), "gunicorn"),
    ("server", re.compile(r"uvicorn", re.I), "uvicorn"),
    ("x-powered-by", re.compile(r"php", re.I), "PHP"),
    ("x-powered-by", re.compile(r"express", re.I), "Express"),
    ("x-powered-by", re.compile(r"asp\.net", re.I), "ASP.NET"),
    ("x-powered-by", re.compile(r"next\.js", re.I), "Next.js"),
    ("x-powered-by", re.compile(r"servlet", re.I), "Java Servlet"),
    ("x-generator", re.compile(r".+", re.I), "generator"),
    ("x-drupal-cache", re.compile(r".+", re.I), "Drupal"),
]
BODY_SIGNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"wp-content|wp-includes", re.I), "WordPress"),
    (re.compile(r"/_next/static|__NEXT_DATA__", re.I), "Next.js"),
    (re.compile(r"ng-version=|angular", re.I), "Angular"),
    (re.compile(r"data-reactroot|react", re.I), "React"),
    (re.compile(r"__nuxt|nuxt", re.I), "Nuxt/Vue"),
    (re.compile(r"jquery", re.I), "jQuery"),
    (re.compile(r"cdn\.shopify|shopify", re.I), "Shopify"),
    (re.compile(r"wp-json", re.I), "WordPress"),
    (re.compile(r"name=\"generator\"\s+content=\"([^\"]+)\"", re.I), "generator"),
    (re.compile(r"name=\"generator\"[^>]*content=\"([^\"]+)\"", re.I), "generator"),
    (re.compile(r"<meta[^>]+content=\"([^\"]+)\"[^>]+name=\"generator\"", re.I), "generator"),
]
COOKIE_SIGNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"PHPSESSID", re.I), "PHP"),
    (re.compile(r"JSESSIONID", re.I), "Java"),
    (re.compile(r"ASP\.NET_SessionId|\.AspNet", re.I), "ASP.NET"),
    (re.compile(r"laravel_session", re.I), "Laravel"),
    (re.compile(r"_rails|rack\.session", re.I), "Rails"),
    (re.compile(r"wordpress_|wp-settings", re.I), "WordPress"),
    (re.compile(r"__cfduid|cf_clearance|cf_bm", re.I), "Cloudflare"),
    (re.compile(r"XSRF-TOKEN", re.I), "XSRF-protected app"),
]


class MetadataModule(Module):
    key = "metadata"
    name = "Metadata"
    description = "Any URL: HTTP headers, TLS cert subject/issuer, tech fingerprint."
    selector_types = ("url",)
    source_url = None
    timeout = 18.0
    stub_fixture = "metadata.json"

    async def run(self, selector: Selector) -> list[Finding]:
        url = selector.normalized()
        findings: list[Finding] = []
        if not url:
            return findings
        if not url.lower().startswith(("http://", "https://")):
            url = "https://" + url

        findings.append(self.finding(category="identity", label="url", value=url, confidence="verified"))

        # HTTP fetch (don't cache metadata; we want fresh headers)
        res = await fetch(url, module=self.key, timeout=15.0, use_cache=False)
        raw = res.raw_ref

        if not res.ok and not res.headers and res.status == 0:
            findings.append(self.finding(category="http", label="fetch", value=f"unreachable ({res.error})",
                                         confidence="unverified", raw_ref=raw))
        else:
            findings.append(self.finding(category="http", label="status", value=str(res.status), confidence="verified", raw_ref=raw))
            if res.final_url and res.final_url != url:
                findings.append(self.finding(category="http", label="final URL (redirects)", value=res.final_url,
                                             url=res.final_url, confidence="verified", raw_ref=raw))
            for k, v in sorted(res.headers.items()):
                findings.append(self.finding(category="http-header", label=k, value=v, confidence="verified", raw_ref=raw))
            # tech fingerprint from headers
            seen: set[str] = set()
            for header, pat, tech in HEADER_SIGNS:
                hv = res.headers.get(header) or res.headers.get(header.lower()) or ""
                m = pat.search(hv)
                if m:
                    label = tech
                    if tech == "generator" and m.groups():
                        label = "generator: " + m.group(1)
                    if label not in seen:
                        seen.add(label)
                        findings.append(self.finding(category="tech", label=label, value=hv, confidence="unverified", raw_ref=raw))
            # cookies
            set_cookie = res.headers.get("set-cookie", "")
            for pat, tech in COOKIE_SIGNS:
                if pat.search(set_cookie) and tech not in seen:
                    seen.add(tech)
                    findings.append(self.finding(category="tech", label=tech, value="cookie signature",
                                                 confidence="unverified", raw_ref=raw))
            # body fingerprint (only first 200KB already returned)
            body = (res.text or "")[:200_000]
            for pat, tech in BODY_SIGNS:
                m = pat.search(body)
                if m:
                    val = m.group(1) if (m.groups() and tech == "generator") else tech
                    key = val if tech == "generator" else tech
                    if key not in seen:
                        seen.add(key)
                        findings.append(self.finding(category="tech", label=val, value="body signature",
                                                     confidence="unverified", raw_ref=raw))

        # TLS certificate (https only)
        parts = urlsplit(url)
        if parts.scheme == "https":
            tls = await asyncio.get_running_loop().run_in_executor(None, _get_tls_info, parts.hostname or "", parts.port or 443)
            if tls:
                findings.extend(self._tls_findings(url, tls, raw))
            else:
                findings.append(self.finding(category="tls", label="certificate", value="unavailable", confidence="unverified"))
        else:
            findings.append(self.finding(category="tls", label="certificate", value="n/a (not https)", confidence="verified"))

        return findings

    def _tls_findings(self, url: str, tls: dict[str, Any], raw: str | None) -> list[Finding]:
        out: list[Finding] = []
        def add(label: str, value: object, conf: str = "verified") -> None:
            if value not in (None, "", [], {}):
                out.append(self.finding(category="tls", label=label, value=str(value), url=url, confidence=conf, raw_ref=raw))  # type: ignore[arg-type]
        add("subject", _name_str(tls.get("subject")))
        add("issuer", _name_str(tls.get("issuer")))
        add("TLS version", tls.get("version"))
        add("not before", tls.get("notBefore"))
        add("not after", tls.get("notAfter"))
        add("serial number", tls.get("serialNumber"))
        san = tls.get("subjectAltName") or []
        san_names = [v for k, v in san if k in ("DNS", "IP Address")]
        if san_names:
            add("subjectAltName", ", ".join(san_names))
        add("cipher", tls.get("cipher"))
        return out


def _get_tls_info(host: str, port: int, timeout: float = 8.0) -> dict[str, Any] | None:
    try:
        ctx = ssl.create_default_context()
        with ctx.wrap_socket(_connect(host, port, timeout), server_hostname=host) as ssock:
            cert = ssock.getpeercert() or {}
            cert = dict(cert)
            cert["version"] = ssock.version()
            cert["cipher"] = ssock.cipher()[0] if ssock.cipher() else None
            return cert
    except Exception:  # noqa: BLE001
        return None


def _connect(host: str, port: int, timeout: float):  # noqa: ANN202
    import socket

    return socket.create_connection((host, port), timeout=timeout)


def _name_str(name: Any) -> str:
    # subject/issuer are tuples of tuples like ((('CN','x'),), (('O','y'),))
    try:
        parts = []
        for rdn in name:
            for k, v in rdn:
                parts.append(f"{k}={v}")
        return ", ".join(parts)
    except Exception:  # noqa: BLE001
        return str(name)
