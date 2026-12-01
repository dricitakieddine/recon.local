"""IP module: RDAP, reverse DNS, ASN/org, port hints via Shodan InternetDB.

All keyless. ASN/org come from RDAP. Port hints come from the public,
keyless Shodan InternetDB banner source. Nothing here implies vulnerability.
"""
from __future__ import annotations

import asyncio
import ipaddress

from app.core import dnsutil
from app.core.http import fetch
from app.core.module import Finding, Module, Selector

RDAP_IP = "https://rdap.org/ip/"
INTERNETDB = "https://internetdb.shodan.io/"


class IpModule(Module):
    key = "ip"
    name = "IP"
    description = "RDAP, reverse DNS, ASN/org, port hints via public banner source."
    selector_types = ("ip",)
    source_url = "https://rdap.org"
    timeout = 18.0
    stub_fixture = "ip.json"

    async def run(self, selector: Selector) -> list[Finding]:
        raw = selector.normalized().strip("[]")
        findings: list[Finding] = []
        try:
            addr = ipaddress.ip_address(raw)
        except ValueError:
            return [self.system_finding("invalid IP", f"{raw!r} is not a valid IP address")]

        ip = str(addr)
        version = addr.version
        findings.append(self.finding(category="identity", label="ip", value=ip, confidence="verified"))
        findings.append(self.finding(category="identity", label="version", value=f"IPv{version}", confidence="verified"))
        findings.append(self.finding(category="identity", label="scope",
                                     value="private" if addr.is_private else "public",
                                     confidence="verified"))

        # private / reserved addresses: no RDAP/InternetDB, but reverse DNS still works
        is_public = not (addr.is_private or addr.is_loopback or addr.is_reserved or addr.is_link_local or addr.is_multicast)

        tasks = {
            "ptr": asyncio.create_task(dnsutil.ptr(ip)),
            "rdap": asyncio.create_task(self._rdap(ip)) if is_public else asyncio.create_task(_noop()),
            "idb": asyncio.create_task(self._internetdb(ip)) if is_public and version == 4 else asyncio.create_task(_noop()),
        }
        results = await asyncio.gather(*tasks.values(), return_exceptions=True)
        mapping = dict(zip(tasks.keys(), results))

        ptrs = mapping["ptr"] if isinstance(mapping["ptr"], list) else []
        for host in ptrs:
            findings.append(self.finding(category="dns", label="reverse DNS (PTR)", value=host,
                                         url=f"https://{host}", confidence="verified"))
        if not ptrs:
            findings.append(self.finding(category="dns", label="reverse DNS (PTR)", value="(no PTR record)",
                                         confidence="verified"))
        if isinstance(mapping["rdap"], list):
            findings.extend(mapping["rdap"])
        if isinstance(mapping["idb"], list):
            findings.extend(mapping["idb"])
        if not is_public:
            findings.append(self.finding(category="note", label="not public",
                                         value="private/reserved address; external RDAP/banner sources skipped",
                                         confidence="verified"))
        return findings

    async def _rdap(self, ip: str) -> list[Finding]:
        url = RDAP_IP + ip
        res = await fetch(url, module=self.key, timeout=12.0)
        if not res.ok:
            return [self.finding(category="rdap", label="RDAP", value=f"unavailable ({res.error})",
                                 url=url, confidence="unverified", raw_ref=res.raw_ref)]
        data = res.json()
        if not isinstance(data, dict):
            return []
        out: list[Finding] = []
        raw = res.raw_ref
        def add(label: str, value: object, category: str = "rdap", conf: str = "verified") -> None:
            if value not in (None, "", [], {}):
                out.append(self.finding(category=category, label=label, value=str(value),
                                        confidence=conf, raw_ref=raw, url=url))  # type: ignore[arg-type]
        add("name", data.get("name"))
        add("handle", data.get("handle"))
        add("type", data.get("type"))
        add("country", data.get("country"))
        add("start address", data.get("startAddress"))
        add("end address", data.get("endAddress"))
        add("IP version", data.get("ipVersion"))
        # ASN / org via entities + autnum
        for ent in data.get("entities", []) or []:
            roles = ",".join(ent.get("roles", []) or [])
            fn = _vcard_fn(ent.get("vcardArray"))
            handle = ent.get("handle")
            val = fn or handle
            if val:
                add(f"entity ({roles or 'role?'})", val, conf="unverified")
        if data.get("autnums"):
            for a in data["autnums"]:
                add("ASN", a.get("handle") or a.get("name"), conf="unverified")
        # ASN/org sometimes nested under "cidr0" / "rdapConformance"; best-effort
        for k in ("asn", "asnOrg", "org"):
            if data.get(k):
                add("ASN/org", data[k], conf="unverified")
        return out

    async def _internetdb(self, ip: str) -> list[Finding]:
        url = INTERNETDB + ip
        res = await fetch(url, module=self.key, timeout=12.0)
        if res.status == 404:
            return [self.finding(category="port", label="Shodan InternetDB", value="no data", url=url,
                                 confidence="unverified", raw_ref=res.raw_ref)]
        if not res.ok:
            return [self.finding(category="port", label="Shodan InternetDB", value=f"unavailable ({res.error})",
                                 url=url, confidence="unverified", raw_ref=res.raw_ref)]
        data = res.json()
        if not isinstance(data, dict):
            return []
        out: list[Finding] = []
        raw = res.raw_ref
        ports = data.get("ports") or []
        if ports:
            out.append(self.finding(category="port", label="open ports (InternetDB)", value=", ".join(map(str, ports)),
                                    url=url, confidence="unverified", raw_ref=raw))
        for hn in data.get("hostnames") or []:
            out.append(self.finding(category="dns", label="hostname (InternetDB)", value=str(hn),
                                    url=url, confidence="unverified", raw_ref=raw))
        for cpe in data.get("cpes") or []:
            out.append(self.finding(category="tech", label="CPE", value=str(cpe), url=url,
                                    confidence="unverified", raw_ref=raw))
        for vuln in data.get("vulns") or []:
            out.append(self.finding(category="vuln", label="CVE (InternetDB)", value=str(vuln), url=url,
                                    confidence="unverified", raw_ref=raw))
        if data.get("tags"):
            out.append(self.finding(category="tech", label="tags", value=", ".join(map(str, data["tags"])),
                                    url=url, confidence="unverified", raw_ref=raw))
        if not out:
            out.append(self.finding(category="port", label="Shodan InternetDB", value="no ports/banners", url=url,
                                    confidence="unverified", raw_ref=raw))
        return out


def _vcard_fn(vcard) -> str | None:  # noqa: ANN001
    try:
        if isinstance(vcard, list) and len(vcard) >= 2:
            for item in vcard[1]:
                if isinstance(item, list) and item and item[0] == "fn":
                    return str(item[3])
    except Exception:  # noqa: BLE001
        return None
    return None


async def _noop() -> list:
    return []
