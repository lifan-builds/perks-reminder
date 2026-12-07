---
name: perks-reminder
description: Track credit card perks, statement credits, annual fees, and P1/P2 household card cycles with Perks Reminder (Local MCP/CLI or Web Remote MCP). Use when the user asks which card perks or credits are unused or expiring, adds or updates credit cards, logs or undoes perk usage, reconciles statement PDFs, Amex/Chase screenshots, email receipts, or bank feeds against card credits, asks how to trigger a benefit, exports expiring perk reminders to .ics, or migrates ledger.json between Local and Web.
license: MIT
metadata:
  author: lifan-builds
  repository: https://github.com/lifan-builds/perks-reminder
---

# Perks Reminder

Track credit card perks, recurring statement credits, P1/P2 household cards, and annual-fee ROI through one shared tool contract. Consult [references/tool-cheatsheet.md](references/tool-cheatsheet.md) for exact parameter schemas, MCP annotations, error payloads, and CLI flags.

## Supported Modes

Both modes share the exact same 14 MCP tools and `ledger.json` v2.0 format:

- **Perks Reminder Local**: Headless stdio MCP (`perks-reminder mcp`) and CLI (`perks-reminder ...`) backed by a local JSON ledger (default `~/.perks-reminder/ledger.json`; override via `--ledger <path>` or `PERKS_REMINDER_LEDGER`). Uses a bundled card catalog refreshed via ETag from `https://www.perks-reminder.com/catalog.json`.
- **Perks Reminder Web (Remote MCP & REST Sync)**: Remote Streamable HTTP MCP at `https://www.perks-reminder.com/mcp` secured with OAuth 2.1 PKCE (`/.well-known/oauth-protected-resource`, RFC 7591 dynamic client registration, browser login/sign-up at `/oauth/authorize`, recommended scopes `mcp:tools ledger:read ledger:write`) — works natively with Meta Muse, ChatGPT / Dots, Claude.ai, and Gemini — plus an OpenAPI 3.1 REST fallback at `https://www.perks-reminder.com/openapi.json` (`/api/v1/wallet`, `/api/v1/ingest`, `/api/v1/undo`) or Bearer PAT (`Authorization: Bearer pr_pat_...` stored in the agent's Secure Credentials Store) and CLI sync (`perks-reminder auth login`, `pull`, `push`). Every change stays live-synced with the Web dashboard, Audit Log + 1-click Undo, and email/`.ics` reminders.

Minimal Local MCP server configuration (Claude Code, Codex, Gemini CLI, OpenClaw):

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": { "PERKS_REMINDER_LEDGER": "~/.perks-reminder/ledger.json" }
    }
  }
}
```

If MCP tools are unavailable in a local shell session, invoke the `perks-reminder` CLI (`status`, `add`, `use`, `ingest`, `reconcile`, `undo`, `auth login|status|logout`, `pull`, `push`, `export`, `import`, `ics`, `mcp`, `catalog refresh`) with `--json`.

## MCP Tool Surface (14 Tools)

| Tool | Role | Key Behavior |
|---|---|---|
| `list_catalog` | Browse cards & benefits | Search by `query`, `issuer`, or `cardCatalogKey`; includes `lastVerifiedAt`, `sunsetAfter`, `upcomingChanges` |
| `get_benefit_guide` | Usage & trigger rules | Enrollment steps, qualifying merchants, posting lag, and failure modes |
| `get_wallet_summary` | Wallet & expiring brief | Open/completed/ignored cycles, ROI, expiring queue; empty wallet returns guided onboarding prompt |
| `add_cards` | Onboard cards | Accepts `shorthand` (`"plat x2, csr, aspire"`) or structured `cards[]`; materializes active cycles |
| `update_card` | Card metadata & lifecycle | Set `openedDate`, `nickname`, `playerLabel`, `lastFourDigits`, fee/SUB dates, status, or `appendEvent` |
| `delete_card` | Remove a card | Deletes card and snapshots full pre-delete state in audit log for undo |
| `set_benefit_usage` | Update one perk | Single-call deterministic write; supports `benefitStatusId` or natural card/benefit selectors |
| `batch_set_benefit_usage` | Update multiple perks | Atomic multi-perk write under one `auditId` for single-step undo |
| `set_tracking_mode` | Permanent perk preference | `TRACK` (default), `AUTO_CLAIM` (auto-claim each cycle), or `IGNORE` (exclude from to-do & ROI) |
| `manage_custom_benefit` | Custom perks | `action: "create"` or `"delete"` for non-catalog credits, retention perks, or certificates |
| `reconcile_statement_lines` | Match statement credits | Accepts structured `lines[]` or raw `text`; auto-applies unambiguous matches idempotently |
| `export_expiring_ics` | Calendar reminders | Generates RFC 5545 `.ics` with safe-by posting-buffer deadlines and 9 AM `VALARM` alerts |
| `undo_audit_entry` | Inspect or revert writes | Lists recent audit entries (`listRecentLimit`) or restores `before` snapshot (`auditId`) |
| `ingest_benefit_status` | One-shot structured intake | Matches/creates cards without duplicates, sets tracking modes & monetary/non-monetary statuses, reconciles optional statement lines under one undoable `auditId` |

## Zero-Friction Onboarding Flow (Copy-Paste Prompt)

When a new or returning user pastes an onboarding prompt or asks you to set up Perks Reminder from scratch:

1. **Connect Remote MCP (cloud agents) or verify Local MCP/CLI (local agents).**
   - **Cloud agents (Meta Muse, ChatGPT / Dots, Claude.ai, Gemini):** Connect to `https://www.perks-reminder.com/mcp` (Streamable HTTP) using OAuth 2.1 auto-discovery (`https://www.perks-reminder.com/.well-known/oauth-protected-resource`, scopes `mcp:tools ledger:read ledger:write`). Guide the user through browser consent at `/oauth/authorize` plus any host site-access approval, save the connector persistently if supported, and **skip Step 2** (Remote MCP is already live-synced with Perks Reminder Web). Fall back to `https://www.perks-reminder.com/openapi.json` or a PAT from `/settings/agents` (entered only in the agent's Secure Credentials Store) if the host does not support Remote MCP or OAuth 2.1 DCR. In cloud sandboxes without outbound `npx` or direct HTTP fetch (such as Google Tasks in Gemini), do not run `npx -y perks-reminder` — use the host's Remote Browser to load `https://www.perks-reminder.com/catalog.json`, `/onboarding.md`, or `/benefits` (with visible user browser sign-in).
   - **Local agents:** Check whether the 14 MCP tools are already connected (e.g., `get_wallet_summary`) or verify the CLI with `perks-reminder --version`. If neither is installed, install `perks-reminder` (or run via `npx -y perks-reminder`) and offer the minimal MCP config above.

