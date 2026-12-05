# Perks Reminder

Perks Reminder is a free, open-source credit card perks, statement credits, and annual-fee ROI ledger for humans and AI agents. Track recurring benefits across P1/P2 households, reconcile statement PDFs/CSVs/screenshots, export safe-by `.ics` reminders, and look up benefit usage guides without connecting bank accounts.

[Open Perks Reminder Web](https://www.perks-reminder.com/) · [Agent Onboarding Runbook (`onboarding.md`)](https://www.perks-reminder.com/onboarding.md) · [Agent Skill (`skills/perks-reminder/SKILL.md`)](skills/perks-reminder/SKILL.md) · [Portfolio Overview (`clifan.com/perks-reminder`)](https://clifan.com/perks-reminder/)

## Fastest Setup: Copy-Paste Agent Prompt

Paste this prompt into Claude Code, Codex, Gemini CLI, ChatGPT, or OpenClaw (matches [`/landing`](https://www.perks-reminder.com/landing) and [`/onboarding.md`](https://www.perks-reminder.com/onboarding.md)):

```text
Set up Perks Reminder for me by following https://www.perks-reminder.com/onboarding.md.
Install or verify the `perks-reminder` Local MCP/CLI, ask whether I want Local-only, Sign in to an existing Perks Reminder Web account, or Sign up for a new Web account (via browser approval — never ask for my password), then ask me for my credit cards and perk statuses and log everything in one step.
```

## Two Modes, One Tool Contract

Both **Perks Reminder Local** and **Perks Reminder Web** share the exact same 14 MCP tools (`@perks-reminder/core`), canonical 45-card / 166-benefit / 34-guide catalog, and lossless `ledger.json` v2.0 format:

- **Perks Reminder Local** (`packages/local-mcp`, npm package `perks-reminder`): Headless stdio MCP server (`npx perks-reminder mcp`) and CLI backed by an atomic local JSON ledger (`~/.perks-reminder/ledger.json` by default). Works completely offline using the bundled catalog, with on-demand ETag refresh from `https://www.perks-reminder.com/catalog.json`. Zero native C++ addons.
- **Perks Reminder Web** (`www.perks-reminder.com`): Hosted web dashboard with Google/GitHub/email sign-in, P1/P2 wallet views, optional daily email reminders, static `/catalog.json`, `/onboarding.md`, and `/llms.txt` feeds, browser-approved CLI/agent auth (`perks-reminder auth login` via `/auth/cli`, revocable anytime at `/settings/agents`), and lossless `ledger.json` v2.0 `pull`/`push` sync *(Phase 2 adds Remote Streamable HTTP MCP, OAuth 2.1 for ChatGPT & Claude directories, and Web Audit Log + Undo)*.

### Configurable Ledger Path Precedence (Local Mode)

1. Explicit `--ledger <path>` flag
2. `PERKS_LEDGER_PATH` environment variable (or `PERKS_REMINDER_LEDGER`)
3. Persistent config in `~/.perks-reminder/config.json` (`{ "ledgerPath": "..." }`, managed via `perks-reminder config set-ledger <path>`)
4. Default `~/.perks-reminder/ledger.json`

## Quick Start: Local MCP Configs

Install globally (`npm install -g perks-reminder`) or invoke directly with `npx -y perks-reminder mcp`. Pair with [skills/perks-reminder/SKILL.md](skills/perks-reminder/SKILL.md) for direct single-call agent workflows and OpenClaw heartbeats.

### Claude Code

```bash
claude mcp add perks-reminder -- npx -y perks-reminder mcp
```

Or add to `.mcp.json`:

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": {
        "PERKS_LEDGER_PATH": "~/.perks-reminder/ledger.json"
      }
    }
  }
}
```

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": {
        "PERKS_LEDGER_PATH": "~/.perks-reminder/ledger.json"
      }
    }
  }
}
```

### Codex

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.perks-reminder]
command = "npx"
args = ["-y", "perks-reminder", "mcp"]

[mcp_servers.perks-reminder.env]
PERKS_LEDGER_PATH = "~/.perks-reminder/ledger.json"
```

### Gemini CLI

Add to `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": {
        "PERKS_LEDGER_PATH": "~/.perks-reminder/ledger.json"
      }
    }
  }
}
```

### OpenClaw

Register the local MCP server and load [skills/perks-reminder/SKILL.md](skills/perks-reminder/SKILL.md):

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": {
        "PERKS_LEDGER_PATH": "~/.perks-reminder/ledger.json"
      }
    }
  }
}
```

For unattended expiring-credit alerts, add the heartbeat snippet from [skills/perks-reminder/SKILL.md](skills/perks-reminder/SKILL.md) to `HEARTBEAT.md`.

## MCP Tool Surface (14 Tools)

See [skills/perks-reminder/references/tool-cheatsheet.md](skills/perks-reminder/references/tool-cheatsheet.md) for complete schemas, annotations, and structured error codes (`AMBIGUOUS_CARD`, `AMBIGUOUS_BENEFIT`, `CONFLICT_REVISION`, `NOT_FOUND`, `VALIDATION_ERROR`).

