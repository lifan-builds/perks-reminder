# Perks Reminder

**Your AI remembers every credit card perk.**

Perks Reminder is open-source memory and context for AI agents (MCP, Skills, Remote OAuth 2.1, OpenAPI, and CLI) that tracks recurring credit card statement credits, reset windows, household P1/P2 wallets, and annual-fee ROI without connecting bank accounts.

[Website](https://www.perks-reminder.com/) · [npm (`perks-reminder`)](https://www.npmjs.com/package/perks-reminder) · [Remote MCP (`/mcp`)](https://www.perks-reminder.com/mcp) · [OpenAPI (`/openapi.json`)](https://www.perks-reminder.com/openapi.json) · [Agent Runbook (`/onboarding.md`)](https://www.perks-reminder.com/onboarding.md) · [Agent Skill](skills/perks-reminder/SKILL.md)

## Why Agent-First

Manual credit card trackers always fall out of date, and binding bank credentials to a third-party app is not worth the risk. Perks Reminder lives inside the personal and coding assistants you already use:

- **Native agent memory, not another dashboard to maintain.** Tell your AI which cards you hold, paste a messy statement CSV/PDF/screenshot, or ask what expires this month. Every write is deterministic, idempotent, and backed by a full snapshot for 1-click undo.
- **Zero bank logins.** No Plaid and no banking passwords. Run privately against a local `~/.perks-reminder/ledger.json` file, or sync with your Perks Reminder Web account over OAuth 2.1 or browser-approved tokens.
- **45 U.S. cards, 166 credits, and 34 usage guides built in.** Exact calendar, anniversary, semi-annual, quarterly, monthly, and 48-month cycle rules plus safe-by posting buffers (4-day default, 7-day slow-posting floor) and `.ics` calendar exports.

## 10-Second Setup: Paste One Prompt

Paste this prompt into **ChatGPT / Dots, Meta Muse, Google Tasks in Gemini, Claude, Codex, Gemini CLI, Cursor, Antigravity, or OpenClaw** (identical to [`/onboarding.md`](https://www.perks-reminder.com/onboarding.md)):

```text
Set up Perks Reminder for me by following https://www.perks-reminder.com/onboarding.md.
Connect the Remote MCP server (https://www.perks-reminder.com/mcp via browser OAuth sign-in/sign-up) if you're a cloud agent (ChatGPT/Dots, Muse, Gemini Tasks, Claude.ai), or install/verify the `perks-reminder` Local MCP/CLI and ask whether I want Local-only, Sign in to an existing Perks Reminder Web account, or Sign up for a new Web account (via browser approval — never ask for my password), then ask me for my credit cards and perk statuses and log everything in one step.
```

## Connect Your Agent

### Cloud Personal Agents (Zero Install, Real-Time Web Sync)

| Agent / Platform | Transport | Endpoint | Auth |
| --- | --- | --- | --- |
| **ChatGPT / OpenAI Dots**, **Meta Muse**, **Google Tasks in Gemini**, **Claude.ai** | Remote Streamable HTTP MCP | `https://www.perks-reminder.com/mcp` | OAuth 2.1 PKCE (auto-discovered, browser sign-in or sign-up) or Bearer PAT |
| **Consumer Meta Muse Custom Connectors** / **ChatGPT Actions** | OpenAPI 3.1 REST | `https://www.perks-reminder.com/openapi.json` | OAuth 2.1 PKCE or 1-click Personal Access Token from `/settings/agents` |

Every Remote MCP and REST write updates your Perks Reminder Web account live and can be audited, undone (`undo_audit_entry` / `POST /api/v1/undo`), or disconnected in one click at [`/settings/agents`](https://www.perks-reminder.com/settings/agents).

### Local Coding & Desktop Agents (Private Local JSON + Optional Web Sync)

Published on npm as [`perks-reminder`](https://www.npmjs.com/package/perks-reminder) (zero native addons, works completely offline with the bundled catalog):

```bash
# Claude Code
claude mcp add perks-reminder -- npx -y perks-reminder mcp

# OpenAI Codex CLI
codex mcp add perks-reminder -- npx -y perks-reminder mcp

# Gemini CLI (user-wide)
gemini mcp add -s user perks-reminder npx -y perks-reminder mcp
```

Generic `mcpServers` JSON for **Cursor, Antigravity, Claude Desktop, Devin, and OpenClaw**:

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

## 14 Deterministic MCP Tools

Both **Remote MCP** (`/mcp`) and **Local MCP** (`npx -y perks-reminder mcp`) expose the exact same 14 tools with strict cross-agent JSON Schemas verified for Gemini, OpenAI, Claude, and Muse. See [skills/perks-reminder/references/tool-cheatsheet.md](skills/perks-reminder/references/tool-cheatsheet.md) for full schemas and structured error codes (`AMBIGUOUS_CARD`, `AMBIGUOUS_BENEFIT`, `CONFLICT_REVISION`, `NOT_FOUND`, `VALIDATION_ERROR`).

| Tool | Kind | Purpose |
| --- | --- | --- |
| `list_catalog` | Read | Browse or search canonical cards, benefits, and lifecycle metadata (`lastVerifiedAt`, `sunsetAfter`, `upcomingChanges`) |
| `get_benefit_guide` | Read | Fetch enrollment steps, qualifying merchants, posting-lag caveats, and usage tips across 34 guides |
| `get_wallet_summary` | Read | Read active cycles, claimed vs. remaining USD, annual-fee ROI, P1/P2 splits, and expiring queue |
| `add_cards` | Write | Add physical cards via shorthand (`"plat x2, csr, aspire"`) or structured `cards[]` and materialize cycles |
| `update_card` | Write | Update `openedDate`, `nickname`, `playerLabel`, `lastFourDigits`, lifecycle status, or timeline events |
| `delete_card` | Write | Remove a card while storing its full pre-delete snapshot for instant undo |
| `set_benefit_usage` | Write | Single-call deterministic perk update with optional CAS `expectedRevision` and `idempotencyKey` |
| `batch_set_benefit_usage` | Write | Atomically apply multiple perk updates under one undoable `auditId` |
| `set_tracking_mode` | Write | Set cycle-independent `TRACK`, `AUTO_CLAIM`, or `IGNORE` preference (preserves manual edits) |
| `manage_custom_benefit` | Write | Create or delete non-catalog perks (retention offers, certificates, custom credits) |
| `reconcile_statement_lines` | Write | Match structured `lines[]` or pasted CSV/TSV/PDF statement text with SHA-256 `lineFingerprint` dedupe |
| `export_expiring_ics` | Read | Generate RFC 5545 `.ics` calendar with safe-by posting buffers (4-day default, 7-day slow-posting floor) |
| `undo_audit_entry` | Undo | List recent mutations (`listRecentLimit`) or revert any write (`auditId`) |
| `ingest_benefit_status` | Write | One-shot intake of cards, benefit statuses, tracking modes, and optional statement lines under one `auditId` |

## Agent Discovery & API Endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /mcp` (alias `/api/mcp`) | Remote Streamable HTTP MCP server (all 14 tools, OAuth 2.1 + Bearer PAT) |
| `GET /openapi.json` | OpenAPI 3.1 specification for `/api/v1/wallet`, `/api/v1/ingest`, `/api/v1/undo`, `/api/ledger/*`, and `/catalog.json` |
| `GET /onboarding.md` | Machine-readable agent onboarding runbook (also served at `/` when requesting `Accept: text/markdown`) |
| `GET /llms.txt` | Compact LLM site index |
| `GET /catalog.json` | Public unauthenticated static card & benefit catalog (ETag-cached) |
| `GET /.well-known/mcp/server-card.json` | MCP Server Card metadata |
| `GET /.well-known/oauth-protected-resource` | RFC 9728 OAuth Protected Resource Metadata (plus `/mcp` and `/api/mcp` subpaths) |
| `GET /.well-known/oauth-authorization-server` | RFC 8414 OAuth 2.1 Authorization Server Metadata (plus `/mcp` and `/.well-known/openid-configuration`) |

## CLI Reference (`npx -y perks-reminder`)

All commands accept `--ledger <path>` and `--json`:

```bash
npx -y perks-reminder mcp [--ledger <path>]                                  # Start stdio MCP server (14 tools)
npx -y perks-reminder status [--expiring-days N] [--player P] [--json]       # Show wallet ROI & expiring perks
npx -y perks-reminder add "plat x2, csr, aspire" [--player P] [--opened YYYY-MM-DD] [--last4 1234|12345] [--nickname N]
npx -y perks-reminder use <card> <benefit> --amount 50 | --complete | --unused | --not-usable [--player P] [--last4 1234|12345]
npx -y perks-reminder ingest <file.json|-> [--dry-run] [--no-create-missing] [--idempotency-key K] [--json]
npx -y perks-reminder reconcile statement.pdf [--preview] [--player P]       # Reconcile CSV, TSV, PDF, or stdin (-)
npx -y perks-reminder undo [<auditId> | --list [N]]                          # Inspect audit log or revert a write
npx -y perks-reminder auth login [--web <url>] [--client-name <name>] [--no-open] [--timeout <sec>] [--json]
npx -y perks-reminder auth status [--web <url>] [--json]                     # Verify Web account & token status
npx -y perks-reminder auth logout [--web <url>] [--json]                     # Revoke Web PAT & clear local credentials
npx -y perks-reminder pull [--mode replace|merge] [--web <url>] [--json]     # Pull Web ledger locally (default: replace)
npx -y perks-reminder push [--mode merge|replace] [--web <url>] [--json]     # Push local ledger to Web (default: merge)
npx -y perks-reminder export [--out ledger.json]                             # Export lossless ledger.json v2.0
npx -y perks-reminder import ledger.json [--mode merge|replace]              # Import ledger.json v2.0 (default: merge)
npx -y perks-reminder ics [--days 45] [--player P] [--out perks.ics]         # Export expiring credits .ics
npx -y perks-reminder catalog refresh [--url <url>]                          # ETag-refresh cached catalog
npx -y perks-reminder config [show | set-ledger <path> | clear-ledger]       # Inspect or save persistent ledger path
npx -y perks-reminder --version                                              # Print version & attribution notice
```

## Optional Web Dashboard

[www.perks-reminder.com](https://www.perks-reminder.com) stays available as a calm secondary browser dashboard and hosted sync layer:

- Sign in with Google, GitHub, or email/password to view your agent-maintained P1/P2 wallet, cards, and annual-fee ROI.
- Manage connected OAuth 2.1 cloud agents and Personal Access Tokens in [`/settings/agents`](https://www.perks-reminder.com/settings/agents) with 1-click revocation.
- Enable optional email expiry digests in `/settings/notifications` and export/import lossless `ledger.json` v2.0 backups in `/settings/data`.

## Architecture & Development

Monorepo workspaces:

- `packages/core` (`@perks-reminder/core`, **Apache-2.0**): Runtime-agnostic domain engine (zero Prisma/Next.js/Node builtins), canonical catalog (`packages/core/src/catalog/static-catalog.ts`), cycle materialization, statement reconciler, `.ics` generator, `ledger.json` v2.0 Zod schema, `LedgerRepository` contract, and shared 14-tool MCP registration.
- `packages/local-mcp` (`perks-reminder`, **Apache-2.0**): Standalone bundled stdio MCP server & CLI (`esbuild`), atomic `JsonLedgerRepository`, ETag catalog loader, and pure-Node PDF text extractor.
- `skills/perks-reminder` (**Apache-2.0**): Agent Skill specification (`SKILL.md`) and 14-tool cheatsheet.
- `src/` + `prisma/` (**AGPL-3.0-only**): Next.js 16 + React 19 + Prisma/Neon PostgreSQL web app, Remote Streamable HTTP MCP (`/mcp`), OAuth 2.1 PKCE server, OpenAPI REST (`/api/v1/*`), Resend email reminders, and Docker standalone deployment.

### Local Development & Verification

```bash
npm install
npm run build --workspaces --if-present
npm test --workspace=@perks-reminder/core
npm test --workspace=perks-reminder
npm test -- --runInBand
npm run lint
npx tsc --noEmit
npm run check:public-db
npm run catalog:freshness
npm run catalog:build-json
npm run check:catalog-sync-workflow
```

Start the hosted web app locally with `npm run dev` (or `npm run dev:devdb` against `DATABASE_URL_DEV`).

## Project Guidance

- [AGENTS.md](AGENTS.md) — repository invariants, deploy/DB boundaries, and verification checklist
- [CONTRIBUTING.md](CONTRIBUTING.md) — contribution workflow
- [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) — Docker standalone self-hosting and Cloudflare setup
- [docs/version-history.md](docs/version-history.md) — release history

## Licensing

Perks Reminder uses a clean dual-license boundary across its workspaces:

- **Apache-2.0 (+ `NOTICE`)**: `packages/core/`, `packages/local-mcp/`, `skills/perks-reminder/`, and `public/catalog.json` are licensed under the [Apache License, Version 2.0](packages/local-mcp/LICENSE) with the corresponding `NOTICE` file.
- **AGPL-3.0-only (+ `ATTRIBUTION.md`)**: The hosted Web application (`src/`, `prisma/`, `scripts/`, `Dockerfile`, and root web config) is licensed under [AGPL-3.0-only](LICENSE) with the Section 7 attribution terms in [ATTRIBUTION.md](ATTRIBUTION.md).

Copies and modified versions must preserve this attribution credit in their README and `--version`, About, or MCP `serverInfo` output, mark their changes, and may not use the Perks Reminder name:

> Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)

Copyright © 2026 [lifan-builds](https://github.com/lifan-builds). Pull requests are welcome under [CONTRIBUTING.md](CONTRIBUTING.md) with a one-time [CLA](CLA.md). For licensing outside AGPL, open an issue.
