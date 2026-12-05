// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { PRIMARY_SITE_URL } from '@/lib/site';

export const ONBOARDING_DOC_URL = `${PRIMARY_SITE_URL}/onboarding.md`;
export const LLMS_TXT_URL = `${PRIMARY_SITE_URL}/llms.txt`;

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
