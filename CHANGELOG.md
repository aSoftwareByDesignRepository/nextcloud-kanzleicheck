# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.5.3 - 2026-12-23

### Fixed

- Staff and portal translations rendered raw `{named}` placeholders (the per-face `t()` helper dropped its vars argument).

### Changed

- Brazilian Portuguese summary and description.
- App Store gallery refreshed from staff and client-portal captures.

## 0.5.2 - 2026-12-20

### Fixed

- Release packaging: bundled runtime assets (`js/vendor`, `css/vendor`, public docs) are no longer dropped from the archive; the build now fails if any runtime file is missing.

### Changed

- pin request-state filter parity to option-list shape + resync app-feedback contract

## 0.5.1 - 2026-12-17

### Fixed

- make first-time org folder creation race-safe
- message-meta flex row + muted color instead of opacity
- staff face repairs + orphan upload rows

### Added

- consistent filter chrome + sortable tables across staff views
- render draft formatting live instead of raw markers
- staff attachments, task mentions, and composer UX parity
- visual folder-tree editor + per-kind templates

### Changed

- sync pending worktree changes
- wait on the wire for requests filter refetches
- commit regenerated locale files
- commit pending kanzleicheck worktree changes

## Unreleased

### Added

- Document folder tree: the client portal, staff document list and
  approval picker now browse the published folder per level (folders
  first, natural sort) instead of a flat list; breadcrumb drill-down in
  the portal
- Configurable published/inbox folder names (App-Admin settings,
  resolved by node identity with legacy fallback), optional folder
  skeleton template with preview/apply, on-bind creation and daily
  year-rollover job — all off by default
- Per-org client-writable folders for NC-bound clients (read-only base
  plus flagged writable exceptions backed by real NC subshares), incl.
  writable paths carried by the skeleton template
- Recurring tasks (series with monthly/weekly rules and a spawn job),
  task checklists and task templates (incl. built-in presets with
  per-org disable)
- Bounded task rule engine (trigger → actions, depth-1, per-org/day
  caps, dry-run test) and a done-options dialog (notify client /
  follow-up task)
- Task ↔ document links, chat replies with quote preview, a safe
  markdown-lite chat rendering subset, chat attachments and
  Share-in-chat for documents, system messages for lifecycle events
- Operational export bundle per org (ZIP of CSVs + signed-off
  manifest), portal landing on chat, portal task dialog, and optional
  typed-name confirmation bound into approval records

### Fixed

- Transfer pack PHPDoc shape for table specs (`row_validator`,
  `max_rows_per_group`) so static analysis is clean
- Repair-step integration test no longer errors when an app registers
  no `Ensure*` steps (explicit skip instead)

## 0.2.3 — 2026-12-10

Test-system upload build (local upload to testnext only, no App Store
release). Includes the upload-link quota SQL fix (`claimSlot` column
quoting), the deployed-tree consistency guard (`VerifyDeployedTree`
pre-migration repair step + `appinfo/tree-manifest.sha256` injected
into release archives), and the current transfer settings UI and
staff board updates from the main tree.

## 0.2.2 — 2026-12-10

Packaging release: version bump for ready4upload / production archive
(local install already at 0.2.1; Nextcloud only updates on a strictly
higher version). Includes pending hardening on upload links, OTP
handling, device tokens and approval records.

## 0.2.1 — 2026-12-10

### Added

- State-aware client portal: sidebar navigation, Start table, portal
  stripe + start cards, sent ledger, chat card and tasks board
- Companion seat gate + seats API (assign/revoke, admin-guarded)
- Upload links: create-similar, bounded byte/file fields, shown-once
  dialog, status pills; guest upload page redesign
- Upgrade-backup: pre-update snapshots (occ command + repair step) with
  purge on app removal and multi-DB drop dialects
- Staff task board Due field with localized date chrome; request rows
  deep-link to their band on the filtered requests view; Documents and
  Approvals cross-linked on the client summary
- Shared ApiTrait + broad unit-test pack; portable e2e/integration
  harness; ui-api-client contract registry