2. **Ask where their wallet should live (Local agents only — never ask for passwords in chat).**
   Offer three clear choices:
   - **Local-only**: Store everything privately in `~/.perks-reminder/ledger.json` with zero account required.
   - **Sign in to an existing Perks Reminder Web account**: Run `perks-reminder auth login` (prints a short code and opens/links `/auth/cli` for browser approval — Google, GitHub, or Email+Password stay in the browser), then run `perks-reminder pull` (default `--mode replace`; pass `--mode merge` to preserve existing local cards) to fetch their existing Web wallet locally.
   - **Sign up for a new Perks Reminder Web account**: Run `perks-reminder auth login`, click **Create a new account** on `/auth/cli` and approve access in the browser, then sync local changes up with `perks-reminder push` (default `--mode merge`; or `--mode replace`) after ingesting cards.
   - Use `perks-reminder auth status` to confirm the signed-in account and `perks-reminder auth logout` to revoke the token at any time.

3. **Inspect with `get_wallet_summary` first, then convert any free-form dump into ONE `ingest_benefit_status` call.**
   - Call `get_wallet_summary` right after connecting: if cards already exist (returning Web user), immediately summarize claimed USD, remaining USD, net ROI, and open credits with nearest safe-by charge dates, then ask what to mark used, ignore, or add.
   - If the wallet is empty (or the user shares new updates), invite them to paste whatever they already have—casual chat text, a spreadsheet/Notion table, Amex/Chase portal screenshots, or statement credit lines—and normalize everything into a single deterministic, idempotent `ingest_benefit_status` call (or `perks-reminder ingest <file.json|-> --json` over CLI):

```json
{
  "cards": [
    {
      "card": "Amex Plat",
      "lastFourDigits": "10001",
      "openedDate": "2024-06-15",
      "playerLabel": "P1",
      "benefits": [
        { "benefit": "Monthly Uber Cash", "trackingMode": "AUTO_CLAIM" },
        { "benefit": "Equinox", "trackingMode": "IGNORE" },
        { "benefit": "Saks", "status": "completed" },
        { "benefit": "Resy", "usedAmount": 40 }
      ]
    },
    {
      "card": "Hilton Aspire",
      "lastFourDigits": "30003",
      "benefits": [
        { "benefit": "Annual Free Night Reward", "status": "completed" }
      ]
    }
  ],
  "statementLines": [
    { "postedDate": "2026-12-03", "description": "AMEX AIRLINE FEE CREDIT", "amount": 200, "cardDigitsHint": "10001" }
  ],
  "idempotencyKey": "onboard-2026-12-05"
}
```

