# Changelog

This file tracks notable changes to PCB Digital Ticketing, an independent, community-oriented pre-pilot initiative to improve cricket ticketing in Pakistan. Gaddafi Stadium is the initial reference venue for a proposed nationwide platform. The long-term goal is to add community-maintained stadium configurations, refine the project, and present it to PCB for possible adoption. No official affiliation, commission, or adoption is claimed.

## Unreleased

The following functionality is present in the repository before its first tagged release. This section describes existing source code, not a published release or verified production performance.

### Added

- Fan-facing fixture discovery, enclosure map, block and assigned-seat selection.
- Transactional booking and inventory reservation with expiry, booking limits, and idempotent requests.
- Provider abstraction, simulated checkout, payment webhook processing, and refund workflow.
- Signed individual QR tickets and printable PDF ticket generation.
- Gate scanning web interface, operator assignments, online single-use redemption, and live attendance reporting.
- Administrative match, inventory, booking, payment, refund, ticket, and gate management.
- Optional CNIC-based booking eligibility and uniqueness checks for selected matches.
- PostgreSQL-backed transactional outbox and private Tickets and Orders read services using MongoDB and NATS Streaming, with SQL fallback.
- Docker Compose development infrastructure and integrated Azure VM deployment configuration.
- Backend tests, migration checks, and frontend checks through GitHub Actions, plus local load and service recovery test scripts.

### Known limitations

- Payments are simulated; the Safepay provider is not implemented.
- The current web gate scanner requires connectivity. Offline manifest and synchronization support exists in the API but is not a complete offline client.
- Demo fixtures, capacities, pricing and identities are fictional or illustrative.
- Hosted demo email is captured rather than delivered.
- Production-scale capacity, operational readiness and external security assessment have not been established.

When a release is actually tagged, move its relevant changes into a versioned heading with the release date, and start a new Unreleased section.
