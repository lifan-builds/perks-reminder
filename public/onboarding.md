# Perks Reminder — Agent Onboarding Runbook

> Served statically at `https://www.perks-reminder.com/onboarding.md` (zero database or login required).
> Follow these three steps in order to set up Perks Reminder for the user in under two minutes.

## Non-Negotiable Privacy & Security Rules

- **Never ask for bank logins, Plaid tokens, full card numbers, or Perks Reminder passwords in chat.**
- Web sign-in and new-account sign-up happen **strictly in the user's browser** through `perks-reminder auth login` (device-code browser approval).
- Only last 4 digits (or 4–5 digits for Amex) are ever stored when the user wants to distinguish duplicate cards.

---

## Step 1 — Connect Remote MCP (Cloud Agents) or Local MCP/CLI

### Path A — Cloud Personal Agents (ChatGPT / OpenAI Dots, Meta Muse, Google Tasks in Gemini, Claude.ai)

If you are running in the cloud without a local filesystem:

1. **Remote Streamable HTTP MCP (recommended — all 14 tools, live-synced with Web):**
   - Connect to `https://www.perks-reminder.com/mcp`.
   - On first call, `/mcp` returns `401` with RFC 9728 `WWW-Authenticate` pointing to `https://www.perks-reminder.com/.well-known/oauth-protected-resource` (with RFC 8414 metadata, RFC 7591 Dynamic Client Registration, and PKCE `S256`).
   - Guide the user through the browser login/sign-up consent screen at `https://www.perks-reminder.com/oauth/authorize` (supports Google, GitHub, or Email sign-in/sign-up). Once approved, every MCP read and write is immediately live-synced with their Perks Reminder Web account — skip straight to **Step 3**!
2. **Custom Connectors / REST + OpenAPI (e.g., Consumer Muse Custom Connector or ChatGPT Actions):**
   - Load `https://www.perks-reminder.com/openapi.json` (`GET /api/v1/wallet`, `POST /api/v1/ingest`, `POST /api/v1/undo`).
   - Authenticate via OAuth 2.1 **or** ask the user to generate a Personal Access Token (`pr_pat_...`) at `https://www.perks-reminder.com/settings/agents` and store it in their agent's Secure Credentials Store (`Authorization: Bearer pr_pat_...`). Never ask for their account password in chat.

### Path B — Local Agents & Coding Harnesses (Claude Code, Codex, Gemini CLI, Antigravity, Devin, Cursor, OpenClaw)

1. Check if Perks Reminder MCP tools (`get_wallet_summary`, `ingest_benefit_status`) are already connected in this session, **or** check if the CLI is installed locally:
   ```bash
   command -v perks-reminder || npx -y perks-reminder --version
   ```
2. If not installed globally and the user wants persistent CLI access, install it or run via `npx`:
   ```bash
   npm install -g perks-reminder
   ```
3. To attach the 14-tool stdio MCP server in your agent harness:
   - **Claude Code:** `claude mcp add perks-reminder -- npx -y perks-reminder mcp`
   - **Codex:** `codex mcp add perks-reminder -- npx -y perks-reminder mcp`
   - **Gemini CLI (user-wide):** `gemini mcp add -s user perks-reminder npx -y perks-reminder mcp`
   - **OpenClaw / Claude Desktop / Cursor / generic `mcpServers` JSON:**
   ```json
   {
     "mcpServers": {
       "perks-reminder": {
         "command": "npx",
         "args": ["-y", "perks-reminder", "mcp"],
         "env": {
           "PERKS_REMINDER_LEDGER": "~/.perks-reminder/ledger.json"
         }
       }
     }
   }
   ```
4. Optionally refresh the bundled card catalog (ETag-cached from `https://www.perks-reminder.com/catalog.json`):
   ```bash
   perks-reminder catalog refresh
   ```

---

## Step 2 — Ask the User Where to Store Their Ledger

Ask one short question with three choices:

> How would you like to run Perks Reminder?
> 1. **Local-only** — Keep everything privately in `~/.perks-reminder/ledger.json` on your machine (no account required).
> 2. **Sign in to an existing Perks Reminder Web account** — Connect your browser account and pull your cards and perk history locally.
> 3. **Create a new Perks Reminder Web account** — Sign up in your browser (Google, GitHub, or email) and push your initial wallet to the web dashboard for email expiration reminders.

Handle their choice deterministically:

- **Option 1 (Local-only):** Skip login and go directly to Step 3.
- **Option 2 (Sign in to existing Web account):**
  1. Run `perks-reminder auth login` (never ask for their password in chat).
  2. Show the printed verification URL (`https://www.perks-reminder.com/auth/cli?code=XXXX-XXXX`) and short code, and ask the user to open it in their browser, confirm the code matches, click **Sign in to existing account**, and click **Approve Access**.
  3. Once `auth login` succeeds, sync their existing Web ledger locally (default `--mode replace`; pass `--mode merge` to keep existing local-only cards):
     ```bash
     perks-reminder pull
     ```
  4. Inspect the existing wallet (`get_wallet_summary` or `perks-reminder status --json`) before Step 3 so you know what cards are already tracked.
