## MVP Product Requirements Document (PRD)

**Version:** 1.0  
**Status:** Initial Product Definition  
**Product Model:** Independent SaaS  
**Initial Venue:** Gaddafi Stadium, Lahore  
**Payment Provider:** Safepay (proposed)  
**Physical Distribution Partner:** TCS (fallback / optional integration)

---

## 1. Product Overview

The PCB Digital Ticketing Platform is a web-based ticketing and stadium admission system designed to modernize cricket ticket purchasing and entry operations in Pakistan.

The platform will allow cricket fans to discover matches, purchase tickets online, receive digital QR-based tickets, and enter Gaddafi Stadium through electronic ticket validation.

PCB administrators will manage matches, ticket inventory, pricing, bookings, payments and stadium attendance through a centralized dashboard.

The product will operate as an independent SaaS platform, with TCS retained as an optional physical ticket distribution and backup partner.

## 2. MVP Objective

Build and demonstrate a complete digital ticketing lifecycle for Gaddafi Stadium, from online ticket discovery and payment to successful stadium entry.

The MVP must demonstrate:

- Online match ticket purchasing.
- Enclosure-based ticket inventory.
- Secure payment processing through Safepay.
- Automatic digital ticket generation.
- QR-based stadium entry.
- Duplicate ticket prevention.
- Centralized administrative management.
- Basic sales and attendance reporting.

## 3. Target Users

### 3.1 Customers

Cricket fans who want to purchase match tickets online and access their tickets digitally.

### 3.2 PCB Administrators

Personnel responsible for managing matches, ticket categories, prices, inventory and bookings.

### 3.3 Gate Operators

Stadium staff responsible for scanning and validating tickets at entry gates.

### 3.4 System Administrators

Personnel responsible for system configuration, access management and technical monitoring.

## 4. MVP Functional Requirements

### FR-01: Match Management

- Create and manage cricket matches.
- Configure match dates and times.
- Associate matches with Gaddafi Stadium.
- Publish and unpublish matches.
- Configure ticket-sale opening and closing times.

### FR-02: Stadium and Inventory Management

- Configure Gaddafi Stadium.
- Define enclosures and ticket categories.
- Configure enclosure capacities.
- Configure ticket prices.
- Track available, reserved and sold inventory.
- Support multiple match days.

### FR-03: Customer Management

- Customer registration and login.
- Customer profile management.
- Booking history.
- Access to purchased tickets.

### FR-04: Ticket Booking

- Browse available matches.
- Select match day and enclosure.
- Select ticket quantity.
- Check real-time inventory.
- Temporarily reserve inventory.
- Apply configurable booking limits.
- Expire unpaid reservations automatically.
- Prevent overselling through transactional inventory management.

### FR-05: Payment Integration

Integrate Safepay as the initial payment provider.

Required capabilities:

- Initiate payment.
- Redirect to or display Safepay checkout.
- Handle successful and failed payments.
- Verify signed payment webhooks.
- Prevent duplicate payment processing.
- Reconcile payments.
- Support refund requests and administrative refund processing.

The production merchant account and settlement arrangement must be approved by PCB.

### FR-06: Digital Ticket Generation

- Generate a unique ticket for each purchased admission.
- Generate a secure QR code.
- Associate tickets with bookings and match dates.
- Display venue and enclosure information.
- Allow customers to access and download tickets.
- Support physical printing where required.

### FR-07: Stadium Gate Validation

Develop an Android-compatible scanner application.

Required capabilities:

- Staff authentication.
- Gate assignment.
- QR scanning.
- Ticket verification.
- Match and date validation.
- Single-use ticket redemption.
- Duplicate-entry rejection.
- Entry history.
- Basic offline contingency procedures.

### FR-08: Administration Dashboard

Provide administrative interfaces for:

- Match management.
- Stadium and enclosure configuration.
- Ticket inventory.
- Pricing.
- Customer bookings.
- Payment monitoring
- Ticket management.
- Refund requests.
- Gate management.
- Sales reports.
- Attendance reports.

### FR-09: Notifications

- Booking confirmation email.
- Payment confirmation.
- Digital ticket delivery.
- Failed payment notification.
- Booking expiration notification.

SMS can be introduced as an additional capability.

## 5. TCS Integration Strategy

TCS will not be a dependency for the primary digital purchasing and admission workflow.

Its potential responsibilities include:

- Physical ticket sales.
- Physical ticket printing.
- Emergency ticket distribution.
- Customer assistance through designated Express Centres.

If integrated, TCS operators must access the same centralized inventory and booking system.

Separate, unsynchronized ticket inventories are not permitted.

