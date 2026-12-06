// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { PRIMARY_SITE_URL } from '@/lib/site';

export const ONBOARDING_DOC_URL = `${PRIMARY_SITE_URL}/onboarding.md`;
export const LLMS_TXT_URL = `${PRIMARY_SITE_URL}/llms.txt`;
export const CATALOG_JSON_URL = `${PRIMARY_SITE_URL}/catalog.json`;
export const SERVER_CARD_URL = `${PRIMARY_SITE_URL}/.well-known/mcp/server-card.json`;

export const AGENT_ONBOARDING_PROMPT = `Set up Perks Reminder for me by following ${ONBOARDING_DOC_URL}.
Install or verify the \`perks-reminder\` Local MCP/CLI, ask whether I want Local-only, Sign in to an existing Perks Reminder Web account, or Sign up for a new Web account (via browser approval — never ask for my password), then ask me for my credit cards and perk statuses and log everything in one step.`;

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

export const CLI_WEB_SYNC_SNIPPET = `# Connect your CLI / agent via browser approval (works for Sign In & Sign Up)
npx -y perks-reminder auth login

# Pull your existing Perks Reminder Web ledger into local ledger.json
perks-reminder pull

# Push local updates back to Perks Reminder Web
perks-reminder push`;

export const CLAUDE_CODE_SETUP_SNIPPET = `# Register the 14-tool stdio MCP server in Claude Code
claude mcp add perks-reminder -- npx -y perks-reminder mcp

# Optional: connect Perks Reminder Web via browser approval
npx -y perks-reminder auth login`;

export const CHATGPT_ONBOARDING_PROMPT = `Read ${ONBOARDING_DOC_URL} and ${CATALOG_JSON_URL}.
Help me track my credit card statement credits with Perks Reminder. Never ask for bank logins or passwords. Ask me which cards I carry (including any P1/P2 labels or last 4-5 digits) and which credits I already used this cycle, then prepare one structured ingest_benefit_status payload I can apply via \`perks-reminder ingest - --json\` or sync after browser-approved \`npx -y perks-reminder auth login\`.`;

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
      'Prompt copied. Paste it into Claude, ChatGPT, Codex, Gemini CLI, OpenClaw, Muse, or any MCP/Skill agent.',
    idleHint:
      'Universal prompt using /onboarding.md + SKILL.md — works with Claude, ChatGPT, Codex, Gemini CLI, OpenClaw, Muse, or any personal agent.',
    code: AGENT_ONBOARDING_PROMPT,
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
    id: 'chatgpt',
    label: 'ChatGPT',
    buttonLabel: 'Copy ChatGPT prompt',
    copiedHint: 'ChatGPT prompt copied. Paste it in a new thread to build your structured wallet payload.',
    idleHint:
      'Uses the static /onboarding.md runbook and /catalog.json schema with zero passwords or bank credentials.',
    code: CHATGPT_ONBOARDING_PROMPT,
    kind: 'prompt',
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
    label: 'OpenClaw',
    buttonLabel: 'Copy OpenClaw config',
    copiedHint: 'OpenClaw MCP JSON copied. Merge into your mcpServers configuration.',
    idleHint:
      'Standard stdio mcpServers block backed by local ledger.json; add perks-reminder auth login anytime for Web sync.',
    code: OPENCLAW_SETUP_SNIPPET,
    kind: 'json',
  },
];