### Fixed

- `occ app:remove` blocked by UninstallRepairFlow (pack sync)
- Post-seal envelope regressions; people picker dropdown clipped inside
  dialogs (fixed-anchored overlay); dialog Cancel silently saving;
  refresh flicker via off-DOM render; scroll position kept on in-place
  re-renders
- Erased people filtered out of the everyday staff list; e-mail intake
  Enable no longer a dead end; settings thin pages folded into General
- l10n: register harmonization (cohort-aligned address forms), catalog
  keys for renamed chrome strings, regenerated JS catalogs

## 0.2.0 — 2026-11-26

First public release. Complete client portal inside Nextcloud for tax
offices, agencies, property managers and any team serving external clients.

### Added

- Passwordless client portal: e-mail OTP (6-digit, purpose-bound,
  single-use) + magic link; device tokens with biometric unlock in the
  companion app; no Nextcloud accounts or user slots for clients
- One chat conversation per client org — shared staff inbox, read markers,
  unread badges, poll-chain with stale-response guards
- Document requests: per-item state machine
  (open → delivered → accepted/rejected → delivered again), checklists,
  deadlines, recurring templates per industry preset, automatic reminders
- Approvals: code-confirmed, hash-bound approval records (file etag +
  sha256), void-on-change detection, print proof
- Documents: per-org Eingang/Dokumente folders, chunked upload protocol
  with atomic assembly + idle-cleanup job, duplicate-hash detection,
  third-party upload links (ulink) with byte/file caps and expiry
- Questionnaires: template builder, client autosave + conflict CAS, review,
  print/CSV
- Staff task board (kanban) with drag & drop, revision CAS, portal
  visibility toggle, per-org staff responsibility
- E-mail intake per client org: IMAP pipeline, sender policy, hold queue,
  attachment ingest — opt-in per org
- Client identities: membership admin UI, GDPR export/erase/offboard,
  CSV import (web + `occ`), NC-user binding phase 1 (attach existing NC
  accounts for desktop sync, fail-closed door interaction, upload integrity
  re-verify)
- Notifications: NC bell for staff, content-free client e-mails via mail
  outbox (idempotency-keyed, throttled, opt-out, bounded retry), companion
  background refresh
- Licensing: signed KZC2 (Ed25519) licenses, app-enabled org seats + named
  mobile staff seats — both enforced fail-closed
- Config transfer: passphrase-encrypted export/import containers, merge +
  confirmed replace modes, transactional apply with referential-integrity
  verification and rollback, receipt journal
- Access door: Open/Restricted + allowed groups/users + dedicated App
  Admin role; setup wizard with presets; settings catalog (one page per
  topic); diagnostics (mail test, cron check, plus-addressing probe)
- Integration surfaces: InvoiceCheck invoice panel, BookingCheck booking
  link (soft-absent when siblings unavailable)
- Companion app `mobile/kanzleicheck`: client role (pair, todo, chat,
  documents, scanner with blur warning, approvals, forms) + staff role
  (login flow v2, org inbox, upload queue with Seen/Filed/Publish,
  seat-gated)
- 15 locales (de, en + 13 community languages); WCAG 2.1 AA; responsive
  from 320 px
- Retention job, audit log, uninstall repair steps (clean drop)

### Security

- Uniform 404 for out-of-scope IDs (no existence oracles); deny-by-default
  route guards on both portal and staff APIs
- CSRF on cookie-authed mutations; `X-KanzleiCheck-Device` custom-header
  device auth (CSRF-immune by construction)
- Layered rate limiting: per-IP `AnonRateLimit`, per-email OTP cap,
  per-actor chat sends, brute-force table integration
- Strict parameter guards on all mutation endpoints — non-scalar JSON
  fields reject instead of coercing
- Production-readiness audit (six-lens pass, 2026-11-26): scalar-coercion
  hardening across controllers/services, transaction-scoped cap checks
  (FOR UPDATE), upload-ledger disk-truth accounting, compensating cleanup
  on partial write failures
