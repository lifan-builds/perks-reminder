// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PERKS_REMINDER_VERSION } from '../packages/core/src/mcp/server-info.js';
import root from '../package.json';
import core from '../packages/core/package.json';
import cli from '../packages/local-mcp/package.json';
import server from '../server.json';

// Only distributed sources belong in this audit. Local notes and .env files are private.
const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0'));
const errors: string[] = [];
for (const file of ['LICENSE', 'ATTRIBUTION.md', 'TRADEMARKS.md', 'NOTICE', 'skills/perks-reminder/LICENSE']) {
  if (!tracked.has(file)) errors.push(`Missing legal file: ${file}`);
}

for (const file of tracked) {
  if (/^(AGENTS\.md|strategy|growth|design|ops|\.env|\.impeccable)(\/|$)/.test(file)) {
    errors.push(`Private file tracked: ${file}`);
  }
  if (!/^(packages\/(core|local-mcp)\/src|scripts)\/.*\.ts$/.test(file)) continue;
  const head = readFileSync(file, 'utf8').slice(0, 320);
  if (!head.includes('SPDX-License-Identifier: AGPL-3.0-only') || !head.includes('ATTRIBUTION.md')) {
    errors.push(`Missing AGPL SPDX or Section 7 attribution: ${file}`);
  }
}

if ([core, cli, server, ...server.packages].some(pkg => pkg.version !== root.version)
  || PERKS_REMINDER_VERSION !== root.version) {
  errors.push(`Expected package and MCP versions to match ${root.version}`);
}
if (cli.mcpName !== server.name) errors.push('CLI mcpName must match server.json');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`License, public files and version ${root.version} verified.`);
}
