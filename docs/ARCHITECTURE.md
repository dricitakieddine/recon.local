# Architecture

## Two deployment modes

### Static mode (public GitHub Pages)

```
Browser
  ├─ Next.js static export (basePath /veylsint)
  ├─ lib/osint.ts ── CORS fetch ──> public keyless APIs
  └─ localStorage
       ├─ investigations
       ├─ cases + notes/tags/stars
       └─ preferences
```

- No server, no build-time secrets, no upload endpoint.
- Every source request goes directly from the browser to the provider.
- Cases and history are local to one browser profile.
- Exports (JSON/CSV/HTML) are generated client-side.

### Self-hosted mode (FastAPI)

```
Browser ──> Next.js (server) ──rewrite /api──> FastAPI
                                                ├─ module registry
                                                ├─ asyncio runner
                                                ├─ token-bucket rate limiter
                                                ├─ SQLite cache
                                                ├─ SQLite cases/findings
                                                └─ httpx outbound
```

- All outbound requests originate server-side.
- Module timeouts, concurrency caps, caching and the kill switch are enforced by the backend.
- Optional `APP_TOKEN` gate for remote deployments.
- The static frontend can attach a backend at runtime from Settings.

## Frontend structure

| Path | Responsibility |
|---|---|
| `app/layout.tsx` | Metadata, fonts, theme bootstrap, shell |
| `components/app-shell.tsx` | Sidebar, global search, mobile drawer, status |
| `components/investigation-console.tsx` | Selector input, type/source selection, streaming run |
| `components/findings-panel.tsx` | Grouped findings, filter, confidence, source URLs |
| `components/graph-view.tsx` | Source-attributed SVG evidence graph |
| `components/timeline-view.tsx` | Source timing + evidence sequence + source report |
| `lib/osint.ts` | Source catalog and browser engine |
| `lib/store.ts` | localStorage persistence and workspace stats |
| `lib/export.ts` | JSON/CSV/printable HTML generation |
| `lib/backend.ts` | Optional backend URL/token and health test |
| `lib/api.ts` | FastAPI client used in server mode |

## Backend structure

| Path | Responsibility |
|---|---|
| `api/app/main.py` | App factory, CORS, token gate, health |
| `api/app/core/registry.py` | Module discovery |
| `api/app/core/runner.py` | Async execution, timeout, concurrency |
| `api/app/core/ratelimit.py` | Per-host and global token buckets |
| `api/app/core/cache.py` | SQLite response cache |
| `api/app/core/rawstore.py` | Truncated raw response storage |
| `api/app/modules/*.py` | One module per selector type |
| `api/app/routes/*.py` | Search SSE, cases, exports, settings, image |
| `api/app/models.py` | SQLModel tables |

## Data model

- **Investigation (static):** query, type, timestamps, findings, per-source states, notes, status, mode.
- **Case (static and backend):** title, query, selector type, notes, archive flag, findings with notes/tags/stars.
- **Finding:** source, category, label, value, URL, confidence, fetch time, optional note and raw reference.
- **Source state:** key, name, status, count, error, start/finish/duration.

## Static export constraints

- No dynamic route segments (`[id]`) — case and workspace detail use `?id=`.
- No server rewrites in static mode.
- `basePath=/veylsint` and `trailingSlash: true` for GitHub Pages.
- Images are unoptimized.
- `.nojekyll` is shipped so `_next/` is served.
- `404.html` is generated for Pages fallback.

## Security posture

- The public build contains no API keys or tokens.
- Backend credentials live in `.env` (gitignored) or the operator's secret store.
- The optional static-site backend token is stored only in the user's browser.
- Raw upstream content is treated as untrusted data.
- Case exports include a methodology footer and should be reviewed before sharing.
