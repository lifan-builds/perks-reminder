<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/wordmark-light.svg">
  <img alt="Perks Reminder" src="docs/assets/wordmark-light.svg" width="304">
</picture>

**Your AI remembers every credit card perk — zero bank logins.**

[![npm](https://img.shields.io/npm/v/perks-reminder?style=flat-square&label=npm&labelColor=0F172A&color=0F766E)](https://www.npmjs.com/package/perks-reminder)
[![catalog](https://img.shields.io/badge/catalog-120%20cards%20%C2%B7%20381%20credits-0F766E?style=flat-square&labelColor=0F172A)](packages/core/README.md)
[![license](https://img.shields.io/badge/license-AGPL--3.0%20%2F%20MIT%20skill-0F766E?style=flat-square&labelColor=0F172A)](LICENSE)

[简体中文](README_CN.md) · [Website](https://www.perks-reminder.com/) · [Remote MCP](https://www.perks-reminder.com/mcp) · [Agent Skill](skills/perks-reminder/SKILL.md) · [llms.txt](llms.txt)

[Miles & points](https://www.perks-reminder.com/loyalty) tracks separate balances, shared pools and expiry batches. Enter a check manually or use the [Skill](skills/perks-reminder/SKILL.md) with optional remote OAuth scopes `loyalty:read` and `loyalty:write`. Only you approve drafts. Hosted checks stay separate from card ledger sync.

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/perk-recall-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/perk-recall-light.svg">
  <img alt="Perks Reminder deterministic perk recall on a sample 3-card wallet" src="docs/assets/perk-recall-light.svg" width="100%">
</picture>

<details>
<summary>Watch recorded CLI &amp; cloud-agent demos (local terminal + ChatGPT Dot)</summary>

![Perks Reminder Local CLI demo — add cards, reconcile credits, inspect safe-by deadlines, and 1-click undo](docs/media/local-cli-demo.gif)

![ChatGPT Dot running Perks Reminder CLI on a 4-card sample wallet with zero login](docs/media/chatgpt-dot-demo.gif)

[Watch the 10-second CLI clip](https://raw.githubusercontent.com/lifan-builds/perks-reminder/main/docs/media/perks-reminder-demo-10s.gif)
</details>

## Why Perks Reminder

- **Deterministic agent memory, not another spreadsheet.** Add cards by shorthand, reconcile CSV/PDF statements, or ask which credits expire next. Every write is idempotent and backed by a pre-change snapshot for 1-click undo.
- **Zero bank logins.** No Plaid and no banking passwords. Run 100% offline against `~/.perks-reminder/ledger.json`, or optionally sync with [Perks Reminder Web](https://www.perks-reminder.com) via OAuth 2.1 PKCE.
- **120 U.S. cards, 381 credits, and 44 usage guides built in.** Calendar, anniversary, semi-annual, quarterly, monthly, and 48-month cycle rules plus safe-by posting buffers (4-day default, 7-day slow-posting floor) and `.ics` calendar exports.

## 10-Second Setup

Connect local coding agents to the bundled offline stdio MCP server (`perks-reminder` on npm):

```bash
claude mcp add perks-reminder -- npx -y perks-reminder mcp                  # Claude Code
codex mcp add perks-reminder -- npx -y perks-reminder mcp                   # OpenAI Codex CLI
gemini mcp add -s user perks-reminder npx -- -y perks-reminder mcp          # Gemini CLI (local)
gemini mcp add --transport http -s user perks-reminder https://www.perks-reminder.com/mcp # Gemini CLI (Web OAuth)
```

Or paste the one-prompt onboarding runbook ([`/onboarding.md`](https://www.perks-reminder.com/onboarding.md)) into **Meta Muse, ChatGPT, Claude, Codex, Gemini, Cursor, Antigravity, or OpenClaw**:

```text
Set up Perks Reminder for me by following https://www.perks-reminder.com/onboarding.md. Connect https://www.perks-reminder.com/mcp via OAuth 2.1 (or fall back to `npx -y perks-reminder` locally — never ask for bank logins). Call get_wallet_summary first; if empty, ask for my cards and log everything in one ingest_benefit_status call.
```

<details>
<summary>Generic <code>mcpServers</code> JSON, Cloud Agents (Remote MCP / OpenAPI), and Local ↔ Web Sync</summary>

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

**Cloud Personal Agents:** Connect `https://www.perks-reminder.com/mcp` (Streamable HTTP MCP, OAuth 2.1 PKCE auto-discovered at `/.well-known/oauth-protected-resource`, scopes `mcp:tools ledger:read ledger:write`) in **Meta Muse**, **ChatGPT Web / Claude.ai** (*Settings → Connectors*), or **Gemini Web** (*Settings → Connected Apps → Custom apps*). For REST-only connectors (e.g., ChatGPT Actions), use [`https://www.perks-reminder.com/openapi.json`](https://www.perks-reminder.com/openapi.json) with OAuth 2.1 or a PAT from [`/settings/agents`](https://www.perks-reminder.com/settings/agents).

**Optional Local ↔ Web Sync:** `npx -y perks-reminder auth login` → `pull` / `push` (default: lossless `ledger.json` v2.0 merge). Pair with [skills/perks-reminder/SKILL.md](skills/perks-reminder/SKILL.md) for single-call workflows and expiring-credit checks.
</details>

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-light.svg">
  <img alt="Perks Reminder architecture: AI agents, @perks-reminder/core, local stdio MCP, and hosted web UI" src="docs/assets/architecture-light.svg" width="100%">
</picture>

## 16 Deterministic MCP Tools & CLI

Both **Local MCP** (`npx -y perks-reminder mcp`) and **Remote MCP** (`https://www.perks-reminder.com/mcp`) share the exact 16-tool contract from [`@perks-reminder/core`](https://www.npmjs.com/package/@perks-reminder/core) (full schemas and error codes in [tool-cheatsheet.md](skills/perks-reminder/references/tool-cheatsheet.md)):

- **Read:** `list_catalog`, `get_benefit_guide`, `get_wallet_summary`, `recommend_best_card`, `export_expiring_ics`
- **Write:** `add_cards`, `update_card`, `delete_card`, `set_benefit_usage`, `batch_set_benefit_usage`, `set_tracking_mode`, `manage_custom_benefit`, `ingest_benefit_status`, `reconcile_statement_lines`, `undo_audit_entry`
- **Feedback:** `report_issue` (user-confirmed, zero-PII bug or issuer-drift report)

<details>
<summary>Full CLI reference, <code>@perks-reminder/core</code> SDK, and local development</summary>

```bash
npx -y perks-reminder status [--expiring-days N] [--player P] [--json]       # Wallet ROI & expiring perks
npx -y perks-reminder add "plat x2, csr, aspire" [--player P] [--last4 1234] # Add cards via shorthand
npx -y perks-reminder use <card> <benefit> --amount 50 | --complete          # Record perk usage
npx -y perks-reminder reconcile statement.pdf [--preview] [--player P]       # Reconcile CSV/TSV/PDF/stdin
npx -y perks-reminder ics [--days 45] [--out perks.ics]                      # Export safe-by .ics reminders
npx -y perks-reminder undo [<auditId> | --list [N]]                          # Inspect or revert any write
npx -y perks-reminder auth login | pull | push | export | import | catalog refresh | config | update
```

**Embed the engine:** `npm install @perks-reminder/core` — see [packages/core/README.md](packages/core/README.md).
**Repository layout:** `packages/core` (`@perks-reminder/core`), `packages/local-mcp` (`perks-reminder` CLI & stdio MCP), `skills/perks-reminder` (MIT Agent Skill), `scripts/audit-catalog-freshness.ts`, `docs/` ([community-data-quality-loop.md](docs/community-data-quality-loop.md), [benefit-usage-sources.md](docs/benefit-usage-sources.md)).
**Local verification:** `npm install && npm run build && npm run typecheck && npm test && npm run catalog:freshness && npm run check:legal`.
</details>

## License & Trademarks

- **Core engine, Local MCP/CLI & Catalog (`packages/`, `scripts/`):** [AGPL-3.0-only](LICENSE) with Section 7 attribution and non-endorsement terms in [ATTRIBUTION.md](ATTRIBUTION.md) and [NOTICE](NOTICE). Local personal use has zero copyleft obligations; hosting a network-accessible service triggers AGPL-3.0 Section 13.
- **Agent Skill (`skills/perks-reminder/`):** [MIT License](skills/perks-reminder/LICENSE). Hosted web service (`www.perks-reminder.com`) and brand marks are proprietary — see [TRADEMARKS.md](TRADEMARKS.md).
- **Attribution & Contributions:** Forks and redistributions must retain `Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)`. Catalog PRs welcome via [CONTRIBUTING.md](CONTRIBUTING.md) and [CLA.md](CLA.md).
