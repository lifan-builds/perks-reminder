# Perks Reminder

**Your AI remembers every credit card perk.**

Perks Reminder is open-source (**AGPL-3.0-only** for the core engine, CLI, MCP server, and catalog; **MIT** for the Agent Skill) memory and context for AI agents — shipping a runtime-agnostic domain engine (`@perks-reminder/core`), a canonical 88-card / 377-credit / 44-guide catalog, a zero-login local stdio MCP server & CLI (`perks-reminder`), and an Agent Skill (`SKILL.md`).

[Website](https://www.perks-reminder.com/) · [npm (`perks-reminder`)](https://www.npmjs.com/package/perks-reminder) · [npm (`@perks-reminder/core`)](https://www.npmjs.com/package/@perks-reminder/core) · [Remote MCP (`/mcp`)](https://www.perks-reminder.com/mcp) · [OpenAPI (`/openapi.json`)](https://www.perks-reminder.com/openapi.json) · [Agent Runbook (`/onboarding.md`)](https://www.perks-reminder.com/onboarding.md) · [Agent Skill](skills/perks-reminder/SKILL.md)

[![Glama MCP Server](https://glama.ai/mcp/servers/lifan-builds/perks-reminder/badges/score.svg)](https://glama.ai/mcp/servers/lifan-builds/perks-reminder)

![Perks Reminder Local CLI demo — add cards, reconcile credits, inspect safe-by deadlines, and 1-click undo](docs/media/local-cli-demo.gif)

[Star Perks Reminder on GitHub](https://github.com/lifan-builds/perks-reminder) · [Watch the 10-second CLI demo](https://raw.githubusercontent.com/lifan-builds/perks-reminder/main/docs/media/perks-reminder-demo-10s.gif)

<details>
<summary>Watch a cloud agent (ChatGPT Dot) run <code>perks-reminder</code> on a sample 4-card wallet</summary>

![ChatGPT Dot running Perks Reminder CLI on a 4-card sample wallet with zero login](docs/media/chatgpt-dot-demo.gif)

</details>

## Why Agent-First

Manual credit card trackers always fall out of date, and binding bank credentials to a third-party app is not worth the risk. Perks Reminder lives inside the personal and coding assistants you already use:

- **Native agent memory, not another dashboard to maintain.** Tell your AI which cards you hold, paste a messy statement CSV/PDF/screenshot, or ask what expires this month. Every write is deterministic, idempotent, and backed by a full snapshot for 1-click undo.
- **Zero bank logins.** No Plaid and no banking passwords. Run privately against a local `~/.perks-reminder/ledger.json` file, or optionally sync with your [Perks Reminder Web](https://www.perks-reminder.com) account over OAuth 2.1 or browser-approved tokens.
- **88 U.S. cards, 377 credits, and 44 usage guides built in.** Exact calendar, anniversary, semi-annual, quarterly, monthly, and 48-month cycle rules plus safe-by posting buffers (4-day default, 7-day slow-posting floor) and `.ics` calendar exports.

## 10-Second Setup: Paste One Prompt

Paste this prompt into **Meta Muse, ChatGPT / Dots, Claude, Codex, Gemini CLI, Cursor, Antigravity, or OpenClaw** (identical to [`/onboarding.md`](https://www.perks-reminder.com/onboarding.md)):

```text
Set up Perks Reminder for me by following https://www.perks-reminder.com/onboarding.md.
If you're a cloud agent (Meta Muse, ChatGPT / Dots, Claude.ai, Gemini Web), use the Remote Streamable HTTP MCP server at https://www.perks-reminder.com/mcp via OAuth 2.1 auto-discovery (https://www.perks-reminder.com/.well-known/oauth-protected-resource, scopes: mcp:tools ledger:read ledger:write; save persistently if supported). If you cannot self-add a custom MCP connector from chat (e.g., Gemini Web/Mobile, ChatGPT Plus / Dots, or Claude.ai before manual setup), do NOT stop: fall back to the `perks-reminder` CLI (`npx -y perks-reminder`) if you have a shell with Node/npm, or guide me to add https://www.perks-reminder.com/mcp manually (ChatGPT Web / Claude.ai: Settings -> Connectors; Gemini Web at gemini.google.com: Settings -> Connected Apps -> Custom apps -> Add a custom app, requires personal US Google account + English UI + Keep Activity ON; or copy my perks from https://www.perks-reminder.com/checkup if custom MCP isn't available here). If you're a local agent or using the CLI, install/verify `perks-reminder` and ask whether I want Local-only, Sign in to an existing Web account, or Sign up for a new Web account (browser approval only — never ask for bank logins or passwords). Once connected, call get_wallet_summary first: if my wallet already has cards, show my unused credits and upcoming safe-by deadlines; otherwise ask for my cards and perk statuses and log everything in one ingest_benefit_status call.
```

## Connect Your Agent

### Local Coding & Desktop Agents (Private Local JSON + Optional Web Sync)

Published on npm as [`perks-reminder`](https://www.npmjs.com/package/perks-reminder) (zero native addons, works completely offline with the bundled catalog):

```bash
# Claude Code
claude mcp add perks-reminder -- npx -y perks-reminder mcp

# OpenAI Codex CLI
codex mcp add perks-reminder -- npx -y perks-reminder mcp

# Gemini CLI — local offline stdio (note `--` before `-y`)
gemini mcp add -s user perks-reminder npx -- -y perks-reminder mcp

# Gemini CLI — hosted Remote MCP (OAuth 2.1, live Web sync)
gemini mcp add --transport http -s user perks-reminder https://www.perks-reminder.com/mcp
# Restart Gemini CLI, then run: /mcp auth perks-reminder
```

Generic `mcpServers` JSON for **Cursor, Antigravity, Claude Desktop, Devin, and OpenClaw** (for **Antigravity** `~/.gemini/config/mcp_config.json`, you can also connect hosted Remote MCP with `"serverUrl": "https://www.perks-reminder.com/mcp"` or via **Manage MCP Servers → + Custom**):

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

Pair with [skills/perks-reminder/SKILL.md](skills/perks-reminder/SKILL.md) for single-call workflows and OpenClaw `HEARTBEAT.md` expiring-credit checks.

#### Optional Local ↔ Web Sync

```bash
npx -y perks-reminder auth login   # Browser-approved token (Sign In or Sign Up)
npx -y perks-reminder pull         # Pull Web ledger into local ledger.json
npx -y perks-reminder push         # Push local updates back to Web (default: merge)
```

Local ledger path precedence: `--ledger <path>` → `PERKS_LEDGER_PATH` / `PERKS_REMINDER_LEDGER` → `~/.perks-reminder/config.json` (`perks-reminder config set-ledger <path>`) → `~/.perks-reminder/ledger.json`.

### Cloud Personal Agents (Hosted Remote MCP & OpenAPI)

For zero-install cloud agents, connect directly to the hosted sync service at [www.perks-reminder.com](https://www.perks-reminder.com):

| Agent / Platform | Transport | Endpoint | Auth |
| --- | --- | --- | --- |
| **Meta Muse**, **ChatGPT / OpenAI Dots**, **Claude.ai**, **Gemini Web (`gemini.google.com`)** | Remote Streamable HTTP MCP (recommended) | `https://www.perks-reminder.com/mcp` | OAuth 2.1 PKCE (auto-discovered via `/.well-known/oauth-protected-resource`, scopes `mcp:tools ledger:read ledger:write`) or Bearer PAT |
| **ChatGPT Actions** / **REST-only Custom Connectors** | OpenAPI 3.1 REST (fallback) | `https://www.perks-reminder.com/openapi.json` | OAuth 2.1 PKCE or Personal Access Token from `/settings/agents` (stored in Secure Credentials Store) |

Every Remote MCP and REST write updates your Perks Reminder Web account live and can be audited, undone (`undo_audit_entry` / `POST /api/v1/undo`), or disconnected in one click at [`/settings/agents`](https://www.perks-reminder.com/settings/agents).

> **Note for Gemini Web, ChatGPT / Dots & Claude.ai:** Unlike Meta Muse, chat windows in Gemini, ChatGPT, and Claude.ai cannot self-add custom MCP connectors from a pasted prompt:
> - **Gemini Web (`gemini.google.com`):** Go to **Settings → Connected Apps → Custom apps → Add a custom app** and paste `https://www.perks-reminder.com/mcp` (Google requires a personal US Google Account, 18+, English UI, and **Keep Activity** turned on; once added on Web it syncs to mobile). If you use Gemini Mobile without Web setup, a non-English UI, a Workspace account, or Gemini Skills, use [perks-reminder.com/checkup](https://www.perks-reminder.com/checkup) (**Copy perks for Gemini / Any AI**) or **Gemini CLI / Antigravity** above.
> - **ChatGPT Web & Claude.ai:** Add `https://www.perks-reminder.com/mcp` once in **Web Settings → Connectors** (Developer Mode on ChatGPT Web where supported). On **ChatGPT Plus / Dots** where custom MCP connectors aren't available on your plan, run `npx -y perks-reminder` directly in your Dot's cloud shell (local `ledger.json` or `perks-reminder auth login` Web sync) or use OpenAPI Actions (`/openapi.json`).

## 16 Deterministic MCP Tools

Both **Local MCP** (`npx -y perks-reminder mcp`) and **Remote MCP** (`https://www.perks-reminder.com/mcp`) share the exact same 16-tool contract defined in `@perks-reminder/core`, with strict cross-agent JSON Schemas verified for Gemini, OpenAI, Claude, and Muse. See [skills/perks-reminder/references/tool-cheatsheet.md](skills/perks-reminder/references/tool-cheatsheet.md) for full schemas and structured error codes (`AMBIGUOUS_CARD`, `AMBIGUOUS_BENEFIT`, `CONFLICT_REVISION`, `NOT_FOUND`, `VALIDATION_ERROR`).

| Tool | Kind | Purpose |
| --- | --- | --- |
| `list_catalog` | Read | Browse or search canonical cards, benefits, and lifecycle metadata (`lastVerifiedAt`, `sunsetAfter`, `upcomingChanges`) |
| `get_benefit_guide` | Read | Fetch enrollment steps, qualifying merchants, posting-lag caveats, and usage tips across 44 guides |
| `get_wallet_summary` | Read | Read active cycles, claimed vs. remaining USD, annual-fee ROI, P1/P2 splits, and expiring queue |
| `add_cards` | Write | Add physical cards via shorthand (`"plat x2, csr, aspire"`) or structured `cards[]` and materialize cycles |
| `update_card` | Write | Update `openedDate`, `nickname`, `playerLabel`, `lastFourDigits`, lifecycle status, or timeline events |
| `delete_card` | Write | Remove a card while storing its full pre-delete snapshot for instant undo |
| `set_benefit_usage` | Write | Update one perk and use `idempotencyKey` for safe retries |
| `batch_set_benefit_usage` | Write | Atomically apply multiple perk updates under one undoable `auditId` |
| `set_tracking_mode` | Write | Set cycle-independent `TRACK`, `AUTO_CLAIM`, or `IGNORE` preference (preserves manual edits) |
| `manage_custom_benefit` | Write | Create or delete non-catalog perks (retention offers, certificates, custom credits) |
| `reconcile_statement_lines` | Write | Match structured `lines[]` or pasted CSV/TSV/PDF statement text with SHA-256 `lineFingerprint` dedupe |
| `export_expiring_ics` | Read | Generate RFC 5545 `.ics` calendar with safe-by posting buffers (4-day default, 7-day slow-posting floor) |
| `undo_audit_entry` | Undo | List recent mutations (`listRecentLimit`) or revert any write (`auditId`) |
| `ingest_benefit_status` | Write | One-shot intake of cards, benefit statuses, tracking modes, and optional statement lines under one `auditId` |
| `recommend_best_card` | Read | Rank the best wallet card for any merchant or category after FTF, network rules, and unused credits |
| `report_issue` | Feedback | Submit a user-confirmed, zero-PII bug, missing perk, or issuer-drift report |

## CLI Reference (`npx -y perks-reminder`)

All commands accept `--ledger <path>` and `--json`:

```bash
npx -y perks-reminder mcp [--ledger <path>]                                  # Start stdio MCP server (16 tools)
npx -y perks-reminder status [--expiring-days N] [--player P] [--json]       # Show wallet ROI & expiring perks
npx -y perks-reminder add "plat x2, csr, aspire" [--player P] [--opened YYYY-MM-DD] [--last4 1234|12345] [--nickname N]
npx -y perks-reminder use <card> <benefit> --amount 50 | --complete | --unused | --not-usable [--player P] [--last4 1234|12345]
npx -y perks-reminder ingest <file.json|-> [--dry-run] [--no-create-missing] [--idempotency-key K] [--json]
npx -y perks-reminder reconcile statement.pdf [--preview] [--player P]       # Reconcile CSV, TSV, PDF, or stdin (-)
npx -y perks-reminder undo [<auditId> | --list [N]]                          # Inspect audit log or revert a write
npx -y perks-reminder auth login [--web <url>] [--client-name <name>] [--no-open] [--timeout <sec>] [--json]
npx -y perks-reminder auth status [--web <url>] [--json]                     # Verify Web account & token status
npx -y perks-reminder auth logout [--web <url>] [--json]                     # Revoke Web PAT & clear local credentials
npx -y perks-reminder pull [--mode merge|replace] [--web <url>] [--json]     # Pull Web ledger locally (default: merge)
npx -y perks-reminder push [--mode merge|replace] [--web <url>] [--json]     # Push local ledger to Web (default: merge)
npx -y perks-reminder export [--out ledger.json]                             # Export lossless ledger.json v2.0
npx -y perks-reminder import ledger.json [--mode merge|replace]              # Import ledger.json v2.0 (default: merge)
npx -y perks-reminder ics [--days 45] [--player P] [--out perks.ics]         # Export expiring credits .ics
npx -y perks-reminder catalog refresh [--url <url>]                          # ETag-refresh cached catalog
npx -y perks-reminder config [show | set-ledger <path> | clear-ledger]       # Inspect or save persistent ledger path
npx -y perks-reminder update [--check] [--json]                              # Check for or install the latest CLI release
npx -y perks-reminder --version                                              # Print version & attribution notice
```

## Using `@perks-reminder/core` Directly

Install the runtime-agnostic core engine to embed the catalog, cycle math, statement reconciler, `.ics` generator, or 16-tool MCP registration inside your own TypeScript app or server:

```bash
npm install @perks-reminder/core
```

See [packages/core/README.md](packages/core/README.md) for API details.

## Repository Structure

```text
packages/
  core/                    # @perks-reminder/core — runtime-agnostic domain engine, catalog, cycle math, MCP tool contract
  local-mcp/               # perks-reminder — bundled stdio MCP server, CLI, JsonLedgerRepository, pure-Node PDF extractor
skills/
  perks-reminder/          # Agent Skill (SKILL.md + references/tool-cheatsheet.md)
scripts/
  audit-catalog-freshness.ts  # Deterministic offline catalog schema & lifecycle audit
docs/
  community-data-quality-loop.md
  benefit-usage-sources.md
```

The optional hosted Web dashboard and OAuth 2.1 Remote MCP server run at [www.perks-reminder.com](https://www.perks-reminder.com) on top of `@perks-reminder/core` and `perks-reminder`.

## Local Development & Verification

```bash
npm install
npm run build
npm run typecheck
npm test
npm run catalog:freshness
```

Catalog PRs and issuer-drift updates are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/community-data-quality-loop.md](docs/community-data-quality-loop.md).

## License & Trademarks

- **Core engine, Local MCP/CLI & Catalog (`packages/`, `scripts/`):** Licensed under the [GNU Affero General Public License, Version 3 only](LICENSE) (`AGPL-3.0-only`) with Section 7 attribution and non-endorsement terms in [ATTRIBUTION.md](ATTRIBUTION.md) and [NOTICE](NOTICE). Running the local MCP/CLI on your own machine has zero copyleft obligations. **Hosting or operating a modified or network-accessible version for other users triggers AGPL-3.0 Section 13** (you must prominently publish your complete corresponding source under `AGPL-3.0-only` and retain all attribution notices). Need a commercial license without AGPL obligations? Open an issue or contact `lifan-builds`.
- **Hosted Web Service (`www.perks-reminder.com`):** The hosted dashboard, curated card artwork, and cloud infrastructure are proprietary services operated by `lifan-builds` and are not licensed for scraping, mirroring, or cloning.
- **Agent Skill (`skills/perks-reminder/`):** Licensed under the [MIT License](skills/perks-reminder/LICENSE) so you can freely copy, remix, and share `SKILL.md` across any agent or skill registry.
- **Trademarks:** See [TRADEMARKS.md](TRADEMARKS.md). Forks and redistributions must retain the attribution notice in [ATTRIBUTION.md](ATTRIBUTION.md):

> Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)

Copyright © 2025-2026 [lifan-builds](https://github.com/lifan-builds). Contributions are accepted under [CONTRIBUTING.md](CONTRIBUTING.md) with a one-time [CLA](CLA.md), which lets lifan-builds maintain the hosted sync service at [www.perks-reminder.com](https://www.perks-reminder.com) alongside the open-source release.
