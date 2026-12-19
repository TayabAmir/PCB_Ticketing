# PCB digital ticketing (MVP)

Gaddafi Stadium pilot. FastAPI backend (`backend/`), Next.js web app (`web/`: fan site, admin, gate scanner at `/gate`).

## Integrated Azure deployment

The PCB site uses the TypeScript Tickets service for fixture and availability reads and the Orders service for fan booking history. FastAPI and PostgreSQL own checkout, payment, assigned seats and gate admission. The private services use MongoDB and NATS Streaming. The local development setup below uses PostgreSQL reads by default.

[Azure deployment, verification and rollback guide](docs/azure-pcb.md)

## Run locally
```bash
docker compose -p pcbticketing up -d db redis mailpit        # Postgres :5433, Redis :6380, Mailpit :8026
cd backend && cp .env.example .env   # sets ENV=dev; without it the API refuses to start with the built-in dev secrets
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head && .venv/bin/python -m app.seed   # demo stands, gates, two matches
.venv/bin/uvicorn app.main:app --port 8000
.venv/bin/celery -A app.celery_app worker -B -l info             # expiry job + async email (optional)
cd ../web && npm install && npm run dev                          # http://localhost:3000
```
Demo logins (password `password123`, dev only): `admin@example.com`, `gate10@example.com` (Gate 10, Test Day 1), `fan@example.com`.

Payments use a mock provider locally (a test checkout page). The Safepay adapter is a stub until sandbox credentials exist.
Tests: `cd backend && TEST_DATABASE_URL=postgresql+psycopg://pcb:pcb@localhost:5433/pcb_test .venv/bin/python -m pytest -q`

## Before production
Set real `JWT_SECRET`, `QR_SECRET`, `WEBHOOK_SECRET`, `CNIC_KEY` (back it up), `CNIC_HASH_KEY`, `ENV=production` (the default; dev needs `ENV=dev`), keep `OFFLINE_MANIFEST_ENABLED` off unless offline gates are needed, a real payment provider, HTTPS (the scanner camera requires it), and real stand capacities and prices (seed values are placeholders).