| Tool | Purpose |
| --- | --- |
| `list_catalog` | Browse or search canonical cards, benefits, and lifecycle metadata (`lastVerifiedAt`, `sunsetAfter`, `upcomingChanges`) |
| `get_benefit_guide` | Fetch enrollment rules, qualifying merchants, posting-lag caveats, and tips |
| `get_wallet_summary` | Read materialized active cycles, claimed vs. remaining USD, annual-fee ROI, and expiring queue |
| `add_cards` | Onboard cards via shorthand (`"plat x2, csr, aspire"`) or structured `cards[]` and materialize cycles |
| `update_card` | Update `openedDate`, `nickname`, `playerLabel`, `lastFourDigits`, lifecycle status, or timeline events |
| `delete_card` | Remove a card with full pre-delete audit snapshot for instant undo |
| `set_benefit_usage` | Single-call deterministic perk update with optional CAS `expectedRevision` and `idempotencyKey` |
| `batch_set_benefit_usage` | Atomically apply multiple perk updates under one undoable `auditId` |
| `set_tracking_mode` | Set permanent `TRACK`, `AUTO_CLAIM`, or `IGNORE` preference per benefit |
| `manage_custom_benefit` | Create or delete user-defined non-catalog perks (retention offers, certificates, custom credits) |
| `reconcile_statement_lines` | Match structured `lines[]` or raw CSV/text against open perks with SHA-256 `lineFingerprint` dedupe |
| `export_expiring_ics` | Generate RFC 5545 `.ics` calendar with safe-by posting buffers (4-day default, 7-day slow-posting floor) and 9 AM `VALARM` alerts |
| `undo_audit_entry` | Inspect recent mutations (`listRecentLimit`) or revert a prior write (`auditId`) |
| `ingest_benefit_status` | One-shot structured intake of cards, benefit statuses, tracking modes, and optional statement lines under one undoable `auditId` |

## CLI Reference (`perks-reminder`)

All commands accept `--ledger <path>` and `--json`:

```bash
perks-reminder mcp [--ledger <path>]                                  # Start stdio MCP server (14 tools)
perks-reminder status [--expiring-days N] [--player P] [--json]       # Show wallet ROI & expiring perks
perks-reminder add "plat x2, csr, aspire" [--player P] [--opened YYYY-MM-DD] [--last4 1234|12345] [--nickname N]
perks-reminder use <card> <benefit> --amount 50 | --complete | --unused | --not-usable [--player P] [--last4 1234|12345]
perks-reminder ingest <file.json|-> [--dry-run] [--no-create-missing] [--idempotency-key K] [--json]
perks-reminder reconcile statement.pdf [--preview] [--player P]       # Reconcile CSV, PDF, or stdin (-)
perks-reminder undo [<auditId> | --list [N]]                          # Inspect audit log or undo a write
perks-reminder auth login [--web <url>] [--client-name <name>] [--no-open] [--timeout <sec>] [--json]
perks-reminder auth status [--web <url>] [--json]                     # Verify Web account & token status
perks-reminder auth logout [--web <url>] [--json]                     # Revoke Web PAT & clear credentials
perks-reminder pull [--mode replace|merge] [--web <url>] [--json]     # Pull Web ledger locally (default: replace)
perks-reminder push [--mode merge|replace] [--web <url>] [--json]     # Push local ledger to Web (default: merge)
perks-reminder export [--out ledger.json]                             # Export lossless ledger.json v2.0
perks-reminder import ledger.json [--mode merge|replace]              # Import ledger.json v2.0 (default: merge)
perks-reminder ics [--days 45] [--player P] [--out perks.ics]         # Export expiring credits .ics
perks-reminder catalog refresh [--url <url>]                          # ETag-refresh cached catalog
perks-reminder config [show | set-ledger <path> | clear-ledger]       # Inspect or save persistent ledger path
perks-reminder --version                                              # Print version & attribution notice
```

## Architecture & Development

Monorepo workspaces:

- `packages/core` (`@perks-reminder/core`, Apache-2.0): Runtime-agnostic domain engine, static catalog (`packages/core/src/catalog/static-catalog.ts`), cycle materialization, statement reconciler, `.ics` generator, `ledger.json` v2.0 Zod schema, `LedgerRepository` contract, and shared 14-tool MCP server registration.
- `packages/local-mcp` (`perks-reminder`, Apache-2.0): Local stdio MCP server, CLI, atomic `JsonLedgerRepository`, ETag catalog loader, and pure-Node PDF text extractor.
- `skills/perks-reminder` (Apache-2.0): Agent Skill specification and tool cheatsheet.
- `src/` + `prisma/` (AGPL-3.0-only): Next.js 16 + React 19 + Prisma/Neon PostgreSQL web app (`docs/SELF_HOSTING.md`), Resend email reminders, and Docker standalone deployment.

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
