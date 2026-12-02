#!/usr/bin/env bash
# recon.local native (Termux/Android, no Docker) dev runner.
# Starts uvicorn on 127.0.0.1:8000 + `next dev -p 3000`, traps SIGINT to kill both, logs to ./logs/.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="$ROOT/api"
WEB_DIR="$ROOT/web"
LOGS="$ROOT/logs"
mkdir -p "$LOGS"

# pick a python env: root .venv (preferred) -> api/.venv -> system
if   [ -x "$ROOT/.venv/bin/python" ];    then PY="$ROOT/.venv/bin/python";
elif [ -x "$API_DIR/.venv/bin/python" ]; then PY="$API_DIR/.venv/bin/python";
else PY="$(command -v python3 || command -v python)"; fi

# optional .env
if [ -f "$ROOT/.env" ]; then set -a; . "$ROOT/.env"; set +a; fi

export RECON_DATA_DIR="${RECON_DATA_DIR:-$ROOT/data}"
mkdir -p "$RECON_DATA_DIR"

API_PID=""
WEB_PID=""
cleanup() {
  echo ""
  echo "stopping..."
  [ -n "$WEB_PID" ] && kill "$WEB_PID" 2>/dev/null || true
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  echo "stopped."
}
trap cleanup INT TERM EXIT

echo "starting api  -> http://127.0.0.1:8000  (logs/api.log)"
( cd "$API_DIR" && "$PY" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 ) \
   >>"$LOGS/api.log" 2>&1 &
API_PID=$!

# apply Android/Termux SWC wasm patch if needed
bash "$ROOT/scripts/patch-next-swc.sh" || true

echo "starting web  -> http://127.0.0.1:3000  (logs/web.log)"
( cd "$WEB_DIR" && npm run dev -- -p 3000 -H 127.0.0.1 ) \
   >>"$LOGS/web.log" 2>&1 &
WEB_PID=$!

echo "Ctrl-C to stop both."
wait
