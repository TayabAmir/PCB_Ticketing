# PCB Digital Ticketing

An independent, community-driven initiative to modernize digital cricket ticketing and stadium admission **across Pakistan**. The project aims to make match discovery, assigned-seat booking, digital checkout, QR-based admission, and event management accessible across cricket venues nationwide, through a reusable platform that contributors can adapt to their own cities and stadiums.

**Project status:** Minimum viable product (MVP) / pre-pilot prototype. Gaddafi Stadium, Lahore, is the first reference implementation. Multi-venue configuration and additional stadium integrations are active development goals, not a claim of current nationwide support.

**Independence and affiliation:** This is a self-initiated project. It was not commissioned, requested, approved, or endorsed by the Pakistan Cricket Board (PCB), and is not an official PCB service. The long-term goal is to refine the platform with community contributions and present it to PCB for consideration as a potential solution. No partnership or live adoption is claimed. All demo fixtures, prices, capacities, identities, and transactions are illustrative.

## Project Vision

The project explores how cricket ticketing across Pakistan can become more accessible, convenient, and reliable by complementing existing ticketing and distribution channels with online booking and digital admission.

The goal is to:

- Improve the fan experience with transparent availability, assigned seats, and downloadable digital tickets.
- Help event organizers manage inventory, ticket sales, refunds, and stadium entry from a unified platform.
- Improve reliability and security through automated tests, transparent development, and community review.
- Make the core ticketing, booking, and gate-admission patterns reusable for other stadiums, sports organizations, and event organizers.
- Build a mature, independently evaluated solution that can eventually be demonstrated to PCB for potential adoption.

## Nationwide Stadium Coverage

Gaddafi Stadium is the starting point, not a geographic restriction. The goal is a shared ticketing platform where each stadium has its own venue configuration, enclosure layout, ticket inventory, pricing, match schedule, and admission rules. Core booking, payment, and QR-validation logic should be reusable across venues.

| Area | Project status | Contribution opportunity |
| --- | --- | --- |
| Lahore | Initial reference demo: Gaddafi Stadium | Improve the existing configuration and remove venue-specific assumptions from shared components. |
| Karachi | Proposed | Research publicly documented venue information and implement a validated venue profile once the shared framework is available. |
| Rawalpindi / Islamabad | Proposed | Add a reusable stadium profile, test event filtering, and validate example seat availability. |
| Multan | Proposed | Implement a configurable layout and fictional match fixtures. |
| Faisalabad | Proposed | Help document venue-specific layouts and test accessibility. |
| Peshawar | Proposed | Contribute a venue profile and evaluate mobile ticketing UX. |
| Other cities and regions | Open to proposals | Propose additional venues, including domestic cricket grounds, using verifiable sources and fictional demo data. |

