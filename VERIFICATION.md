# Verification record and limits

## Current candidate: GymOS 1.0.1

The latest local candidate is an unsigned Windows x64 build. The 1.0.0 Microsoft Store private-beta submission received processing confirmation on December 30, 2026, as reported by the developer. Signed installation-based acceptance remains pending.

| Validation | Result |
|---|---|
| Automated server/shared and desktop checks | 156/156 |
| Original packaged service | 33/33 |
| Updated packaged service | 36/36 |
| Unpacked desktop smoke | 2/2 |
| Update recovery | 1/1 |
| NSIS static package validation | 7/7 |
| Comparable regression total | **235/235**, zero failures and skips |
| Additional request security boundary checks | 4/4 |
| Additional MSIX inspection checks | 4/4 |
| CP5.4A available lifecycle checks | 38/38 |

The lifecycle count repeats 36 service and two unpacked desktop checks. It is not a count of unique tests additional to the comparable suite. The API and unpacked desktop exercises used isolated fictional data. They checked owner access, financial calculations, normal close/reopen, SQLite recovery and backup restoration into independent directories. The 1.0.0-to-1.0.1 synthetic migration preserved reports, owner access and business records.

Both unsigned NSIS and MSIX candidate packages were built. Their payloads were verified, and prior artifacts and identified existing database hashes remained unchanged. The updated standalone Node.js and Electron embedded Node.js both report 24.24.0. The corresponding notices are included.

A moderate semver dependency advisory ([CVE-2026-137201](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)) remains under review. The dependency is packaged through native installation tooling; no normal app execution path was identified during review.

## Remaining acceptance gates

- Protected clean Windows installation with normal security protections enabled.
- Actual Windows restart, uninstall/reinstall, independent-device backup restoration.
- Fully disconnected GUI operation, own-number WhatsApp draft and printer/PDF acceptance.
- Store-signed 1.0.0-to-1.0.1 upgrade.

These steps have not passed actual final-target testing. No customer deployment or commercial adoption is claimed.

## Historical evidence

The 0.1.8 publication review recorded 133 automated tests, 26 packaged service checks and six static package checks, alongside earlier staged developer-laptop lifecycle and recovery tests. Those are historical results. The separate public source snapshot is version 0.1.20 and retains its MIT license. The current candidate evidence concerns later private development.

The portfolio contains summaries and fictional screenshots. Raw private diagnostics, backups, credentials and customer records are excluded.

[README](README.md) · [Known limitations](KNOWN-LIMITATIONS.md)
