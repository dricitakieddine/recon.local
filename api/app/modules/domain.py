"""Domain module: RDAP/WHOIS, DNS (A/AAAA/MX/TXT/NS), crt.sh CT, Wayback CDX.

All keyless public sources. DNS + RDAP facts are verified; CT entries are
verified-from-source but we note subdomains are derived. Wayback first/last
snapshot links are constructed from CDX output.
"""
from __future__ import annotations

import asyncio
from typing import Any

from app.core import dnsutil
from app.core.http import fetch
from app.core.module import Finding, Module, Selector

RDAP = "https://rdap.org/domain/"
CRTSH = "https://crt.sh/"
WAYBACK_CDX = "https://web.archive.org/cdx/search/cdx"


class DomainModule(Module):
    key = "domain"
    name = "Domain"
    description = "RDAP/WHOIS, DNS A/AAAA/MX/TXT/NS, crt.sh CT, Wayback CDX first/last."
    selector_types = ("domain",)
    source_url = "https://rdap.org"
    timeout = 20.0
    stub_fixture = "domain.json"

    async def run(self, selector: Selector) -> list[Finding]:
        domain = selector.normalized()
        findings: list[Finding] = []
        if not domain:
            return findings
        findings.append(self.finding(category="identity", label="domain", value=domain, confidence="verified"))

        # fan out independent lookups concurrently
        rdap_t = asyncio.create_task(self._rdap(domain))
        dns_t = asyncio.create_task(self._dns(domain))
        crt_t = asyncio.create_task(self._crtsh(domain))
        wb_t = asyncio.create_task(self._wayback(domain))

        rdap, dns_records, crt, wb = await asyncio.gather(rdap_t, dns_t, crt_t, wb_t, return_exceptions=True)
        for chunk in (rdap, dns_records, crt, wb):
            if isinstance(chunk, list):
                findings.extend(chunk)
        return findings

    # -- RDAP ---------------------------------------------------------------
    async def _rdap(self, domain: str) -> list[Finding]:
        res = await fetch(RDAP + domain, module=self.key, timeout=12.0)
        if not res.ok:
            return [self.finding(category="rdap", label="RDAP", value=f"unavailable ({res.error})",
                                 url=RDAP + domain, confidence="unverified", raw_ref=res.raw_ref)]
        data = res.json()
        if not isinstance(data, dict):
            return [self.finding(category="rdap", label="RDAP", value="malformed response",
                                 confidence="unverified", raw_ref=res.raw_ref)]
        out: list[Finding] = []
        raw = res.raw_ref
        url = RDAP + domain
        if data.get("ldhName"):
            out.append(self.finding(category="rdap", label="registered name", value=str(data["ldhName"]),
                                    confidence="verified", raw_ref=raw, url=url))
        if data.get("handle"):
            out.append(self.finding(category="rdap", label="registry handle", value=str(data["handle"]),
                                    confidence="verified", raw_ref=raw, url=url))
        if data.get("status"):
            out.append(self.finding(category="rdap", label="status", value=", ".join(map(str, data["status"])),
                                    confidence="verified", raw_ref=raw, url=url))
        for ev in data.get("events", []) or []:
            action = ev.get("eventAction")
            date = ev.get("eventDate")
            if action and date:
                out.append(self.finding(category="rdap", label=f"event: {action}", value=str(date),
                                        confidence="verified", raw_ref=raw, url=url))
        for ns in data.get("nameservers", []) or []:
            nm = ns.get("ldhName") or ns.get("unicodeName")
            if nm:
                out.append(self.finding(category="dns", label="nameserver (RDAP)", value=str(nm).lower(),
                                        confidence="verified", raw_ref=raw, url=url))
        for ent in data.get("entities", []) or []:
            roles = ",".join(ent.get("roles", []) or [])
            vcard = ent.get("vcardArray")
            name = _vcard_fn(vcard)
            handle = ent.get("handle")
            val = name or handle or ""
            if val:
                out.append(self.finding(category="rdap", label=f"entity ({roles or 'role?'})", value=str(val),
                                        confidence="unverified", raw_ref=raw, url=url))
        # WHOIS server hint
        if data.get("port43"):
            out.append(self.finding(category="rdap", label="WHOIS server", value=str(data["port43"]),
                                    confidence="verified", raw_ref=raw, url=url))
        return out

    # -- DNS ----------------------------------------------------------------
    async def _dns(self, domain: str) -> list[Finding]:
        rd = {"A": "A", "AAAA": "AAAA", "MX": "MX", "TXT": "TXT", "NS": "NS"}
        tasks = {label: asyncio.create_task(dnsutil.resolve(domain, rt)) for label, rt in rd.items()}
        results = await asyncio.gather(*tasks.values(), return_exceptions=True)
        out: list[Finding] = []
        for (label, _), recs in zip(tasks.items(), results):
            if isinstance(recs, Exception):
                continue
            dns_src = f"https://dns.google/resolve?name={domain}&type={label}"
            for rec in recs or []:
                out.append(self.finding(category="dns", label=label, value=rec, confidence="verified", url=dns_src))
        return out

    # -- crt.sh -------------------------------------------------------------
    async def _crtsh(self, domain: str) -> list[Finding]:
        url = f"{CRTSH}?q=%25.{domain}&output=json"
        res = await fetch(url, module=self.key, timeout=15.0)
        if not res.ok:
            return [self.finding(category="ct", label="crt.sh", value=f"unavailable ({res.error})",
                                 url=url, confidence="unverified", raw_ref=res.raw_ref)]
        data = res.json()
        if not isinstance(data, list):
            return []
        out: list[Finding] = []
        seen_certs: set[str] = set()
        subdomains: set[str] = set()
        for row in data:
            if not isinstance(row, dict):
                continue
            key = str(row.get("id") or row.get("serial_number") or row.get("name_value"))
            name_value = str(row.get("name_value", ""))
            issuer = str(row.get("issuer_name", ""))
            not_before = str(row.get("not_before", ""))
            not_after = str(row.get("not_after", ""))
            for n in name_value.split("\n"):
                n = n.strip().lower().lstrip("*.").rstrip(".")
                if n and n != domain and (n == domain or n.endswith("." + domain)):
                    subdomains.add(n)
            if key and key not in seen_certs:
                seen_certs.add(key)
                label = name_value.split("\n")[0] if name_value else domain
                val = f"issuer={issuer} valid={not_before}..{not_after}"
                out.append(self.finding(category="ct", label=f"cert {label}", value=val,
                                        url=f"{CRTSH}?id={row.get('id')}" if row.get("id") else url,
                                        confidence="verified", raw_ref=res.raw_ref))
        for sub in sorted(subdomains):
            out.append(self.finding(category="subdomain", label="subdomain (CT)", value=sub,
                                    url=f"https://{sub}", confidence="unverified", raw_ref=res.raw_ref))
        return out

    # -- Wayback ------------------------------------------------------------
    async def _wayback(self, domain: str) -> list[Finding]:
        out: list[Finding] = []
        base = f"{WAYBACK_CDX}?url={domain}&output=json&fl=timestamp&filter=statuscode:200"
        first_res, last_res = await asyncio.gather(
            fetch(base + "&limit=1", module=self.key, timeout=12.0),
            fetch(base + "&limit=-1", module=self.key, timeout=12.0),
            return_exceptions=True,
        )

        def _ts(res: Any) -> str | None:
            if isinstance(res, Exception) or not getattr(res, "ok", False):
                return None
            data = res.json()
            if isinstance(data, list) and len(data) >= 2 and data[1]:
                return str(data[1][0])
            return None

        first = _ts(first_res)
        last = _ts(last_res)
        if first:
            link = f"https://web.archive.org/web/{first}/{domain}"
            out.append(self.finding(category="wayback", label="first snapshot", value=first, url=link,
                                    confidence="verified",
                                    raw_ref=getattr(first_res, "raw_ref", None) if not isinstance(first_res, Exception) else None))
        if last:
            link = f"https://web.archive.org/web/{last}/{domain}"
            out.append(self.finding(category="wayback", label="last snapshot", value=last, url=link,
                                    confidence="verified",
                                    raw_ref=getattr(last_res, "raw_ref", None) if not isinstance(last_res, Exception) else None))
        if not first and not last:
            out.append(self.finding(category="wayback", label="Wayback CDX", value="no snapshots found",
                                    url=f"https://web.archive.org/web/*/{domain}", confidence="unverified"))
        return out


def _vcard_fn(vcard: Any) -> str | None:
    try:
        if isinstance(vcard, list) and len(vcard) >= 2:
            for item in vcard[1]:
                if isinstance(item, list) and item and item[0] == "fn":
                    return str(item[3])
    except Exception:  # noqa: BLE001
        return None
    return None
