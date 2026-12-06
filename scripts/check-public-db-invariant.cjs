#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/* eslint-disable @typescript-eslint/no-require-imports -- This executable intentionally uses CommonJS. */

const fs = require('fs');

const publicSurfaceFiles = [
  'src/app/page.tsx',
  'src/app/landing/page.tsx',
  'src/app/api/agent-markdown/route.ts',
  'src/components/home/PublicLanding.tsx',
  'src/components/home/AgentOnboardingCard.tsx',
  'src/components/home/HeroCopyButton.tsx',
  'src/components/home/ConsumerWorkspacePreview.tsx',
  'src/components/home/ToolContractSection.tsx',
  'src/components/home/HumanAgentToggleShell.tsx',
  'src/components/home/WebMcpCatalogBridge.tsx',
  'src/lib/agent-onboarding-prompt.ts',
  'public/onboarding.md',
  'public/llms.txt',
  'public/openapi.json',
  'public/.well-known/mcp/server-card.json',
  'src/app/privacy/page.tsx',
  'src/app/terms/page.tsx',
  'packages/core/src/ics/year-end-rescue.ts',
  'packages/core/src/ics/year-end-rescue-ics.ts',
  'packages/core/src/cycles/format-currency-date.ts',
  'packages/core/src/cycles/household-players.ts',
  'scripts/build-catalog-json.ts',
];

const failures = [];

function assertFile(path) {
  if (!fs.existsSync(path)) {
    failures.push(`${path}: file is missing`);
    return '';
  }
  return fs.readFileSync(path, 'utf8');
}

for (const path of publicSurfaceFiles) {
  const source = assertFile(path);
  if (source.includes('@/lib/prisma') || source.includes("from '@/lib/auth'") || source.includes('from "next-auth"')) {
    failures.push(`${path}: anonymous public surface must not import Prisma/auth directly`);
  }
  if (/fetch\(\s*['"`]\/api\/(?:predefined-cards|search)/.test(source)) {
    failures.push(`${path}: anonymous public surface must not fetch DB-backed catalog/search APIs`);
  }
}

const serverCardSource = assertFile('public/.well-known/mcp/server-card.json');
if (serverCardSource) {
  try {
    const serverCard = JSON.parse(serverCardSource);
    if (!serverCard?.serverInfo?.title || !serverCard?.transport?.commandLine) {
      failures.push('public/.well-known/mcp/server-card.json: missing serverInfo.title or transport.commandLine');
    }
  } catch (error) {
    failures.push(`public/.well-known/mcp/server-card.json: invalid JSON (${error.message})`);
  }
}

const packageJson = JSON.parse(assertFile('package.json'));
if (packageJson.scripts?.build?.includes('prisma db seed')) {
  failures.push('package.json: build script must not run prisma db seed');
}
if (packageJson.scripts?.build?.includes('prisma migrate')) {
  failures.push('package.json: generic build must not run Prisma migrations');
}

if (failures.length > 0) {
  console.error('Public DB invariant failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('Public DB invariant passed.');
