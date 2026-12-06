# Perks Reminder — MCP Tool & CLI Cheatsheet

Concise reference for all 14 MCP tools (shared identically by Perks Reminder Local and Perks Reminder Web), structured error codes, `perks-reminder` CLI subcommands, and `ledger.json` v2.0.

---

## Structured Error Codes

All tools return structured errors instead of silently guessing:

| Code | Meaning | Agent Action |
|---|---|---|
| `AMBIGUOUS_CARD` | Multiple cards match query/shorthand. Returns `candidates: [{ id, displayName, nickname, lastFourDigits, playerLabel }]`. | Ask one targeted question listing candidates; re-call with `cardId` or disambiguating selector. |
| `AMBIGUOUS_BENEFIT` | Multiple benefits match `benefitQuery` on target card(s). Returns matching benefit candidates. | Ask one targeted question listing candidates; re-call with `benefitStatusId`. |
| `CONFLICT_REVISION` | Optimistic-concurrency CAS mismatch (`expectedRevision` stale). | Re-read `get_wallet_summary`, confirm state, and retry once. |
| `NOT_FOUND` | Unknown `cardId`, `benefitStatusId`, `benefitId`, `auditId`, or `cardCatalogKey`. | Verify ID via `get_wallet_summary`, `list_catalog`, or `undo_audit_entry({ listRecentLimit })`. |
| `VALIDATION_ERROR` | Invalid date (`YYYY-MM-DD`), enum, negative amount, or missing required field. | Fix parameters and re-call. |

---

## Shared Enums

- **`BenefitFrequency`**: `WEEKLY` | `MONTHLY` | `QUARTERLY` | `YEARLY` | `ONE_TIME`
- **`BenefitCycleAlignment`**: `CARD_ANNIVERSARY` | `CALENDAR_FIXED`
- **`BenefitTrackingMode`**: `TRACK` (default) | `AUTO_CLAIM` | `IGNORE`
- **`CardLifecycleStatus`**: `ACTIVE` | `CLOSED` | `PRODUCT_CHANGED`
- **`CardEventType`**: `OPENED` | `ANNUAL_FEE` | `RETENTION` | `PRODUCT_CHANGE` | `CLOSED` | `SIGNUP_BONUS` | `SPEND_DEADLINE` | `NOTE`
- **`claimSource`**: `AUTO` | `USER` | `null` (tracking-mode changes only auto-revert `AUTO` claims)

---

## MCP Tools (14 Total)

Annotation legend: `RO` = `readOnlyHint`, `Dest` = `destructiveHint`, `Idemp` = `idempotentHint`, `OW` = `openWorldHint`.

> Directory review note: Some host directories (e.g., ChatGPT Apps review) may classify overwriting a non-zero `usedAmount` as destructive (`Dest: true`) on tools marked `*`.

### 1. `list_catalog` — `RO: true | Dest: false | Idemp: true | OW: false`
Browse or search the canonical credit card catalog.
- **Inputs**: `query?` (string), `issuer?` (string), `cardCatalogKey?` (string, e.g. `card:american-express-platinum-card`)
- **Returns**: Matching cards with `cardCatalogKey`, `name`, `issuer`, `annualFee`, `benefits[]` (with `benefitCatalogKey`, `maxAmount`, `frequency`, `cycleAlignment`), `lastVerifiedAt`, `sunsetAfter`, `upcomingChanges`.

### 2. `get_benefit_guide` — `RO: true | Dest: false | Idemp: true | OW: false`
Fetch actionable usage instructions for a credit or perk.
- **Inputs**: `benefitCatalogKey?` (string) or `query?` (string)
- **Returns**: Guide title, qualification rules, enrollment/trigger steps, posting lag notes, common failure modes, and tips.

### 3. `get_wallet_summary` — `RO: true | Dest: false | Idemp: true | OW: false`
Read materialized current-cycle benefits, claimed vs remaining USD, annual-fee ROI, and expiring credits.
- **Inputs**: `playerLabel?` (string, e.g. `"P1"`), `cardId?` (string), `status?` (`"open" | "completed" | "ignored" | "all"`, default `"open"`), `expiringWithinDays?` (integer >= 0)
- **Returns**: `revision`, wallet totals (`claimedUsd`, `remainingUsd`, `annualFeesUsd`, `netRoiUsd`), cards, materialized `benefitStatuses[]`, and expiring queue. When the wallet is empty, returns a guided onboarding prompt with top `add_cards` shorthand examples.

