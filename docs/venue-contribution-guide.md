# Contributing stadium profiles across Pakistan

PCB Digital Ticketing is a self-initiated project intended to make cricket ticketing more accessible across Pakistan. Gaddafi Stadium in Lahore is the first reference implementation, not the limit of the project. The goal is to support configurable venues throughout the country. Neither the project nor any proposed venue profile implies PCB approval or a live ticketing partnership.

## Start here

Anyone can contribute, regardless of where they live. Open an issue using the **Venue proposal** template before building a new stadium profile. Search existing issues to avoid duplication.

The city shortlist below is informed by the [PCB's March 2026 PSL venue announcement](https://www.pcb.com.pk/press-release-detail/hbl-psl-11-schedule-unveiled-eight-teams-to-compete-across-six-venues.html). It is a suggested starting point, not a list of supported venues.

| Workstream | Suggested scope | Status |
| --- | --- | --- |
| Lahore | Preserve the reference venue; remove shared-component hardcoding | Validated reference profile |
| Karachi | First additional real-world-inspired venue profile | Proposed, pending shared configuration contract |
| Rawalpindi / Islamabad | Venue profile and city/venue browsing behaviour | Proposed |
| Multan | Venue profile and sample fixtures | Proposed |
| Faisalabad | Venue profile, accessible enclosure selection and mobile layout | Proposed |
| Peshawar | Venue profile and mobile UX testing | Proposed |
| Other cities and regions | Propose a venue, a synthetic fixture or shared platform improvement | Open |

Priorities can change based on contributor interest and maintainer review. Work on a venue does not require physically visiting the venue or accessing its operational systems.

## Venue configuration

The checked-in profiles are the source of enclosure geometry, category presentation and initial seating inventory. Start with the small [Riverbend Oval profile](../backend/app/venue_profiles/riverbend-demo.json). Its names, geometry, prices and capacities are fictional. The [Lahore profile](../backend/app/venue_profiles/gaddafi-lahore.json) carries forward the existing demo map, 17 stands and 16 gates.

| Field | Contract |
| --- | --- |
| `slug`, `name`, `city` | Use a unique lowercase hyphenated slug matching the JSON filename. The database venue ID remains the foreign key for events and gates. |
| `categories` | Map category codes to display labels and six-digit hex colours. Every enclosure references a declared category. |
| `enclosures` | Supply a venue-scoped code, name, category, physical capacity, demo price in PKR and optional gate number. One gate can serve multiple stands. |
| `blocks` | Optional per enclosure. Each block has a unique uppercase alphanumeric code, zero-based tier and column, and ordered row labels mapped to positive seat counts. Block positions must be unique and row counts must sum to capacity. Omitting blocks preserves the capacity-based seat layout used in Lahore. |
| `arc`, `strips`, `annotations` | Optional presentation geometry. Start and end angles are clockwise degrees from the top. A span crossing north may end above 360°. Stand and entrance arcs must be disjoint. Annotations can overlay the outer or gallery band. |

From `backend/` with the development environment active, run `python -m pytest -q tests/test_venue_profiles.py` to validate the examples and cross-venue booking behaviour. The [Pydantic models](../backend/app/venues.py) define the contract and reject unknown fields.

### Provision and try a venue

1. Add the profile under `backend/app/venue_profiles/` and restart the API after deploying it. Apply `alembic upgrade head` before starting the new application version.
2. For a local demo, run `python -m app.seed`. An existing seeded Lahore installation gains Riverbend's fixture on the next seed run. A fresh demo includes both venues. Select **Riverbend Oval, Demo City** under **Fixtures** and open its exhibition match.
3. For another checked-in profile, an administrator can send `POST /api/admin/venue-profiles/{slug}`. It creates the venue, enclosures, physical seat layouts and gates in one transaction. A repeat request returns HTTP 409. Use **Admin → Matches → New match** to choose the venue and set quantities and prices for the match days.
4. Check `GET /api/events/{id}/venue-map` for the event's map. An unprofiled venue returns JSON `null`. The purchase screen offers a list when geometry is missing or enclosure codes are ambiguous. It requests seats by day and inventory ID. The existing stand-code seat endpoint still works.

Provisioning copies physical seating into the database. Editing a JSON file later can change presentation, but existing capacities, seat labels, bookings and event-day prices retain their stored values. Apply deliberate data migrations for changes to live inventory. Before rolling back this feature on an installation with custom blocks, preserve the layout data and stop sales for affected events. Older application versions can only interpret the capacity-based layout.

## Phase 2: propose individual stadiums

Once the contract is agreed, contributors can independently propose configurations.

For each proposal, include:

- Venue name, city/region, stable slug and source provenance.
- A list of publicly documented enclosures or a clearly labeled synthetic reference layout.
- A description of how the UI will represent venue geometry and accessible alternatives.
- Demo ticket categories and prices, explicitly fictional unless independently verified.
- Test-only match fixtures, inventory, seat labels and operator assignments sufficient to test the flow.
- Known uncertainties, assumptions and limitations.

Use public material you have permission to reproduce. If capacities, labels or layout geometry cannot be verified, use fictional demo values and mark them as such. Do not collect nonpublic operational information, restricted plans, real identities, payment details, access credentials or staff schedules. Do not imply a venue is integrated with its live ticketing system.

## Phase 3: test each contribution

A stadium profile is ready for maintainers to review when:

- The existing Lahore reference continues to work.
- The new venue can be selected and its fictional fixture displayed.
- Enclosures and available seats correspond to its validated configuration; a missing visual map does not prevent booking.
- A booking, mock payment, ticket download and appropriate admission validation can be demonstrated with the new venue's own test data.
- Seat IDs and inventory remain isolated between events and venues, even where display labels overlap.
- Staff authorization remains scoped to the intended event/venue; a wrong-event ticket is rejected without modifying its admission state.
- Mobile and keyboard navigation are checked.
- The PR explains the source/permissions for assets, demo assumptions, and validation actually run.

Do not claim acceptance in a real stadium, multi-venue production readiness, or actual adoption from a passing demo test. Reuse the shared schema and renderer for new profiles.

## Shared contributions beyond venue profiles

- Multi-city fixture filtering, venue search and accessible display.
- Reusable stadium configuration and validation tooling.
- Localisation and accessibility, including Urdu language support where appropriate.
- Inventory, booking, refund, and duplicate admission tests across venues.
- Admin reporting filters and staff assignment isolation.
- Deployment documentation, CI, load testing and security hardening.

Refer to [CONTRIBUTING.md](../CONTRIBUTING.md) for development and testing guidance and [SECURITY.md](../SECURITY.md) for vulnerability reporting.

## Maintainer note

The original product requirements, demo plans and any project-specific agent instructions may describe a Lahore-only reference MVP. Keep historical implementation details accurate while updating scope statements in those files when implementing the multi-venue framework. Do not replace newer application code or documentation blindly with an earlier snapshot.
