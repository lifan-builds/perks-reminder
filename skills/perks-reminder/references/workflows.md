# Perks Reminder — Setup, Onboarding, Reconciliation & Sync Workflows

See [tool-cheatsheet.md](tool-cheatsheet.md) for error codes, tool invariants, and `ledger.json` v2.0 portability.

## 1. Local & Remote MCP Setup

### Local Mode (Stdio MCP & CLI)

```bash
# Gemini CLI (local stdio — note `--` before `-y`)
gemini mcp add -s user perks-reminder npx -- -y perks-reminder mcp

# Gemini CLI (hosted Remote MCP via OAuth 2.1; restart CLI then run `/mcp auth perks-reminder`)
gemini mcp add --transport http -s user perks-reminder https://www.perks-reminder.com/mcp
```

Generic `mcpServers` JSON (Cursor, Antigravity `~/.gemini/config/mcp_config.json`, Claude Desktop, OpenClaw — Antigravity also supports hosted Remote MCP via `"serverUrl": "https://www.perks-reminder.com/mcp"`):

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

If MCP is unavailable in a shell, call `perks-reminder` CLI directly (`perks-reminder --help`).

### Web Mode (Remote MCP & REST)

- **Cloud agents (Claude.ai, ChatGPT, Gemini Web, Meta Muse):** Streamable HTTP MCP at `https://www.perks-reminder.com/mcp` with OAuth 2.1 PKCE discovery (`/.well-known/oauth-protected-resource`, RFC 7591 DCR, `/oauth/authorize`, scopes `mcp:tools ledger:read ledger:write`). Live-synced with Web UI and Audit Log.
- **When chat cannot self-add a custom MCP connector (Gemini Web/Mobile, ChatGPT Plus / Dots, Claude.ai before Web Settings setup):** If the host has a Node/npm cloud shell (e.g., ChatGPT Dots), fall back directly to `npx -y perks-reminder` CLI (local `ledger.json` or `perks-reminder auth login` + `pull`/`push`). Otherwise guide the user to add `https://www.perks-reminder.com/mcp` manually:
  - **Gemini Web (`gemini.google.com`):** Settings → Connected Apps → Custom apps → Add a custom app (requires personal US Google Account, 18+, English UI, and Keep Activity ON; Gemini Mobile / Workspace / non-English / Skills users can copy their card perks from `https://www.perks-reminder.com/checkup` or use Gemini CLI).
  - **ChatGPT Web / Claude.ai:** Web Settings → Connectors.
- **REST / PAT fallback:** OpenAPI 3.1 at `https://www.perks-reminder.com/openapi.json` (`/api/v1/{wallet,ingest,undo}`) with `Authorization: Bearer pr_pat_...` from `/settings/agents` (store only in the agent's secret store).
- **Restricted sandboxes** (no outbound `npx` or HTTP): Load `https://www.perks-reminder.com/catalog.json`, `/onboarding.md`, `/checkup`, or `/benefits` in the host browser with visible user sign-in.

## 2. Zero-Friction Onboarding Flow

1. **Verify tools:** Cloud agents use Remote MCP above (skip Step 2). Local agents verify MCP tools or `perks-reminder` CLI (`npx -y perks-reminder`).
2. **Choose storage (Local only — never ask for passwords in chat):**
   - **Local-only:** Private `~/.perks-reminder/ledger.json`.
   - **Existing Web account:** `perks-reminder auth login` (approve in browser at `/auth/cli`), then `perks-reminder pull` (merge default preserves local-only cards; replace mirrors Web).
   - **New Web account:** `perks-reminder auth login` (create account in browser), ingest cards, then `perks-reminder push`.
   - Status/revoke: `perks-reminder auth status` / `auth logout`.
3. **Inspect, then batch in ONE `ingest_benefit_status` call:**
   - Call `get_wallet_summary` first. If populated, report claimed/remaining USD, net ROI, and nearest safe-by dates.
   - If empty (or given notes/spreadsheets/screenshots/statements), send one idempotent `ingest_benefit_status` payload:

```json
{
  "cards": [{
    "card": "Amex Plat", "lastFourDigits": "10001", "openedDate": "2024-06-15", "playerLabel": "P1",
    "benefits": [
      { "benefit": "Monthly Uber Cash", "trackingMode": "AUTO_CLAIM" },
      { "benefit": "Equinox", "trackingMode": "IGNORE" },
      { "benefit": "Saks", "status": "completed" },
      { "benefit": "Resy", "usedAmount": 40 }
    ]
  }],
  "statementLines": [
    { "postedDate": "2026-12-03", "description": "AMEX AIRLINE FEE CREDIT", "amount": 200, "cardDigitsHint": "10001" }
  ],
  "idempotencyKey": "onboard-2026-12-05"
}
```

   - For cards-only setup, use `add_cards({ shorthand: "plat x2, csr, aspire" })` (or structured `cards[]` with `openedDate` for exact anniversary cycles).
4. **Summarize:** Render a compact table of applied updates, `walletTotals`, and `auditId`. Ask one follow-up only for `needsDisambiguation[]` / `unresolved[]`. Run `perks-reminder push` if Local Web sync is active.

## 3. Zero-Friction Multi-Source Reconciliation

For statement PDFs, issuer screenshots, email receipts, or authorized read-only finance/email connectors (never ask for bank logins/tokens):

1. Extract posted credit/refund items natively — never ask the user to retype rows.
2. Normalize to `lines[]` (`{ postedDate, description, amount, cardDigitsHint?, cardMemberHint?, cardProductHint? }`, positive USD `amount`) or pass raw CSV/text via `text`.
3. Call `reconcile_statement_lines` (default `mode: "apply"`, or `"preview"` first; SHA-256 `lineFingerprint` dedupes re-runs):

```json
{
  "lines": [{ "postedDate": "2026-12-03", "description": "AMEX RESY CREDIT", "amount": 100, "cardDigitsHint": "1008" }],
  "idempotencyKey": "reconcile-2026-12-amex-1008"
}
```

4. Report `applied[]` + `auditId`, flag `missingCredits`, and ask one question only for `ambiguousCredits`.

## 4. Expiring Briefs, `.ics` Export & OpenClaw Heartbeat

- **Safe-by buffers:** **4d** default; **7d** for slow-posting retail/airline/hotel credits (Saks, Dell, Lululemon, Oura, FHR/THC, Hilton resort, Splurge, The Edit). Surface `sunsetAfter` and `upcomingChanges`.
- **OpenClaw `HEARTBEAT.md`:**

```markdown
## Perks Reminder — Expiring Credits
Call `get_wallet_summary(expiringWithinDays=7)` (or `perks-reminder status --expiring 7 --json`).
- If none expire within 7 days, reply `HEARTBEAT_OK`.
- Otherwise list card, player, remaining USD, safe-by date, slow-posting note, and offer `export_expiring_ics`.
```

## 5. Local <-> Web Lossless `ledger.json` v2.0 Sync & Migration

- **CLI sync (recommended):** `perks-reminder auth login`, then `pull` / `push` (merge default; replace mirrors exactly).
- **Manual file sync:** `perks-reminder export` -> Web `/settings/data` (`POST /api/ledger/import`), or Web `/settings/data` (`GET /api/ledger/export`) -> `perks-reminder import ledger.json`.
- **Catalog:** `perks-reminder catalog refresh` (ETag refresh from `https://www.perks-reminder.com/catalog.json`).
