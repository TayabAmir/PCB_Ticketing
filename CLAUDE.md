# PCB Digital Ticketing

Multi-venue ticketing system with a Gaddafi Stadium reference profile and a fictional Riverbend fixture. Fans buy tickets, get signed QR tickets, gate staff scan them on a phone, PCB staff run an admin dashboard. It is a **speculative prototype built to pitch to PCB** (no PCB contact yet). Call it "a prototype made for PCB"; never say PCB approved or uses it. Original PRD: `doc.md` (second half is a duplicated copy; ignore it).

## Current strategy
- **Send PCB a recorded video first** (3-5 min). Script and shot list: `docs/video-script.md`. Plan: `docs/demo-plan.md`. Pitch/crowd plan: `docs/sale-day-crowd-plan.md`.
- Live demo, public hosting, trust pages (terms/privacy/refunds/help), Urdu and a waiting-room demo only if PCB invites us.
- **Near-$0 budget**: free tiers only; paid items (Cloudflare waiting room, live payment gateways) are shown as slides, not bought.
- Demo uses **fake data only** (fake names, `@example.com`, fake CNICs, simulated payments).
- Must be designed to survive 1-2 lakh+ users at a famous match on-sale.
- Vendors stay swappable: prefer what PCB already uses (TCS tickets, Cloudflare, JazzCash/Easypaisa/cards), behind provider interfaces.

## Stack and layout
- `backend/`: FastAPI, SQLAlchemy 2, Alembic, Postgres, Redis, Celery. Python 3.9 in `backend/.venv` (use `.venv/bin/python`, plain `python` does not exist).
- `web/`: Next.js 15, React 19, TypeScript. Customer site plus `/admin` and `/gate` (phone QR scanner, uses jsQR). `/api` is rewritten to the API on :8000.
- `scanner/`, `infra/`: scanner and infra scaffolding. `docker-compose.yml`: Postgres (:5433), Redis (:6380), Mailpit.
- Key backend files: `app/routers.py` (API incl. admin demo endpoints), `app/services.py` (reserve/booking), `app/payments/` (provider interface, methods, routes), `app/tickets.py`, `app/qr.py` (signed QR), `app/gates.py`, `app/reports.py`, `app/seed.py` + `app/demo_data.py` (sample data), `app/config.py`.

## Run it
```bash
docker compose up -d                      # postgres, redis, mailpit
cd backend && .venv/bin/uvicorn app.main:app --port 8000   # restart after backend changes
cd web && npm run dev                      # :3000
```
- `backend/.env` (gitignored) has `ENV=dev`, `DEMO_MODE=true`.
- Reseed: admin page **Reset demo data** button (about 20 s), or `.venv/bin/python -m app.seed --reset`.
- Logins (password `password123`): `admin@example.com`, `fan@example.com`, `gate10@example.com` (Gate 10 operator, assigned to Pakistan v India).
- Type check web: `cd web && npm run lint` (tsc). If tsc complains after deleting pages, remove stale `.next/types`.

## Tests
```bash
cd backend && TEST_DATABASE_URL=postgresql+psycopg://pcb:pcb@localhost:5433/pcb_test .venv/bin/pytest
```
Full suite takes about 6 minutes (99 passing at last full run, including `tests/test_seats.py`). `tests/conftest.py` forces `DEMO_MODE=false`.

## Concepts worth knowing
- **DEMO_MODE**: allows the mock payment provider in "production", shows a demo banner, enables `/admin/demo/reset`, `/admin/demo/sale-in-a-minute`, `/admin/demo/crowd-entering`, and keeps seeded operator gates "online" in `live()`.
- **Payments**: `create_checkout(booking_id, amount, method=None)`; methods from `PAYMENT_METHODS` setting (card, jazzcash, easypaisa, raast); card details are never sent or stored. Mock checkout at `/mock-checkout/[ref]?m=<method>`.
- **Correctness rules**: atomic inventory reservation (no overselling), reservation expiry sweeper, idempotent payments/webhooks, atomic single-use ticket redemption, signed QR tokens.
- **Assigned seating** (`app/seating.py`): each stand is split into blocks of about 300 seats (front tier A, back tier B), rows lettered (no I/O). This is the default layout. Venue profiles can also supply explicit blocks and rows, stored on the enclosure. Seat id `A2-F-12`. `seat_holds` table with unique (inventory_id, seat) stops double booking; holds are deleted on expiry/cancel/refund; `Ticket.seat` is set on confirm. Bookings without seats get seats picked automatically. Web: `StadiumMap` zooms/rotates into a stand and shows blocks, `SeatPicker` shows one block (drag/scroll to pan, +/- zoom). API: `GET /event-days/{day}/stands/{code}/seats`.
- **Admin match filter**: shared `useMatchFilter`/`MatchFilter` in `web/components/admin.tsx`, backend `event_id` filter via `_event_bookings` in `reports.py`.
- **Bulk demo data** uses PostgreSQL COPY (`_bulk` in `demo_data.py`); refunds/pending/failed payments go through real service code.

## Working rules (user preferences)
- **Always show UI options before building UI** (mockups/choices, then build the chosen one). Theme is green/white; stand-level seating map is in scope.
- Explain things in simple words; keep answers short.
- Git: commit and push as `TayabAmir` to `git@github-tayabamir:TayabAmir/PCB_Ticketing` (branch `main`). Only commit when asked.
- Browser interactions in the shared pane change dev data; reseed before recording.

## Status and what is left
Done: demo mode, sample data (8 matches), payment method screen, sale-in-a-minute helper, crowd-entering helper, per-match admin filters and overview, video script. QR scan verified on a real iPhone via a Cloudflare quick tunnel (green, then red on duplicate).

Left before recording the video:
1. Fill in prices (setup fee, yearly licence, optional per-ticket fee) in `docs/video-script.md`.
2. Make three plain slides (sale-day failures; load test and waiting-room idea; contact and next step).
3. Check the PDF ticket download in a browser.
4. Re-run the full test suite.
5. Practice run, then **Reset demo data** and record.

## Phone QR test (when needed)
Camera needs https. Download `cloudflared` (Intel Mac binary, `brew install` compiles from source and is slow), then run `cloudflared tunnel --protocol http2 --url http://localhost:3000`; open `<tunnel-url>/gate` in Safari, sign in as `gate10@example.com`, scan a Pakistan v India ticket QR from the laptop. Quick-tunnel API calls are slow on this network (about 20 s); `--protocol http2` worked. Stop the tunnel afterwards.