Direct TCS API/POS integration is subject to technical and commercial approval.

## 6. Proposed Technical Stack

| Component             | Technology           |
| --------------------- | -------------------- |
| Customer frontend     | Next.js + TypeScript |
| Admin dashboard       | Next.js + TypeScript |
| Backend               | Python + FastAPI     |
| Database              | PostgreSQL           |
| Cache                 | Redis                |
| Background processing | Celery               |
| Payment               | Safepay              |
| QR generation         | Python QR libraries  |
| Gate scanner          | Android application  |
| Infrastructure        | Managed cloud        |
| Deployment            | Docker               |
| CI/CD                 | GitHub Actions       |
| Monitoring            | Prometheus + Grafana |

The initial backend will follow a modular monolithic architecture.

## 7. Initial Database Entities

- Users
- Roles
- Events
- Venues
- Enclosures
- Ticket Categories
- Inventory
- Bookings
- Booking Items
- Payment Transactions
- Tickets
- Ticket Redemptions
- Gates
- Scanners
- Refund Requests
- Audit Logs

Each admission ticket must have an independent unique identifier and redemption status.

## 8. Security Requirements

- Secure authentication and role-based authorization.
- HTTPS for all production communications.
- Secure storage of payment credentials and secrets.
- Signed QR credentials.
- Server-side ticket validation.
- Atomic single-use ticket redemption.
- Payment webhook signature verification.
- Idempotent payment and booking operations.
- Rate limiting and bot protection.
- Administrative audit logs.
- Database backups.
- Protection of customer personal information.

## 9. MVP Exclusions

The following features are outside the initial MVP:

- Other PCB stadiums.
- Native customer iOS application.
- Advanced interactive seating maps.
- Ticket resale marketplace.
- Advanced ticket transfer functionality.
- AI-based fraud detection.
- Loyalty and rewards.
- Franchise-specific ticketing.
- Full TCS integration.
- Advanced dynamic QR codes.
- Multi-venue centralized operations.

## 10. MVP Acceptance Criteria

The MVP will be considered functionally complete when:

1. Administrators can create a match at Gaddafi Stadium.
2. Administrators can configure enclosure capacity and pricing.
3. Customers can browse and purchase tickets online.
4. Inventory cannot be oversold during concurrent bookings.
5. Safepay payments can be initiated and verified.
6. Successful payments result in confirmed bookings.
7. Every confirmed admission has a unique QR ticket.
8. Gate operators can scan and validate tickets.
9. Previously redeemed tickets are rejected.
10. Administrators can monitor sales and attendance.
11. Refund and payment reconciliation workflows can be demonstrated.
12. Critical workflows pass functional, security and load testing.

## 12. Pilot Deployment Strategy

The first deployment will target Gaddafi Stadium only.

The pilot should begin with:

- A controlled number of ticket categories.
- One configured match.
- A limited number of entry gates.
- Trained gate operators.
- Tested scanning devices.
- Backup connectivity and power.
- Existing physical admission procedures retained as a fallback.

The system should undergo simulated high-traffic sales and gate-entry testing before a live event.

## 13. Business Model

The product will operate as a B2B SaaS solution.

Potential revenue:

- Initial implementation fee.
- Annual software licensing.
- Maintenance and support.
- Optional per-ticket technology fee.

The platform owner retains reusable software intellectual property, while PCB controls its event inventory, branding, commercial policies and customer-data arrangements as defined in the agreement.

## 14. Key Dependencies

- PCB authorization and cooperation.
- Gaddafi Stadium layout and enclosure information.
- Official match inventory and pricing.
- Safepay merchant onboarding and production approval.
- Approved payment settlement arrangements.
- Stadium gate and networking access.
- QR scanning hardware.
- TCS cooperation if physical distribution integration is required.

## 15. Product Vision

Establish a scalable, secure and reliable digital ticketing ecosystem for PCB that makes cricket ticket purchasing accessible, reduces unnecessary physical processes, and improves stadium entry operations.

Gaddafi Stadium will serve as the initial pilot environment, with the architecture designed to support additional PCB stadiums and cricket events in future releases.Reconcile payments.

Support refund requests and administrative refund processing.

The production merchant account and settlement arrangement must be approved by PCB.

FR-06: Digital Ticket Generation

Generate a unique ticket for each purchased admission.

Generate a secure QR code.

Associate tickets with bookings and match dates.

Display venue and enclosure information.

Allow customers to access and download tickets.

Support physical printing where required.

FR-07: Stadium Gate Validation

Develop an Android-compatible scanner application.

Required capabilities:

Staff authentication.

Gate assignment.

QR scanning.

Ticket verification.

Match and date validation.

