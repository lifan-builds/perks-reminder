# Perks Reminder (`perks-reminder`)

[![Perks Reminder 10-second CLI demo](https://raw.githubusercontent.com/lifan-builds/perks-reminder/main/docs/media/perks-reminder-demo-10s.gif)](https://github.com/lifan-builds/perks-reminder)

[Star Perks Reminder on GitHub](https://github.com/lifan-builds/perks-reminder)

Credit card perks, statement credits, and annual-fee ROI memory for AI agents — local stdio MCP server and CLI with optional Perks Reminder Web sync.

- **Website & Remote MCP:** https://www.perks-reminder.com (`https://www.perks-reminder.com/mcp`, OAuth 2.1 PKCE)
- **OpenAPI Spec (REST Fallback & ChatGPT Actions):** https://www.perks-reminder.com/openapi.json
- **Agent Onboarding Guide:** https://www.perks-reminder.com/onboarding.md
- **Source:** https://github.com/lifan-builds/perks-reminder

## Quick Start

### Local MCP (Claude Code, Codex, Cursor, Gemini CLI, Antigravity, Devin)

```bash
# Claude Code
claude mcp add perks-reminder -- npx -y perks-reminder mcp

# OpenAI Codex CLI
codex mcp add perks-reminder -- npx -y perks-reminder mcp

# Gemini CLI
gemini mcp add -s user perks-reminder npx -y perks-reminder mcp
```

Generic MCP JSON config (Claude Desktop, Cursor, Antigravity, Devin):

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"]
    }
  }
}
```

### Cloud Agents (ChatGPT / Dots, Meta Muse, Google Tasks in Gemini, Claude.ai)

Connect via Remote Streamable HTTP MCP with OAuth 2.1 PKCE login:

- **Remote MCP URL:** `https://www.perks-reminder.com/mcp`
- **OpenAPI Spec:** `https://www.perks-reminder.com/openapi.json`

### CLI Usage

```bash
npx -y perks-reminder --version
npx -y perks-reminder mcp
npx -y perks-reminder status
npx -y perks-reminder auth login
npx -y perks-reminder pull
npx -y perks-reminder push
npx -y perks-reminder ingest payload.json --json
npx -y perks-reminder ics --horizon 30
npx -y perks-reminder update [--check] [--json]
```

Run `perks-reminder update --check` to check npm or `perks-reminder update` to install the latest release. Interactive commands cache the latest version for 12 hours. Set `PERKS_REMINDER_NO_UPDATE_CHECK=1` to skip these notices.

Write to a local ledger from one process at a time. Simultaneous writes from different processes can overwrite each other.

## 14 MCP Tools

`list_catalog`, `get_benefit_guide`, `get_wallet_summary`, `add_cards`, `update_card`, `delete_card`, `set_benefit_usage`, `batch_set_benefit_usage`, `set_tracking_mode`, `manage_custom_benefit`, `reconcile_statement_lines`, `export_expiring_ics`, `undo_audit_entry`, `ingest_benefit_status`.

## License

`perks-reminder` (Local MCP & CLI) is licensed under **AGPL-3.0-only** with Section 7 attribution terms. See `LICENSE`, `ATTRIBUTION.md`, and `TRADEMARKS.md`.
