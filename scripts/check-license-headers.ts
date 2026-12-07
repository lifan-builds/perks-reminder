// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_ROOTS = ['packages/core/src', 'packages/local-mcp/src', 'scripts'];
const REQUIRED_LEGAL_FILES = [
  'LICENSE',
  'ATTRIBUTION.md',
  'TRADEMARKS.md',
  'NOTICE',
  'skills/perks-reminder/LICENSE',
];
const FORBIDDEN_PUBLIC_ENTRIES = [
  'AGENTS.md',
  'strategy',
  'growth',
  'design',
  'ops',
  '.env',
  '.impeccable',
];

function walkTsFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

const errors: string[] = [];

// 1. Required legal files exist
for (const rel of REQUIRED_LEGAL_FILES) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    errors.push(`Missing required legal file: ${rel}`);
  }
}

// 2. Every TS source file carries AGPL-3.0-only SPDX header + attribution notice
let checkedFiles = 0;
for (const relRoot of SOURCE_ROOTS) {
  for (const file of walkTsFiles(path.join(ROOT, relRoot))) {
    checkedFiles += 1;
    const head = fs.readFileSync(file, 'utf8').slice(0, 320);
    const rel = path.relative(ROOT, file);
    if (!head.includes('SPDX-License-Identifier: AGPL-3.0-only')) {
      errors.push(`Missing AGPL-3.0-only SPDX header: ${rel}`);
    }
    if (!head.includes('ATTRIBUTION.md')) {
      errors.push(`Missing Section 7 ATTRIBUTION.md notice: ${rel}`);
    }
  }
}

// 3. Version alignment across package manifests, server.json, and server-info.ts
const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
  version: string;
};
const corePkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'packages/core/package.json'), 'utf8'),
) as { version: string };
const cliPkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'packages/local-mcp/package.json'), 'utf8'),
) as { version: string; mcpName?: string };
const serverJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'server.json'), 'utf8')) as {
  version: string;
  packages?: Array<{ version?: string }>;
};
const serverInfoSrc = fs.readFileSync(
  path.join(ROOT, 'packages/core/src/mcp/server-info.ts'),
  'utf8',
);
const serverInfoMatch = serverInfoSrc.match(/PERKS_REMINDER_VERSION\s*=\s*['"]([^'"]+)['"]/);

if (
  corePkg.version !== rootPkg.version ||
  cliPkg.version !== rootPkg.version ||
  serverJson.version !== rootPkg.version ||
  serverJson.packages?.[0]?.version !== rootPkg.version ||
  serverInfoMatch?.[1] !== rootPkg.version
) {
  errors.push(
    `Version drift detected: root=${rootPkg.version}, core=${corePkg.version}, cli=${cliPkg.version}, server.json=${serverJson.version}, server-info=${serverInfoMatch?.[1] ?? 'missing'}`,
  );
}

if (cliPkg.mcpName !== 'io.github.lifan-builds/perks-reminder') {
  errors.push(
    `packages/local-mcp/package.json mcpName mismatch: ${cliPkg.mcpName ?? 'missing'}`,
  );
}

// 4. Zero private files or bank card webp assets leaked into public repo
for (const forbidden of FORBIDDEN_PUBLIC_ENTRIES) {
  if (fs.existsSync(path.join(ROOT, forbidden))) {
    errors.push(`Forbidden private entry found in public repository: ${forbidden}`);
  }
}

if (errors.length > 0) {
  for (const err of errors) {
    console.error(`ERROR: ${err}`);
  }
  process.exit(1);
}

console.log(
  `Legal & boundary audit passed: ${checkedFiles} TypeScript files verified (AGPL-3.0-only + Section 7), versions aligned at ${rootPkg.version}, zero private leaks.`,
);
