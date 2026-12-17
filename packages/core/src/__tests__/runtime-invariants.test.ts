/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  benefitUsageWays,
  buildCatalogSnapshotJson,
  computeLineFingerprint,
  createCatalogIndexFromSnapshot,
  createStatementFingerprinter,
  foldIcsLine,
  PERKS_REMINDER_ATTRIBUTION,
  PERKS_REMINDER_SERVER_INFO,
  predefinedCardsData,
  resolveCatalogForDate,
  sha256Hex,
  validateRetiredBenefitsAndTransitions,
  validateStaticCatalog,
} from '../index.js';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const CORE_DIR = path.join(REPO_ROOT, 'packages/core');
const CORE_SRC_DIR = path.join(CORE_DIR, 'src');

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      walkTsFiles(fullPath, out);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(fullPath);
    }
  }
  return out;
}

function extractImportSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const regex = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    specs.push(match[1]);
  }
  return specs;
}

describe('@perks-reminder/core runtime-agnostic & licensing invariants', () => {
  it('contains ZERO Prisma, Next.js, root-alias, or Node builtin imports in packages/core/src', () => {
    const files = walkTsFiles(CORE_SRC_DIR);
    expect(files.length).toBeGreaterThan(25);

    const forbiddenPatterns: ReadonlyArray<{ label: string; pattern: RegExp }> = [
      { label: '@prisma/client', pattern: /^@prisma\// },
      { label: 'generated prisma', pattern: /generated\/prisma/ },
      { label: 'Next.js', pattern: /^next(?:\/|$)/ },
      { label: 'root @/ alias', pattern: /^@\// },
      { label: 'node:* builtin', pattern: /^node:/ },
      {
        label: 'bare Node builtin',
        pattern: /^(?:fs|path|zlib|crypto|os|child_process|stream|http|https|net|tls|url|util)(?:\/|$)/,
      },
    ];

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(CORE_DIR, file);
      const source = fs.readFileSync(file, 'utf8');
      for (const spec of extractImportSpecifiers(source)) {
        for (const rule of forbiddenPatterns) {
          if (rule.pattern.test(spec)) {
            violations.push(`${rel}: forbidden ${rule.label} import "${spec}"`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('matches Node crypto SHA-256 byte-for-byte with pure-TS synchronous sha256Hex', () => {
    const samples = [
      '',
      'abc',
      'a'.repeat(55),
      'a'.repeat(56),
      'a'.repeat(64),
      'a'.repeat(128),
      '2026-12-03|amex resy credit|10000|1008|#0',
      'Saks Fifth Avenue — café ☕ 💳 €50.00',
    ];

    for (const sample of samples) {
      const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
      expect(sha256Hex(sample)).toBe(expected);
    }

    const fp = computeLineFingerprint({
      postedDate: '2026-12-03',
      description: 'AMEX RESY CREDIT',
      amount: 100,
      cardDigitsHint: '1008',
      duplicateIndex: 0,
    });
    const expectedFp = createHash('sha256')
      .update('2026-12-03|amex resy credit|10000|1008|#0')
      .digest('hex')
      .slice(0, 32);
    expect(fp).toBe(expectedFp);
  });

  it('counts normalized duplicates within each statement and keeps card hints distinct', () => {
    const line = { postedDate: null, description: 'Resy Credit', amount: 10, cardDigitsHint: null };
    const fingerprint = createStatementFingerprinter();
    const first = fingerprint(line);
    expect(fingerprint({ ...line, description: 'RESY  CREDIT' })).toBe(
      computeLineFingerprint({ ...line, duplicateIndex: 1 })
    );
    expect(fingerprint({ ...line, cardDigitsHint: '1234' })).toBe(
      computeLineFingerprint({ ...line, cardDigitsHint: '1234', duplicateIndex: 0 })
    );
    expect(createStatementFingerprinter()(line)).toBe(first);
  });

  it('folds calendar lines at 75 octets including the continuation space', () => {
    const line = 'a'.repeat(72) + '💳' + '卡'.repeat(23) + 'é' + 'b'.repeat(72);
    const parts = foldIcsLine(line).split('\r\n');
    expect(parts).toEqual(['a'.repeat(72), ' 💳' + '卡'.repeat(23), ' é' + 'b'.repeat(72)]);
    expect(parts.map((part) => Buffer.byteLength(part))).toEqual([72, 74, 75]);
  });

  it('ships AGPL-3.0-only LICENSE, ATTRIBUTION.md, and TRADEMARKS.md copied verbatim from repo root', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(CORE_DIR, 'package.json'), 'utf8'));
    expect(pkg.license).toBe('AGPL-3.0-only');

    expect(fs.readFileSync(path.join(CORE_DIR, 'LICENSE'), 'utf8')).toBe(
      fs.readFileSync(path.join(REPO_ROOT, 'LICENSE'), 'utf8')
    );
    expect(fs.readFileSync(path.join(CORE_DIR, 'ATTRIBUTION.md'), 'utf8')).toBe(
      fs.readFileSync(path.join(REPO_ROOT, 'ATTRIBUTION.md'), 'utf8')
    );
    expect(fs.readFileSync(path.join(CORE_DIR, 'TRADEMARKS.md'), 'utf8')).toBe(
      fs.readFileSync(path.join(REPO_ROOT, 'TRADEMARKS.md'), 'utf8')
    );
  });

  it('includes required ATTRIBUTION.md notice in PERKS_REMINDER_SERVER_INFO', () => {
    expect(PERKS_REMINDER_ATTRIBUTION).toBe(
      'Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)'
    );
    expect(PERKS_REMINDER_SERVER_INFO.description).toContain(PERKS_REMINDER_ATTRIBUTION);
  });

  it('validates canonical catalog cards, retired transitions, and catalog.json snapshot consistency', () => {
    expect(validateStaticCatalog(predefinedCardsData).cards).toBe(predefinedCardsData.length);
    const catalog = resolveCatalogForDate('2026-12-15');
    const summary = validateStaticCatalog(catalog.cards);
    expect(summary.cards).toBeGreaterThanOrEqual(45);
    expect(summary.benefits).toBeGreaterThanOrEqual(166);
    expect(() =>
      validateRetiredBenefitsAndTransitions(catalog.cards, catalog.retiredBenefits, catalog.transitions)
    ).not.toThrow();
    expect(benefitUsageWays.length).toBeGreaterThanOrEqual(34);

    const snapshot = buildCatalogSnapshotJson({ asOf: catalog.asOf });
    expect(snapshot.schemaVersion).toBe('1.0');
    expect(snapshot.counts).toEqual({
      cards: summary.cards,
      benefits: summary.benefits,
      usageWays: benefitUsageWays.length,
    });

    const rebuiltIndex = createCatalogIndexFromSnapshot(snapshot);
    expect(rebuiltIndex.cards).toHaveLength(summary.cards);
    expect(rebuiltIndex.usageWays).toHaveLength(benefitUsageWays.length);
    expect(rebuiltIndex.getCardByKey('card:american-express-platinum-card')?.name).toBe(
      'American Express Platinum Card'
    );
    expect(
      rebuiltIndex.getRetiredBenefitByKey(
        'benefit:american-express-platinum-card:saks:calendar-half-h1'
      )
    ).toBeDefined();
  });

});
