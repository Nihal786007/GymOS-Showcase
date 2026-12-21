# GymOS Manager 0.1.20 · source

This MIT-licensed snapshot is the source for the offline-first gym management app. Core records are stored locally; GymOS prepares WhatsApp reminders for the owner to review and send manually. No customer records, credentials, installation files or private repository history are included.

## Build and test

Tested on Windows x64 with Node.js 24.18.0. From this directory:

```powershell
npm ci
npm test
npm run build
```

The exact source snapshot passed 142 automated tests and a production build. A separate Windows x64 runtime smoke test using fictional data checked onboarding, payments, attendance, recovery, restart and backup restoration to an empty location; it did not verify Setup installation.

For a development run, use an isolated test environment and fictional data only. Do not point it at an existing gym database. This is a source release, not a signed or verified Windows installer. See the [MIT license](LICENSE) and [third-party notices](NOTICE.md).