4. **Present a crisp onboarding summary and resolve any ambiguities.**
   - Render a compact Markdown table of applied card/benefit updates, tracking modes (`AUTO_CLAIM`/`IGNORE`), and reconciled statement credits, followed by `walletTotals` (claimed USD, remaining USD, net ROI, and perks expiring within 30 days) and the single `auditId` (e.g., `Say "undo" to revert audit aud_...`).
   - If `needsDisambiguation[]` or `unresolved[]` is non-empty, ask one concise follow-up listing the exact returned candidates (`displayName`, `nickname`, `lastFourDigits`, `playerLabel`) or catalog suggestions—never guess or create duplicate copies.
   - If the user chose Web sync, run `perks-reminder push` once updates are applied so their Web dashboard reflects the new wallet immediately.

## Direct Single-Call Write Discipline

1. **Act in one tool call when intent is clear.** Do not insert confirmation loops before routine perk usage updates, tracking-mode switches, or clean statement credit matches.
2. **Prefer absolute, idempotent writes.** Pass absolute `usedAmount` or `markComplete: true` (over relative `addAmount`) and a deterministic `idempotencyKey` (e.g., `chat-2026-12-05-plat-uber-15` or `reconcile-2026-12-amex-1008`) so retries replay safely without double-counting.
3. **Never guess on ambiguity.** When a tool returns `AMBIGUOUS_CARD` or `AMBIGUOUS_BENEFIT`, stop and ask one concise question listing the exact returned candidates (`displayName`, `nickname`, `lastFourDigits`, `playerLabel`). Always pass `playerLabel` and `lastFourDigits` when the user provides them, and include them in briefs for multi-card or P1/P2 wallets.
4. **Always note `auditId` on writes.** Include the returned `auditId` briefly (e.g., `(audit: aud_...)`) so the user can say "undo that" and restore state immediately via `undo_audit_entry`.
5. **Recover cleanly from structured errors.**
   - `AMBIGUOUS_CARD` / `AMBIGUOUS_BENEFIT`: stop and present the returned candidate list; re-call using the disambiguated `cardId` / `benefitStatusId`.
   - `CONFLICT_REVISION`: re-read `get_wallet_summary`, verify the current balance, and retry once against the fresh revision.
   - `NOT_FOUND` / `VALIDATION_ERROR`: verify IDs or date formats (`YYYY-MM-DD`) via `get_wallet_summary` or `list_catalog` before retrying.
6. **Preserve history on card closure.** When a user closes or product-changes a card, call `update_card` (`lifecycleStatus: "CLOSED"` or `"PRODUCT_CHANGED"`, `closedDate`, `appendEvent`) instead of `delete_card`, unless they explicitly want the card erased. Only run `delete_card`, `manage_custom_benefit(action="delete")`, or `undo_audit_entry` when asked.

## Response & Multi-Player Clarity

- Distinguish duplicate cards and household players consistently using `[P1]`/`[P2]`, nickname, and last 4 digits whenever present.
- Lead briefs with actionable remaining USD and safe-by charge dates rather than dumping raw JSON.
- End every mutating response with a compact audit reference (e.g., `Logged $15 Uber Cash on Amex Platinum [P1] ••1008 (audit: aud_01J...). Say "undo" to revert.`).

## High-Leverage Workflows

### 1. One-Turn Wallet Onboarding

When `get_wallet_summary` shows an empty wallet or the user lists their cards and current perk progress:

- Prefer `ingest_benefit_status` whenever the user shares cards alongside used perks, `AUTO_CLAIM`/`IGNORE` preferences, or statement lines—it creates missing cards (matching existing copies without duplicates), materializes active cycles, and applies every update under one undoable `auditId`.
- Call `add_cards({ shorthand })` for cards-only rapid setup—handles comma/newline lists, `xN`/`*N` multiples, and aliases (`plat`, `bizplat`, `gold`, `bizgold`, `csr`, `csp`, `aspire`, `surpass`, `brilliant`, `boundless`, `ritz`, `venturex`), e.g., `"plat x2, csr, aspire"`.
- Use `add_cards({ cards: [...] })` when adding bare cards with known `openedDate`, `lastFourDigits`, `nickname`, or `playerLabel` (`P1`/`P2`).
- Summarize newly materialized open credits and remind the user that adding `openedDate` via `update_card` makes card-anniversary cycles (such as 4-year Global Entry or anniversary hotel credits) exact.

### 2. Natural-Language Perk Updates & Guides

