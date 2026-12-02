#!/usr/bin/env bash
# Kill the stack + tunnel started by ./scripts/up.sh, by PID file.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for f in "$ROOT/logs/dev.pid" "$ROOT/logs/cloudflared.pid"; do
  if [ -f "$f" ]; then kill "$(cat "$f")" 2>/dev/null || true; rm -f "$f"; fi
done
pkill -f 'next dev' 2>/dev/null || true
pkill -f 'next start' 2>/dev/null || true
pkill -f 'uvicorn app.main' 2>/dev/null || true
pkill -f 'cloudflared tunnel' 2>/dev/null || true
pkill -f 'scripts/dev.sh' 2>/dev/null || true
echo "down."
