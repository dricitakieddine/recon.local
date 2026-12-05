"""FastAPI application factory for VEYLSINT production backend.

Binds 0.0.0.0 by default so it can be reached on production platforms (Render,
etc.) which inject their own PORT. Strict CORS is enforced: only the GitHub
Pages origin (RECON_CORS_ORIGINS) plus localhost dev origins are allowed.
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.core import state
from app.core.db import init_db
from app.core.http import close_client
from app.core.runner import get_runner
from app.core.settings import AppSettings
from app.core.settings_store import load_persisted
from app.core.security import (
    apply_security_middleware,
    SECURITY_HEADERS,
    ApiKeyConfig,
    ALLOWED_HOSTS,
    validate_outbound_url,
)
from app.routes import cases, exports, image, modules, map as map_route, raw, search, settings as settings_route, cameras as cameras_route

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
        title="VEYLSINT API",
        version=API_VERSION,
        description="VEYLSINT — The World of Open Intelligence. Self-hosted FastAPI backend with keyless OSINT modules.",
        lifespan=lifespan,
    )

    import os

    # --- shared-secret gate for public deploy (no-op when APP_TOKEN unset) ---
    app_token = os.environ.get("APP_TOKEN") or None

    @app.middleware("http")
    async def token_gate(request, call_next):  # noqa: ANN001
        if app_token and request.url.path.startswith("/api/") and request.url.path != "/api/health":
            auth = request.headers.get("authorization", "")
            # accept Bearer header OR ?token= (EventSource/SSE can't set headers)
            query_token = request.query_params.get("token", "")
            if auth != f"Bearer {app_token}" and query_token != app_token:
                return JSONResponse({"detail": "unauthorized"}, status_code=401)
        return await call_next(request)

    # Strict CORS for production: only the GitHub Pages origin plus localhost
    # dev origins. Extra origins via RECON_CORS_ORIGINS (comma-separated).
    default_origins = [
        "http://localhost:3000", "http://127.0.0.1:3000",
        "http://localhost:8000", "http://127.0.0.1:8000",
        "https://dricitakieddine.github.io",
    ]
    extra = [o.strip() for o in os.environ.get("RECON_CORS_ORIGINS", "").split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=default_origins + extra,
        allow_origin_regex=None,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )

    # Apply security middleware (rate limiting, validation, security headers)
    apply_security_middleware(app, state.settings)

    app.include_router(modules.router)
    app.include_router(search.router)
    app.include_router(cases.router)
    app.include_router(exports.router)
    app.include_router(raw.router)
    app.include_router(settings_route.router)
    app.include_router(image.router)
    app.include_router(map_route.router)
    app.include_router(cameras_route.router)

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
        return {"service": "veylsint", "brand": "VEYLSINT", "docs": "/docs", "health": "/api/health"}

    @app.get("/api/security/status", tags=["system"])
    def security_status() -> dict:
        """Publicly safe security configuration (no secret values)."""
        keys = state.api_keys
        return {
            "cors_origins_configured": bool(
                os.environ.get("RECON_CORS_ORIGINS", "")
            ),
            "app_token_configured": bool(os.environ.get("APP_TOKEN")),
            "rate_limiting": {
                "per_host_per_sec": state.settings.rate_per_host,
                "per_host_burst": state.settings.rate_burst,
                "global_per_sec": state.settings.global_rate,
                "global_burst": state.settings.global_burst,
            },
            "cache": {
                "enabled": state.settings.cache_enabled,
                "ttl": state.settings.cache_ttl,
            },
            "providers_configured": keys.to_public_dict(),
            "ssrf_allowlist_size": len(ALLOWED_HOSTS),
            "security_headers": list(SECURITY_HEADERS.keys()),
            "stub_mode": state.settings.stub_mode,
            "kill_engaged": state.kill_event.is_set(),
        }

    return app


app = create_app()


def run() -> None:  # console entry
    import os

    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.environ.get("HOST", os.environ.get("VEYL_HOST", os.environ.get("RECON_HOST", "127.0.0.1"))),
        port=int(os.environ.get("PORT", os.environ.get("VEYL_PORT", os.environ.get("RECON_PORT", "8000")))),
        proxy_headers=True, forwarded_allow_ips="*", log_level="info",
    )


if __name__ == "__main__":
    run()