- **Single perk**: Call `set_benefit_usage` with `benefitStatusId` or natural selectors (`cardQuery`, `benefitQuery`, `playerLabel`, `lastFourDigits`) plus `usedAmount`, `markComplete`, `markUnused`, or `markNotUsable`.
- **Multiple perks in one turn**: Call `batch_set_benefit_usage` so every change lands atomically under one `auditId`.
- **Always-used / unwanted perks**: Switch via `set_tracking_mode` (`AUTO_CLAIM` for automatic credits like monthly Uber Cash; `IGNORE` to hide irrelevant perks from open lists and ROI; `TRACK` to restore). Leaving `AUTO_CLAIM` reverts only `AUTO` rows and leaves `USER` edits intact.
- **How-to questions**: Call `get_benefit_guide` before advising on enrollment, qualifying merchants, or posting lag; check `list_catalog` for `lastVerifiedAt`, `sunsetAfter`, and `upcomingChanges`.

### 3. Zero-Friction Multi-Source Reconciliation

When the user attaches a statement PDF, drops an Amex/Chase screenshot, points to Gmail/email credit receipts, or connects a Plaid/bank feed:

1. Read the source natively with your own vision, file, email, or finance tools—never ask the user to manually retype rows or install browser scripts.
2. Normalize credit rows into `lines[]` (`{ postedDate, description, amount, cardDigitsHint?, cardMemberHint?, cardProductHint? }`) with `amount` as a positive USD number (e.g., `50` for a `-$50.00` credit), or pass raw pasted CSV/statement text via `text`.
3. Call `reconcile_statement_lines` (default `mode: "apply"`, optional `playerFilter`, `creditCardId`, `idempotencyKey`). Unambiguous high-confidence matches auto-apply idempotently via SHA-256 `lineFingerprint` dedupe:

```json
{
  "lines": [
    { "postedDate": "2026-12-03", "description": "AMEX RESY CREDIT", "amount": 100, "cardDigitsHint": "1008" },
    { "postedDate": "2026-12-04", "description": "SAKS FIFTH AVENUE CREDIT", "amount": 50, "cardDigitsHint": "1008" }
  ],
  "idempotencyKey": "reconcile-2026-12-amex-1008"
}
```

4. Report `applied[]` (with `auditId` and total recorded USD), flag `missingCredits` still unclaimed before cycle close, and ask one targeted follow-up **only** for `ambiguousCredits` listing their returned candidates.

### 4. Expiring-Credit Brief, `.ics` Export & OpenClaw Heartbeat

- Call `get_wallet_summary({ expiringWithinDays })` (e.g., `7`, `14`, or `30`) to report open credits nearing cycle close, claimed vs remaining USD, and annual-fee ROI.
- Highlight slow-posting credits explicitly: default safe-by buffer is **4 days** before cycle close, while shipped retail, airline fee, and prepaid hotel/portal credits (Saks, Dell, Lululemon, Oura, FHR/THC, Hilton resort, Splurge, The Edit) require a **7-day** buffer so the charge *posts* before the window ends. Also note any `sunsetAfter` ("last chance") or `upcomingChanges` warnings.
- Generate calendar alerts on demand with `export_expiring_ics({ horizonDays, playerLabel })` (RFC 5545 `.ics` with safe-by deadlines and 9 AM `VALARM` reminders).
- For unattended OpenClaw checks, add this snippet to `HEARTBEAT.md`:

```markdown
## Perks Reminder — Expiring Credits
Call `get_wallet_summary(expiringWithinDays=7)` (or `perks-reminder status --expiring 7 --json`).
- If no open tracked credits expire within 7 days, reply `HEARTBEAT_OK` and stay silent.
- Otherwise post a concise bullet list (card, player, remaining USD, safe-by charge date, slow-posting warning) and offer to run `export_expiring_ics`.
```

### 5. Local <-> Web Lossless `ledger.json` v2.0 Sync & Migration

Both modes read and write `ledger.json` v2.0 anchored on immutable `cardCatalogKey` (`card:...`) and `benefitCatalogKey` (`benefit:...`) instead of database IDs, preserving cards, P1/P2 labels, cycle statuses, tracking modes, custom benefits, and statement claim fingerprints losslessly:

- **Direct CLI sync (recommended)**: Connect once via `perks-reminder auth login`, pull from Web with `perks-reminder pull [--mode replace|merge]` (default `replace`), and push local updates with `perks-reminder push [--mode merge|replace]` (default `merge`).
- **Manual file export/import (Local -> Web)**: Run `perks-reminder export --out ledger.json`, then import at Web `/settings/data` (or `POST /api/ledger/import` with `mode: "merge"` or `"replace"`).
- **Manual file export/import (Web -> Local)**: Export from `/settings/data` (or `GET /api/ledger/export`), then run `perks-reminder import ledger.json --mode merge` (or `--mode replace`).
- Refresh the local ETag-cached catalog anytime with `perks-reminder catalog refresh`.