These are proposed contributions, not confirmed supported stadiums, partnerships, or live deployments. The [PCB's March 2026 PSL venue announcement](https://www.pcb.com.pk/press-release-detail/hbl-psl-11-schedule-unveiled-eight-teams-to-compete-across-six-venues.html) provides context for the initial city shortlist; it does not validate any layout, capacity, or integration.

Contributors from anywhere in Pakistan or abroad are welcome. You do not need to live in Lahore or obtain access to an actual stadium to contribute: use the [venue contribution guide](docs/venue-contribution-guide.md), publicly available and appropriately licensed reference material, and synthetic test fixtures. Do not present estimated layouts or capacities as official venue facts.

## Table of Contents

- [Project Vision](#project-vision)
- [Nationwide Stadium Coverage](#nationwide-stadium-coverage)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Getting Started](#getting-started)
- [Demo Accounts and Walkthrough](#demo-accounts-and-walkthrough)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [Testing and Performance](#testing-and-performance)
- [Deployment](#deployment)
- [Security and Production Readiness](#security-and-production-readiness)
- [Project Documentation](#project-documentation)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Key Features

### Fan Portal

- Browse published fixtures, match days, ticket prices, and availability.
- Explore an interactive stadium map, select an enclosure and block, and choose specific seats.
- Reserve seats temporarily while completing checkout; automatically release expired unpaid reservations.
- Register, sign in, and view personal booking history.
- Complete simulated checkout using card, JazzCash, Easypaisa, or Raast payment options.
- Access individual digitally signed QR tickets and download printable PDF tickets.
- Submit refund requests and view booking status.
- Support matches requiring a buyer's name and CNIC, with one ticket per CNIC per match.

### Admin Dashboard

- Create, edit, and publish matches; configure match days and ticket-sale windows.
- Manage ticket inventory, capacities, pricing, bookings, payments, tickets, and refunds.
- Configure gate operators and assign staff to gates and match days.
- Monitor sales, revenue, attendance, entry rates, gate connectivity, and recent scan outcomes.
- Filter reports by match and inspect audit logs through administrative APIs.
- Reset sample data and simulate matchday activity in dedicated demo mode.

### Gate Scanner

- Mobile-friendly, installable web application at `/gate`.
- Scan ticket QR codes using a device camera with a manual-code fallback.
- Authenticate gate staff and validate tickets against their assigned match day.
- Display clear admission or rejection results, including duplicate, invalid, wrong-day, and void tickets.
- Redeem tickets atomically to prevent multiple successful online entries using the same ticket.
- Report gate heartbeat and admission activity to the admin dashboard.

## System Architecture

The platform combines a modular FastAPI backend with optional event-driven read services. PostgreSQL remains the authoritative source for transactional operations, while the private TypeScript services provide derived read models for selected high-volume queries.

```mermaid
flowchart TD
    U["Fans / Admins / Gate operators"] --> W["Next.js web application"]
    W -->|"Same-origin /api requests"| API["FastAPI"]
    API -->|"Authoritative reads and writes"| PG[("PostgreSQL")]
    API -->|"Rate limits / task queue"| R[("Redis")]
    API -->|"Selected reads"| T["Tickets service"]
    API -->|"Booking history"| O["Orders service"]
    PG -->|"Transactional outbox"| L["Projection relay"]
    L -->|"Versioned changes"| T
    L -->|"Versioned changes"| O
    T -->|"Publishes changes"| N["NATS Streaming"]
    O -->|"Publishes changes"| N
    N -->|"Durable consumers"| T
    N -->|"Durable consumers"| O
    T --> MT[("MongoDB: tickets view")]
    O --> MO[("MongoDB: orders view")]
    S["Celery Beat"] --> R
    R --> C["Celery worker"]
    C --> PG
    C --> E["Email delivery"]
```

The diagram shows the integrated deployment, including optional projected reads and background email processing.

| Component | Responsibility |
| --- | --- |
| **Next.js** | Fan portal, administrative dashboard, mobile gate scanner, and same-origin API proxy |
| **FastAPI and PostgreSQL** | Authentication, seat reservations, checkout, payment state, ticket issuance, refunds, admission, and authoritative reporting |
| **Tickets service** | Private read models for match details and match-day availability |
| **Orders service** | Private read model for authenticated customers' booking history |
| **Projection relay and NATS Streaming** | Reliable delivery of committed database changes to versioned read models |
| **Redis and Celery** | Rate limiting, periodic reservation expiration, and optional asynchronous email processing |
| **Caddy** | HTTPS reverse proxy in the Azure deployment |

### Transactional Integrity

1. A fan selects a match day and available seats.
2. The backend creates a temporary booking, locks the selected seats, and updates reserved inventory in a database transaction.
3. A verified payment event confirms the booking and issues one unique ticket per admission.
4. If payment is not completed, the reservation expires and the seats are released.
5. Gate scanning verifies the signed QR token, checks ticket status and match-day eligibility, and atomically redeems an issued ticket.

Database constraints and conditional updates protect against seat conflicts and overselling. Idempotency keys and payment event handling protect against repeated booking requests and duplicate payment webhooks.

### Event-Driven Read Models

PostgreSQL triggers record changes in a transactional outbox. The projection relay delivers versioned snapshots to the private services, which publish through NATS Streaming and persist their MongoDB read models using durable consumers. Pending changes are retained until the required version is readable.

When projection reads are disabled, relevant changes are pending, or a service request fails, the API uses PostgreSQL. Exact seat maps, booking details, checkout and admission always use the authoritative database.

Local development uses PostgreSQL reads by default and does not require MongoDB or NATS Streaming.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js 15, React 19, TypeScript, CSS |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic Settings, Uvicorn |
| Primary database | PostgreSQL 16, Alembic migrations |
| Read services | TypeScript, Node.js, Express, Mongoose, MongoDB 8 |
| Messaging | NATS Streaming |
| Background processing | Celery, Redis 7 |
| Authentication and encryption | JWT, bcrypt, HMAC, Fernet |
| Ticket generation and scanning | python-qrcode, ReportLab, jsQR, browser BarcodeDetector (where available) |
| Development email | Mailpit |
| Testing and CI | pytest, HTTPX, GitHub Actions, TypeScript type checking |
| Infrastructure | Docker, Docker Compose, Caddy, Microsoft Azure VM |

The Docker images and CI use Python 3.12 for the backend, Node.js 22 for the web app, and Node.js 24 for the private services.

## Repository Structure

```text
PCB_Ticketing/
├── .github/workflows/ci.yml  # Tests, migrations, builds and dependency audits
├── backend/
│   ├── app/
│   │   ├── payments/          # Payment providers, webhooks and refunds
│   │   ├── config.py          # Environment settings
│   │   ├── main.py            # FastAPI application
│   │   ├── models.py          # Database models
│   │   ├── routers.py         # Authentication, events and bookings
│   │   ├── services.py        # Reservations and booking lifecycle
│   │   ├── seating.py         # Stand and seat layout logic
│   │   ├── tickets.py         # QR ticket and PDF generation
│   │   ├── gates.py           # Gate assignments and admission
│   │   ├── reports.py         # Administration and reporting
│   │   ├── projection_relay.py # Transactional outbox delivery
│   │   └── tasks.py           # Celery background tasks
│   ├── alembic/               # Database migrations
│   ├── integration/           # Service integration and recovery checks
│   ├── loadtest/              # Repeatable load-test scripts
│   ├── tests/                 # Backend test suite
│   └── .env.example
├── web/
│   ├── app/                   # Fan, checkout, admin and gate pages
│   ├── components/            # Shared UI and stadium map components
│   ├── lib/                   # API client, types and utilities
│   └── public/                # Static assets and web manifests
├── services/
│   └── src/                   # Tickets, Orders and shared messaging code
├── infra/                     # Reverse proxy and environment initializer
├── docs/                      # Deployment, demo and operational plans
├── video/                     # Prototype video recording/editing scripts
├── docker-compose.yml         # Local PostgreSQL, Redis and Mailpit
├── compose.azure.yaml         # Integrated Azure deployment
└── doc.md                     # Product requirements document
```

## Getting Started

### Prerequisites

- Git
- Docker Engine or Docker Desktop with Docker Compose v2
- Python 3.12 (recommended; matches CI and the Docker image)
- Node.js 22 and npm (web application)

The commands below are for Linux, macOS, or Windows Subsystem for Linux (WSL). On native Windows PowerShell, use `Copy-Item .env.example .env` and `.\.venv\Scripts\Activate.ps1` in place of the corresponding Unix commands.

### 1. Clone the repository

```bash
git clone https://github.com/TayabAmir/PCB_Ticketing.git
cd PCB_Ticketing
```

### 2. Start local infrastructure

From the repository root:

```bash
docker compose -p pcbticketing up -d db redis mailpit
docker compose -p pcbticketing exec -T db pg_isready -U pcb
```

Wait until PostgreSQL is accepting connections before applying migrations. This Compose project starts infrastructure only; run the backend and frontend separately.

### 3. Configure the backend and seed sample data

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt

alembic upgrade head
python -m app.seed
```

The example environment sets `ENV=dev` so the local development defaults are accepted. The seed script creates a sample stadium, 17 stands, 16 gates, eight fixtures, staff and fan accounts, and synthetic transaction and attendance data.

To enable demo banners and the administrative demo controls, add the following line to `backend/.env` before starting the API:

```dotenv
DEMO_MODE=true
```

Use only fictional identities and mock payments in this environment.

### 4. Start the API

From `backend/`, with the virtual environment active:

```bash
uvicorn app.main:app --port 8000
```

### 5. Start background processing

Open a second terminal from the repository root:

```bash
cd backend
source .venv/bin/activate
celery -A app.celery_app:celery worker -B -l info
```

Keep this process running to automatically expire stale reservations. Set `EMAIL_ASYNC=true` in the backend environment if email and ticket-generation notifications should be processed by Celery; otherwise emails are handled synchronously. Run the worker and scheduler separately for deployment, as configured in the Azure Compose file.

### 6. Start the web application

Open a third terminal from the repository root:

```bash
cd web
npm ci
npm run dev
```

### Local Services

| Service | Address |
| --- | --- |
| Fan portal | <http://localhost:3000> |
| Admin dashboard | <http://localhost:3000/admin> |
| Gate scanner | <http://localhost:3000/gate> |
| Fan booking history | <http://localhost:3000/account/tickets> |
| FastAPI Swagger documentation (development) | <http://localhost:8000/docs> |
| API health check | <http://localhost:8000/health> |
| PostgreSQL | `localhost:5433` |
| Redis | `localhost:6380` |
| Mailpit inbox | <http://localhost:8026> |
| Mailpit SMTP | `localhost:1026` |

To stop the local database, Redis, and Mailpit without deleting their named database volume:

```bash
docker compose -p pcbticketing down
```

Stop the API, Celery, and frontend processes separately.

## Demo Accounts and Walkthrough

The following credentials are **local development fixtures only**:

| Role | Email | Password |
| --- | --- | --- |
| Fan | `fan@example.com` | `password123` |
| Admin | `admin@example.com` | `password123` |
| Gate operator | `gate10@example.com` | `password123` |

The seeded gate operator is assigned to Gate 10 for the sample Pakistan vs India fixture. Hosted environments require a separate private seed password.

1. Open the fan portal and sign in or create a fictional account.
2. Choose an on-sale fixture, match day, stand, block, and available seat.
3. Complete the mock checkout and open **My Tickets** to view the admission ticket or download its PDF.
4. Sign in as an administrator to view the new booking, payment, and sales report.
5. For a gate test, choose an issued ticket for the operator's assigned match day (or assign an operator to the desired fixture). Scan its QR code at `/gate`, then scan it again to demonstrate duplicate-entry rejection.

Camera access requires a secure context: localhost or HTTPS for remote/mobile devices. The scanner also supports manual entry of the ticket code.

With demo mode enabled, the admin dashboard can simulate sales opening and crowd entry. To restore the sample dataset from a terminal:

```bash
# Development/demo database only — deletes existing sales and matches.
cd backend
source .venv/bin/activate
python -m app.seed --reset
```

## Configuration

Backend settings are loaded from `backend/.env` or environment variables. See [app/config.py](backend/app/config.py) for the full configuration.

| Variable | Local default | Purpose |
| --- | --- | --- |
| `ENV` | `dev` (via example file) | Explicit development mode; the application otherwise defaults to production |
| `DATABASE_URL` | `postgresql+psycopg://pcb:pcb@localhost:5433/pcb` | Authoritative database |
| `REDIS_URL` | `redis://localhost:6380/0` | Rate limiter and Celery broker |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Public site and checkout URLs |
| `RESERVATION_TTL_MINUTES` | `10` | Unpaid reservation lifetime |
| `MAX_TICKETS_PER_BOOKING` | `6` | Standard booking quantity limit (identity-required matches allow one) |
| `EXPIRY_SWEEP_SECONDS` | `30` | Background expiration interval |
| `PAYMENT_PROVIDER` | `mock` | Simulated payment provider |
| `PAYMENT_METHODS` | `card,jazzcash,easypaisa,raast` | Enabled checkout options |
| `DEMO_MODE` | `false` | Enables demo-specific features |
| `DEMO_SEED_PASSWORD` | Unset | Required for seeding a hosted prototype |
| `EMAIL_BACKEND` | `smtp` | SMTP delivery or in-memory capture |
| `EMAIL_ASYNC` | `false` | Enables Celery-backed email dispatch |
| `SMTP_HOST` / `SMTP_PORT` | `localhost` / `1026` | Local Mailpit SMTP configuration |
| `PROJECTION_READS` | `false` | Enables selected MongoDB-backed reads via the private services |
| `TICKETS_URL` / `ORDERS_URL` | Internal Compose service URLs | Private projection service endpoints |
| `PROJECTION_TOKEN` | Unset | Shared authentication token for private service requests |
| `RATE_LIMIT_BACKEND` | `redis` | Request rate limiter |
| `OFFLINE_MANIFEST_ENABLED` | `false` | Opt-in backend support for offline ticket manifests |

The web application uses `API_URL` (default `http://localhost:8000`) to proxy `/api/*` to the backend. Keep production secrets out of version control.

## API Reference

Public-facing application endpoints use the `/api` prefix. Protected endpoints require a valid Bearer JWT and, where applicable, administrator or gate-operator authorization.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | Register a fan account |
| POST | `/api/auth/login` | Authenticate and obtain a token |
| GET | `/api/events` | List published fixtures |
| GET | `/api/events/{event_id}` | Retrieve match details |
| GET | `/api/event-days/{day_id}/availability` | Retrieve enclosure availability |
| GET | `/api/event-days/{day_id}/stands/{code}/seats` | Retrieve exact seat availability |
| POST | `/api/bookings` | Reserve inventory and seats |
| GET | `/api/bookings` | Retrieve the authenticated fan's bookings |
| POST | `/api/bookings/{booking_id}/pay` | Initiate checkout |
| POST | `/api/webhooks/payments` | Process a signed payment event |
| GET | `/api/tickets` | List the fan's tickets |
| GET | `/api/bookings/{booking_id}/tickets.pdf` | Download booking tickets as a PDF |
| POST | `/api/bookings/{booking_id}/refund-request` | Request a refund |
| POST | `/api/gate/scan` | Validate and redeem a QR ticket |
| GET | `/api/admin/reports/sales` | Retrieve sales and revenue reports |
| GET | `/api/admin/live` | Retrieve live admission metrics |
| GET | `/health` | Check API process health |

The API also includes administrative management, reconciliation, audit, and gate-assignment endpoints. Use the development Swagger UI at <http://localhost:8000/docs> for the complete request and response schemas. Interactive API documentation is disabled in production mode.

## Testing and Performance

### Backend Tests

The tests cover booking correctness, seat conflicts, CNIC restrictions, payments, refunds, ticket issuance, gate admission, reports, background tasks, and security-related behavior.

After starting the local infrastructure, create a dedicated test database **once**:

```bash
docker compose -p pcbticketing exec -T db createdb -U pcb pcb_test
```

Run the suite from `backend/`:

```bash
source .venv/bin/activate
TEST_DATABASE_URL=postgresql+psycopg://pcb:pcb@localhost:5433/pcb_test python -m pytest -q
```

Never point `TEST_DATABASE_URL` at a development or production database: the test fixtures reset database tables. Without this variable the suite uses a temporary SQLite database; PostgreSQL is the preferred target for transactional and concurrency coverage.

### Frontend Checks

```bash
cd web
npm ci
npm run lint
npm run build
```

The `lint` script runs the TypeScript compiler in no-emit mode. To type-check and build the private services outside Docker, use Node.js 24:

```bash
cd services
npm ci
npm run build
```

### Load and Integration Testing

The load test exercises browsing, a sudden ticket-sale rush, booking retries, repeated payment webhooks, ticket retrieval, and concurrent duplicate gate scans.

From the repository root, with the development infrastructure and backend virtual environment prepared:

```bash
bash backend/loadtest/run.sh 1500 600 4 20 3000
```

This command uses a disposable `pcb_load` database, four API processes, 20 concurrent clients, 1,500 simulated fans and 600 tickets. Run it only against the intended local infrastructure. The repository's [load-test documentation](backend/loadtest/README.md) records earlier laptop benchmark results and correctness checks; they are not a guarantee of stadium-scale throughput.

The Azure integration checks separately exercise the private read services and SQL fallback during a simulated outage. See the [deployment and recovery guide](docs/azure-pcb.md).

### Continuous Integration

[GitHub Actions](.github/workflows/ci.yml) runs the following jobs on pull requests and pushes to `main`. Open a failed job to see the command and its output.

| Check | What it validates |
| --- | --- |
| `backend` | Runs pytest against PostgreSQL 16, rebuilds the test schema with `alembic upgrade head`, then checks for model drift with `alembic check`. |
| `web` | Type-checks the frontend and builds the production Next.js app. |
| Build Tickets and Orders | Compiles the shared TypeScript project and checks both deployed entry points, `build/tickets.js` and `build/orders.js`. |
| Docker build | Builds one image per Dockerfile. Reproduce a failure from the repository root with `docker build backend`, `docker build web`, or `docker build services`. Tickets and Orders use the same image. |
| Dependency audit (backend) | Run `pip-audit --strict -r backend/requirements.txt` from the repository root. Any reported vulnerability fails the check. |
| Dependency audit (web, services) | Run `npm audit --audit-level=high` in the affected directory to scan its lockfile. High and critical findings fail the check. |

The install jobs cache pip or npm downloads using the corresponding requirements file or lockfile. If `alembic check` reports drift after a successful upgrade, compare the tables and indexes it lists with the migrations and SQLAlchemy metadata. Audit logs list affected packages and advisories. If a scan fails before it produces a report, check the registry or dependency-resolution error in that job's log.

## Deployment

The integrated deployment is defined in [compose.azure.yaml](compose.azure.yaml), with configuration for:

- FastAPI, Next.js, database migrations, projection relay, Celery worker, and scheduler.
- PostgreSQL, Redis, MongoDB, NATS Streaming, and private Tickets and Orders services.
- A loopback-bound preview endpoint and a separate public Caddy HTTPS profile.
- Persistent data volumes, health checks, and generated deployment secrets.

The deployment is designed for an existing Azure Linux VM and TLS certificate volume. Follow the [Azure deployment, verification, and rollback guide](docs/azure-pcb.md) to generate the environment, start the containers, validate the services before cutover, and preserve the rollback path.

The provided hosted configuration is a **demo deployment**: payments are simulated, email is captured in memory rather than delivered, and it is not intended to accept real customer information.

## Security and Production Readiness

The MVP implements the following safeguards:

- JWT authentication, bcrypt password hashing, and role-based access control.
- HMAC-signed QR tokens and atomic online single-use admission.
- Encrypted CNIC storage with keyed hashing for uniqueness checks on identity-required matches.
- Signed mock payment webhooks, event idempotency, and audit logging.
- Redis-backed rate limiting, security headers, and rejection of insecure default production secrets.

These measures do not constitute a production security certification or independent audit.

Before handling real customers:

- Replace all development secrets, including `JWT_SECRET`, `QR_SECRET`, `WEBHOOK_SECRET`, `CNIC_KEY`, `CNIC_HASH_KEY`, and deployment service tokens; securely back up encryption keys.
- Set `ENV=production` and disable `DEMO_MODE`. Remove demo data and accounts and enforce HTTPS.
- Implement, validate, and obtain approval for a real payment provider. The Safepay adapter is currently an unimplemented skeleton, and displayed payment methods are simulations.
- Validate actual stadium layouts, capacities, pricing, match schedules, and ticket-sale policies.
- Configure production notification delivery, monitoring, alerts, backups, and recovery procedures.
- Review privacy, CNIC access and retention, consent, refund policies, accessibility, and applicable compliance requirements.
- Conduct independent security, end-to-end, and target-scale performance testing before a live sale.
- Keep offline manifests disabled unless explicitly required. The backend has manifest and synchronization APIs, but the current web scanner requires connectivity; independent offline scanners can admit duplicates before synchronization.

Compatibility with existing physical ticket distribution, including any potential TCS integration, remains optional future work and would require technical and stakeholder agreement. No live payment, official identity-verification service, or physical distribution partnership is supplied by this repository.

## Project Documentation

| Document | Description |
| --- | --- |
| [Venue contribution guide](docs/venue-contribution-guide.md) | Multi-venue implementation plan, stadium proposal requirements, tests, and acceptance criteria |
| [Product requirements](doc.md) | Original reference MVP scope, use cases, security requirements, and pilot strategy |
| [Azure deployment guide](docs/azure-pcb.md) | Release preparation, verification, recovery, and rollback |
| [Sale-day crowd plan](docs/sale-day-crowd-plan.md) | High-demand ticket-sale and crowd-management planning |
| [Load-test guide](backend/loadtest/README.md) | Test procedure, historical benchmarks, and limitations |
| [Demo plan](docs/demo-plan.md) | Prototype demonstration workflow |
| [Video script](docs/video-script.md) | Recorded demonstration plan |

## Roadmap

The following are proposed community development priorities, not claims of delivered capabilities:

- [ ] Improve contributor onboarding, accessibility, and documentation.
- [ ] Strengthen automated booking-concurrency, admission, projection-recovery, and security tests.
- [ ] Extract the existing Lahore-specific stadium renderer configuration into a validated, reusable venue model.
- [ ] Build venue-selection and city-based fixture discovery, with a safe list-based fallback for venues without a map.
- [ ] Add a second fictional venue as a reference and test event, enclosure, seat, staff, and ticket isolation across venues.
- [ ] Accept community-maintained stadium profiles from Karachi, Rawalpindi/Islamabad, Multan, Faisalabad, Peshawar, and other regions, after validation.
- [ ] Support venue-specific branding and operating policies without duplicating shared booking and admission logic.
- [ ] Complete and validate a real payment-provider integration in a sandbox, subject to applicable approvals.
- [ ] Evaluate safe admission fallback and controlled interoperability with existing physical ticket channels.
- [ ] Conduct independent security, operational, and target-scale performance validation.
- [ ] Present the refined prototype to PCB for feedback and possible pilot consideration.

Community feedback and implementation constraints will guide priorities. A pilot or adoption would only proceed with the relevant organization's agreement.

## Contributing

Developers, testers, designers, security researchers, and cricket enthusiasts from any region are welcome. Contributions may focus on a particular city or stadium, or on shared APIs, accessibility, translations, security, testing, or infrastructure. See the [venue contribution guide](docs/venue-contribution-guide.md) for the proposed framework, stadium additions, and practical acceptance criteria.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) before opening an issue or pull request. Follow the [Security Policy](SECURITY.md) for private vulnerability reporting. See the [Changelog](CHANGELOG.md) for project evolution.

1. Create a focused feature or fix branch.
2. Keep transaction-sensitive operations in the authoritative backend; update migrations and projection behavior when relevant.
3. Add or update tests for changed behavior.
4. Run backend tests, frontend type checking, and the applicable builds.
5. Open a pull request describing the change, validation performed, and any migration or deployment implications.

Do not commit local environment files, credentials, real identity records, customer payment information, or generated load-test results.

## License

The project is intended for open-source collaboration. Its maintainers must finalize and publish the chosen license before granting open-source reuse and redistribution rights. Until a license is published, contact the maintainers for permission. Third-party assets, the PCB name, and branding may be subject to separate rights; no affiliation or trademark permission is implied.
