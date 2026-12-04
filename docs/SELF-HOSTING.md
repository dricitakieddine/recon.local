# Self-hosting VEYLSINT

The public GitHub Pages build is fully static. This guide is for operators who want the FastAPI backend: server-side modules, SQLite persistence, response caching, per-host rate limiting and the shared-secret gate.

## Requirements

- Python 3.11+
- Node.js 20+ (frontend development)
- Optional: Docker + Docker Compose

## Backend only

```bash
python -m venv .venv
. .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cd api
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- API: <http://127.0.0.1:8000>
- Interactive docs: <http://127.0.0.1:8000/docs>
- Health: <http://127.0.0.1:8000/api/health>

Defaults bind to `127.0.0.1`. Do not expose an unauthenticated backend to the public internet.

## Frontend in server mode

```bash
cd web
npm install
NEXT_PUBLIC_API_BASE= npm run dev
```

With `NEXT_PUBLIC_API_BASE` empty, the browser calls same-origin `/api/*`, and Next rewrites it to `API_INTERNAL_URL` (default `http://127.0.0.1:8000`). This avoids CORS entirely.

For a split deployment, set `NEXT_PUBLIC_API_BASE` to the backend origin and add the frontend origin to CORS.

## Docker

```bash
cp .env.example .env
docker compose up --build
```

- Web: <http://localhost:3000>
- API: <http://localhost:8000>
- One volume for SQLite and the cache.

## Attach a backend to the static site

1. Open **Settings → Optional self-hosted backend**.
2. Enter the backend URL, e.g. `https://intel.example.com`.
3. If the backend sets `APP_TOKEN`, enter the same token.
4. Click **attach**.

The URL and token are stored in that browser's `localStorage`. They are never written into the repository or the static build. The browser engine remains the default; the backend is optional.

## CORS

The backend allows these origins by default:

- `http://localhost:3000`
- `http://127.0.0.1:3000`
- `http://localhost:8000`
- `http://127.0.0.1:8000`
- `https://dricitakieddine.github.io`

Add more with a comma-separated `RECON_CORS_ORIGINS`. A wildcard `https://*.trycloudflare.com` regex is also allowed for temporary tunnels.

## Shared-secret gate

Set `APP_TOKEN` to a long random value. Every `/api/*` request except `/api/health` then requires:

```
Authorization: Bearer <token>
```

SSE clients may use `?token=<token>` because `EventSource` cannot set headers. The frontend reads the token from Settings. Keep the token out of logs, screenshots and exports.

## Data and backups

- SQLite database: `VEYL_DATA_DIR/veylsint.db`
- Cache: `VEYL_DATA_DIR/cache.db`
- Raw responses are truncated to 64 KB per fetch and stored as `raw_ref` records.

Back up the data directory. The static build does not use these files; its workspace lives in the browser.

## Updating

```bash
git pull
cd web && npm install && npm run build
# restart the backend service
```

Run `pytest -q` in `api/` after updating the backend.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `No self-hosted backend is configured` | Settings URL is empty; the browser engine is still active |
| CORS error in console | Add the exact frontend origin to `RECON_CORS_ORIGINS` |
| 401 on `/api/*` | `APP_TOKEN` is set but the token is missing or wrong |
| SSE disconnects | Proxy buffering; disable response buffering for `/api/search` |
| Empty modules | Check `/api/health` and module toggles on `/tools` |
