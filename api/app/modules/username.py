"""Username module: existence check across a JSON-driven site list (100+).

Concurrent fan-out. Each site result passes false-positive heuristics before a
finding is emitted. Findings assert *profile page reachable*, never *this human
owns the account* -> always confidence="unverified". Partial results are
streamed live and salvaged on timeout.
"""
from __future__ import annotations

import asyncio
import json
import re
from pathlib import Path
from typing import Any
from urllib.parse import quote

from app.core.http import fetch
from app.core.module import Finding, Module, Selector, emit, utcnow_iso

DATA = Path(__file__).resolve().parent.parent / "data" / "sites.json"

# phrases that indicate "no such user" even on a 200 response
GLOBAL_ABSENCE = [
    "page not found", "404 not found", "user not found", "profile not found",
    "no such user", "this user doesn't exist", "this user does not exist",
    "user doesn't exist", "user does not exist", "account doesn't exist",
    "account does not exist", "account not found", "no user found",
    "this page isn't available", "sorry, this page", "we couldn't find",
    "we can't find", "not found", "nothing here", "no results found",
    "member not found", "the page you requested could not be found",
    "there is no user", "doesn't exist", "does not exist", "unavailable",
]
# phrases that indicate we got a generic/login/captcha page, not a profile
SOFT_BLOCK = [
    "captcha", "are you a robot", "are you human", "verify you are human",
    "access denied", "blocked", "rate limit", "too many requests",
    "please log in", "please sign in", "sign in to continue", "log in to continue",
    "create an account", "just a moment", "checking your browser",
    "attention required", "cloudflare",
]
LOGIN_PATHS = ["/login", "/signin", "/sign_in", "/accounts/login", "/register", "/signup"]


def _load_sites() -> list[dict[str, Any]]:
    try:
        return json.loads(DATA.read_text())
    except (OSError, ValueError):
        return []


def _norm_url_for_check(u: str) -> str:
    return u.strip().rstrip("/").lower()


class UsernameModule(Module):
    key = "username"
    name = "Username"
    description = "Check a username's existence across 100+ sites (concurrent, false-positive heuristics)."
    selector_types = ("username",)
    source_url = None
    timeout = 20.0
    internal_concurrency = 16
    stub_fixture = "username.json"

    def __init__(self) -> None:
        self.sites = _load_sites()

    async def run(self, selector: Selector) -> list[Finding]:
        name = selector.normalized()
        if not name:
            return []
        safe = quote(name, safe="")

        sites = self.sites
        if not sites:
            return [self.system_finding("no site list", "sites.json empty or missing")]

        sem = asyncio.Semaphore(self.internal_concurrency)
        findings: list[Finding] = []
        lock = asyncio.Lock()

        async def check(site: dict[str, Any]) -> None:
            url = site["url_template"].replace("{u}", safe).replace("{username}", safe)
            async with sem:
                try:
                    res = await fetch(url, module=self.key, timeout=10.0, rate_limit=None)
                except asyncio.CancelledError:
                    raise
                except Exception:  # noqa: BLE001 - never let one site kill the rest
                    return

                finding = self._evaluate(site, name, url, res)
                if finding is not None:
                    async with lock:
                        findings.append(finding)
                    emit(finding)   # stream live

        await asyncio.gather(*[check(s) for s in sites], return_exceptions=True)

        findings.sort(key=lambda f: f.value.lower())
        return findings

    def _evaluate(self, site: dict[str, Any], name: str, url: str, res: Any) -> Finding | None:
        site_name = site.get("name", url)
        # transport-level failure / not ok -> absent; never a hit
        if not res.ok:
            return None
        if getattr(res, "status", 0) != 200:
            return None

        body = (res.text or "")[:200_000]
        low = body.lower()
        final_url = (res.final_url or url)

        # --- false-positive heuristics ------------------------------------
        # 1) per-site explicit absence marker
        absence = site.get("absence_str")
        if absence and absence.lower() in low:
            return None
        # 2) global "no such user" phrasing
        if any(needle in low for needle in GLOBAL_ABSENCE):
            return None
        # 3) soft-block / captcha / login-wall pages
        if any(needle in low for needle in SOFT_BLOCK):
            return None
        # 4) redirected to a login/register page
        if any(p in final_url.lower() for p in LOGIN_PATHS):
            return None
        # 5) redirected away from the username path entirely (site root / home)
        if not site.get("no_url_check"):
            name_l = name.lower()
            final_l = final_url.lower()
            requested_l = _norm_url_for_check(url)
            # if the final URL no longer contains the username and the final
            # URL is not just the requested URL, treat as a redirect-to-home
            if name_l not in final_l:
                # allow trailing normalization differences on the requested URL
                if _norm_url_for_check(final_l) != requested_l:
                    return None
        # 6) per-site required marker
        presence = site.get("presence_str")
        if presence and presence.lower() not in low:
            return None
        # 7) body essentially empty
        if len(body.strip()) < 200:
            return None

        return Finding(
            source=self.key,
            category="profile",
            label=site_name,
            value=final_url,
            url=final_url,
            confidence="unverified",   # reachable != owned by a particular human
            fetched_at=utcnow_iso(),
            raw_ref=getattr(res, "raw_ref", None),
        )
