# GymOS Manager

### One App. Every Gym.

**Universal offline-first gym management software for independent Indian gyms.**

Created by **Nihal Arfain Ahmed**, an independent developer. GymOS Manager brings memberships, attendance, manually recorded payments, renewals and outstanding fees into a configurable local Windows application.

**GymOS Free Edition — public download preparation.** Core gym management is intended to remain free, without subscriptions, advertising, mandatory cloud accounts, or activation. The latest local QA candidate is 0.1.23. Public installer availability remains pending Windows acceptance. Preview releases, if available, will be labelled unsigned; stable releases require trusted publisher verification.

**[Free download & release status](https://github.com/Nihal786007/GymOS-Showcase/releases)** · [Report a bug or suggest a feature](https://github.com/Nihal786007/GymOS-Showcase/issues) · [Developer profile](https://github.com/Nihal786007)

### Installing and updating

- Target platform: Windows x64. The desktop installer bundles the runtime; Node.js and a terminal are not needed by gym owners. Exact supported Windows versions will be confirmed during protected-device acceptance.
- Open the Releases page to check availability. If an unsigned preview is published, use fictional records only. Verify the published SHA-256. If Windows blocks Setup, stop and contact the developer; leave security protections enabled.
- Open GymOS from the desktop shortcut and create your gym and private owner credentials. Keep recovery codes privately.
- GymOS stores core records locally, outside installation files. Create a backup before updating, retain a copy on another device, and close GymOS before installing an approved update. Never replace your active database with an empty file.
- Stable updates will require trusted publisher verification. Automatic installation is disabled during unsigned QA. The releases page is the source of release notes and availability.
- Do not include member details, phone numbers, payments, databases, passwords or recovery codes in GitHub issues. A private backup contains sensitive data.

The 0.1.23 source checkpoint passed 156 automated regression tests. The 0.1.8 QA evidence below is historical. No customer adoption, paid sales, production certification or university endorsement is claimed.

This repository includes the portfolio showcase and a cleaned, MIT-licensed GymOS 0.1.20 source snapshot. The original private working repository and its history were not published. No actual customer records or installer are included.

**[Browse the open source](source/) · [MIT license](source/LICENSE).** Developers can access the historical source snapshot through GitHub. [Build and test instructions](source/README.md) cover `npm ci`, `npm test`, and `npm run build` on Windows x64 with Node.js 24.18.0.

## Start here

1. [Product story](PORTFOLIO-STORY.md): why a delayed renewal became a software project.
2. [Screenshots](#screenshots--fictional-development-data): see fictional gym branding, offers and a membership quote.
3. [Demonstration access](#demonstration-access): try the separate browser demo if you have access, using sample data only. For an evidence-only review, see [verification and limits](VERIFICATION.md).

## The problem

My friend and I had trained at a local gym for a month. When I came to pay for my renewal, the owner was away; when he was there, I wasn't. It took 15 days to line up. The delay gave me a clear product question: could a gym owner tell what was still due and follow up without waiting for the member to walk in?

GymOS puts collections first. An owner can see what a member owes, record a partial payment without losing track of the balance, and open a prefilled WhatsApp reminder to review and send manually. Membership plans and attendance live alongside that workflow; the core Windows app keeps its records locally.

Independent gym owners need to answer everyday questions: who has an active membership, what has actually been paid, which balances remain due, and who attended today? Internet availability and a recurring cloud subscription should not be prerequisites for recording these facts.

GymOS was built around that operational problem. Each owner configures their own gym identity, plans, payment methods, offers and membership policies instead of relying on one hardcoded gym's rules.

## My contribution

I led product definition and iterative, AI-assisted development. My work included defining owner workflows, refining requirements, testing the application and tracking release risks. This portfolio explains the engineering decisions, evidence and trade-offs behind the product. See [the portfolio story](PORTFOLIO-STORY.md).

## Implemented capabilities

- Gym branding, six theme presets and resumable first-owner setup.
- Member registration, profiles, search, editing, archive and reactivation with retained history.
- Configurable membership plans, exact-day and calendar-based durations, early renewal and offers.
- Separate invoices and receipts, integer-paise amounts, partial payments, advance allocation, refunds and audited corrections.
- Attendance history, duplicate check-in protection and configurable expiry/grace/freeze access rules.
- Collections, outstanding balances, plan-wise invoicing and collections, renewal/expiry, discount and attendance reports, CSV exports and print views.
- Consent-based WhatsApp click-to-chat drafts. The owner reviews and sends manually; opening a chat does not mean delivery.
- Persistent local SQLite, schema migrations, validated full backups and restoration.
- Windows x64 Electron/NSIS packaging with desktop and Start menu shortcuts and a bundled runtime.

Read the [feature matrix](FEATURES.md) for implementation versus acceptance status. Printed/PDF output, actually disconnected operation and WhatsApp end-to-end acceptance are still pending on the final target environment.

## Architecture and technical decisions

React and TypeScript provide the interface. Electron hosts the desktop window with context isolation, sandboxing and a narrowly scoped IPC bridge. A bundled Node.js/Express service binds to loopback and owns SQLite access through better-sqlite3. No hosted database is required for core work. The owner does not manually start a backend server.

SQLite is kept outside application installation files in writable user data. WAL, FULL synchronous writes, foreign-key checks, transactions and versioned migrations protect committed records. Owner passwords use salted scrypt hashes. These controls are not database encryption: anyone with sufficient access to the Windows files can read an unencrypted database, and full backups are sensitive.

Historical membership terms are stored rather than recalculated from today's plan price. Invoicing and actual collections are different measures. Allocating an advance does not count cash twice, and returning money is different from cancelling an invoice. See [architecture and trade-offs](ARCHITECTURE.md).

## Verification evidence

Evidence for the 0.1.8 candidate and its separately cleaned private publication copy:

| Scope | Recorded result | Boundary |
|---|---|---|
| Automated server/shared and Electron/security tests | **133 passed, 0 failed** | Rerun on the cleaned private copy on 29 October 2026; not a security certification |
| Final packaged-runtime integration | **26 passed** | Rerun using per-run fixture credentials and existing payload resources |
| Package layout and security configuration | **6 passed** | Existing candidate evidence; complete x64 NSIS payload |
| Installed lifecycle on developer laptop | **7 staged checks passed** | Earlier candidate evidence; not repeated after harness cleanup |
| Typecheck and production build | Passed | Rerun on the cleaned private copy; no new installer built for publication |
| QA credential preflight | **5 checks passed** | Modified PowerShell harnesses reject missing private credentials before side effects |
| Trusted distribution | **Not passed: unsigned** | Protected clean-Windows acceptance pending |

The developer's laptop already had Smart App Control disabled by the user before those installed tests. This does not demonstrate protected-device trust. No Windows protections were weakened to create this portfolio. [Evidence scope](VERIFICATION.md) · [known limitations](KNOWN-LIMITATIONS.md)

## Screenshots — fictional development data

These are historical captures selected from the 0.1.3 and 0.1.4 development audits, **not fresh 0.1.8 acceptance evidence**. “Nial Builds” is a sample gym's configurable identity, separate from the permanent software identity GymOS Manager. Displayed plan prices, names and offer usage are demonstration data, not customer sales or receipts.

![Owner sign-in with empty password field and sample gym branding](screenshots/owner-sign-in.jpg)

*0.1.3 development capture: owner sign-in with an empty password field.*

![Configurable fictional offers and their eligibility settings](screenshots/fictional-offers.jpg)

*0.1.4 fictional-data capture: owner-managed offers with eligibility, dates, usage and combination rules.*

![Fictional membership quote showing fee, joining fee, discount and payable](screenshots/fictional-membership-quote.jpg)

*0.1.4 fictional-data capture: a quote separates ₹3,000 membership fee, ₹200 joining fee, ₹320 discount and ₹2,880 payable. No payment is recorded in this image.*

## Demonstration access

[Existing browser demonstration](https://mm-builds-gymos.nihalarfainahm248790.chatgpt.site/) — access-controlled, not guaranteed publicly available. The last saved deployment record reports **custom access**; current anonymous access could not be verified. The browser demo stores data locally in that browser and is separate from the Windows SQLite ledger. Do not enter real gym/customer information. Do not interpret its availability as proof that a Windows installer passed acceptance. [Demo instructions](DEMONSTRATION.md)

## Roadmap and commercial status

Next priorities are trusted Windows signing/distribution, protected second-laptop installation, real restart persistence, cross-device recovery and manual receipt/PDF/WhatsApp acceptance. After those gates, review support terms and customer acceptance. Credit notes, invoice write-offs/cancellation and statutory accounting integrations are not implemented. No promised release date is attached to these tasks.

GymOS Free Edition is intended to help independently operated gyms in Mysuru and across India digitize their daily operations. Free distribution of future desktop releases does not grant rights to proprietary application source. The earlier MIT-licensed snapshot remains under its existing license. [Product overview](PRODUCT-OVERVIEW.md) · [release history](CHANGELOG.md)

## Contact and rights

**Nihal Arfain Ahmed** · [nihalarfainahmed07@gmail.com](mailto:nihalarfainahmed07@gmail.com)

Copyright © 2026 Nihal Arfain Ahmed. The published snapshot in [source/](source/) is MIT-licensed; the existing portfolio text and imagery are not relicensed. [Rights notice](NOTICE.md) · [Source license](source/LICENSE)