Single-use ticket redemption.

Duplicate-entry rejection.

Entry history.

Basic offline contingency procedures.

FR-08: Administration Dashboard 

Provide administrative interfaces for:

Match management.

Stadium and enclosure configuration.

Ticket inventory.

Pricing.

Customer bookings.

Payment monitoring

Ticket management.

Refund requests.

Gate management.

Sales reports.

Attendance reports.

FR-09: Notifications

Booking confirmation email.

Payment confirmation.

Digital ticket delivery.

Failed payment notification.

Booking expiration notification.

SMS can be introduced as an additional capability.

5. TCS Integration Strategy

TCS will not be a dependency for the primary digital purchasing and admission workflow.

Its potential responsibilities include:

Physical ticket sales.

Physical ticket printing.

Emergency ticket distribution.

Customer assistance through designated Express Centres.

If integrated, TCS operators must access the same centralized inventory and booking system.

Separate, unsynchronized ticket inventories are not permitted.

Direct TCS API/POS integration is subject to technical and commercial approval.

6. Proposed Technical Stack

Component

Technology

Customer frontend

Next.js + TypeScript

Admin dashboard

Next.js + TypeScript

Backend

Python + FastAPI

Database

PostgreSQL

Cache

Redis

Background processing

Celery

Payment

Safepay

QR generation

Python QR libraries

Gate scanner

Android application

Infrastructure

Managed cloud

Deployment

Docker

CI/CD

GitHub Actions

Monitoring

Prometheus + Grafana

The initial backend will follow a modular monolithic architecture.

7. Initial Database Entities

Users

Roles

Events

Venues

Enclosures

Ticket Categories

Inventory

Bookings

Booking Items

Payment Transactions

Tickets

Ticket Redemptions

Gates

Scanners

Refund Requests

Audit Logs

Each admission ticket must have an independent unique identifier and redemption status.

8. Security Requirements

Secure authentication and role-based authorization.

HTTPS for all production communications.

Secure storage of payment credentials and secrets.

Signed QR credentials.

Server-side ticket validation.

Atomic single-use ticket redemption.

Payment webhook signature verification.

Idempotent payment and booking operations.

Rate limiting and bot protection.

Administrative audit logs.

Database backups.

Protection of customer personal information.

9. MVP Exclusions

The following features are outside the initial MVP:

Other PCB stadiums.

Native customer iOS application.

Advanced interactive seating maps.

Ticket resale marketplace.

Advanced ticket transfer functionality.

AI-based fraud detection.

Loyalty and rewards.

Franchise-specific ticketing.

Full TCS integration.

Advanced dynamic QR codes.

Multi-venue centralized operations.

10. MVP Acceptance Criteria

The MVP will be considered functionally complete when:

Administrators can create a match at Gaddafi Stadium.

Administrators can configure enclosure capacity and pricing.

Customers can browse and purchase tickets online.

Inventory cannot be oversold during concurrent bookings.

Safepay payments can be initiated and verified.

Successful payments result in confirmed bookings.

Every confirmed admission has a unique QR ticket.

Gate operators can scan and validate tickets.

Previously redeemed tickets are rejected.

Administrators can monitor sales and attendance.

Refund and payment reconciliation workflows can be demonstrated.

Critical workflows pass functional, security and load testing.

12. Pilot Deployment Strategy

The first deployment will target Gaddafi Stadium only.

The pilot should begin with:

A controlled number of ticket categories.

One configured match.

A limited number of entry gates.

Trained gate operators.

Tested scanning devices.

Backup connectivity and power.

Existing physical admission procedures retained as a fallback.

The system should undergo simulated high-traffic sales and gate-entry testing before a live event.

13. Business Model

The product will operate as a B2B SaaS solution.

Potential revenue:

Initial implementation fee.

Annual software licensing.

Maintenance and support.

Optional per-ticket technology fee.

The platform owner retains reusable software intellectual property, while PCB controls its event inventory, branding, commercial policies and customer-data arrangements as defined in the agreement.

14. Key Dependencies

PCB authorization and cooperation.

Gaddafi Stadium layout and enclosure information.

Official match inventory and pricing.

Safepay merchant onboarding and production approval.

Approved payment settlement arrangements.

Stadium gate and networking access.

QR scanning hardware.

TCS cooperation if physical distribution integration is required.

15. Product Vision

Establish a scalable, secure and reliable digital ticketing ecosystem for PCB that makes cricket ticket purchasing accessible, reduces unnecessary physical processes, and improves stadium entry operations.

Gaddafi Stadium will serve as the initial pilot environment, with the architecture designed to support additional PCB stadiums and cricket events in future releases.