"""ToolRegistry: auto-discovers OSINT modules in ``app/modules/``.

Adding a module = adding a single new file that defines a :class:`Module`
subclass with a unique ``key``. No other file needs to change.
"""
from __future__ import annotations

import importlib
import inspect
import pkgutil
from pathlib import Path

from .module import Module, SelectorType

MODULES_PACKAGE = "app.modules"


class ToolRegistry:
    def __init__(self) -> None:
        self._modules: dict[str, Module] = {}

    # -- registration -------------------------------------------------------
    def register(self, module: Module) -> Module:
        key = module.key
        if not key or key.startswith("_"):
            raise ValueError(f"invalid module key: {key!r}")
        if key in self._modules:
            raise ValueError(f"duplicate module key: {key!r}")
        self._modules[key] = module
        return module

    def discover(self, package: str = MODULES_PACKAGE, path: str | None = None) -> "ToolRegistry":
        """Import every ``*.py`` in the modules package and register subclasses."""
        pkg = importlib.import_module(package)
        pkg_path = path or (list(pkg.__path__)[0] if pkg.__path__ else None)  # type: ignore[attr-defined]
        if pkg_path is None:
            return self
        for info in sorted(pkgutil.iter_modules([str(Path(pkg_path))]), key=lambda i: i.name):
            if info.name.startswith("_"):
                continue
            module = importlib.import_module(f"{package}.{info.name}")
            for _, obj in inspect.getmembers(module, inspect.isclass):
                if not issubclass(obj, Module) or obj is Module:
                    continue
                if obj.__module__ != module.__name__:
                    continue  # only classes defined in this file
                if not obj.key or obj.key.startswith("_"):
                    continue
                if obj.key in self._modules:
                    continue
                try:
                    self.register(obj())
                except Exception:
                    # a broken module must never take down the whole registry
                    continue
        return self

    # -- access -------------------------------------------------------------
    def get(self, key: str) -> Module | None:
        return self._modules.get(key)

    def all(self) -> list[Module]:
        return [self._modules[k] for k in sorted(self._modules)]

    def keys(self) -> list[str]:
        return sorted(self._modules)

    def accepts(self, selector_type: SelectorType) -> list[Module]:
        return [m for m in self.all() if m.accepts(selector_type)]

    def __len__(self) -> int:
        return len(self._modules)

    def __contains__(self, key: object) -> bool:
        return key in self._modules
