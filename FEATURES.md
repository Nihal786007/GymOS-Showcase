# Implementation and acceptance matrix

“Implemented” means supported by the reviewed 0.1.8 source; it is not a blanket production guarantee.

| Capability | Implemented / recorded evidence | Remaining acceptance or limit |
|---|---|---|
| Gym name/logo, themes, first-owner setup | Existing configuration/onboarding and regression checks | Manual fresh-owner setup on protected second laptop |
| Members and archived history | Registration, edit, search, archive/reactivation; historical finance retained | Customer workflow sign-off |
| Plans and renewals | Custom prices/durations, historical terms, early renewal, plan switching | Target installation acceptance |
| Offers and discounts | Eligibility/date/plan/combination checks and quoted payable | Owner must confirm eligibility |
| Payments | Manual cash/UPI/etc. records, partial receipts, advances, refunds, reversal audit | No automatic bank verification, money movement or payment gateway |
| Collections and balances | Invoice and receipt separation; runtime arithmetic checks | Current balances, not immutable historical accounting |
| Attendance | History, duplicate prevention, expiry/grace/pause rules | Actually disconnected target test pending |
| Reports and exports | Financial, membership and attendance reports; CSV and print controls | Physical receipt/report PDF and paper checks pending |
| WhatsApp | Consent check, connectivity error/retry, reviewed click-to-chat | Owner-linked account and end-to-end draft test pending; no automatic sending/delivery guarantee |
| SQLite persistence | Transactions, migrations, verified backup/restore | Current-version actual OS restart and second-device recovery pending |
| Desktop distribution | Complete bundled x64 runtime and NSIS; local installed lifecycle passed | Unsigned; protected clean-Windows trust not accepted |
| Multi-gym product | Independently configurable per-owner workspace | Not cloud tenancy, simultaneous shared-device synchronization or a subscription SaaS |

No AI coach, compulsory online activation, hosted database or recurring customer subscription is required by the implemented core application.
