"""Email module tests (offline)."""
from __future__ import annotations

import hashlib

import pytest

from app.core.module import Selector
from app.core.registry import ToolRegistry
from app.core.runner import TaskRunner
from app.modules.email import EMAIL_RE, EmailModule


def test_accepts_only_email() -> None:
    m = EmailModule()
    assert m.accepts("email")
    assert not m.accepts("username")


def test_email_regex() -> None:
    assert EMAIL_RE.match("a@b.com")
    assert EMAIL_RE.match("first.last+tag@sub.example.co.uk")
    assert not EMAIL_RE.match("a@b")
    assert not EMAIL_RE.match("nope")
    assert not EMAIL_RE.match("a b@c.com")


@pytest.mark.asyncio
async def test_invalid_email_short_circuits_no_network() -> None:
    m = EmailModule()
    out = await m.run(Selector(type="email", value="not-an-email"))
    assert len(out) == 1
    assert out[0].category == "system"
    assert out[0].confidence == "unverified"


@pytest.mark.asyncio
async def test_stub_mode_fixture() -> None:
    from app.core import state

    reg = ToolRegistry().discover()
    runner = TaskRunner()
    prev = state.settings.stub_mode
    state.settings.stub_mode = True
    try:
        res = await runner.run_module(reg.get("email"), Selector(type="email", value="example@example.com"))
    finally:
        state.settings.stub_mode = prev
    assert res.status == "ok"
    cats = {f.category for f in res.findings}
    assert "dns" in cats
    labels = {f.label for f in res.findings}
    assert "MX" in labels and "SPF" in labels and "DMARC" in labels


def test_gravatar_md5_format() -> None:
    # documents the Gravatar hashing scheme used by the module
    digest = hashlib.md5("example@example.com".lower().strip().encode()).hexdigest()
    assert len(digest) == 32 and digest == digest.lower()
