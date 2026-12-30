# Known limitations and next gates

- GymOS 1.0.0 was submitted for Microsoft Store private beta; successful submission processing was reported on December 30, 2026. The 1.0.1 maintenance candidate is unsigned and has passed local regression verification. Protected installation and Store-signed upgrade acceptance remain pending.
- Actual current-version Windows restart, uninstall/reinstall, second-device recovery, final offline GUI, WhatsApp and PDF/paper acceptance remain pending.
- A moderate semver dependency advisory remains under review; no normal application execution path was identified.
- Local SQLite and full backups are not encrypted by the application's password protection. Private file handling and off-device backups are necessary.
- Refunds record returned money; they do not cancel an invoice. Credit notes, write-offs and invoice cancellation are not implemented.
- Reports distinguish collections from invoices but do not provide immutable historical as-of accounting, tax certification or bank reconciliation.
- Cash, UPI, bank/card and other payments are owner-confirmed records. No automatic bank verification, gateway processing or actual transfer/refund occurs.
- WhatsApp requires internet, member consent and a linked user account. A reviewed draft still requires manual Send; opening it is not delivery.
- This is a single local owner workspace. Cloud backup, multi-device synchronization and multi-location live sharing are not claimed.
- The browser demo has custom access and browser-local storage; it is not the packaged Windows ledger.
- Customer support email is selected; mailbox receipt/reply, coverage and response commitments have not been independently verified. Support handling remains to be validated.
- There is no claimed customer adoption or paid deployment. An initial prospective gym customer declined the offer. Product discovery continues; no sale, testimonial or institutional endorsement is invented.

Next gates: legitimate trusted signing/distribution approval; protected target installation; manual setup; restart/update/uninstall/reinstall; cross-device restore; offline, WhatsApp and print acceptance; support terms; customer-specific sign-off. Additional features come after those reliability gates, not in place of them.
