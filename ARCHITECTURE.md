# Engineering architecture and trade-offs

This is a descriptive overview, not proprietary application source. Reviewed against source version 0.1.8 and schema 5.

```mermaid
flowchart TD
  Owner[Gym owner] --> UI[React + TypeScript interface]
  UI -->|same-origin local requests| API[Express service on loopback]
  Electron[Electron desktop process] -->|starts and stops| API
  Electron -->|isolated preload| UI
  API --> DB[(SQLite in writable user data)]
  DB --> Backup[Validated local and manual backups]
  UI -->|reviewed draft + narrow IPC| Electron
  Electron -->|owner chooses to open| WhatsApp[External WhatsApp chat]
```

## Why a local service inside a desktop app?

The existing React interface and business service can share a loopback origin in browser development and desktop use. Electron starts a hidden bundled Node runtime and discovers its assigned local port. This avoids requiring a customer to install Node or start a terminal. It also creates packaging responsibilities: ship matching native SQLite dependencies, bind locally, manage shutdown and load frontend assets from a physical directory that standalone Node can read rather than assuming Electron archive access.

This is one local owner workspace, not a multi-tenant cloud service or a promised multi-device synchronization system. The extra service process is a reliability trade-off, not a hosted dependency.

## Financial and membership model

Members retain independent membership agreements, charges, receipts and attendance history. Plans and offers are configurable catalog entries; an agreement snapshots its historical terms. A later fee or policy change must not rewrite an older transaction. Calendar-month terms and exact-day terms have distinct expiry semantics.

Money uses integer paise with safe-integer checks. Transactions and idempotency keys protect mutations against partial changes and repeated requests. Original payment entries are retained when corrected/reversed. Advance-credit allocation settles an invoice but is not another cash receipt. A refund is actual money returned; refunding an invoice receipt can reopen its debt. Invoice cancellation, write-offs and credit notes are separate unimplemented workflows.

Reports distinguish invoice amounts from actual collections. They use corrected records and current balances, not immutable historical as-of statements. An aggregate beyond the supported integer range is rejected instead of shown as a rounded figure.

## Persistence and recovery

SQLite stays outside installation files. The data layer uses WAL, FULL synchronous writes, foreign keys, busy timeout and transactions. Versioned migrations reject unsupported future schemas and make verified pre-migration copies. Those choices reduce avoidable consistency failures; they cannot make damaged hardware or a missing backup recoverable.

Backups are complete SQLite snapshots rather than CSV exports. Restore validates integrity, required schema and references before replacement, retaining a safety copy. Same-laptop isolated restoration passed; second-device restoration and actual 0.1.8 restart acceptance remain pending. Local-only backups do not protect against losing the laptop, so owners need private off-device copies.

## Security boundaries

The renderer has no Node integration; context isolation, sandboxing, restrictive permissions, main-frame IPC validation and URL allowlisting reduce exposure. API access requires owner authentication and origin checks. Passwords use random salts, scrypt and timing-safe comparisons; changing a password invalidates local sessions.

The database and backups are **not encrypted by these controls**. Windows account/device security and private backup handling remain necessary. No penetration-test certificate, external audit certification, regulatory compliance or absolute security guarantee is claimed.

## Distribution trade-off

Electron and the bundled runtime make a larger installer but remove customer developer-tool prerequisites. NSIS creates shortcuts and uninstall registration. Keeping a stable application ID and legacy user-data folder supports upgrades despite product-name changes. Complete packaging is separate from Windows trust: the current unsigned candidate is not approved for customer distribution. A future signed artifact must undergo acceptance again.
