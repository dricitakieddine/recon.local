# recon.local — single-container image (multi-stage). no tunnel dependency.
# backend python:3.12 + FastAPI; frontend node:20 Next14; one process group.
FROM node:20-alpine AS webbuild
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci || npm install
COPY web ./
ARG NEXT_PUBLIC_API_BASE=""
ARG NEXT_PUBLIC_APP_TOKEN=""
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE \
    NEXT_PUBLIC_APP_TOKEN=$NEXT_PUBLIC_APP_TOKEN \
    NEXT_TELEMETRY_DISABLED=1
# Android patch harmless on linux; ensure swc-wasm present + build
RUN bash /web/../scripts/patch-next-swc.sh 2>/dev/null || true
RUN cd /web && (npm i @next/swc-wasm-nodejs@14.2.33 || true) && npx next build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
    HOST=127.0.0.1 PORT=8000 API_PORT=8000 WEB_PORT=3000 \
    RECON_DATA_DIR=/app/data
# node runtime for `npx next start`
COPY --from=node:20-alpine /usr/local/bin/node /usr/local/bin/node
COPY --from=node:20-alpine /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -sf /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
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

EXPOSE 3000
ENTRYPOINT ["/app/scripts/start-container.sh"]
