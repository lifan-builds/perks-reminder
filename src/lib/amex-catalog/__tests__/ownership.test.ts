// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function importSpecifiers(text: string): string[] {
  return Array.from(text.matchAll(/(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g), (match) => match[1]);
}

describe('neutral AMEX catalog ownership', () => {
  it('keeps public Catalog modules independent from amex-sync implementation', () => {
    expect(source('packages/core/src/catalog/static-catalog.ts')).not.toContain('amex-sync');
    expect(source('packages/core/src/catalog/american-express-card-catalog.ts')).not.toContain('amex-sync');
    expect(source('packages/core/src/catalog/validation.ts')).not.toContain('amex-sync');
  });

  it('keeps the neutral module free of reader and sync ownership imports', () => {
    const directory = join(ROOT, 'packages/core/src/catalog/amex-catalog');
    const neutralImports = readdirSync(directory)
      .filter((name) => name.endsWith('.ts'))
      .flatMap((name) => importSpecifiers(readFileSync(join(directory, name), 'utf8')));

    expect(neutralImports.some((specifier) => specifier.includes('amex-benefit-reader'))).toBe(false);
    expect(neutralImports.some((specifier) => specifier.includes('amex-sync'))).toBe(false);
  });
});
