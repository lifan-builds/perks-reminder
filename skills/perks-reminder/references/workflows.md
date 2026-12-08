# Perks Reminder — Setup, Onboarding, Reconciliation & Sync Workflows

Load this reference when onboarding a new wallet, setting up Local/Remote MCP, reconciling statements, configuring unattended heartbeat alerts, or migrating `ledger.json` between Local and Web. See [tool-cheatsheet.md](tool-cheatsheet.md) for exact tool schemas, error codes, and CLI flags.

## 1. Local & Remote MCP Setup

### Local Mode (Stdio MCP & CLI)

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

If MCP tools are unavailable in a local shell session, invoke `perks-reminder` (`status`, `add`, `use`, `ingest`, `reconcile`, `undo`, `auth login|status|logout`, `pull`, `push`, `export`, `import`, `ics`, `mcp`, `catalog refresh`) with `--json`. Local uses a bundled card catalog refreshed via ETag from `https://www.perks-reminder.com/catalog.json`.

### Web Mode (Remote MCP & REST Sync)

- **Cloud agents (Meta Muse, ChatGPT / Dots, Claude.ai, Gemini):** Connect to `https://www.perks-reminder.com/mcp` (Streamable HTTP) using OAuth 2.1 PKCE auto-discovery (`https://www.perks-reminder.com/.well-known/oauth-protected-resource`, RFC 7591 dynamic client registration, browser consent at `/oauth/authorize`, recommended scopes `mcp:tools ledger:read ledger:write`). Save the connector persistently if supported; Remote MCP is already live-synced with Perks Reminder Web, Audit Log + 1-click Undo, and email/`.ics` reminders.
- **REST / PAT fallback:** If the host does not support Remote MCP or OAuth 2.1 DCR, use the OpenAPI 3.1 REST API at `https://www.perks-reminder.com/openapi.json` (`/api/v1/wallet`, `/api/v1/ingest`, `/api/v1/undo`) with a Bearer PAT (`Authorization: Bearer pr_pat_...` from `/settings/agents`, stored only in the agent's Secure Credentials Store).
- **Restricted cloud sandboxes** (no outbound `npx` or direct HTTP fetch, e.g., Google Tasks in Gemini): Do not run `npx -y perks-reminder`; use the host's Remote Browser to load `https://www.perks-reminder.com/catalog.json`, `/onboarding.md`, or `/benefits` (with visible user browser sign-in).

## 2. Zero-Friction Onboarding Flow

1. **Connect or verify tools:**
   - **Cloud agents:** Connect Remote MCP above and skip Step 2.
   - **Local agents:** Check whether the 14 MCP tools are connected (e.g., `get_wallet_summary`) or verify the CLI (`perks-reminder --version`). If neither is installed, install `perks-reminder` (or run via `npx -y perks-reminder`) and offer the minimal MCP config above.
2. **Choose wallet storage (Local agents only — never ask for passwords in chat):**
   - **Local-only:** Store privately in `~/.perks-reminder/ledger.json` (zero account required).
   - **Sign in to existing Web account:** Run `perks-reminder auth login` (prints a short code and opens `/auth/cli` for browser approval via Google, GitHub, or Email+Password), then `perks-reminder pull` (default `--mode merge`, preserving any existing local-only cards; pass `--mode replace` to mirror Web exactly).
   - **Sign up for a new Web account:** Run `perks-reminder auth login`, click **Create a new account** on `/auth/cli` and approve in browser, then run `perks-reminder push` (default `--mode merge`; or `--mode replace`) after ingesting cards.
   - Check status anytime with `perks-reminder auth status`; revoke via `perks-reminder auth logout`.
3. **Inspect first, then ingest in ONE `ingest_benefit_status` call:**
   - Call `get_wallet_summary` immediately after connecting. If cards already exist, summarize claimed USD, remaining USD, net ROI, and open credits with nearest safe-by charge dates, then ask what to update.
   - If empty (or the user shares casual text, spreadsheet/Notion tables, Amex/Chase screenshots, or statement credit lines), normalize everything into one idempotent `ingest_benefit_status` call (or `perks-reminder ingest <file.json|-> --json`):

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

   - For cards-only rapid setup, call `add_cards({ shorthand })` (comma/newline lists, `xN`/`*N` multiples, aliases: `plat`, `bizplat`, `gold`, `bizgold`, `csr`, `csp`, `aspire`, `surpass`, `brilliant`, `boundless`, `ritz`, `venturex`, e.g., `"plat x2, csr, aspire"`), or `add_cards({ cards: [...] })` when `openedDate`, `lastFourDigits`, `nickname`, or `playerLabel` are known. Remind the user that adding `openedDate` via `update_card` makes card-anniversary cycles (such as 4-year Global Entry or anniversary hotel credits) exact.
4. **Summarize & resolve ambiguities:**
   - Render a compact Markdown table of applied card/benefit updates, tracking modes (`AUTO_CLAIM`/`IGNORE`), and reconciled statement credits, followed by `walletTotals` (claimed USD, remaining USD, net ROI, perks expiring within 30 days) and the single `auditId` (`Say "undo" to revert audit aud_...`).
   - If `needsDisambiguation[]` or `unresolved[]` is non-empty, ask one concise follow-up listing exact returned candidates (`displayName`, `nickname`, `lastFourDigits`, `playerLabel`) or catalog suggestions — never guess or create duplicate copies.
   - If Web sync is enabled in Local mode, run `perks-reminder push` once updates land.

## 3. Zero-Friction Multi-Source Reconciliation

When the user provides a statement PDF, Amex/Chase screenshot, email credit receipt, or bank feed:

1. Read the source natively with your own vision, file, email, or finance tools — never ask the user to manually retype rows or install browser scripts.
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

### Pair With Any Connected Read-Only Financial, Transaction, or Email Source

When the user already has a read-only personal-finance aggregator, transaction MCP, email connector, or spreadsheet authorized in the same agent session, pair it with Perks Reminder for zero-upload credit reconciliation while keeping bank logins completely out of Perks Reminder:

1. Read posted statement-credit, refund, or benefit-receipt items for the active cycle from that already-authorized source — never ask for bank credentials or tokens in chat — extracting each item's posting date (`postedDate`), merchant/description (`description`), positive USD `amount`, and card account name or last 4–5 digits (`cardProductHint` / `cardDigitsHint`).
2. Preview first with `reconcile_statement_lines({ lines, mode: "preview" })` when verifying matches, or commit in one idempotent call via `reconcile_statement_lines({ lines, mode: "apply", idempotencyKey: "<source>-YYYY-MM" })` (default `mode: "apply"`) — or combine statement credits with card/benefit updates via `ingest_benefit_status({ cards, statementLines, idempotencyKey })`.
3. SHA-256 `lineFingerprint` dedupe skips already-recorded credits on re-runs, auto-applies unambiguous matches under one undoable `auditId`, and asks a single targeted follow-up only for `ambiguousCredits` (e.g., duplicate household cards).

## 4. Expiring Briefs, `.ics` Export & OpenClaw Heartbeat

- **Safe-by posting buffers:** Default is **4 days** before cycle close; slow-posting credits (shipped retail, airline fee, and prepaid hotel/portal credits — Saks, Dell, Lululemon, Oura, FHR/THC, Hilton resort, Splurge, The Edit) require a **7-day** buffer so the charge *posts* before the window closes. Always surface `sunsetAfter` ("last chance") and `upcomingChanges` warnings.
- **Calendar export:** Call `export_expiring_ics({ horizonDays, playerLabel })` for RFC 5545 `.ics` events with safe-by deadlines and 9 AM `VALARM` alerts.
- **OpenClaw `HEARTBEAT.md` snippet:**

```markdown
## Perks Reminder — Expiring Credits
Call `get_wallet_summary(expiringWithinDays=7)` (or `perks-reminder status --expiring 7 --json`).
- If no open tracked credits expire within 7 days, reply `HEARTBEAT_OK` and stay silent.
- Otherwise post a concise bullet list (card, player, remaining USD, safe-by charge date, slow-posting warning) and offer to run `export_expiring_ics`.
```

## 5. Local <-> Web Lossless `ledger.json` v2.0 Sync & Migration

Both modes share `ledger.json` v2.0 anchored on immutable `cardCatalogKey` (`card:...`) and `benefitCatalogKey` (`benefit:...`), preserving cards, P1/P2 labels, cycle statuses, tracking modes, custom benefits, and statement claim fingerprints losslessly:

- **Direct CLI sync (recommended):** `perks-reminder auth login`, then `perks-reminder pull [--mode merge|replace]` (default `merge`) and `perks-reminder push [--mode merge|replace]` (default `merge`).
- **Manual file export/import (Local -> Web):** `perks-reminder export --out ledger.json`, then import at Web `/settings/data` (or `POST /api/ledger/import` with `mode: "merge"` or `"replace"`).
- **Manual file export/import (Web -> Local):** Export from `/settings/data` (or `GET /api/ledger/export`), then run `perks-reminder import ledger.json --mode merge` (or `--mode replace`).
- **Catalog refresh:** Run `perks-reminder catalog refresh` anytime to refresh the ETag-cached local catalog.
