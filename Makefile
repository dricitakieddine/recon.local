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
	@echo "starting api on 127.0.0.1:8000 and web on 127.0.0.1:3000"
	@(cd api && ../$(API_PY) -m uvicorn app.main:app --host 127.0.0.1 --port 8000 & echo $$! > /tmp/recon-api.pid)
	@(cd web && npm run dev -- --hostname 127.0.0.1 --port 3000 & echo $$! > /tmp/recon-web.pid)
	@echo "api: http://127.0.0.1:8000/docs  web: http://127.0.0.1:3000  (ctrl-c + make kill to stop)"

kill:
	@-kill `cat /tmp/recon-api.pid 2>/dev/null` 2>/dev/null || true
	@-kill `cat /tmp/recon-web.pid 2>/dev/null` 2>/dev/null || true

test:
	cd api && . .venv/bin/activate && pytest

seed:
	cd api && . .venv/bin/activate && python -m app.data.seed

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
