# recon.local — single-container image (multi-stage). no tunnel dependency.
# backend python:3.12 + FastAPI; frontend node:20 Next14; one process group.
# BOTH stages are glibc (bookworm/slim) — no musl<->glibc node/swc mismatch.
FROM node:20-bookworm-slim AS webbuild
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci || npm install
COPY web ./
ARG NEXT_PUBLIC_API_BASE=""
ARG NEXT_PUBLIC_APP_TOKEN=""
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE \
    NEXT_PUBLIC_APP_TOKEN=$NEXT_PUBLIC_APP_TOKEN \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=460
# native linux SWC (glibc), NOT the musl/android/wasm variants
# derive SWC version from next itself so it can never drift. next@14.2.35 pins
# @next/swc-*@14.2.33 (NOT 14.2.35) -> read next's own optionalDependencies, fallback to version.
RUN npm i "@next/swc-linux-x64-gnu@$(node -p "require('next/package.json').optionalDependencies['@next/swc-linux-x64-gnu'] || require('next/package.json').version")" && npx next build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
    HOST=127.0.0.1 API_PORT=8000 \
    RECON_DATA_DIR=/app/data
# node runtime; npm NOT needed (runtime calls `node node_modules/next/dist/bin/next`).
# bookworm ships node 18.19, which satisfies Next 14. Both stages are glibc.
RUN apt-get update && apt-get install -y --no-install-recommends nodejs ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# backend deps
COPY api/requirements.txt /app/api/requirements.txt
RUN pip install --no-cache-dir -r /app/api/requirements.txt

# backend app
COPY api/app /app/api/app

# frontend (built) + node_modules + public
COPY --from=webbuild /web/.next /app/web/.next
COPY --from=webbuild /web/node_modules /app/web/node_modules
COPY --from=webbuild /web/public /app/web/public
COPY --from=webbuild /web/package.json /app/web/package.json
COPY --from=webbuild /web/next.config.mjs /app/web/next.config.mjs

# match real layout: backend in /app/api, web in /app/web
COPY scripts/start-container.sh /app/scripts/start-container.sh
RUN chmod +x /app/scripts/start-container.sh && mkdir -p /app/data /app/logs

EXPOSE 10000
ENTRYPOINT ["/app/scripts/start-container.sh"]