### 4. `add_cards` — `RO: false | Dest: false | Idemp: false | OW: false`
Add one or more physical cards and immediately materialize their active benefit cycles.
- **Inputs** (provide `shorthand` OR `cards`):
  - `shorthand?` (string): comma/newline-separated card list with optional `xN`/`*N` count (e.g. `"plat x2, csr, aspire"`). Aliases include `plat`/`amex plat`, `bizplat`, `gold`, `bizgold`, `csr`, `csp`, `aspire`, `surpass`, `brilliant`, `boundless`, `ritz`, `venturex`.
  - `cards?` (`Array<{ cardCatalogKey, openedDate?, lastFourDigits?, nickname?, playerLabel? }>`): structured cards (`openedDate` as `YYYY-MM-DD`).
- **Returns**: `{ cards[], materializedCycleCount, auditId, revision }` or `AMBIGUOUS_CARD` candidates.

### 5. `update_card` — `RO: false | Dest: false | Idemp: true | OW: false`
Update metadata, lifecycle dates, or append a timeline event on an existing card.
- **Inputs**: `cardId` (required), plus optional `nickname`, `playerLabel`, `lastFourDigits`, `openedDate`, `lifecycleStatus`, `closedDate`, `annualFeeAmount`, `annualFeeDueDate`, `signupBonusDeadline`, `spendDeadline`, `productChangedFrom`, `productChangedTo`, `lifecycleNotes`, `appendEvent?` (`{ eventType, eventDate, description, metadata? }`).
- **Returns**: `{ card, auditId, revision }`.

### 6. `delete_card` — `RO: false | Dest: true | Idemp: false | OW: false`
Remove a physical card from the wallet (full pre-deletion snapshot saved in audit log).
- **Inputs**: `cardId` (required)
- **Returns**: `{ deletedCardId, auditId, revision }`. Reversible via `undo_audit_entry`.

### 7. `set_benefit_usage` — `RO: false | Dest: false* | Idemp: true | OW: false`
Deterministic single-call update of a benefit cycle's usage status.
- **Inputs**:
  - Target: `benefitStatusId` OR selector `{ cardQuery, benefitQuery, playerLabel?, lastFourDigits? }`
  - Mutation (prefer absolute): `usedAmount?` (number >= 0), `markComplete?` (boolean), `markUnused?` (boolean), `markNotUsable?` (boolean), or `addAmount?` (number > 0)
  - Safety: `expectedRevision?` (integer), `idempotencyKey?` (string)
- **Returns**: `{ benefitStatus, auditId, revision, replayed }` or `AMBIGUOUS_CARD` / `AMBIGUOUS_BENEFIT`.

### 8. `batch_set_benefit_usage` — `RO: false | Dest: false* | Idemp: true | OW: false`
Atomically apply multiple perk updates in one transaction with a single undoable audit entry.
- **Inputs**: `updates[]` (array of `set_benefit_usage` items), `expectedRevision?`, `idempotencyKey?`
- **Returns**: `{ updated[], auditId, revision, replayed }`.

### 9. `set_tracking_mode` — `RO: false | Dest: false | Idemp: true | OW: false`
Set cycle-independent tracking behavior for a standard or custom benefit.
- **Inputs**: `benefitStatusId` OR selector `{ cardId?, cardQuery?, benefitCatalogKey?, benefitQuery?, customBenefitId?, playerLabel?, lastFourDigits? }`, plus `mode` (`"TRACK" | "AUTO_CLAIM" | "IGNORE"`).
- **Returns**: `{ trackingPreference, updatedOpenStatus?, auditId, revision }`. Switching to `AUTO_CLAIM` auto-claims untouched open cycles (`claimSource: "AUTO"`); leaving `AUTO_CLAIM` reverts only `AUTO` rows.

