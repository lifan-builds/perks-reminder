// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { PRIMARY_SITE_URL } from '@/lib/site';

export const ONBOARDING_DOC_URL = `${PRIMARY_SITE_URL}/onboarding.md`;
export const LLMS_TXT_URL = `${PRIMARY_SITE_URL}/llms.txt`;
export const CATALOG_JSON_URL = `${PRIMARY_SITE_URL}/catalog.json`;
export const SERVER_CARD_URL = `${PRIMARY_SITE_URL}/.well-known/mcp/server-card.json`;
export const REMOTE_MCP_URL = `${PRIMARY_SITE_URL}/mcp`;
export const OPENAPI_SPEC_URL = `${PRIMARY_SITE_URL}/openapi.json`;

export const AGENT_ONBOARDING_PROMPT = `Set up Perks Reminder for me by following ${ONBOARDING_DOC_URL}.
Connect the Remote MCP server (${REMOTE_MCP_URL} via browser OAuth sign-in/sign-up) if you're a cloud agent (ChatGPT/Dots, Muse, Gemini Tasks, Claude.ai), or install/verify the \`perks-reminder\` Local MCP/CLI and ask whether I want Local-only, Sign in to an existing Perks Reminder Web account, or Sign up for a new Web account (via browser approval — never ask for my password), then ask me for my credit cards and perk statuses and log everything in one step.`;

export const LOCAL_MCP_SNIPPET = `{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": {
        "PERKS_REMINDER_LEDGER": "~/.perks-reminder/ledger.json"
      }
    }
  }
}`;

export const CLI_WEB_SYNC_SNIPPET = `# Connect via browser approval (Sign In or Sign Up)
npx -y perks-reminder auth login

# Pull your Web ledger into local ledger.json
npx -y perks-reminder pull

# Push local updates back to Perks Reminder Web
npx -y perks-reminder push`;

export const CLAUDE_CODE_SETUP_SNIPPET = `# Register the 14-tool stdio MCP server in Claude Code
claude mcp add perks-reminder -- npx -y perks-reminder mcp

# Optional: connect Perks Reminder Web via browser approval
npx -y perks-reminder auth login`;

export const CHATGPT_ONBOARDING_PROMPT = `Connect to Perks Reminder Remote MCP at ${REMOTE_MCP_URL} (OAuth 2.1 sign-in/sign-up, or OpenAPI at ${OPENAPI_SPEC_URL}) and read ${ONBOARDING_DOC_URL}.
Help me track my credit card statement credits with Perks Reminder. Never ask for bank logins or passwords. Once signed in to my Perks Reminder account, inspect my existing cards with get_wallet_summary, ask which cards or used credits to add or update, and apply everything in one ingest_benefit_status call so my Web dashboard stays synced.`;

export const CODEX_SETUP_SNIPPET = `# Register the 14-tool stdio MCP server in Codex
codex mcp add perks-reminder -- npx -y perks-reminder mcp

# Optional: connect Perks Reminder Web via browser approval
npx -y perks-reminder auth login`;

export const GEMINI_CLI_SETUP_SNIPPET = `# Register the 14-tool stdio MCP server in Gemini CLI (user-wide)
gemini mcp add -s user perks-reminder npx -y perks-reminder mcp

# Optional: connect Perks Reminder Web via browser approval
npx -y perks-reminder auth login`;

export const OPENCLAW_SETUP_SNIPPET = LOCAL_MCP_SNIPPET;

export type AgentClientTabId =
  | 'prompt'
  | 'claude-code'
  | 'chatgpt'
  | 'codex'
  | 'gemini-cli'
  | 'openclaw';

export interface AgentClientTab {
  id: AgentClientTabId;
  label: string;
  buttonLabel: string;
  copiedHint: string;
  idleHint: string;
  code: string;
  kind: 'prompt' | 'shell' | 'json';
}

export const AGENT_CLIENT_TABS: readonly AgentClientTab[] = [
  {
    id: 'prompt',
    label: 'Copy Prompt',
    buttonLabel: 'Copy agent prompt',
    copiedHint:
      'Prompt copied. Paste it into Claude, ChatGPT / Dots, Meta Muse, Google Gemini, Codex, Cursor, Antigravity, or OpenClaw.',
    idleHint:
      'Universal prompt using /onboarding.md + SKILL.md — works with Claude, ChatGPT / Dots, Meta Muse, Gemini, Codex, Cursor, Antigravity, and OpenClaw.',
    code: AGENT_ONBOARDING_PROMPT,
    kind: 'prompt',
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT / Cloud',
    buttonLabel: 'Copy cloud agent prompt',
    copiedHint:
      'Cloud agent prompt copied. Paste it into ChatGPT / Dots, Meta Muse, Google Gemini, or Claude.ai to connect Remote MCP via OAuth 2.1.',
    idleHint:
      'Connects Remote MCP (https://www.perks-reminder.com/mcp via OAuth 2.1) or OpenAPI (/openapi.json) for ChatGPT / Dots, Meta Muse, Gemini, and Claude.ai.',
    code: CHATGPT_ONBOARDING_PROMPT,
    kind: 'prompt',
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    buttonLabel: 'Copy Claude Code command',
    copiedHint: 'Claude Code setup command copied. Run it in your terminal to attach all 14 tools.',
    idleHint:
      'Attaches the Apache-2.0 stdio MCP server locally; optional auth login links Web sync via browser approval.',
    code: CLAUDE_CODE_SETUP_SNIPPET,
    kind: 'shell',
  },
  {
    id: 'codex',
    label: 'Codex',
    buttonLabel: 'Copy Codex command',
    copiedHint: 'Codex setup command copied. Run it to register the 14-tool MCP server.',
    idleHint:
      'Adds perks-reminder over stdio directly against ~/.perks-reminder/ledger.json with optional Web pull/push.',
    code: CODEX_SETUP_SNIPPET,
    kind: 'shell',
  },
  {
    id: 'gemini-cli',
    label: 'Gemini CLI',
    buttonLabel: 'Copy Gemini CLI command',
    copiedHint: 'Gemini CLI command copied. Run it to register the local MCP server.',
    idleHint:
      'Registers all 14 deterministic tools for local ledger tracking and optional browser-approved Web sync.',
    code: GEMINI_CLI_SETUP_SNIPPET,
    kind: 'shell',
  },
  {
    id: 'openclaw',
    label: 'Cursor / MCP JSON',
    buttonLabel: 'Copy MCP JSON config',
    copiedHint: 'MCP JSON copied. Merge into your Cursor, Antigravity, Claude Desktop, or OpenClaw mcpServers config.',
    idleHint:
      'Standard stdio mcpServers block for Cursor, Antigravity, Claude Desktop, and OpenClaw backed by local ledger.json.',
    code: OPENCLAW_SETUP_SNIPPET,
    kind: 'json',
  },
];
