# Contributing stadium profiles across Pakistan

PCB Digital Ticketing is a self-initiated project intended to make cricket ticketing more accessible across Pakistan. Gaddafi Stadium in Lahore is the first reference implementation, not the limit of the project. The goal is to support configurable venues throughout the country. Neither the project nor any proposed venue profile implies PCB approval or a live ticketing partnership.

## Start here

Anyone can contribute, regardless of where they live. Open an issue using the **Venue proposal** template before building a new stadium profile. Search existing issues to avoid duplication.

The city shortlist below is informed by the [PCB's March 2026 PSL venue announcement](https://www.pcb.com.pk/press-release-detail/hbl-psl-11-schedule-unveiled-eight-teams-to-compete-across-six-venues.html). It is a suggested starting point, not a list of supported venues.

| Workstream | Suggested scope | Status |
| --- | --- | --- |
| Lahore | Preserve the reference venue; remove shared-component hardcoding | Existing reference implementation; improvement proposed |
| Karachi | First additional real-world-inspired venue profile | Proposed, pending shared configuration contract |
| Rawalpindi / Islamabad | Venue profile and city/venue browsing behaviour | Proposed |
| Multan | Venue profile and sample fixtures | Proposed |
| Faisalabad | Venue profile, accessible enclosure selection and mobile layout | Proposed |
| Peshawar | Venue profile and mobile UX testing | Proposed |
| Other cities and regions | Propose a venue, a synthetic fixture or shared platform improvement | Open |

Priorities can change based on contributor interest and maintainer review. Work on a venue does not require physically visiting the venue or accessing its operational systems.

## Phase 1: establish the shared venue framework

Before adding multiple stadium-specific profiles, agree on the shared configuration contract. In the previously reviewed MVP, the backend already models venues, enclosures, events, inventory and gate assignments, but the stadium map includes a Lahore-specific segment definition. Verify these assumptions against the current branch before making changes.

1. Define a stable venue identifier, display name, city/region, and venue-scoped enclosure identifiers. Use existing database relationships where possible.
2. Decouple display geometry and category presentation from core booking rules. Move venue-specific geometry out of shared map components into an agreed configuration model; provide an accessible list view if no map is available.
3. Ensure public fixture, seat-map and availability reads identify the correct venue. Keep reservation, payment, ticket issuance and redemption authoritative in the backend.
4. Add a second fictional venue with intentionally overlapping stand and seat labels to expose cross-venue bugs.
5. Validate both venue configurations, build the frontend, and run targeted backend and integration tests.

Suggested foundation issue: **Refactor stadium rendering into reusable venue configuration with a second fictional venue**.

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

### Proposed data contract (illustrative)

The exact schema, file paths and data sources are to be agreed in Phase 1; this example is not a format supported by the current application.

```json
{
  "slug": "demo-venue-b",
  "name": "Fictional Cricket Venue B",
  "city": "Demo City",
  "dataStatus": "illustrative",
  "enclosures": [
    {
      "code": "general-a",
      "name": "General A",
      "category": "general",
      "demoCapacity": 40
    }
  ]
}
```

Use synthetic data instead of guessing actual venue capacities. The backend remains authoritative for event-specific price, seat inventory and admission eligibility.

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

Do not claim acceptance in a real stadium, multi-venue production readiness, or actual adoption from a passing demo test. If the shared framework is not yet merged, contribute research or a proposal instead of duplicating it in a stadium-specific fork.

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