### 10. `manage_custom_benefit` — `RO: false | Dest: true | Idemp: false | OW: false`
Create or delete a user-defined benefit not in the standard catalog.
- **Inputs**:
  - `action: "create"`: `description`, `category`, `maxAmount` (number | null), `frequency`, `startDate` (`YYYY-MM-DD`), optional `endDate`, `creditCardId`, `cycleAlignment`, `fixedCycleStartMonth`, `fixedCycleDurationMonths`, `occurrencesInCycle`.
  - `action: "delete"`: `benefitId` (required).
- **Returns**: `{ benefit? | deletedBenefitId?, auditId, revision }`.

### 11. `reconcile_statement_lines` — `RO: false | Dest: false* | Idemp: true | OW: false`
Match extracted credit lines or raw statement CSV/text against open wallet perks and apply unambiguous matches idempotently.
- **Inputs**:
  - Source (provide `lines` OR `text`):
    - `lines?`: `Array<{ postedDate: string | null, description: string, amount: number, cardDigitsHint?: string | null, cardMemberHint?: string | null, cardProductHint?: string | null }>` (`amount` = positive USD credit)
    - `text?`: raw CSV or statement text
  - Scope & mode: `mode?` (`"apply" | "preview"`, default `"apply"`), `playerFilter?`, `creditCardId?`, `idempotencyKey?`
- **Returns**: `{ applied[], alreadyClaimedBenefits[], ambiguousCredits[], missingCredits[], unmatchedLines[], summary, auditId?, revision }` where each matched line is fingerprinted via SHA-256 (`lineFingerprint`) so re-runs skip already-recorded credits.

### 12. `export_expiring_ics` — `RO: true | Dest: false | Idemp: true | OW: false`
Generate an RFC 5545 `.ics` calendar of safe-by charge deadlines and 9 AM `VALARM` reminders.
- **Inputs**: `horizonDays?` (integer, default `45`), `playerLabel?` (string), `baseBufferDays?` (`2 | 4 | 7`, default `4`; slow-posting credits automatically floor at `7` days)
- **Returns**: `{ ics: string, eventCount: number, generatedAt: string }`.

### 13. `undo_audit_entry` — `RO: false | Dest: false | Idemp: true | OW: false`
Inspect recent ledger mutations or revert a prior write by restoring its `before` snapshot and appending a compensating audit row.
- **Inputs**: `auditId?` (string — reverts that entry) OR `listRecentLimit?` (integer, e.g. `10` — lists recent audit entries without mutating).
- **Returns**: `{ undoneAuditId, compensatingAuditId, revision, alreadyUndone, restoredSummary }` (on undo) or `{ entries[] }` (on list).

### 14. `ingest_benefit_status` — `RO: false | Dest: false* | Idemp: true | OW: false`
Turn any free-form user dump (chat notes, spreadsheets, portal screenshots, or statement credits) into one deterministic, idempotent, single-`auditId` batch write.
- **Inputs**:
  - `cards?`: `Array<{ cardId?, card?, cardCatalogKey?, nickname?, playerLabel?, lastFourDigits?, openedDate?, benefits?: Array<{ benefitStatusId?, benefit?, benefitCatalogKey?, status?: "completed" | "unused" | "not_usable", usedAmount?, trackingMode?: "TRACK" | "AUTO_CLAIM" | "IGNORE" }> }>`
  - `statementText?` (string): optional raw CSV/TSV/statement text reconciled after card updates
  - `statementLines?`: optional `Array<{ postedDate?, description, amount, cardDigitsHint?, cardMemberHint?, cardProductHint? }>`
  - `createMissingCards?` (boolean, default `true`): matches existing cards by `cardId`, `(catalogKey + lastFourDigits)`, exact `nickname`, or single unambiguous copy without duplicating; creates missing cards (or new `lastFourDigits`/`nickname` copies) and immediately materializes cycles
  - `dryRun?` (boolean, default `false`): set `true` to preview without mutating
  - `expectedRevision?` (integer), `idempotencyKey?` (string)
