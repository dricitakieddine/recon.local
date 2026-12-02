#!/usr/bin/env bash
# Re-apply Next14 SWC patches on Android/Termux (no @next/swc-android-arm64 native pkg).
# Requires: npm install @next/swc-wasm-nodejs@14.2.33  (done by npm install if present in package.json)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB="$ROOT/web"
SWC="$WEB/node_modules/next/dist/build/swc/index.js"

[ -f "$SWC" ] || { echo "next not installed in $WEB"; exit 1; }
( cd "$WEB" && npm ls @next/swc-wasm-nodejs >/dev/null 2>&1 ) || ( cd "$WEB" && npm i @next/swc-wasm-nodejs@14.2.33 )

python3 - "$SWC" <<'PY'
import sys
p=sys.argv[1]; s=open(p).read()
a='let bindings = await import((0, _url.pathToFileURL)(pkgPath).toString());'
b='let bindings = await import(importPath ? (0, _url.pathToFileURL)(pkgPath).toString() : pkgPath);'
if b not in s and a in s: s=s.replace(a,b)
a2='async function loadBindings(useWasmBinary = false) {'
b2='async function loadBindings(useWasmBinary = true) {\n    useWasmBinary = true;'
if 'useWasmBinary = true;' not in s and a2 in s: s=s.replace(a2,b2)
open(p,'w').write(s)
print("patched", p)
PY