- **Option 3 (Sign up for a new Web account):**
  1. Run `perks-reminder auth login`.
  2. Show the printed verification URL (`https://www.perks-reminder.com/auth/cli?code=XXXX-XXXX`) and short code, and ask the user to open it in their browser, click **Create a new account** (Google, GitHub, or email + verification link — email verification returns directly to `/auth/cli?code=...`), and click **Approve Access**.
  3. Complete Step 3 to populate their wallet locally, then push it to their new Web account (default `--mode merge`; pass `--mode replace` to mirror local exactly):
     ```bash
     perks-reminder push
     ```

Useful auth & sync commands:
- `perks-reminder auth login [--web <url>] [--client-name <name>] [--no-open] [--timeout <sec>] [--json]` — Start browser-approved device login and save a `0o600` Personal Access Token locally.
- `perks-reminder auth status [--web <url>] [--json]` — Verify the connected Web account, live token validity, and token prefix (`GET /api/auth/cli/me`).
- `perks-reminder auth logout [--web <url>] [--json]` — Revoke the local Personal Access Token (`POST /api/auth/cli/logout`) and delete local credentials. Tokens can also be revoked anytime at `https://www.perks-reminder.com/settings/agents`.
- `perks-reminder pull [--mode replace|merge] [--web <url>] [--ledger <path>] [--json]` — Pull Web wallet into local `ledger.json` (default: `replace`).
- `perks-reminder push [--mode merge|replace] [--web <url>] [--ledger <path>] [--json]` — Push local `ledger.json` up to Web (default: `merge`).

---

## Step 3 — Collect Cards & Perk Statuses → One Structured `ingest_benefit_status` Call

Invite the user to share their setup in **any free format**:

> Tell me which credit cards you have (plus any `[P1]`/`[P2]` household labels, nicknames, last 4–5 digits, or opened dates if you have multiple copies), which credits you already used this cycle, which perks you want to **auto-claim** or **ignore** permanently — or paste a statement CSV/PDF or portal screenshot.

Then execute in **one structured write call**:

1. Convert the user's message (and any parsed statement credits or screenshots) into a single `ingest_benefit_status` MCP tool call (or CLI `perks-reminder ingest payload.json --json`, or pipe JSON via stdin with `perks-reminder ingest - --json`):
   ```json
   {
     "cards": [
       {
         "card": "Amex Platinum",
         "lastFourDigits": "10001",
         "playerLabel": "P1",
         "openedDate": "2024-03-15",
         "benefits": [
           { "benefit": "Monthly Uber Cash", "trackingMode": "AUTO_CLAIM" },
           { "benefit": "Saks", "status": "completed", "usedAmount": 50 },
           { "benefit": "Equinox", "trackingMode": "IGNORE" }
         ]
       },
       {
         "card": "csr",
         "playerLabel": "P1",
         "benefits": [
           { "benefit": "Annual Travel Credit", "status": "completed", "usedAmount": 300 }
         ]
       }
     ],
     "createMissingCards": true,
     "idempotencyKey": "onboarding-2026-12-05"
   }
   ```
   - Pass `statementText` or `statementLines` in the same payload if the user provided statement credits.
   - `ingest_benefit_status` matches existing cards without creating duplicates, materializes active cycles for newly added cards, applies usage + tracking modes atomically under a single undoable `auditId`, and flags any ambiguous duplicate cards in `needsDisambiguation[]` without aborting the rest of the batch.
2. If the user connected a Web account in Step 2 (Option 2 or 3), sync the updated ledger back to Web:
   ```bash
   perks-reminder push
   ```
3. Present a **crisp Markdown summary table** covering:
   - Cards added or matched (with `[P1]`/`[P2]` and last digits when present)
   - Benefits marked used, `AUTO_CLAIM`, or `IGNORE`
   - Remaining open credits and nearest **safe-by charge dates** (4-day default posting buffer; 7-day buffer for slow-posting retail, airline fee, and prepaid hotel/portal credits)
   - Total claimed USD, remaining USD, and net annual-fee ROI
   - The returned `auditId` (noting the user can say `"undo"` to revert the entire batch via `undo_audit_entry`)
   - If `needsDisambiguation` is non-empty, ask **one** concise follow-up question listing the exact candidate cards or benefits returned by the tool.

---

## References

- Static catalog JSON (ETag-cacheable): `https://www.perks-reminder.com/catalog.json`
- Agent index: `https://www.perks-reminder.com/llms.txt`
- Portable Agent Skill (`SKILL.md`): `https://github.com/lifan-builds/perks-reminder/blob/main/skills/perks-reminder/SKILL.md`
- Tool & CLI Cheatsheet: `https://github.com/lifan-builds/perks-reminder/blob/main/skills/perks-reminder/references/tool-cheatsheet.md`
- Web Agent Settings & Token Revocation: `https://www.perks-reminder.com/settings/agents`
