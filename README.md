# VEYLSINT

> **THE WORLD OF OPEN INTELLIGENCE**
>
> A static-first, keyless OSINT workstation. Investigate domains, IPs, emails, usernames, phones, breaches and public records with real public sources — no account, no API key, no upload.

**Live site:** <https://dricitakieddine.github.io/veylsint/>

---

## What this is

VEYLSINT is a professional intelligence workspace built around one rule: **never fabricate a result.** Every finding keeps its source name, source URL, fetch time and a confidence marker. Sources that are unavailable are reported as unavailable. A missing result is never presented as proof of absence.

The public site is a **Next.js static export** hosted on GitHub Pages. It runs a browser-native keyless engine and stores investigations, cases, notes and preferences in `localStorage`. The original **FastAPI + SQLite backend** is preserved in `api/` for self-hosting and can be attached at runtime from Settings.

- **No account.**
- **No API key required.**
- **No query is uploaded to VEYLSINT.** Each keyless source receives the selector directly from your browser.
- **Honest confidence.** `verified` means the value was read directly from the named authoritative source. Everything else is `unverified`.

---

## Feature status

| Area | Public GitHub Pages build | Self-hosted FastAPI build |
|---|---|---|
| Domain, IP, email, username, phone, URL, people, public data | ✅ Browser keyless engine | ✅ Backend modules |
| DNS / RDAP / archives / threat context / geolocation | ✅ CORS-enabled public APIs | ✅ |
| Case files, notes, stars, tags | ✅ `localStorage` | ✅ SQLite |
| Graph, timeline, source report | ✅ Built from collected findings | ✅ |
| JSON / CSV / printable HTML export | ✅ Generated locally | ✅ Server endpoints |
| Image hash + EXIF/GPS | ✅ Local browser analysis | ✅ Backend `/api/image` |
| Breach account enumeration | ⚠️ Manual HIBP link-out; paid API key required for automation | ⚠️ Same limitation |
| Password exposure check | ✅ HIBP Pwned Passwords k-anonymity | ✅ |
| Rate limiting, response cache, kill switch | ❌ Browser engine has per-source timeouts | ✅ Token bucket + SQLite cache |
| Shared-secret gate (`APP_TOKEN`) | ❌ Static site has no server | ✅ |

The static site never pretends to have server-only features. The backend is documented and fully preserved for operators who need them.

---

## Modules

| Module | Route | What it does |
|---|---|---|
| Dashboard | `/` | Workspace metrics, recent runs, source coverage, quick investigations |
| People | `/people` | Public encyclopedic, scholarly, developer and archival search |
| Username | `/username` | GitHub profile facts + manual profile link matrix |
| Email | `/email` | MX, SPF, DMARC, RDAP and a locally computed Gravatar probe |
| Domain | `/domain` | DNS, RDAP, Wayback, OTX passive DNS |
| IP | `/ip` | Geolocation, ASN, reverse DNS, RDAP, Shodan InternetDB |
| Phone | `/phone` | Offline E.164 validation and formatting |
| Social | `/social` | Public handle discovery with explicit manual verification |
| Breach | `/breach` | Authoritative HIBP links + private password range check |
| Public Data | `/public-data` | Wikipedia, Hacker News, OpenAlex, Internet Archive, GitHub repos |
| Image | `/image` | Local SHA-256, dimensions, EXIF/GPS, reverse-image links |
| Workspace | `/search` | Run, stream and inspect an investigation |
| History | `/history` | Local investigation history |
| Graph | `/graph` | Source-attributed evidence graph |
| Reports | `/reports` | Curated cases and exports |
| Case file | `/case?id=…` | Notes, stars, tags, exports |
| Tools | `/tools` | Live source catalog + local hash/password utilities |
| Settings | `/settings` | Theme, motion, local data, optional backend attach |
| About | `/about` | Architecture, honesty model, legal boundary |

---

## Keyless sources

All browser sources below were selected because they return CORS-usable responses to a static page.

