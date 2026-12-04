# Security policy

## Reporting a vulnerability

Do not open a public issue for a security problem. Contact the maintainer privately through GitHub (`@dricitakieddine`) with:

- affected route or file
- reproduction steps
- impact
- whether it affects the static site, the backend, or both

Please allow reasonable time to investigate before disclosure.

## Secrets

- The public static build **must never contain** API keys, tokens or private credentials.
- The backend reads configuration from environment variables. `.env` files are gitignored.
- `APP_TOKEN` and `NEXT_PUBLIC_APP_TOKEN` are optional. Never commit real values.
- A token entered in the deployed site's Settings is stored only in that browser's `localStorage`.
- If a secret is exposed, rotate it immediately; removing it from the latest commit is not enough because Git history retains it.

## Deployment guidance

- The FastAPI backend binds to `127.0.0.1` by default. Do not expose it publicly without `APP_TOKEN`, TLS and a reverse proxy.
- The public GitHub Pages site is static and has no server-side secrets.
- CORS is restricted to local development origins plus `https://dricitakieddine.github.io`. Add only origins you control.
- Treat all upstream API responses, page text, metadata and raw findings as untrusted data.

## Data handling

- Static workspace data stays in the browser. Clearing site data deletes it permanently.
- Self-hosted cases live in SQLite under `VEYL_DATA_DIR`.
- Raw responses are truncated to 64 KB per fetch.
- Exports may contain sensitive selectors, notes and source links. Review before sharing.

## Abuse

VEYLSINT is intended for authorized, lawful research. Do not use it for stalking, doxxing, harassment, discrimination or any activity that violates privacy law or a queried service's terms.

## Supported versions

The `master` branch is the supported version. Security fixes are applied there.
