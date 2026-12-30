# GymOS Manager

**One App. Every Gym.**

![Windows desktop](https://img.shields.io/badge/platform-Windows%20x64-0078D4) ![Offline first](https://img.shields.io/badge/core%20records-offline--first-557A36) ![MIT source snapshot](https://img.shields.io/badge/source%20snapshot-MIT-blue)

I’m **Nihal Arfain Ahmed**, a student developer building GymOS to make everyday gym management easier for independent gym owners in India.

**Current status:** GymOS 1.0.0 was submitted to the Microsoft Store for private beta distribution. The 1.0.1 security maintenance candidate has completed local regression validation. Protected Windows installation and Store-signed upgrade acceptance are still pending.

[Explore the source snapshot](source/) · [Development journey](PORTFOLIO-STORY.md) · [Verification record](VERIFICATION.md) · [Release status](https://github.com/Nihal786007/GymOS-Showcase/releases)

## Why I built GymOS

I noticed that gym owners often struggle to keep track of membership expiry dates, payments, outstanding balances and attendance. I wanted to build something that would make these daily responsibilities easier without requiring expensive software or a constant internet connection.

My friend and I once waited about 15 days to coordinate a gym renewal because the owner and I kept missing each other. That experience gave me a concrete problem to work on. GymOS became my attempt to solve it while learning how to develop, test, secure and distribute a real desktop application.

I led the product requirements, owner workflow design, iterative AI-assisted development and testing. My goal is to make core gym management freely accessible without a recurring subscription or mandatory cloud account.

## What GymOS does

| Area | How it helps |
|---|---|
| Memberships | Register, edit, archive and reactivate members while keeping their history. |
| Plans and renewals | Configure calendar or exact-day plans, joining fees, offers, grace periods and freeze rules. |
| Payments | Record receipts, partial payments, advances, outstanding balances, refunds and audited corrections. |
| Attendance | Mark visits, apply membership access policies and review attendance history. |
| Reports | Review collections, dues, renewals and expiry dates, with CSV exports and printable views. |
| WhatsApp | Prepare payment reminder drafts for an owner to review and send manually. Internet is required for WhatsApp. |
| Offline records | Keep core business records in a local SQLite database, with automatic and manual backups and verified restore workflows. |
| Customization | Configure the gym name, logo, settings and any of six themes. |

Payments are manually recorded by the owner. The application does not process bank transfers or integrate a payment gateway. Opening a WhatsApp draft does not confirm delivery.

## How I built it

The Windows application uses React, TypeScript, Electron, Node.js, Express and SQLite. Electron includes the runtime and starts a local service automatically, so a gym owner does not need developer tools or a terminal.

```mermaid
flowchart LR
    A["Owner · Windows desktop"] --> B["React + TypeScript UI"]
    B --> C["Electron · isolated IPC"]
    B --> D["Local Express service · bundled Node.js"]
    C --> E["Owner-approved WhatsApp / PDF actions"]
    D --> F[("SQLite · local user data")]
    F --> G["Backup & recovery"]
```

I learned that financial consistency depends on keeping invoices separate from money actually received. GymOS stores amounts in integer paise, saves original membership terms and uses database transactions to preserve payment history. Changing a plan price does not change past agreements. SQLite uses a persistent directory outside application files, with versioned migrations and validated backups.

The desktop window uses context isolation, sandboxing and restricted IPC. Owner passwords use salted scrypt hashes. Local databases and full backups are sensitive because the password protection does not encrypt the files.

See [architecture and trade-offs](ARCHITECTURE.md) and [feature details](FEATURES.md).

## Microsoft Store milestone

Preparing GymOS for the Microsoft Store was a new part of the project for me. I prepared the Windows MSIX package, screenshots and listing assets, wrote the application description and documented why the package declares restricted desktop capabilities. I completed the Partner Center submission process for **GymOS 1.0.0 private beta** and received Microsoft's successful submission-processing confirmation on **December 30, 2026**.

This milestone reflects submission processing. GymOS is still in private beta preparation and validation, and installation-based certification has not been completed.

- Store product ID: `9PBL1QJT9P2P`
- [Restricted Microsoft Store listing — private beta access requires authorization](https://apps.microsoft.com/detail/restricted/9PBL1QJT9P2P)

Working through this taught me how packaging, listing assets, publisher identity, certification and release management fit together.

## Security maintenance — GymOS 1.0.1

I learned that updating Node.js on my laptop does not automatically update the runtimes already bundled in an Electron application. I reviewed the embedded runtimes and prepared a controlled security maintenance candidate.

| Component | Previous | 1.0.1 candidate |
|---|---|---|
| Bundled backend Node.js | 24.18.0 | 24.24.0 |
| Electron | 45.0.0 | 45.8.3 |
| Electron embedded Node.js | 24.22.0 | 24.24.0 |

The update includes improved compressed-request handling, matching redistribution licenses and notices, and runtime checksum verification. Validation preserved the existing database integrity, all six themes and business functionality. The earlier packages remain preserved.

A moderate dependency security finding remains under review before public distribution. [Verification details](VERIFICATION.md) explain the remaining boundaries.

## Testing and validation

Here are the latest recorded results for the 1.0.1 candidate.

| Validation | Result |
|---|---:|
| Comparable regression suite | **235/235 passed** |
| Additional security boundary checks | **4/4 passed** |
| Additional MSIX inspection checks | **4/4 passed** |
| Available Windows lifecycle checks | **38/38 passed** |
| Windows x64 NSIS and MSIX candidate packaging | Successful |
| Existing database and release artifact integrity | Preserved |

The 38 lifecycle checks include repeated bundled-service and unpacked desktop tests. These counts describe separate validation runs and are not combined as unique tests. The lifecycle work covered fictional data, normal app close/reopen, payment persistence and synthetic recovery.

**Still outstanding:** protected clean-Windows installation, physical Windows restart, uninstall/reinstall, independent-device restoration, physically disconnected GUI validation and a real Microsoft Store-signed upgrade. The candidate packages are unsigned, and no public installer release is claimed. I have not verified paying-customer adoption or revenue.

## Development timeline

| Milestone | What I learned |
|---|---|
| Early prototypes | Turned membership and fee tracking into configurable owner workflows. |
| 0.1.5–0.1.8 | Refined profiles, financial snapshots, reports, attendance policies and backup recovery. |
| 0.1.20 | Published a cleaned MIT-licensed source snapshot for learning and review. |
| 1.0.0 | Prepared the MSIX package and submitted the private beta to Microsoft Store. |
| 1.0.1 | Updated embedded runtimes, strengthened local request handling and repeated regression validation. |
| Next | Protected Windows lifecycle and Store-signed update acceptance. |

Read more in [my development journey](PORTFOLIO-STORY.md) and the [release history](CHANGELOG.md).

## Screenshots — fictional development data

These are historical 0.1.3 and 0.1.4 captures with fictional data. “Nial Builds” is a sample gym identity. The screenshots illustrate earlier workflows and do not represent current-version installation evidence or actual customer transactions.

![Owner sign-in with empty password field and sample gym branding](screenshots/owner-sign-in.jpg)
*Owner sign-in.*

![Configurable fictional offers and their eligibility settings](screenshots/fictional-offers.jpg)
*Owner-managed membership offers.*

![Fictional membership quote showing fee, joining fee, discount and payable](screenshots/fictional-membership-quote.jpg)
*Membership quote: ₹3,000 fee, ₹200 joining fee, ₹320 discount and ₹2,880 payable.*

## Demonstration and source

- [Browser demonstration](https://mm-builds-gymos.nihalarfainahm248790.chatgpt.site/) — separate browser-local demo, with access controls. Anonymous availability has not been verified. Use fictional data only.
- [MIT-licensed source snapshot (0.1.20)](source/) · [Build and test instructions](source/README.md) · [MIT license](source/LICENSE).
- [Report a bug or suggest a feature](https://github.com/Nihal786007/GymOS-Showcase/issues). Please keep member details, payment records, passwords and backups out of public issues.

The published source is the earlier reviewed snapshot. The latest working source and its private history remain separate.

## Contact

**Nihal Arfain Ahmed** · [nihalarfainahmed07@gmail.com](mailto:nihalarfainahmed07@gmail.com) · [GitHub profile](https://github.com/Nihal786007)

Copyright © 2026 Nihal Arfain Ahmed. The published source snapshot retains its existing MIT license. The portfolio text and images retain their existing rights. [Rights notice](NOTICE.md).
