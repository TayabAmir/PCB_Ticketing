# Security Policy

PCB Digital Ticketing is an independent, community-oriented pre-pilot prototype intended to improve digital ticketing and admission. It is not an official PCB service or an authorized PCB security testing target. Its hosted demo and simulated payment flows are not intended for real customers or live stadium operations.

Community security review is encouraged to improve the project before any presentation or proposed pilot with an event organizer. Nationwide venue development must preserve venue-specific data isolation, operator authorization, and safe admission validation.

## Supported versions

Security reports concerning the current `main` branch are welcome. The project does not currently promise long-term maintenance of historical versions. Review this policy when a versioned release and maintenance plan are established.

## Reporting a vulnerability

Use the repository's [Security and quality tab](https://github.com/TayabAmir/PCB_Ticketing/security) and select **Report a vulnerability** if private vulnerability reporting is enabled.

If that option is unavailable, open a public issue requesting a private security contact **without describing the vulnerability or posting sensitive material**. Wait for the maintainer to provide a suitable private channel before sending details.

Please include, through the private channel:

- A concise summary and affected component or commit.
- The expected and actual security behavior.
- Minimal reproduction steps against a local demo environment using fictional data.
- Potential impact and relevant mitigations, if known.

Do not include real CNICs, names tied to transactions, payment card details, credentials, private keys, access tokens, or production database exports. Redact logs and screenshots.

## Scope and responsible disclosure

- Perform testing only on environments you own or have explicit authorization to test. This project does not authorize security testing of PCB, TCS, other event organizers, or any third-party systems.
- Do not attempt to access other users' accounts or data.
- Do not disrupt public demos, payment systems, stadium operations, or third-party services.
- Stop if testing unexpectedly exposes sensitive information. Report the discovery privately.
- Coordinate public disclosure with the maintainers to allow reasonable time for assessment and remediation.

The maintainers will review reports as resources allow. This policy does not create a bug-bounty program or a guaranteed response timeframe.