| Source | Used for | Selector types |
|---|---|---|
| Cloudflare DNS-over-HTTPS | A, AAAA, MX, TXT, NS, CNAME, CAA, SOA, PTR, SPF, DMARC | domain, email, IP, URL |
| RDAP.net | Registration events, status, nameservers, entities, IP networks | domain, IP, URL |
| Internet Archive | Wayback availability, CDX first/last capture, archive item search | domain, URL, query |
| AlienVault OTX | Public pulses, reputation, passive DNS | domain, IP, URL |
| GitHub REST API | Public profile, repositories, user search | username, name, query |
| ipwho.is | Country, region, city, coordinates, ASN/ISP, security flags | IP |
| Shodan InternetDB | Observed ports, hostnames, CPEs, CVEs, tags | IP |
| Wikipedia API | Encyclopedic search | name, query |
| Hacker News (Algolia) | Public stories and discussion | name, query, username |
| OpenAlex | Authors, works, institutions, citations | name, query |
| HIBP / Pwned Passwords | Manual account links, private password range check | email, password |
| libphonenumber | Offline E.164 validation and formatting | phone |

**Deliberately not included as automated sources:** `crt.sh` (browser request times out), `rdap.org` (CORS), Reddit and urlscan (CORS/403). Where useful, VEYLSINT provides a manual link-out rather than claiming an automated result.

Third-party APIs can change, rate-limit or disappear. The engine reports those conditions instead of inventing data.

---

## Architecture

```
veylsint/
├─ web/                    Next.js 14 App Router frontend
│  ├─ app/                 routes, layout, metadata
│  ├─ components/          shell, consoles, graph, findings, exports
│  ├─ lib/
│  │  ├─ osint.ts          browser keyless engine + source catalog
│  │  ├─ store.ts          localStorage investigations/cases/prefs
│  │  ├─ export.ts         JSON / CSV / printable HTML
│  │  ├─ backend.ts        optional runtime backend connection
│  │  └─ api.ts            FastAPI client (self-hosted mode)
│  └─ next.config.mjs      dual mode: server build + static export
├─ api/                    FastAPI + SQLModel + SQLite backend
│  ├─ app/modules/         one module per selector type
│  ├─ app/routes/          search, cases, exports, settings, image
│  └─ tests/               pytest suite
├─ docs/                   self-hosting, sources, API, deployment
└─ .github/workflows/      CI + GitHub Pages deployment
```

**Static mode:** `GITHUB_PAGES=true` → `output: "export"`, `basePath: /veylsint`, trailing slashes, unoptimized images. No server, no rewrites. Workspace data is local.

**Server mode:** default `next build` + `next start`, proxying `/api/*` to FastAPI. All outbound module requests originate server-side.

---

## Local development

### 1. Frontend only (keyless static engine)

```bash
cd web
npm install
npm run dev
# http://localhost:3000
```

Production checks:

```bash
npm run typecheck
npm run lint
GITHUB_PAGES=true NEXT_PUBLIC_BASE_PATH=/veylsint npm run build
```

### 2. Optional self-hosted backend

Requires Python 3.11+.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
. .venv/bin/activate
pip install -r requirements.txt

