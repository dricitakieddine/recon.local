"""Registry discovery + contract tests."""
from __future__ import annotations

import asyncio

import pytest

from app.core.module import Finding, Module, Selector
from app.core.registry import ToolRegistry


class _Dummy(Module):
    key = "dummy"
    name = "Dummy"
    selector_types = ("username",)
    stub_fixture = None

    async def run(self, selector: Selector) -> list[Finding]:
        return [self.finding(category="test", label="x", value=selector.value)]


def test_discovers_all_builtin_modules(registry: ToolRegistry) -> None:
    keys = registry.keys()
    for k in ("username", "email", "domain", "ip", "phone", "image", "metadata"):
        assert k in keys, f"missing module {k}"
    assert len(keys) >= 7


def test_adding_module_requires_one_file(tmp_path) -> None:  # noqa: ANN001
    # write a single new module file into a temp modules package
    pkg = tmp_path / "mymods"
    pkg.mkdir()
    (pkg / "__init__.py").write_text("")
    (pkg / "shiny.py").write_text(
        "from app.core.module import Module, Finding, Selector\n"
        "class Shiny(Module):\n"
        "    key='shiny'\n"
        "    name='Shiny'\n"
        "    selector_types=('username',)\n"
        "    async def run(self, selector):\n"
        "        return [Finding(source='shiny', category='x', label='x', value=selector.value)]\n"
    )
    import sys

    sys.path.insert(0, str(tmp_path))
    try:
        reg = ToolRegistry().discover(package="mymods", path=str(pkg))
    finally:
        sys.path.remove(str(tmp_path))
    assert "shiny" in reg
    m = reg.get("shiny")
    assert m is not None and m.accepts("username") and not m.accepts("email")


def test_register_duplicate_rejected() -> None:
    reg = ToolRegistry()
    reg.register(_Dummy())
    with pytest.raises(ValueError):
        reg.register(_Dummy())


def test_accepts_filters(registry: ToolRegistry) -> None:
    username_mods = {m.key for m in registry.accepts("username")}
    assert "username" in username_mods
    assert "email" not in username_mods
    email_mods = {m.key for m in registry.accepts("email")}
    assert "email" in email_mods
    url_mods = {m.key for m in registry.accepts("url")}
    assert "metadata" in url_mods


def test_every_module_has_stub_fixture(registry: ToolRegistry) -> None:
    from app.core.runner import FIXTURES_DIR

    for m in registry.all():
        name = m.stub_fixture or f"{m.key}.json"
        assert (FIXTURES_DIR / name).exists(), f"missing fixture {name}"


def test_module_run_returns_findings(registry: ToolRegistry) -> None:
    reg = ToolRegistry()
    reg.register(_Dummy())
    m = reg.get("dummy")
    assert m is not None
    out = asyncio.run(m.run(Selector(type="username", value="alice")))
    assert len(out) == 1 and out[0].value == "alice"