- **Returns**: `{ applied, replayed, auditId, revision, cardsCreated[], cardsMatched[], benefitsUpdated[], trackingModesUpdated[], statementReconciliation?, needsDisambiguation[], unresolved[], walletTotals }`. Ambiguous cards/benefits are returned in `needsDisambiguation[]` without aborting valid items; a single `undo_audit_entry({ auditId })` reverts the entire batch (created cards, statuses, tracking modes, and statement claims).

---

## `perks-reminder` CLI Subcommands (Local Mode)

Global options: `--ledger <path>` (or env `PERKS_REMINDER_LEDGER`, default `~/.perks-reminder/ledger.json`), `--json` (machine-readable output).

| Command | Purpose & Common Flags |
|---|---|
| `perks-reminder status` | Show open perks, claimed/remaining USD, ROI (`--player <label>`, `--card <id>`, `--status open\|completed\|ignored\|all`, `--expiring <days>`, `--json`) |
| `perks-reminder add <shorthand>` | Add cards via shorthand (`perks-reminder add "plat x2, csr, aspire"`; optional `--player`, `--opened YYYY-MM-DD`, `--last4 1008`) |
| `perks-reminder use <card> <benefit>` | Log perk usage (`--amount <usd>`, `--complete`, `--unused`, `--not-usable`, `--idempotency-key <key>`) |
| `perks-reminder ingest <file.json\|->` | Apply a structured `ingest_benefit_status` JSON payload from file or stdin (`--dry-run`, `--no-create-missing`, `--idempotency-key <key>`, `--json`) |
| `perks-reminder reconcile <file\|->` | Reconcile CSV, PDF, or stdin statement text (`--preview`, `--apply`, `--player <label>`, `--card <id>`, `--idempotency-key <key>`, `--json`) |
| `perks-reminder undo [auditId]` | Revert a specific `auditId` or list recent entries (`--list [n]`, `--json`) |
| `perks-reminder auth login` | Browser-approved CLI/agent sign-in or sign-up via `/auth/cli` (`--web <url>`, `--client-name <name>`, `--no-open`, `--timeout <sec>`, `--json`; saves `0o600` PAT locally) |
| `perks-reminder auth status` | Verify the connected Perks Reminder Web account, live token validity, token prefix, and scopes (`--web <url>`, `--json`) |
| `perks-reminder auth logout` | Revoke the active Personal Access Token on Web and clear local credentials (`--web <url>`, `--json`) |
| `perks-reminder pull` | Pull the signed-in Perks Reminder Web wallet into the local ledger (`--mode replace\|merge` [default: `replace`], `--web <url>`, `--ledger <path>`, `--json`) |
| `perks-reminder push` | Push the local ledger up to the signed-in Perks Reminder Web account (`--mode merge\|replace` [default: `merge`], `--web <url>`, `--ledger <path>`, `--json`) |
| `perks-reminder export` | Write lossless `ledger.json` v2.0 to stdout or `--out <file>` |
| `perks-reminder import <file>` | Import `ledger.json` v2.0 (`--mode merge\|replace`) |
| `perks-reminder ics` | Output RFC 5545 expiring-credits `.ics` (`--horizon <days>`, `--player <label>`, `--out <file>`) |
| `perks-reminder mcp` | Start the stdio MCP server exposing all 14 tools |
| `perks-reminder catalog refresh` | Refresh cached catalog from `https://www.perks-reminder.com/catalog.json` using ETag/`If-None-Match` |

---

## `ledger.json` v2.0 Summary

Portable format shared by Local storage and Web `/api/ledger/{export,import}`:

- Top-level fields: `schemaVersion: "2.0"`, `revision` (monotonic CAS integer), `updatedAt` (ISO-8601 UTC), `catalogVersion`, `cards[]`, `customBenefits[]`, `benefitStatuses[]`, `trackingPreferences[]`, `statementClaims[]`, `auditLog[]` (Local retains last 500 entries).
- Portability invariant: cards reference immutable `cardCatalogKey`; standard statuses and tracking preferences reference `(creditCardId, benefitCatalogKey)` so Local <-> Web migrations never depend on Postgres CUIDs.
