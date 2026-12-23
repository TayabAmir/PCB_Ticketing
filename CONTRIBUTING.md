# Contributing to PCB Digital Ticketing

Thank you for your interest in PCB Digital Ticketing. This is an independent, self-initiated project intended to improve the cricket ticketing experience in Pakistan and grow through open-source community contributions. Gaddafi Stadium in Lahore is the initial reference venue, not the only intended venue. The long-term aim is a reusable, nationwide cricket-ticketing platform that can be adapted to stadiums in Karachi, Rawalpindi/Islamabad, Multan, Faisalabad, Peshawar, and other cities, then presented to PCB for potential adoption. The project is not commissioned or endorsed by PCB.

Contributions are welcome in backend correctness, accessibility, testing, documentation, operational reliability, privacy, configurable venue layouts, and reusable ticketing features. Contributions should improve the project for the wider event-ticketing community as well as its initial use case. The platform uses fictional demo data and simulated payments. Do not use real customer or identity information in contributions.

Before contributing code or assets, check the repository's published license (when adopted) and ensure you have the right to contribute the material. If licensing is not yet finalized, discuss the applicable terms with the maintainers before submitting.

## Contribute from any city

You do not need to live in Lahore or visit a stadium. Contributors can work on a city-specific venue proposal or on the shared multi-venue framework, accessibility, translations, validation, tests, or documentation.

For stadium-specific work, follow the [venue contribution guide](docs/venue-contribution-guide.md) and use the Venue proposal issue template. Agree on the configuration contract before implementing several venue profiles in parallel. Use lawful public sources and clearly label illustrative data. Never assume a venue is officially supported until its configuration and end-to-end tests are reviewed.

## Before you start

- Search [existing issues](https://github.com/TayabAmir/PCB_Ticketing/issues) to avoid duplicate work.
- Open a feature proposal before starting a significant architectural or API change.
- For security vulnerabilities, follow [SECURITY.md](SECURITY.md), not the public issue tracker.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Follow [Getting Started](README.md) to install Python 3.12, Node.js 22, Docker Compose, and the local PostgreSQL, Redis, and Mailpit services.

Use a separate branch for your change:

```bash
git clone https://github.com/TayabAmir/PCB_Ticketing.git
cd PCB_Ticketing
git switch -c feature/short-description
```

If you do not have write access, fork the repository and clone your fork instead.

## Engineering guidelines

- Keep reservations, payments, ticket issuance, and gate redemption authoritative in FastAPI and PostgreSQL.
- Preserve transaction boundaries, idempotency, inventory invariants, and the unique seat-hold constraint.
- When adding a database change, include an Alembic migration. Consider whether the transactional outbox or service projections must also change.
- Preserve authorization checks and avoid exposing personal information in logs, error messages, fixtures, or service projections.
- Keep the frontend typed and accessible. Check both desktop and mobile layouts when changing the fan portal or gate scanner.
- For payment changes, use the provider interface and the mock provider in tests. Never include actual card details, CNICs, keys, or production credentials.
- Prefer small, focused changes. Document new configuration, compatibility changes, and operational limitations.
- Avoid hard-coding Gaddafi Stadium, Lahore, or PCB-specific assumptions into reusable components. Scope event inventories, seat IDs, gate assignments, permissions and reports to the correct venue and event. Use venue configuration rather than forking core booking logic, and do not imply official endorsement or access to live systems.

## Validation

Start local PostgreSQL and Redis using the procedure in the README. Create a dedicated test database once:

```bash
docker compose -p pcbticketing exec -T db createdb -U pcb pcb_test
```

Run backend tests from `backend/` with the virtual environment activated:

```bash
TEST_DATABASE_URL=postgresql+psycopg://pcb:pcb@localhost:5433/pcb_test python -m pytest -q
```

**Never use a development or production database as the test database.** Test fixtures reset tables.

For web changes, run from `web/`:

```bash
npm ci
npm run lint
npm run build
```

For private service changes, use Node.js 24 and run from `services/`:

```bash
npm ci
npm run build
```

Use the [Azure integration and recovery guide](docs/azure-pcb.md) for projection changes, and the [load-test guide](backend/loadtest/README.md) for performance-sensitive changes. Run these on a dedicated demo environment, never on a live deployment.

## Pull requests

1. Add tests or explain why no test change is necessary.
2. Update relevant documentation.
3. Review your diff for secrets, personal information, generated files, and unrelated changes.
4. Open a pull request against `main` using the provided template.
5. Describe the problem, proposed fix, and validation actually performed. Mention breaking changes and migration or rollback needs.
6. Respond to review feedback before requesting another review.

A maintainer may request additional validation for changes affecting booking, payment, identity data, or admission.
