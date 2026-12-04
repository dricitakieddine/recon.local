# FIXES.md — breakages found reading the repo on Termux/Android (no Docker)

The project targets Next.js 14 + FastAPI + SQLModel + shadcn/ui and was authored to run in Docker
(`python:3.11`, `node:20`, `@next/swc-linux-*`, `@next/swc-android-arm64`, system `/etc/resolv.conf`, ...).
On **this Android/Termux box with no Docker** several things genuinely break. Below: everything found + what was fixed.

## Frontend (Next.js 14, `web/`)

1. **No native SWC on Android.** `next build`/`next dev` try `@next/swc-android-arm64@14.2.33`, which is **not published** on npm
   (latest `@next/swc-android-arm64` is 13.2.5) -> `404` -> `Failed to load SWC binary for android/arm64`.
   **Fix:** install `@next/swc-wasm-nodejs@14.2.33`, set `experimental.useWasmBinary: true`, and `scripts/patch-next-swc.sh`
   patches `node_modules/next/dist/build/swc/index.js` `loadWasm` to import bare package names + force `useWasmBinary=true`.
   (Patch is on `node_modules`, not tracked; `scripts/dev.sh` re-applies it; `npx next build` then exits 0.)
2. **No ESLint.** scaffold `--no-eslint`, but `npm run lint` = `next lint`. **Fix:** add `eslint@8.57.1`, `eslint-config-next@14.2.35`,
   `.eslintrc.json`, turn off `@typescript-eslint/no-explicit-any`, remove unused vars -> `npm run lint` exits 0.
3. **shadcn v4 mismatch.** `npx shadcn@latest` (v4) needs Tailwind v4 + React 19; project pins Next14 + React18 + Tailwind3.4.
   **Fix:** vendored shadcn/ui (Radix + Tailwind3) components under `components/ui/`, `lib/utils.ts`, `components.json`, `tailwind.config.ts`.
4. **Hardcoded API base + ports.** `NEXT_PUBLIC_API_URL`/`localhost:8000`/`NEXT_PUBLIC_API_URL || http://localhost:8000` scattered.
   **Fix:** single `NEXT_PUBLIC_API_BASE` (default `http://127.0.0.1:8000`, `""` = same-origin), no hardcoded ports; `lib/api.ts`.
5. **Public tunnel / CORS pain.** Browser on another device can't reach `127.0.0.1:8000`.
   **Fix:** Next `rewrites()` proxy `/api/:path*` -> `API_INTERNAL_URL` (default `http://127.0.0.1:8000`); frontend calls same-origin `/api`.
   One public origin (cloudflared) then serves UI + API. Backend CORS allows `http://localhost:3000`, `http://127.0.0.1:3000`, tunnel origin.
6. **`NEXT_PUBLIC_*` are build-time.** Public tunnel needs `NEXT_PUBLIC_API_BASE=""` + rewrite + restart; `next build` bakes it. Rebuild.
7. **`.babelrc` workaround reverted.** With SWC-wasm, remove `.babelrc`; rely on SWC.

## Backend (FastAPI / Python, `api/`)

8. **`pydantic-core` has no Android wheel; Rust needed.** plain `pip install pydantic` fails.
   On this box `pkg install -y rust`, then `pip install -r requirements.txt` into a fresh venv **succeeds** (cached wheels + system libs);
   robust fallback `pip install maturin typing_extensions` + `pip install -r requirements.txt --no-build-isolation`.
9. **`Pillow` can't build on Android.** `pkg install -y python-pillow libjpeg-turbo libpng zlib`. Image module is `_HAVE_PIL`-guarded; Docker uses wheels.
10. **Python version.** Code is 3.11-compatible (`X | None`, `dataclass`, `asyncio`); Docker `python:3.11`. Runs here on 3.13.
11. **DNS without `/etc/resolv.conf`.** Android Termux has no `/etc/resolv.conf`; `dns.asyncresolver.Resolver()` raises `NoResolverConfiguration`.
    **Fix:** `_get_resolver()` never raises; `Resolver(configure=False)` + public resolvers (`1.1.1.1`, `8.8.8.8`, `9.9.9.9`);
    `resolve()` wraps everything + stdlib `getaddrinfo` A/AAAA fallback + returns `[]`. Handles **null MX** (RFC7505 `0 .`).
12. **DB init.** SQLModel `init_db()` `create_all` on startup (`lifespan`); WAL + `busy_timeout`; table `case` reserved -> renamed `cases`.
13. **`app_setting` upsert.** second save hit UNIQUE -> `_upsert`. `module_state` upsert. 
14. **Kill switch thread-safety.** sync route would `task.cancel()` from threadpool -> make `/api/kill`, `/api/kill/reset` `async`. 
15. **asyncio timeout.** wrap `client.request` in `asyncio.wait_for`; `asyncio.TimeoutError`/`httpx.TimeoutException`; never swallow `CancelledError`.
16. **`asyncio.get_event_loop` -> `asyncio.get_running_loop`.**
17. **CORS.** allow `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:8000`, tunnel origin (`RECON_CORS_ORIGINS`, `*.trycloudflare.com`); not credentials. 
18. **Bind.** native `127.0.0.1`; `RECON_HOST`. (Public phase uses cloudflared tunnel, NOT exposing app port.)

## Repo / build

19. **`.gitignore`.** `.venv`, `node_modules`, `.next`, `*.db`, `.env`, `logs/`. 
20. **Root `requirements.txt`.** copied from `api/requirements.txt`, pinned. 
21. **`scripts/dev.sh`.** native Termux runner, traps SIGINT, `./logs/`. 
22. **README** order fixed (Termux-native first, Docker optional). **LICENSE/MIT**, `FIXES.md`.
