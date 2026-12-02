"""Async DNS helpers (dnspython). Graceful: returns empty lists on any error."""
from __future__ import annotations

import asyncio

try:
    import dns.asyncresolver
    import dns.resolver
    import dns.reversename
    _HAVE_DNS = True
except Exception:  # pragma: no cover
    _HAVE_DNS = False

_resolver = None


def _get_resolver():  # noqa: ANN202
    """Never raises. Falls back to public resolvers if /etc/resolv.conf is missing."""
    global _resolver
    if _resolver is not None:
        return _resolver
    if not _HAVE_DNS:
        return None
    try:
        r = dns.asyncresolver.Resolver()
    except Exception:  # noqa: BLE001 - no /etc/resolv.conf etc.
        r = dns.asyncresolver.Resolver(configure=False)
        r.nameservers = ["1.1.1.1", "8.8.8.8", "9.9.9.9"]
    r.lifetime = 5.0
    r.timeout = 5.0
    _resolver = r
    return r


async def resolve(name: str, rdtype: str, *, timeout: float = 5.0) -> list[str]:
    """Return string records for ``name``/``rdtype``; [] on NXDOMAIN/timeout/error."""
    r = _get_resolver() if _HAVE_DNS else None
    if r is not None:
        try:
            answer = await asyncio.wait_for(r.resolve(name, rdtype), timeout=timeout)
            out = [_format_rdata(rdtype, rdata) for rdata in answer]
            if out:
                return out
        except Exception:  # noqa: BLE001
            pass
    # stdlib fallback (A/AAAA); other record types -> []
    return await _resolve_stdlib(name, rdtype)


def _format_rdata(rdtype: str, rdata) -> str:  # noqa: ANN001
    rt = rdtype.upper()
    try:
        if rt == "MX":
            exch = rdata.exchange.to_text()
            return f"{rdata.preference} {exch}".rstrip()
        if rt in ("NS", "CNAME", "PTR"):
            return rdata.to_text().rstrip(".")
        if rt == "SOA":
            return rdata.to_text().rstrip(".")
        if rt == "TXT":
            # TXT may be split into multiple strings
            try:
                return b"".join(rdata.strings).decode("utf-8", "replace")
            except AttributeError:
                return rdata.to_text().strip('"')
        return rdata.to_text().rstrip(".")
    except Exception:  # noqa: BLE001
        return str(rdata)


async def _resolve_stdlib(name: str, rdtype: str) -> list[str]:
    import socket

    rt = rdtype.upper()
    loop = asyncio.get_running_loop()
    try:
        if rt in ("A", "AAAA"):
            family = socket.AF_INET if rt == "A" else socket.AF_INET6
            infos = await asyncio.wait_for(
                loop.getaddrinfo(name, None, family=family, type=socket.SOCK_STREAM), timeout=5.0)
            return sorted({i[4][0] for i in infos})
    except Exception:  # noqa: BLE001
        return []
    return []


async def mx(name: str) -> list[str]:
    return await resolve(name, "MX")


async def txt(name: str) -> list[str]:
    return await resolve(name, "TXT")


async def a(name: str) -> list[str]:
    return await resolve(name, "A")


async def aaaa(name: str) -> list[str]:
    return await resolve(name, "AAAA")


async def ns(name: str) -> list[str]:
    return await resolve(name, "NS")


async def ptr(ip: str) -> list[str]:
    """Reverse DNS. Accepts IPv4/IPv6; returns PTR hostnames."""
    if not _HAVE_DNS:
        return []
    import ipaddress

    try:
        addr = ipaddress.ip_address(ip)
        rev = dns.reversename.from_address(str(addr)).to_text()
    except ValueError:
        return []
    r = _get_resolver()
    try:
        answer = await asyncio.wait_for(r.resolve(rev, "PTR"), timeout=5.0)
        return [rdata.to_text().rstrip(".") for rdata in answer]
    except Exception:  # noqa: BLE001
        return []


async def dns_available() -> bool:
    return _HAVE_DNS
