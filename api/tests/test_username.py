"""Username module tests (offline; no network)."""
from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.core.module import Selector
from app.core.registry import ToolRegistry
from app.core.runner import TaskRunner
from app.modules.username import UsernameModule


def _fake_res(*, ok=True, status=200, text="", final_url="", raw_ref=None):  # noqa: ANN001
    return SimpleNamespace(ok=ok, status=status, text=text, final_url=final_url, raw_ref=raw_ref)


def test_loads_100_plus_sites() -> None:
    m = UsernameModule()
    assert len(m.sites) >= 100


def test_accepts_only_username() -> None:
    m = UsernameModule()
    assert m.accepts("username")
    assert not m.accepts("email")


def test_present_emits_unverified_finding() -> None:
    m = UsernameModule()
    site = {"name": "Example", "url_template": "https://example.com/u/{u}", "url_main": "https://example.com", "category": "social"}
    body = "<html><body><h1>alice</h1>" + "x" * 500 + "</body></html>"
    res = _fake_res(text=body, final_url="https://example.com/u/alice")
    f = m._evaluate(site, "alice", "https://example.com/u/alice", res)
    assert f is not None
    assert f.confidence == "unverified"          # reachable != owned
    assert f.label == "Example"
    assert f.value == "https://example.com/u/alice"
    assert f.source == "username"


def test_absent_404_is_not_a_hit() -> None:
    m = UsernameModule()
    site = {"name": "X", "url_template": "https://x.test/{u}"}
    assert m._evaluate(site, "alice", "https://x.test/alice", _fake_res(status=404, text="")) is None


def test_false_positive_user_not_found_phrase() -> None:
    m = UsernameModule()
    site = {"name": "X", "url_template": "https://x.test/{u}"}
    body = "Sorry, no such user. " + "x" * 500
    assert m._evaluate(site, "alice", "https://x.test/alice", _fake_res(text=body, final_url="https://x.test/alice")) is None


def test_false_positive_soft_block_captcha() -> None:
    m = UsernameModule()
    site = {"name": "X", "url_template": "https://x.test/{u}"}
    body = "Please complete the captcha to continue. " + "x" * 500
    assert m._evaluate(site, "alice", "https://x.test/alice", _fake_res(text=body, final_url="https://x.test/alice")) is None


def test_false_positive_redirect_to_home() -> None:
    m = UsernameModule()
    site = {"name": "X", "url_template": "https://x.test/u/{u}"}
    body = "<html>" + "x" * 500 + "</html>"
    # final URL no longer contains username and != requested -> redirect to home
    assert m._evaluate(site, "alice", "https://x.test/u/alice", _fake_res(text=body, final_url="https://x.test/")) is None


def test_false_positive_redirect_to_login() -> None:
    m = UsernameModule()
    site = {"name": "X", "url_template": "https://x.test/{u}"}
    assert m._evaluate(site, "alice", "https://x.test/alice", _fake_res(text="x" * 500, final_url="https://x.test/login")) is None


def test_per_site_presence_marker() -> None:
    m = UsernameModule()
    site = {"name": "X", "url_template": "https://x.test/{u}", "presence_str": "data-profile-id"}
    body = "<html>" + "x" * 500 + "</html>"
    assert m._evaluate(site, "alice", "https://x.test/alice", _fake_res(text=body, final_url="https://x.test/alice")) is None
    body2 = "<html data-profile-id='1'>" + "x" * 500 + "</html>"
    assert m._evaluate(site, "alice", "https://x.test/alice", _fake_res(text=body2, final_url="https://x.test/alice")) is not None


@pytest.mark.asyncio
async def test_stub_mode_returns_fixture_offline() -> None:
    from app.core import state

    reg = ToolRegistry().discover()
    runner = TaskRunner()
    prev = state.settings.stub_mode
    state.settings.stub_mode = True
    try:
        res = await runner.run_module(reg.get("username"), Selector(type="username", value="alice"))
    finally:
        state.settings.stub_mode = prev
    assert res.status == "ok"
    assert len(res.findings) >= 1
    assert all(f.confidence in ("verified", "unverified") for f in res.findings)


@pytest.mark.asyncio
async def test_kill_switch_short_circuits() -> None:
    reg = ToolRegistry().discover()
    runner = TaskRunner()
    runner.kill()
    try:
        res = await runner.run_module(reg.get("username"), Selector(type="username", value="alice"))
    finally:
        runner.reset_kill()
    assert res.status == "killed"
    assert res.findings == []


@pytest.mark.asyncio
async def test_unsupported_selector_type() -> None:
    reg = ToolRegistry().discover()
    runner = TaskRunner()
    res = await runner.run_module(reg.get("username"), Selector(type="email", value="a@b.com"))
    assert res.status == "unsupported"
