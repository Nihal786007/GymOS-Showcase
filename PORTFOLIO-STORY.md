# Building GymOS Manager: an engineering and product story

## Why this project

GymOS Manager addresses a practical problem for independent gyms: keeping membership, attendance and fee records usable without depending on a continuous internet connection. The product goal is a Windows application that an owner can configure and operate independently.

As the independent developer, I defined the requirements and worked iteratively with AI-assisted implementation and review. I tested owner workflows on my laptop and refined the requirements as the project developed. This portfolio presents that collaborative process and its evidence; it does not imply that every line was written without assistance.

## Turning gym rules into configurable software

A gym's monthly fee is only one part of its operating model. Owners also choose membership durations, joining fees, offers, grace periods and attendance policies. GymOS separates these settings from the software's permanent identity, so each gym can use its own name, logo, theme and membership catalog.

An important design decision is to preserve the agreement a member actually received. Changing a plan today should not recalculate an older membership's price or discount. Historical terms and current catalog settings therefore serve different purposes.

## Modelling money without overstating collections

An invoice records an obligation; a payment records money received. GymOS keeps them separate so a partial payment leaves a visible balance. Advance-credit allocation settles an invoice without counting the same cash again. Refunds and reversals retain the original records and audit history instead of deleting a transaction to hide a correction.

Money is represented in integer paise, with validation and transactional updates. One reporting regression test checks that historical standalone invoice receipts are not labelled as advances. Another checks that excessively large aggregate totals produce a clear error instead of a rounded financial figure. These examples show how tests connect a technical change to a business consequence.

## Making local data recoverable

Offline operation brings responsibility for local persistence. GymOS uses SQLite outside application files, versioned migrations, pre-migration safety copies and validated full backups. A CSV report is useful for analysis but cannot restore an owner's complete workspace.

Same-laptop recovery and service-restart tests provide useful evidence. They do not prove that a backup will restore on another physical computer or that data survives an actual Windows restart on the final target environment. Those acceptance steps remain explicit release gates.

## Packaging for a nontechnical owner

Electron and the bundled runtime allow the owner to launch through a desktop shortcut without installing developer tools or manually starting a backend. This required attention to startup, native dependencies, frontend asset locations, shutdown and the persistent user-data path.

The Windows work also exposed an important boundary: a complete installer and a working development laptop are not sufficient evidence of trusted customer distribution. The current candidate remains unsigned, and protected second-laptop acceptance is pending. No security bypass is part of the product's delivery instructions.

## Product feedback and the next milestone

The initial prospective gym customer declined the offer. I therefore make no claim of paid adoption, revenue or production use. The next product milestone is to complete legitimate distribution, recovery and physical acceptance testing, then validate the fit and support expectations with prospective owners.

For a university or technical review, the strongest evidence is a fictional-data walkthrough, the architecture, a specific regression test and an honest account of the remaining limitations. GymOS is an independently initiated, AI-assisted engineering project under active verification, with a commercial goal that has not yet become a customer deployment.
