# My GymOS development journey

I started GymOS because gym owners need a simple way to track membership expiry, outstanding fees, payments and attendance. I had experienced a delayed renewal at my own local gym, and that made the problem feel real. I wanted an application an owner could use independently, even when the internet was unavailable.

## From an idea to a desktop application

I began by defining the everyday owner workflows, then used iterative AI-assisted development and testing to implement them. I worked on member profiles, plans, offers, renewals, attendance and payment recording. I learned to distinguish an invoice from actual cash collected, and to preserve the agreed price when the owner later edits a plan.

Moving from a web interface to a Windows desktop application taught me about Electron, local services, SQLite, native modules and how to package all the required runtimes. Persistent data and tested backups became essential requirements. I also learned that testing an app in development and testing an installed release require different evidence.

## Preparing for distribution

I worked on the MSIX package, Store listing assets, descriptions and restricted-capability explanations. I submitted GymOS 1.0.0 for private beta distribution in Microsoft Partner Center and received successful submission-processing confirmation on December 30, 2026. This was my first experience working through the Store submission process. Installation-based acceptance is still pending.

## Learning to maintain security

When the system Node.js runtime was updated, I learned that an existing desktop build retains its own bundled runtimes. For the 1.0.1 maintenance candidate, I updated the standalone Node.js and Electron versions, checked runtime provenance, added matching license notices and tightened compressed-request handling. The comparable regression suite passed 235/235 checks, and existing data and release artifacts remained intact. A moderate dependency advisory remains under review.

## What comes next

I want GymOS to be useful to real independent gyms without recurring software costs. My next step is protected Windows installation acceptance, real restart and recovery validation, and a legitimate Store-signed update test. GymOS is currently in private beta preparation and validation.

The project has helped me learn product definition, desktop engineering, financial data integrity, debugging, security maintenance and release management. I am proud of those steps, and I want the eventual public release to be supported by actual evidence.

[Return to the README](README.md) · [Verification record](VERIFICATION.md)
