---
name: perks-reminder
description: Track credit card perks, statement credits, annual fees, and P1/P2 household card cycles via Perks Reminder MCP/CLI, statement reconciliation, and .ics export.
license: MIT
metadata:
  author: lifan-builds
  repository: https://github.com/lifan-builds/perks-reminder
---

# Perks Reminder

Shared MCP tool contract and `ledger.json` v2.0 format for credit card perks, P1/P2 household cycles, and annual-fee ROI.

References:
- [Tool & ledger invariants](references/tool-cheatsheet.md): structured error codes, non-obvious tool semantics, and `ledger.json` v2.0 portability.
- [Setup, onboarding, reconciliation & sync](references/workflows.md): Local/Remote MCP config, onboarding JSON, statement reconciliation, OpenClaw `HEARTBEAT.md`, and Local <-> Web sync.

## Modes

- **Local:** Stdio MCP (`perks-reminder mcp`) or CLI (`perks-reminder ... --json`) backed by `~/.perks-reminder/ledger.json` (`--ledger` / `PERKS_REMINDER_LEDGER`), with optional Web sync (`auth login`, `pull`, `push`).
- **Web (Remote MCP):** Streamable HTTP at `https://www.perks-reminder.com/mcp` (OAuth 2.1 PKCE) or OpenAPI REST fallback (`/openapi.json` + PAT), live-synced with Web UI, Audit Log, and reminders.

## Tool Surface

Inspect live parameter schemas via MCP `tools/list` or `perks-reminder --help`:
- **Read:** `list_catalog`, `get_benefit_guide`, `get_wallet_summary`, `recommend_best_card`, `export_expiring_ics`.
- **Write:** `add_cards`, `update_card`, `delete_card`, `set_benefit_usage`, `batch_set_benefit_usage`, `set_tracking_mode` (`TRACK` | `AUTO_CLAIM` | `IGNORE`), `manage_custom_benefit`, `ingest_benefit_status`, `reconcile_statement_lines`, `undo_audit_entry`.
- **Feedback:** `report_issue` (`bug` | `missing_perk` | `wrong_benefit` | `feature_request` | `other`).

## Write Discipline & Response Rules

1. **Act in one call when intent is clear.** Skip confirmation loops for routine perk updates, tracking-mode switches, and unambiguous statement matches.
2. **Prefer absolute, idempotent writes.** Pass absolute `usedAmount` or `markComplete: true` (over `addAmount`) with a deterministic `idempotencyKey`.
3. **Never guess on ambiguity.** On `AMBIGUOUS_CARD` / `AMBIGUOUS_BENEFIT`, stop and ask one concise question listing returned candidates (`displayName`, `nickname`, `lastFourDigits`, `playerLabel`). Pass `playerLabel` and `lastFourDigits` whenever known.
4. **Recover from structured errors.** On `CONFLICT_REVISION`, inspect newer edits before undoing. For a Web write, refresh `get_wallet_summary` and retry once. On `NOT_FOUND` or `VALIDATION_ERROR`, verify IDs and dates via `get_wallet_summary` or `list_catalog`.
5. **Preserve history on closure.** Use `update_card` (`lifecycleStatus: "CLOSED"` or `"PRODUCT_CHANGED"`, `closedDate`, `appendEvent`) over `delete_card` unless explicit erasure is requested; only run destructive deletes or `undo_audit_entry` when asked.
6. **Keep briefs scannable and reversible.** Tag multi-card / P1-P2 items with `[P1]`/`[P2]`, nickname, and last 4; lead with remaining USD and safe-by charge dates (**4d** default, **7d** slow-posting retail/airline/hotel credits, plus `sunsetAfter`/`upcomingChanges`); end every write with its `auditId` (`(audit: aud_...). Say "undo" to revert.`).
7. **Confirm before reporting issues & strip all sensitive data.** Before calling `report_issue`, confirm the exact category, title, and description with the user. Never include raw PII (emails, names, SSNs, phone numbers), full credit card numbers, raw statements, or auth tokens/credentials; share the returned `issueId` receipt afterward.

## Workflow Routing

- **Onboarding:** Call `get_wallet_summary` first, then batch any card/perk/statement dump into one `ingest_benefit_status` call (or `add_cards` for cards-only). See [workflows.md](references/workflows.md#2-zero-friction-onboarding-flow).
- **"Which card should I use?" / Best card by merchant or category:** Call `recommend_best_card({ query, isForeignTransaction?, valuationMode? })` (or CLI `perks-reminder best <query>`). Lead with any `activePerkAlerts[]` (unused statement credits matching that merchant/category), then present `bestCard` (raw rate + net effective % after FTF/network rules) and top `runnerUps`.
- **Perk updates & triggers:** Call `get_benefit_guide` before advising on enrollment/triggers or posting lag.
- **Statements/receipts/feeds:** Extract credit rows natively (positive USD `amount`), call `reconcile_statement_lines`, report `applied[]` + `missingCredits`, ask only on `ambiguousCredits`. See [workflows.md](references/workflows.md#3-zero-friction-multi-source-reconciliation).
- **Expiring alerts & `.ics`:** Call `get_wallet_summary({ expiringWithinDays })` and `export_expiring_ics`. See [workflows.md](references/workflows.md#4-expiring-briefs-ics-export--openclaw-heartbeat).
- **Local <-> Web sync:** `perks-reminder auth login`, `pull`, `push` (or `/settings/data`). See [workflows.md](references/workflows.md#5-local---web-lossless-ledgerjson-v20-sync--migration).
- **Reporting bugs, missing/wrong perks, or feature requests:** Confirm the draft with the user first, then call `report_issue({ category, title, description, cardSlug?, benefitId?, sourceContext? })` (or CLI `perks-reminder report-issue ...` / REST `POST /api/agent/issues` when connected to Web) with zero PII, card numbers, or secrets, and share the returned `issueId`.
