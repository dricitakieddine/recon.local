"""FastAPI application factory. Binds 127.0.0.1 by default; no auth."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core import state
from app.core.db import init_db
from app.core.http import close_client
from app.core.runner import get_runner
from app.core.settings import AppSettings
from app.core.settings_store import load_persisted
from app.routes import cases, exports, image, modules, raw, search, settings as settings_route

API_VERSION = "1.0.0"


@asynccontextmanager
async def lifespan(app: FastAPI):  # noqa: ANN202
    init_db()
    state.load_registry()
    load_persisted()
    state.apply_settings(state.settings)
    get_runner().configure(
        global_concurrency=state.settings.global_concurrency,
        module_concurrency=state.settings.module_concurrency,
        default_timeout=state.settings.module_timeout,
    )
    yield
    await close_client()


def create_app() -> FastAPI:
    app = FastAPI(
        title="recon.local",
        version=API_VERSION,
        description="Mini, professional, self-hosted OSINT workspace. Keyless sources. No auth.",
        lifespan=lifespan,
    )

    import os

    # local-only service; browser talks only to this backend.
    # allow http://localhost:3000 + http://127.0.0.1:3000 + the cloudflared tunnel origin;
    # same-origin /api rewrites don't need CORS. Extra origins via RECON_CORS_ORIGINS (comma-sep).
    default_origins = [
        "http://localhost:3000", "http://127.0.0.1:3000",
        "http://localhost:8000", "http://127.0.0.1:8000",
    ]
    extra = [o.strip() for o in os.environ.get("RECON_CORS_ORIGINS", "").split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=default_origins + extra,
        allow_origin_regex=r"https://.*\.trycloudflare\.com",
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(modules.router)
    app.include_router(search.router)
    app.include_router(cases.router)
    app.include_router(exports.router)
    app.include_router(raw.router)
    app.include_router(settings_route.router)
    app.include_router(image.router)

    @app.get("/api/health", tags=["system"])
    def health() -> dict:
        return {
            "status": "ok",
            "version": API_VERSION,
            "modules": state.registry.keys(),
            "module_count": len(state.registry),
            "kill_engaged": state.kill_event.is_set(),
            "active_modules": get_runner().active_count,
            "stub_mode": state.settings.stub_mode,
        }

    @app.get("/", tags=["system"])
    def root() -> dict:
        return {"service": "recon.local", "docs": "/docs", "health": "/api/health"}

    return app


app = create_app()


def run() -> None:  # console entry
    import uvicorn

    s = AppSettings.from_env()
    uvicorn.run("app.main:app", host=s.host, port=s.port, log_level="info")


if __name__ == "__main__":
    run()
