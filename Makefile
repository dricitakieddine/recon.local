# recon.local
.PHONY: help dev test seed up down build lint clean

help:
	@echo "recon.local"
	@echo "  make dev      - run api + web locally (no docker)"
	@echo "  make test     - run backend pytest suite"
	@echo "  make seed     - load 3 demo cases"
	@echo "  make up       - docker compose up (build)"
	@echo "  make down     - docker compose down"
	@echo "  make build    - build web + api"

API_VENV = api/.venv
API_PY = $(API_VENV)/bin/python
WEB = web

dev:
	@./scripts/dev.sh

kill:
	@-kill `cat /tmp/recon-api.pid 2>/dev/null` 2>/dev/null || true
	@-kill `cat /tmp/recon-web.pid 2>/dev/null` 2>/dev/null || true

test:
	cd api && PYBIN=$$(if [ -x ../.venv/bin/python ]; then echo ../.venv/bin/python; elif [ -x .venv/bin/python ]; then echo .venv/bin/python; else command -v python; fi); $$PYBIN -m pytest

seed:
	cd api && PYBIN=$$(if [ -x ../.venv/bin/python ]; then echo ../.venv/bin/python; elif [ -x .venv/bin/python ]; then echo .venv/bin/python; else command -v python; fi); $$PYBIN -m app.data.seed

up:
	docker compose up --build

down:
	docker compose down

build:
	cd web && npm run build
	cd api && . .venv/bin/activate && python -m compileall app

lint:
	cd web && npx tsc --noEmit

clean:
	rm -rf web/.next web/node_modules api/.venv api/__pycache__
