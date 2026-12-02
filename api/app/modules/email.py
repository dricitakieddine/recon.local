"""Email module: MX + SPF + DMARC, Gravatar probe, breach-source hints.

Everything keyless. We never claim an address is deliverable or owned; DNS
records are verified facts, Gravatar existence is verified, breach checks are
emitted as *unverified hints + links* (no keyless full-corpus breach API; see
LIMITS.md).
"""
from __future__ import annotations

import hashlib
import re

from urllib.parse import quote

from app.core import dnsutil
from app.core.http import fetch
from app.core.module import Finding, Module, Selector

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class EmailModule(Module):
    key = "email"
    name = "Email"
    description = "MX + SPF + DMARC, Gravatar hash probe, breach-source hints."
    selector_types = ("email",)
    source_url = "https://www.gravatar.com"
    stub_fixture = "email.json"

    async def run(self, selector: Selector) -> list[Finding]:
        addr = selector.normalized().strip()
        findings: list[Finding] = []

        if not EMAIL_RE.match(addr):
            return [self.system_finding("invalid email", f"{addr!r} is not a valid email address")]

        local, _, domain = addr.partition("@")
        domain = domain.lower().rstrip(".")
        findings.append(self.finding(
            category="identity", label="address", value=addr, confidence="verified",
            url=None, raw_ref=None))

        # --- MX -------------------------------------------------------------
        mx = await dnsutil.mx(domain)
        def _host(rec: str) -> str:
            parts = rec.split(" ", 1)
            return parts[-1].strip().rstrip(".") if len(parts) > 1 else ""
        real_mx = [r for r in mx if _host(r) and _host(r) != "."]
        # RFC7505 null MX ("0 .") explicitly means no mail
        null_mx = any(_host(r) == "." or r.strip() in ("0", "0 .") for r in mx)
        if real_mx:
            for rec in sorted(real_mx):
                host = _host(rec)
                findings.append(self.finding(
                    category="dns", label="MX", value=rec, confidence="verified",
                    url=f"https://{host}" if host else None))
        else:
            findings.append(self.finding(
                category="dns", label="MX",
                value="(null MX; no mail)" if null_mx else "(no MX records; mail likely rejected)",
                confidence="verified"))

        # --- SPF ------------------------------------------------------------
        txts = await dnsutil.txt(domain)
        spf = [t for t in txts if t.lower().startswith("v=spf1")]
        if spf:
            for rec in spf:
                findings.append(self.finding(category="dns", label="SPF", value=rec, confidence="verified", url=f"https://dns.google/resolve?name={domain}&type=TXT"))
        else:
            findings.append(self.finding(category="dns", label="SPF", value="(no SPF record)", confidence="verified"))

        # --- DMARC ----------------------------------------------------------
        dmarc_txts = await dnsutil.txt(f"_dmarc.{domain}")
        dmarc = [t for t in dmarc_txts if t.lower().startswith("v=dmarc1")]
        if dmarc:
            for rec in dmarc:
                findings.append(self.finding(category="dns", label="DMARC", value=rec, confidence="verified", url=f"https://dns.google/resolve?name=_dmarc.{domain}&type=TXT"))
        else:
            findings.append(self.finding(category="dns", label="DMARC", value="(no DMARC record)", confidence="verified"))

        # --- Gravatar -------------------------------------------------------
        digest = hashlib.md5(addr.lower().strip().encode("utf-8")).hexdigest()
        avatar_url = f"https://www.gravatar.com/avatar/{digest}?d=404"
        try:
            av = await fetch(avatar_url, module=self.key, timeout=10.0)
            if av.ok and av.status == 200:
                findings.append(self.finding(
                    category="identity", label="Gravatar avatar", value=avatar_url,
                    url=avatar_url, confidence="verified", raw_ref=av.raw_ref))
                prof = await fetch(f"https://www.gravatar.com/{digest}.json", module=self.key, timeout=10.0)
                if prof.ok:
                    data = prof.json() or {}
                    entry = (data.get("entry") or [{}])[0]
                    for k in ("displayName", "preferredUsername", "profileUrl", "aboutMe"):
                        if entry.get(k):
                            findings.append(self.finding(
                                category="identity", label=f"Gravatar {k}", value=str(entry[k]),
                                url=entry.get("profileUrl"), confidence="unverified", raw_ref=prof.raw_ref))
            # 404 (no avatar) is not a finding
        except Exception:  # noqa: BLE001
            pass

        # --- breach-source hints (keyless; unverified; links only) ----------
        hibp = f"https://haveibeenpwned.com/account/{quote(addr)}"
        findings.append(self.finding(
            category="breach", label="Have I Been Pwned (manual check)",
            value="no keyless API; check manually — status unverified",
            url=hibp, confidence="unverified"))
        findings.append(self.finding(
            category="breach", label="BreachDirectory (manual check)",
            value="no keyless API; check manually — status unverified",
            url=f"https://breachdirectory.org/", confidence="unverified"))
        findings.append(self.finding(
            category="breach", label="Firefox Monitor (manual check)",
            value="no keyless API; check manually — status unverified",
            url=f"https://monitor.mozilla.org/", confidence="unverified"))

        return findings
