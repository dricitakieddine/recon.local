# recon.local

> **Running on Termux/Android (no Docker)?** → see **[Termux-native](#termux-native-android-no-docker)** below; that's the primary path on this box. Docker is optional. **Build fixes discovered here are in [`FIXES.md`](FIXES.md).**


A **mini, professional, self-hosted OSINT workspace**. Type a selector (username · email · domain · IP · phone · image · URL), get aggregated results from **free, keyless public sources**, and save everything into a **case file** you can export as JSON, CSV, or a printable HTML report (browser print → PDF).

- **Single operator. No auth. Binds `127.0.0.1`.**
- **Zero paid API keys** required to run.
- **Dense, terminal-adjacent** UI; dark by default + light toggle; keyboard nav; `/` focuses search.
- **Honest by design**: every finding shows source URL + fetch time; confidence is a subtle dot (verified / unverified); nothing inferred is presented as fact; raw responses stored truncated to 64 KB; timeouts / 429s / captchas / empty / malformed results are surfaced, not hidden.

---

## Stack

| layer | choice |
|---|---|
| Frontend | Next.js 14 (App Router) + TypeScript + Tailwind + shadcn/ui |
| Backend | Python 3.11 FastAPI, pydantic v2, httpx (async) |
| DB | SQLite via SQLModel (single-user; no Postgres) |
| Queue | in-process asyncio task runner, per-module concurrency caps |
| Container | docker-compose, two services (`web`, `api`), one volume |
| Outbound | **all outbound requests go through the backend only**, never the browser |

---

## Termux-native (Android, no Docker)

```bash
# 1. system deps
pkg update
pkg install -y nodejs-lts python git gh cloudflared jq rust
pkg install -y python-pillow libjpeg-turbo libpng zlib     # Pillow on Android

cd ~/recon.local

# 2. backend env (root .venv) — pinned requirements.txt
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
#   On Android if pydantic-core/Pillow can't fetch a wheel, `pkg install rust`, then:
#   pip install maturin typing_extensions && pip install -r requirements.txt --no-build-isolation

# 3. frontend
cd web && npm install && cd ..

# 4. run both (traps SIGINT, logs to ./logs/)
./scripts/dev.sh
#   web  http://127.0.0.1:3000
#   api  http://127.0.0.1:8000   docs /docs   health /api/health
```

- **Next14 on Android needs SWC-WASM**, applied automatically by `scripts/dev.sh` → `scripts/patch-next-swc.sh`
  (`@next/swc-wasm-nodejs@14.2.33` + `experimental.useWasmBinary`). `npx tsc --noEmit` · `npm run lint` · `npx next build` all exit 0.
- Frontend API base: **`NEXT_PUBLIC_API_BASE`** (default `http://127.0.0.1:8000`, `""`=same-origin via Next `/api` rewrite).
- `make test` runs the pytest suite (uses `.venv` or `api/.venv`).

---

## Quickstart (docker compose, optional)


```bash
cp .env.example .env          # optional; no keys needed
docker compose up             # -> http://localhost:3000
```

- web: `http://localhost:3000`
- api: `http://localhost:8000` (docs at `/docs`, health at `/api/health`)
- one persistent volume `recon-data` (SQLite db + cache)
- bound to `127.0.0.1`; no auth

Target: `docker compose up` → working app at `localhost:3000` in under 3 minutes.

### Optional: seed 3 demo cases

```bash
# inside the api container or a local api shell:
python -m app.data.seed       # or: make seed
```

### Run without docker

```bash
make dev                      # api on :8000, web on :3000
# api deps: cd api && python3.11 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
# web deps: cd web && npm install
```

```bash
make test                     # pytest suite (registry, rate limiter, cache, two modules)
make seed                     # 3 demo cases
make kill                     # stop `make dev`
```

---

## Pages

| route | what |
|---|---|
| `/` | big search bar, selector-type **auto-detect**, module picker chips, **live streaming (SSE)** results per module, per-module skeletons, **add to case** |
| `/case/[id]` | workspace: findings **grouped by category**, **editable notes**, **tag + star**, **timeline**, export JSON/CSV/HTML |
| `/cases` | list, **search**, **archive**, **delete**, create |
| `/tools` | module catalog, **per-module enable toggle**, **rate-limit view** |
| `/about` | what it does, data sources, legal/OPSEC |
| `/settings` | **cache TTLs**, **concurrency**, **proxy string**, **export defaults**, stub mode, clear cache |

## Global kill switch

The **Kill** button (top bar) `POST /api/kill` aborts **all in-flight modules** and blocks new outbound work; `POST /api/kill/reset` re-arms. A search can never crash on kill; modules return `killed`/partial.

## Keyboard

`/` focus search · `Enter` run · `Esc` blur · `g c` cases · `g t` tools · `g ,` settings · `g h` home · `?` about. Full keyboard nav; usable at 1280px, acceptable at 768px.

---

## Architecture

### Module system (`api/app/modules/`)

One file per module implementing a common interface:

```python
from app.core.module import Finding, Module, Selector

class MyModule(Module):
    key = "mymodule"                 # unique; == filename
    name = "My Module"
    description = "..."
    version = "1.0.0"
    selector_types = ("domain",)     # subset of username/email/domain/ip/phone/image/url
    timeout: float | None = None     # hard timeout override (default 15s)
    concurrency: int | None = None   # per-module cap override
    cache_ttl: int | None = None     # cache TTL override (s)
    rate_limit_per_host: float | None = None
    stub_fixture = "mymodule.json"   # offline stub in modules/fixtures/
    source_url = "https://..."

    def accepts(self, selector_type) -> bool: ...
    async def run(self, selector: Selector) -> list[Finding]: ...
```

A `ToolRegistry` **auto-discovers** modules; **adding a module = adding exactly one new file** in `app/modules/`. No other file changes. Modules must never raise for ordinary upstream failures — convert them to findings or omit them; the runner wraps everything anyway.

### Cross-cutting concerns (applied to every module)

1. **Rate limiter** — async token bucket, **per host** + a global bucket (`core/ratelimit.py`).
2. **Response cache** — **SQLite**, keyed by request, **TTL per module** (`core/cache.py`).
3. **Hard timeout** — default **15s**; on expiry a **partial-result finding** is emitted plus whatever was collected (`core/runner.py`).
4. **Per-module concurrency caps** + global cap (asyncio semaphores).
5. **Global kill switch** — cancels in-flight tasks.
6. **Graceful degradation** — timeouts, 429s, captchas, empty results, malformed JSON → findings, never crashes.

### Normalized finding

```json
{ "source", "category", "label", "value", "url", "confidence", "fetched_at", "raw_ref" }
```

`confidence ∈ {verified, unverified}`. Rendered generically; **no per-module UI**. `raw_ref` → `GET /api/raw/{id}`. Raw responses stored **truncated to 64 KB per fetch**. **Show source URL + fetch time on every finding.**

### Modules (v1)

| key | accepts | sources |
|---|---|---|
| `username` | username | existence across **100+ sites** (`data/sites.json`), concurrent, false-positive heuristics |
| `email` | email | MX + SPF + DMARC, Gravatar MD5 probe, keyless breach-source hints |
| `domain` | domain | RDAP/WHOIS, A/AAAA/MX/TXT/NS, **crt.sh** CT, **Wayback CDX** first/last |
| `ip` | ip | RDAP, reverse DNS, ASN/org, port hints via **Shodan InternetDB** (keyless) |
| `phone` | phone | E.164 (libphonenumber), carrier (prefix-based), region, timezone; offline |
| `image` | image | EXIF/GPS, MD5/SHA-256 + perceptual hash, reverse-image deep links |
| `metadata` | url | any URL: HTTP headers, TLS cert subject/issuer, tech fingerprint |

**Every module ships a stub fixture** (`api/app/modules/fixtures/<key>.json`); `RECON_STUB=true` or the Settings toggle returns fixtures with no network — UI is testable offline.

### HTTP API

`GET /api/health` · `GET /api/modules` · `POST /api/modules/{key}/toggle` · `GET /api/detect` · **`GET /api/search` (SSE)** · `POST /api/search` · `POST /api/kill` · `POST /api/kill/reset` · `GET /api/kill/status` · Cases CRUD `GET/POST /api/cases`, `GET/PATCH/DELETE /api/cases/{id}`, findings `POST/PATCH/DELETE /api/cases/{id}/findings…`, notes · `GET /api/raw/{id}` · `GET /api/cases/{id}/export.json|csv|html` · `GET/PATCH /api/settings` · `POST /api/settings/cache/clear` · `POST /api/image/analyze`.

SSE events: `search_start`, `module_start`, `finding`, `module_done`, `notice`, `killed`, `error`, `search_done`, `stream_closed`.

---

## Exports

Per-case **JSON**, **CSV**, **printable HTML report** (browser print → PDF). Report includes **query, timestamp, module list, and a methodology footer**. See `app/routes/exports.py`. Export defaults in `/settings`.

---

## Module authoring guide

1. Create `api/app/modules/<yourkey>.py` defining one `Module` subclass. (Exactly one new file.)
2. `key = "<yourkey>"`; choose `selector_types`.
3. In `async run(selector)`, do your work. **All outbound HTTP goes through `app.core.http.fetch`** (rate-limited, cached, timeout, raw-captured, kill-aware, never raises). Use `app.core.dnsutil` for DNS.
4. Return `list[Finding]`. Use `self.finding(...)`. Set `confidence="verified"` only for facts read directly from an authoritative source; everything else `unverified`. Put inference in `label`, mark `unverified`. Never present inference as fact.
5. Never raise for upstream issues; emit `self.system_finding(...)` or omit. Per-site errors must not kill the rest.
6. Add `api/app/modules/fixtures/<yourkey>.json` (list of finding dicts) for offline stub mode + tests.
7. Stream live: `from app.core.module import emit; emit(finding)`; the runner salvages emitted partials on timeout.
8. Optional class attrs: `timeout`, `concurrency`, `cache_ttl`, `rate_limit_per_host`, `internal_concurrency`, `source_url`, `version`.

Minimal template:

```python
from app.core.http import fetch
from app.core.module import Finding, Module, Selector, emit

class ExampleModule(Module):
    key = "example"
    name = "Example"
    description = "Demo module."
    selector_types = ("domain",)
    stub_fixture = "example.json"

    async def run(self, selector: Selector) -> list[Finding]:
        domain = selector.normalized()
        res = await fetch(f"https://rdap.org/domain/{domain}", module=self.key, timeout=12.0)
        if not res.ok:
            return [self.system_finding("unavailable", res.error or "fetch failed")]
        data = res.json() or {}
        f = self.finding(category="rdap", label="registered name",
                         value=str(data.get("ldhName", domain)),
                         url=f"https://rdap.org/domain/{domain}",
                         confidence="verified", raw_ref=res.raw_ref)
        emit(f)
        return [f]
```

Then `# it's discovered automatically` — no registry edit. `make test`.

---

## OPSEC & correctness

- All outbound requests go through the backend; never from the browser.
- **Raw responses stored truncated to 64 KB per fetch**; source URL + fetch time on every finding.
- **Unverified marking**: anything not directly verified is `unverified`; no inference presented as fact; absence ≠ proof.
- **Timeouts, 429s, captchas, empty results, malformed JSON** handled; never unhandled errors.
- **Global kill switch** aborts all in-flight modules.
- No paid APIs; no auth; local-only. Secrets never logged or exported. See **`LIMITS.md`** for which sources break, which need keys later, and **legal notes**.
- **Not a forensic tool.** Verify independently. **Not legal advice.**

### Non-goals (v1)

Auth, multi-user, Postgres, paid APIs, dark-web, mobile app, ML scoring.

---

## Layout

```
api/
  app/
    main.py
    models.py
    modules/            # one file per module + fixtures/ + data/sites.json
    core/               # module, registry, ratelimit, cache, runner, http, rawstore, dnsutil, detect, settings…
    routes/             # search, cases, modules, settings, raw, exports, image
    data/seed.py
  tests/                # pytest: registry, rate limiter, cache, two modules
  Dockerfile requirements.txt pyproject.toml
web/                    # Next.js 14 app; components/ui (shadcn); app/(pages); lib; hooks
  Dockerfile
docker-compose.yml .env.example Makefile LIMITS.md README.md
```

---

## Live demo

A **temporary Cloudflare quick-tunnel** exposes the local stack publicly (no auth!):

- **URL:** https://coaching-parameter-homeland-opposite.trycloudflare.com
- **Health:** https://coaching-parameter-homeland-opposite.trycloudflare.com/api/health  (HTTP 200, 7 modules)
- Single origin: UI at `/`, API proxied same-origin at `/api/*` (Next rewrite). No second tunnel, no CORS pain.

**This link dies when `cloudflared` / `scripts/dev.sh` stops.** It is a throwaway demo, **not** a hosted service, and **recon.local is no-auth + local-first** — do not paste anything sensitive into a public tunnel.

### Bring the stack back up (incl. a fresh tunnel) after reboot

```bash
cd ~/recon.local
. .venv/bin/activate                 # backend env (root .venv)
./scripts/dev.sh &                   # api :8000 + next dev :3000  -> ./logs/
cloudflared tunnel --url http://127.0.0.1:3000 > logs/tunnel.log 2>&1 &
sleep 15
grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' logs/tunnel.log | head -1   # fresh public URL
```

### Local-only (no public exposure)

```bash
cd ~/recon.local && ./scripts/dev.sh     # http://127.0.0.1:3000  (api http://127.0.0.1:8000)
```
