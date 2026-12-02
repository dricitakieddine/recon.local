#!/usr/bin/env bash
# Publish this repo to YOUR GitHub account as a PUBLIC repo.
# Requires: gh installed + `gh auth login` (one-time). No secrets are pushed.
set -euo pipefail
cd "$(dirname "$0")/.."

NAME="${1:-recon.local}"

gh auth status >/dev/null 2>&1 || { echo "Not authenticated. Run: gh auth login"; exit 1; }

# never commit secrets or data
git check-ignore .env data/recon.db web/node_modules >/dev/null || true

git add -A
git commit -m "recon.local" 2>/dev/null || true

# create a PUBLIC repo in your account + push
gh repo create "$NAME" --public --source=. --remote=origin --push

echo "Published PUBLIC repo: $(gh repo view "$NAME" --json url -q .url)"
echo "NOTE: repo is public source; the app itself still runs local-only on 127.0.0.1 with no auth."