cd api
uvicorn app.main:app --host 127.0.0.1 --port 8000
# docs: http://127.0.0.1:8000/docs
# health: http://127.0.0.1:8000/api/health
```

Run the frontend in server mode with the rewrite:

```bash
cd web
NEXT_PUBLIC_API_BASE= npm run dev
# /api is proxied to http://127.0.0.1:8000
```

Or attach a backend to the deployed static site from **Settings → Optional self-hosted backend**. The URL and token are stored in that browser only.

### 3. Docker (optional)

```bash
cp .env.example .env
docker compose up --build
# web: http://localhost:3000
# api: http://localhost:8000
```

---

## Environment configuration

See [`.env.example`](.env.example). No paid keys are required.

| Variable | Purpose |
|---|---|
| `VEYL_HOST` / `VEYL_PORT` | Backend bind address |
| `VEYL_DATA_DIR` | SQLite database and cache directory |
| `NEXT_PUBLIC_API_BASE` | Frontend API base; empty = same-origin `/api` rewrite |
| `API_INTERNAL_URL` | Next rewrite target |
| `RECON_CORS_ORIGINS` | Extra comma-separated CORS origins |
| `RECON_MODULE_TIMEOUT` | Hard timeout per backend module (seconds) |
| `RECON_GLOBAL_CONCURRENCY` / `RECON_MODULE_CONCURRENCY` | Concurrency caps |
| `RECON_RATE_PER_HOST` / `RECON_RATE_BURST` | Per-host token bucket |
| `RECON_GLOBAL_RATE` / `RECON_GLOBAL_BURST` | Global token bucket |
| `RECON_CACHE_ENABLED` / `RECON_CACHE_TTL` | SQLite response cache |
| `APP_TOKEN` | Optional shared-secret gate for a remote backend |
| `NEXT_PUBLIC_APP_TOKEN` | Build-time default token; an in-app value overrides it |

`RECON_*` names are retained for backwards compatibility. `VEYL_*` aliases are supported for host, port and data paths. **Never commit `.env` or a real token.**

---

## API

When self-hosting, interactive docs are at `/docs` and the OpenAPI schema at `/openapi.json`.

Key endpoints:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Status, version, module count |
| `GET` | `/api/modules` | Module catalog and runtime state |
| `POST` | `/api/modules/{key}/toggle` | Enable/disable a module |
| `GET` | `/api/search` | SSE stream of module findings |
| `GET/POST` | `/api/cases` | List/create cases |
| `GET/PATCH/DELETE` | `/api/cases/{id}` | Read/update/delete a case |
| `PATCH` | `/api/cases/{id}/findings/{fid}` | Update a stored finding |
| `GET` | `/api/cases/{id}/export.{json,csv,html}` | Case exports |
| `GET` | `/api/settings` | Runtime settings |
| `PATCH` | `/api/settings` | Update settings |
| `POST` | `/api/settings/cache/clear` | Clear response cache |
| `POST` | `/api/image` | Image analysis (hash/EXIF) |

See [docs/API.md](docs/API.md) for request/response details.

---

## GitHub Pages deployment

The public site is deployed only to GitHub Pages:

1. The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs:
   - frontend dependency install
   - `npm run typecheck`
   - `npm run lint`
   - static build with `GITHUB_PAGES=true` and `NEXT_PUBLIC_BASE_PATH=/veylsint`
   - output validation (`out/index.html`, `out/404.html`, assets)
   - upload and deploy via `actions/deploy-pages`
2. Repository **Settings → Pages → Source** must be **GitHub Actions**.
3. The site is served at `https://dricitakieddine.github.io/veylsint/`.

No Render, Vercel, Netlify or other host is used. `render.yaml` has been removed.

---

## Testing

```bash
# frontend
cd web
npm run typecheck
npm run lint
GITHUB_PAGES=true NEXT_PUBLIC_BASE_PATH=/veylsint npm run build

# backend (requires Python 3.11+)
pip install -r requirements.txt
cd api && pytest -q
```

CI runs the same checks on every push and pull request. Environment limitations are reported honestly in the delivery notes; backend tests are not claimed to have passed locally if Python is unavailable.

---

## Honesty and limitations

- **Verified** = read directly from the named authoritative source.
- **Unverified** = third-party enrichment, search match, inference or manual link.
- No invented confidence percentages, risk scores, breach hits or graph edges.
- Absence of a finding is not proof of absence.
- Public sources can be stale, incomplete, rate-limited or wrong. Verify independently.
- The static build cannot perform server-side rate limiting, caching or secret-gated calls. Use the backend for those.

See [docs/SOURCES.md](docs/SOURCES.md) and [LIMITS.md](LIMITS.md).

---

## Legal and ethical use

VEYLSINT is a research aid, not a people-search product and not a forensic tool.

- Investigate only targets you have a lawful basis and permission to investigate.
- Respect privacy law, data-protection regimes, harassment law and the terms of service of every queried site.
- Do not use VEYLSINT to stalk, dox, harass or discriminate.
- Third-party sources receive your query and may log it outside your control.
- Results may be wrong. Do not act on them without independent verification.
- This is not legal advice.

See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

---

## License

See [LICENSE](LICENSE).
