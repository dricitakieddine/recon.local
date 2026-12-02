#!/usr/bin/env bash
# Bring up recon.local natively + a fresh Cloudflare quick-tunnel.
# - activate .venv, start ./scripts/dev.sh -> logs/dev.log
# - poll http://127.0.0.1:8000/api/health until 200 (max 30s), exit 1 if not
# - start cloudflared -> logs/tunnel.log, grep trycloudflare URL, print it
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
mkdir -p logs

# activate backend env (root .venv preferred, else api/.venv)
if   [ -f "$ROOT/.venv/bin/activate" ];        then . "$ROOT/.venv/bin/activate";
elif [ -f "$ROOT/api/.venv/bin/activate" ];    then . "$ROOT/api/.venv/bin/activate"; fi

# 1) start dev stack
echo "starting stack -> logs/dev.log"
"$ROOT/scripts/dev.sh" >>"$ROOT/logs/dev.log" 2>&1 &
DEV_PID=$!
echo "$DEV_PID" > "$ROOT/logs/dev.pid"

# 2) poll backend health (max 30s)
CODE="000"
for _ in $(seq 1 60); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/api/health 2>/dev/null || echo 000)
  [ "$CODE" = "200" ] && break
  if ! kill -0 "$DEV_PID" 2>/dev/null; then echo "dev.sh exited early"; kill "$DEV_PID" 2>/dev/null || true; exit 1; fi
  sleep 0.5
done
if [ "$CODE" != "200" ]; then echo "api health never reached 200 (last=$CODE)"; kill "$DEV_PID" 2>/dev/null || true; exit 1; fi
echo "api health 200"

# 3) cloudflared tunnel
: > "$ROOT/logs/tunnel.log"
cloudflared tunnel --url http://127.0.0.1:3000 > "$ROOT/logs/tunnel.log" 2>&1 &
CF_PID=$!
echo "$CF_PID" > "$ROOT/logs/cloudflared.pid"

# 4) poll for trycloudflare URL
URL=""
for _ in $(seq 1 60); do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$ROOT/logs/tunnel.log" | head -n1 || true)
  [ -n "$URL" ] && break
  sleep 0.5
done
if [ -z "$URL" ]; then echo "no trycloudflare URL found in logs/tunnel.log"; exit 1; fi

echo "$URL" > "$ROOT/logs/public.url"
echo "----------------------------------------"
echo "PUBLIC URL: $URL"
echo "health:     $URL/api/health"
echo "local web:  http://127.0.0.1:3000"
echo "local api:  http://127.0.0.1:8000"
echo "(URL changes each run; stops when ./scripts/down.sh)"
