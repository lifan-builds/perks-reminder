#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/* eslint-disable @typescript-eslint/no-require-imports -- This executable intentionally uses CommonJS. */

const fs = require('fs');

const publicSurfaceFiles = [
  'src/app/page.tsx',
  'src/app/landing/page.tsx',
  'src/components/home/PublicLanding.tsx',
  'src/app/cards/browse/page.tsx',
  'src/app/cards/browse/[name]/page.tsx',
  'src/app/benefits/how-to-use/page.tsx',
  'src/app/benefits/how-to-use/[slug]/page.tsx',
  'src/app/referrals/page.tsx',
  'src/app/expiring/page.tsx',
  'src/app/expiring/YearEndRescueClient.tsx',
  'src/app/expiring/RescueCardPicker.tsx',
  'src/app/expiring/RescueSummaryAside.tsx',
  'src/app/expiring/RescueCreditsList.tsx',
  'src/app/expiring/RescueShareModal.tsx',
  'src/lib/year-end-rescue.ts',
  'src/lib/year-end-rescue-query.ts',
  'src/lib/year-end-rescue-ics.ts',
  'src/lib/year-end-rescue-card.ts',
  'src/lib/year-end-rescue-export.ts',
  'src/lib/format-currency-date.ts',
  'src/lib/household-players.ts',
  'src/app/integrations/amex-sync/setup/page.tsx',
  'src/app/integrations/chase-sync/setup/page.tsx',
  'src/app/sitemap.ts',
  'src/components/SupportedCreditCards.tsx',
];

const publicApiFiles = [
  'src/app/api/predefined-cards/route.ts',
  'src/app/api/predefined-cards-with-benefits/route.ts',
  'src/app/api/search/route.ts',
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

for (const path of publicApiFiles) {
  const source = assertFile(path);
  if (/^import .*['"]@\/lib\/prisma['"];?/m.test(source) || /^import .*['"]@\/lib\/auth['"];?/m.test(source)) {
    failures.push(`${path}: public API must not load Prisma/auth at module scope`);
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
