#!/usr/bin/env bash
# single-container entry: uvicorn + `npx next start`, trap SIGTERM kill both, exit when either dies.
set -euo pipefail

APP="${APP_DIR:-/app}"
cd "$APP"

HOST="${HOST:-127.0.0.1}"
API_PORT="${API_PORT:-8000}"            # backend port (\$PORT_API alias honored)
API_PORT="${PORT_API:-$API_PORT}"
WEB_PORT="${WEB_PORT:-${PORT:-3000}}"   # web port; render sets \$PORT
export HOST

mkdir -p "${VEYL_DATA_DIR:-${RECON_DATA_DIR:-$APP/data}}" "$APP/logs"

# pick python (venv in local test; system python in container)
if   [ -x "$APP/.venv/bin/python" ];       then PY="$APP/.venv/bin/python";
elif [ -x "$APP/api/.venv/bin/python" ];   then PY="$APP/api/.venv/bin/python";
else PY="${PYTHON:-python}"; fi

# backend
( cd "$APP/api" && exec "$PY" -m uvicorn app.main:app \
    --host "$HOST" --port "$API_PORT" \
    --proxy-headers --forwarded-allow-ips='*' ) &
BACK=$!

# web (Next production)
( cd "$APP/web" && exec node node_modules/next/dist/bin/next start -p "$WEB_PORT" -H 0.0.0.0 ) &
WEB=$!

shutdown() {
  echo "shutting down..."
  kill "$BACK" "$WEB" 2>/dev/null || true
}
trap shutdown TERM INT EXIT

echo "backend  http://$HOST:$API_PORT"
echo "web      http://0.0.0.0:$WEB_PORT  (proxies /api -> http://$HOST:$API_PORT)"

# exit with whichever dies first
wait -n "$BACK" "$WEB" || true
