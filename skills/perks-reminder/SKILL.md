---
name: perks-reminder
description: Track credit card perks, statement credits, annual fees, and P1/P2 household card cycles with Perks Reminder (Local MCP/CLI or Web Remote MCP). Use when the user asks which card perks or credits are unused or expiring, adds or updates credit cards, logs or undoes perk usage, reconciles statement PDFs, Amex/Chase screenshots, email receipts, or bank feeds against card credits, asks how to trigger a benefit, exports expiring perk reminders to .ics, or migrates ledger.json between Local and Web.
license: MIT
metadata:
  author: lifan-builds
  repository: https://github.com/lifan-builds/perks-reminder
---

# Perks Reminder

Track credit card perks, recurring statement credits, P1/P2 household cards, and annual-fee ROI through one shared 14-tool contract and `ledger.json` v2.0 format.

On-demand references:
- [Tool & CLI cheatsheet](references/tool-cheatsheet.md): exact parameter schemas, MCP annotations, structured error codes, CLI flags, and `ledger.json` v2.0.
- [Setup, onboarding, reconciliation & sync workflows](references/workflows.md): Local/Remote MCP config, copy-paste onboarding JSON, statement reconciliation examples, OpenClaw `HEARTBEAT.md`, and Local <-> Web migration.

## Modes

- **Local:** Stdio MCP (`perks-reminder mcp`) or CLI (`perks-reminder ... --json`) backed by `~/.perks-reminder/ledger.json` (`--ledger` / `PERKS_REMINDER_LEDGER`), with optional Web sync via `perks-reminder auth login`, `pull`, and `push`.
- **Web (Remote MCP):** Streamable HTTP MCP at `https://www.perks-reminder.com/mcp` (OAuth 2.1 PKCE) or OpenAPI REST fallback (`/openapi.json` + PAT), live-synced with Web UI, Audit Log, and reminders.

## Tool Surface (14 Tools)

- **Catalog & guides:** `list_catalog` (search cards/benefits, `lastVerifiedAt`, `sunsetAfter`, `upcomingChanges`), `get_benefit_guide` (enrollment, qualifying merchants, posting lag, failure modes), `get_wallet_summary` (open/completed/ignored cycles, ROI, expiring queue).
- **Cards:** `add_cards` (`shorthand` like `"plat x2, csr, aspire"` or structured `cards[]`), `update_card` (`openedDate`, `nickname`, `playerLabel`, `lastFourDigits`, lifecycle status/events), `delete_card` (snapshots pre-delete state for undo).
- **Perks & tracking:** `set_benefit_usage` (single perk), `batch_set_benefit_usage` (atomic multi-perk under one `auditId`), `set_tracking_mode` (`TRACK` | `AUTO_CLAIM` | `IGNORE`; leaving `AUTO_CLAIM` reverts only `AUTO` rows), `manage_custom_benefit` (`create` | `delete`).
- **Intake, reconcile, calendar & undo:** `ingest_benefit_status` (one-shot cards + statuses + tracking modes + statement lines under one `auditId`), `reconcile_statement_lines` (structured `lines[]` or raw `text` with SHA-256 fingerprint dedupe), `export_expiring_ics` (RFC 5545 safe-by deadlines + 9 AM `VALARM`), `undo_audit_entry` (`listRecentLimit` or revert `auditId`).

## Write Discipline & Response Rules

1. **Act in one tool call when intent is clear.** Skip confirmation loops for routine perk updates, tracking-mode switches, and unambiguous statement credit matches.
2. **Prefer absolute, idempotent writes.** Pass absolute `usedAmount` or `markComplete: true` (over `addAmount`) plus a deterministic `idempotencyKey` so retries never double-count.
3. **Never guess on ambiguity.** On `AMBIGUOUS_CARD` or `AMBIGUOUS_BENEFIT`, stop and ask one concise question listing exact returned candidates (`displayName`, `nickname`, `lastFourDigits`, `playerLabel`). Pass `playerLabel` and `lastFourDigits` whenever known.
4. **Recover cleanly from structured errors:** `CONFLICT_REVISION` -> re-read `get_wallet_summary` and retry once; `NOT_FOUND` / `VALIDATION_ERROR` -> verify IDs or `YYYY-MM-DD` dates via `get_wallet_summary` / `list_catalog`.
5. **Preserve history on card closure.** Call `update_card` (`lifecycleStatus: "CLOSED"` or `"PRODUCT_CHANGED"`, `closedDate`, `appendEvent`) instead of `delete_card` unless explicit erasure is requested; only run `delete_card`, `manage_custom_benefit(action="delete")`, or `undo_audit_entry` when asked.
6. **Keep briefs scannable and reversible.** Distinguish multi-card / P1-P2 wallets with `[P1]`/`[P2]`, nickname, and last 4; lead with remaining USD and safe-by charge dates (**4d** default, **7d** slow-posting retail/airline/hotel credits, plus `sunsetAfter`/`upcomingChanges`); end every write with its `auditId` (e.g., `(audit: aud_...). Say "undo" to revert.`).

## Workflow Routing

- **New or returning onboarding:** Connect/verify tools, call `get_wallet_summary` first, then convert any free-form card/perk/statement dump into a single `ingest_benefit_status` call (or `add_cards` for cards-only). See [workflows.md](references/workflows.md#2-zero-friction-onboarding-flow).
- **Perk updates & how-to questions:** Use `set_benefit_usage` / `batch_set_benefit_usage` / `set_tracking_mode`; call `get_benefit_guide` before advising on triggers or posting lag.
- **PDFs, screenshots, emails, bank feeds:** Extract credit rows natively (positive USD `amount`), call `reconcile_statement_lines`, report `applied[]` + `missingCredits`, and ask only on `ambiguousCredits`. See [workflows.md](references/workflows.md#3-zero-friction-multi-source-reconciliation).
- **Expiring alerts & `.ics`:** Call `get_wallet_summary({ expiringWithinDays })` and `export_expiring_ics({ horizonDays, playerLabel })`. OpenClaw heartbeat snippet is in [workflows.md](references/workflows.md#4-expiring-briefs-ics-export--openclaw-heartbeat).
- **Local <-> Web sync:** Use `perks-reminder auth login`, `pull`, and `push` (or manual `export`/`import` via `/settings/data`). See [workflows.md](references/workflows.md#5-local---web-lossless-ledgerjson-v20-sync--migration).
