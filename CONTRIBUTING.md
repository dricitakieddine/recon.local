# Contributing

Thanks for helping improve VEYLSINT. The project values honesty over feature count.

## Ground rules

- **Never fabricate data.** No fake sources, fallback results, invented statistics, confidence percentages or graph edges.
- **Attribute everything.** Every finding needs a source name, source URL when available, fetch time and confidence.
- **Report failures.** Timeouts, CORS errors, 403s and rate limits must surface as errors, not empty success.
- **No secrets.** Do not commit `.env`, tokens, keys or captured credentials.
- **Respect the law.** Only contribute sources and workflows that are lawful and consistent with the About/SECURITY pages.

## Development

```bash
cd web
npm install
npm run typecheck
npm run lint
npm run dev
```

Backend:

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cd api && pytest -q
```

## Adding a browser source

1. Add an entry to `SOURCES` in `web/lib/osint.ts`.
2. Verify the endpoint actually returns CORS-usable data from a static page. Document the test.
3. Emit findings through `ctx.emit` using `mk` or `note`.
4. Use `verified` only for values read directly from the authoritative source.
5. Handle 404/429/timeouts explicitly; never return invented rows.
6. Add the source to `docs/SOURCES.md`.
7. Run `npm run typecheck`, `npm run lint` and a static build.

## Adding a backend module

1. Add a file under `api/app/modules/` following the existing module interface.
2. Keep outbound calls server-side.
3. Respect the module timeout and rate limiter.
4. Return normalized findings with source, category, label, value, URL, confidence, fetch time.
5. Add tests under `api/tests/`.
6. Update `docs/API.md` and `docs/SOURCES.md` if behavior changes.

## Pull requests

- Keep changes focused.
- Explain what was tested and what could not be tested.
- Include the exact commands you ran.
- Do not claim a test passed if it was skipped or blocked by the environment.
- Screenshots are welcome for UI changes.

## Code style

- TypeScript strict mode, no unused imports.
- Tailwind utility classes with the existing design tokens.
- Accessible labels for icon-only controls.
- Keyboard support for interactive UI.
- Reduced-motion support for animation.

## License

By contributing you agree that your contribution is licensed under the repository's LICENSE.
