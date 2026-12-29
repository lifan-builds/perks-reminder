/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  buildCatalogSnapshotJson,
  PERKS_REMINDER_ATTRIBUTION,
  PERKS_REMINDER_VERSION,
} from '@perks-reminder/core';
import { runCli, type CliRuntimeOptions } from '../cli-runner.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createRealHttpFetch(): typeof fetch {
  if (typeof globalThis.fetch === 'function' && !jest.isMockFunction(globalThis.fetch)) {
    return globalThis.fetch;
  }
  return ((input: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      const targetUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const req = http.request(
        targetUrl,
        {
          method: init?.method ?? 'GET',
          headers: (init?.headers as Record<string, string> | undefined) ?? {},
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            const status = res.statusCode ?? 0;
            const headerMap = new Map<string, string>();
            for (const [k, v] of Object.entries(res.headers)) {
              if (typeof v === 'string') headerMap.set(k.toLowerCase(), v);
              else if (Array.isArray(v)) headerMap.set(k.toLowerCase(), v.join(', '));
            }
            resolve({
              ok: status >= 200 && status < 300,
              status,
              headers: {
                get: (name: string) => headerMap.get(name.toLowerCase()) ?? null,
              },
              text: async () => text,
              json: async () => JSON.parse(text),
            } as unknown as Response);
          });
        }
      );
      req.on('error', reject);
      req.end();
    })) as typeof fetch;
}

function buildSyntheticStatementPdf(lines: string[]): Buffer {
  const streamText = [
    'BT',
    '1 0 0 1 48 740 Tm',
    ...lines.map((line, idx) => `${idx === 0 ? '' : '0 -18 TD\n'}(${line}) Tj`),
    'ET',
  ].join('\n');
  const payload = deflateSync(Buffer.from(streamText, 'latin1'));
  return Buffer.concat([
    Buffer.from('%PDF-1.4\n', 'latin1'),
    Buffer.from(`1 0 obj\n<< /Filter /FlateDecode /Length ${payload.length} >>\nstream\n`, 'latin1'),
    payload,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ]);
}

describe('perks-reminder CLI commands (status, add, use, reconcile CSV/PDF/stdin, undo, export, import, ics, catalog, config, version)', () => {
  const fixedNow = new Date('2026-12-05T12:00:00.000Z');
  let tmpDir: string;
  let homeDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir('perks-cli-');
    homeDir = path.join(tmpDir, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function execCli(
    argv: string[],
    extra: Partial<CliRuntimeOptions> = {}
  ): Promise<{ code: number; stdout: string; stderr: string }> {
    let stdout = '';
    let stderr = '';
    const code = await runCli(argv, {
      env: {},
      homeDir,
      cacheDir: path.join(homeDir, '.perks-reminder'),
      cwd: tmpDir,
      now: () => fixedNow,
      writeStdout: (chunk) => {
        stdout += chunk;
      },
      writeStderr: (chunk) => {
        stderr += chunk;
      },
      ...extra,
    });
    return { code, stdout, stderr };
  }

  it('prints version with verbatim ATTRIBUTION.md notice and --help usage', async () => {
    const ver = await execCli(['--version']);
    expect(ver.code).toBe(0);
    expect(ver.stdout).toContain(`perks-reminder ${PERKS_REMINDER_VERSION}`);
    expect(ver.stdout).toContain(PERKS_REMINDER_ATTRIBUTION);

    const help = await execCli(['--help']);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('catalog refresh');
    expect(help.stdout).toContain('config [show | set-ledger <path> | clear-ledger]');
  });

  it('shows the first-success GitHub Star hint once without touching JSON stdout', async () => {
    const ledgerPath = path.join(tmpDir, 'first-success-ledger.json');
    const cacheDir = path.join(homeDir, '.perks-reminder');
    const markerPath = path.join(cacheDir, '.star-hint-shown');

    const first = await execCli(['status', '--ledger', ledgerPath, '--json']);
    expect(first.code).toBe(0);
    expect(JSON.parse(first.stdout).isEmpty).toBe(true);
    expect(first.stderr).toContain('Enjoying Perks Reminder? Star it on GitHub: https://github.com/lifan-builds/perks-reminder');
    expect(fs.existsSync(markerPath)).toBe(true);

    const second = await execCli(['status', '--ledger', ledgerPath, '--json']);
    expect(second.code).toBe(0);
    expect(JSON.parse(second.stdout).isEmpty).toBe(true);
    expect(second.stderr).toBe('');

    const ics = await execCli(['ics', '--ledger', ledgerPath, '--json']);
    expect(ics.code).toBe(0);
    expect(JSON.parse(ics.stdout).eventCount).toBe(0);
    expect(ics.stderr).toBe('');
  });

  it('shows the one-time hint when calendar generation is the first success', async () => {
    const ledgerPath = path.join(tmpDir, 'calendar-first-ledger.json');
    const cacheDir = path.join(homeDir, '.perks-reminder');
    const markerPath = path.join(cacheDir, '.star-hint-shown');

    const first = await execCli(['ics', '--ledger', ledgerPath, '--json']);
    expect(first.code).toBe(0);
    expect(JSON.parse(first.stdout).eventCount).toBe(0);
    expect(first.stderr).toContain('Enjoying Perks Reminder? Star it on GitHub: https://github.com/lifan-builds/perks-reminder');
    expect(fs.existsSync(markerPath)).toBe(true);

    const second = await execCli(['status', '--ledger', ledgerPath, '--json']);
    expect(second.code).toBe(0);
    expect(JSON.parse(second.stdout).isEmpty).toBe(true);
    expect(second.stderr).toBe('');
  });

  it('does not crash when the star-hint cache directory is read-only', async () => {
    const ledgerPath = path.join(tmpDir, 'readonly-home-ledger.json');
    const readOnlyCacheDir = path.join(tmpDir, 'readonly-cache');
    fs.mkdirSync(readOnlyCacheDir, { recursive: true });
    fs.chmodSync(readOnlyCacheDir, 0o555);
    try {
      const res = await execCli(['status', '--ledger', ledgerPath, '--json'], {
        cacheDir: readOnlyCacheDir,
      });
      expect(res.code).toBe(0);
      expect(JSON.parse(res.stdout).isEmpty).toBe(true);
      expect(res.stderr).toBe('');
    } finally {
      fs.chmodSync(readOnlyCacheDir, 0o755);
    }
  });

  it('manages persistent config set-ledger / show / clear-ledger', async () => {
    const customLedger = path.join(tmpDir, 'vault', 'my-ledger.json');

    const setRes = await execCli(['config', 'set-ledger', customLedger, '--json']);
    expect(setRes.code).toBe(0);
    expect(JSON.parse(setRes.stdout).ledgerPath).toBe(customLedger);

    const showRes = await execCli(['config', 'show', '--json']);
    expect(showRes.code).toBe(0);
    expect(JSON.parse(showRes.stdout)).toMatchObject({
      ledgerPath: customLedger,
      source: 'config',
      configuredLedgerPath: customLedger,
    });

    // Adding a card now writes directly to the configured ledger without passing --ledger
    const addRes = await execCli(['add', 'csr', '--json']);
    expect(addRes.code).toBe(0);
    expect(fs.existsSync(customLedger)).toBe(true);

    const clearRes = await execCli(['config', 'clear-ledger', '--json']);
    expect(clearRes.code).toBe(0);
    expect(JSON.parse(clearRes.stdout).cleared).toBe(true);
    expect(JSON.parse(clearRes.stdout).activeSource).toBe('default');
  });

  it('runs onboarding status -> add -> ambiguous use -> disambiguated use -> undo -> export -> import -> ics', async () => {
    const ledgerPath = path.join(tmpDir, 'ledger.json');

    // Empty wallet status
    const emptyStatus = await execCli(['status', '--ledger', ledgerPath, '--json']);
    expect(emptyStatus.code).toBe(0);
    expect(JSON.parse(emptyStatus.stdout).isEmpty).toBe(true);

    // Add two Platinums with player/last4/nickname/opened
    const add1 = await execCli([
      'add',
      'plat',
      '--player',
      'P1',
      '--opened',
      '2024-03-15',
      '--last4',
      '1008',
      '--nickname',
      'Personal Plat',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(add1.code).toBe(0);
    const added1 = JSON.parse(add1.stdout);
    expect(added1.cards[0].nickname).toBe('Personal Plat');
    expect(added1.cards[0].openedDate).toBe('2024-03-15');
    expect(added1.cards[0].lastFourDigits).toBe('1008');
    expect(added1.cards[0].playerLabel).toBe('P1');

    const add2 = await execCli([
      'add',
      'plat',
      '--player',
      'P2',
      '--last4',
      '2009',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(add2.code).toBe(0);

    // Ambiguous use -> exit code 1 + AMBIGUOUS_CARD JSON on stderr
    const ambig = await execCli([
      'use',
      'plat',
      'Lululemon',
      '--complete',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(ambig.code).toBe(1);
    expect(JSON.parse(ambig.stderr).error.code).toBe('AMBIGUOUS_CARD');

    // Disambiguated use with --amount + --idempotency-key
    const use1 = await execCli([
      'use',
      'plat',
      'Lululemon',
      '--amount',
      '75',
      '--player',
      'P1',
      '--last4',
      '1008',
      '--idempotency-key',
      'cli-lulu-75',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(use1.code).toBe(0);
    const use1Data = JSON.parse(use1.stdout);
    expect(use1Data.benefitStatus.usedAmount).toBe(75);
    expect(use1Data.benefitStatus.isCompleted).toBe(true);
    expect(use1Data.replayed).toBe(false);

    // Replay with same idempotency key
    const useReplay = await execCli([
      'use',
      'plat',
      'Lululemon',
      '--amount',
      '75',
      '--player',
      'P1',
      '--last4',
      '1008',
      '--idempotency-key',
      'cli-lulu-75',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(useReplay.code).toBe(0);
    expect(JSON.parse(useReplay.stdout).replayed).toBe(true);

    // Mark P2 Lululemon not-usable, then undo via auditId
    const notUsable = await execCli([
      'use',
      'plat',
      'Lululemon',
      '--not-usable',
      '--player',
      'P2',
      '--last4',
      '2009',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(notUsable.code).toBe(0);
    const notUsableAuditId = JSON.parse(notUsable.stdout).auditId;

    const listAudit = await execCli(['undo', '--list', '3', '--ledger', ledgerPath, '--json']);
    expect(listAudit.code).toBe(0);
    expect(JSON.parse(listAudit.stdout).entries[0].id).toBe(notUsableAuditId);

    const undoRes = await execCli(['undo', notUsableAuditId, '--ledger', ledgerPath, '--json']);
    expect(undoRes.code).toBe(0);
    expect(JSON.parse(undoRes.stdout).undoneAuditId).toBe(notUsableAuditId);

    // Status with --expiring-days and --player
    const statusP1 = await execCli([
      'status',
      '--expiring-days',
      '30',
      '--player',
      'P1',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(statusP1.code).toBe(0);
    const statusP1Data = JSON.parse(statusP1.stdout);
    expect(statusP1Data.cards).toHaveLength(1);
    expect(statusP1Data.totals.claimedUsd).toBe(75);

    // Export to file and import into a second ledger
    const exportFile = path.join(tmpDir, 'backup.json');
    const expRes = await execCli(['export', '--out', exportFile, '--ledger', ledgerPath]);
    expect(expRes.code).toBe(0);
    expect(fs.existsSync(exportFile)).toBe(true);

    const ledger2 = path.join(tmpDir, 'restored.json');
    const impRes = await execCli([
      'import',
      exportFile,
      '--mode',
      'replace',
      '--ledger',
      ledger2,
      '--json',
    ]);
    expect(impRes.code).toBe(0);
    expect(JSON.parse(impRes.stdout).counts.cards).toBe(2);

    // Export .ics to file
    const icsFile = path.join(tmpDir, 'perks.ics');
    const icsRes = await execCli([
      'ics',
      '--days',
      '30',
      '--player',
      'P1',
      '--out',
      icsFile,
      '--ledger',
      ledger2,
    ]);
    expect(icsRes.code).toBe(0);
    const icsContent = fs.readFileSync(icsFile, 'utf8');
    expect(icsContent).toContain('BEGIN:VCALENDAR');
    expect(icsContent).toContain('BEGIN:VALARM');
    expect(icsContent).toContain('TRIGGER:PT9H');
  });

  it('reconciles CSV file, FlateDecode PDF file, and stdin (-) with --preview and apply', async () => {
    const ledgerPath = path.join(tmpDir, 'reconcile-ledger.json');
    await execCli([
      'add',
      'plat',
      '--player',
      'P1',
      '--last4',
      '71005',
      '--ledger',
      ledgerPath,
    ]);

    // 1. CSV preview then apply
    const csvPath = path.join(tmpDir, 'amex.csv');
    fs.writeFileSync(
      csvPath,
      [
        'Date,Description,Card Member,Account #,Amount',
        '12/03/2026,AMEX LULULEMON CREDIT,ALEX LEE,-71005,-75.00',
      ].join('\n'),
      'utf8'
    );

    const csvPreview = await execCli([
      'reconcile',
      csvPath,
      '--preview',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(csvPreview.code).toBe(0);
    const csvPreviewData = JSON.parse(csvPreview.stdout);
    expect(csvPreviewData.mode).toBe('preview');
    expect(csvPreviewData.matchedBenefits).toHaveLength(1);
    expect(csvPreviewData.applied).toHaveLength(0);

    const csvApply = await execCli([
      'reconcile',
      csvPath,
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(csvApply.code).toBe(0);
    const csvApplyData = JSON.parse(csvApply.stdout);
    expect(csvApplyData.applied).toHaveLength(1);
    expect(csvApplyData.summary.totalRecordedAmount).toBe(75);

    // 2. Real FlateDecode PDF file reconciliation
    const pdfPath = path.join(tmpDir, 'Amex-Dec-2026.pdf');
    fs.writeFileSync(
      pdfPath,
      buildSyntheticStatementPdf([
        'American Express Platinum Card',
        'Account Ending 4-71005',
        '12/04/2026 AMEX RESY CREDIT -$100.00',
      ])
    );

    const pdfApply = await execCli([
      'reconcile',
      pdfPath,
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(pdfApply.code).toBe(0);
    const pdfData = JSON.parse(pdfApply.stdout);
    expect(pdfData.metadata.sourceFormat).toBe('pdf');
    expect(pdfData.applied).toHaveLength(1);
    expect(pdfData.summary.totalRecordedAmount).toBe(100);

    // 3. Stdin (-) statement text reconciliation
    const stdinApply = await execCli(['reconcile', '-', '--ledger', ledgerPath, '--json'], {
      readStdinBuffer: async () =>
        Buffer.from(
          [
            'Account Ending 4-71005',
            '12/05/2026 PLATINUM DIGITAL ENTERTAINMENT CREDIT -$25.00',
          ].join('\n'),
          'utf8'
        ),
    });
    expect(stdinApply.code).toBe(0);
    const stdinData = JSON.parse(stdinApply.stdout);
    expect(stdinData.applied).toHaveLength(1);
    expect(stdinData.summary.totalRecordedAmount).toBe(25);

    // Total claimed should now be $75 + $100 + $25 = $200
    const finalStatus = await execCli(['status', '--ledger', ledgerPath, '--json']);
    expect(JSON.parse(finalStatus.stdout).totals.claimedUsd).toBe(200);
  });

  it('runs catalog refresh --url against local HTTP server with ETag', async () => {
    const snapshot = {
      ...buildCatalogSnapshotJson({ generatedAt: '2099-03-01T00:00:00.000Z' }),
      catalogVersion: '2099-03-01',
    };
    const server = http.createServer((req, res) => {
      if (req.headers['if-none-match'] === '"cli-etag"') {
        res.writeHead(304, { ETag: '"cli-etag"' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: '"cli-etag"' });
      res.end(JSON.stringify(snapshot));
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${port}/catalog.json`;

    const fetchImpl = createRealHttpFetch();
    try {
      const first = await execCli(['catalog', 'refresh', '--url', url, '--json'], { fetchImpl });
      expect(first.code).toBe(0);
      expect(JSON.parse(first.stdout)).toMatchObject({
        status: 'updated',
        catalogVersion: '2099-03-01',
        etag: '"cli-etag"',
      });

      const second = await execCli(['catalog', 'refresh', '--url', url, '--json'], { fetchImpl });
      expect(second.code).toBe(0);
      expect(JSON.parse(second.stdout).status).toBe('not_modified');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('handles 5-digit Amex codes, negative ROI formatting, non-duplicate status digits, --card targeting, and Web CUID benefitStatusIds', async () => {
    const ledgerPath = path.join(tmpDir, 'dogfood-cli.json');

    // Add 2 Amex Platinums with 5-digit Amex codes + 2 Biz Plats (one untitled, one nicknamed)
    expect((await execCli(['add', 'plat', '--last5', '20002', '--ledger', ledgerPath])).code).toBe(0);
    expect((await execCli(['add', 'plat', '--last4', '10001', '--ledger', ledgerPath])).code).toBe(0);
    const biz1Add = await execCli(['add', 'biz plat', '--ledger', ledgerPath, '--json']);
    expect(biz1Add.code).toBe(0);
    const biz1Id = JSON.parse(biz1Add.stdout).cards[0].id as string;
    expect((await execCli(['add', 'biz plat', '--nickname', 'Biz-B', '--ledger', ledgerPath])).code).toBe(0);

    // Human status formats negative ROI cleanly (-$..., never $-...) and avoids duplicating 5-digit codes
    const humanStatus = await execCli(['status', '--ledger', ledgerPath]);
    expect(humanStatus.code).toBe(0);
    expect(humanStatus.stdout).toMatch(/Net ROI: -\$3580\b/);
    expect(humanStatus.stdout).not.toContain('$-');
    expect(humanStatus.stdout).toContain('American Express Platinum Card (•••••20002)');
    expect(humanStatus.stdout).not.toContain('(•••••20002) ••20002');

    // Target untitled Biz Plat #1 via --card <cardId>
    const byCard = await execCli([
      'use',
      '--card',
      biz1Id,
      'Airline Fee',
      '--amount',
      '50',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(byCard.code).toBe(0);
    expect(JSON.parse(byCard.stdout).benefitStatus.creditCardId).toBe(biz1Id);

    // Rewrite one status ID to a Prisma-style CUID (as exported from Web /api/ledger/export)
    // and verify `perks-reminder use <cuid> --complete` succeeds without requiring a bst_ prefix
    const rawDoc = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    const luluRow = rawDoc.benefitStatuses.find(
      (s: any) => s.benefitCatalogKey === 'benefit:american-express-platinum-card:lululemon:calendar-quarter-q4'
    );
    expect(luluRow).toBeTruthy();
    luluRow.id = 'cltest0000000000000000001';
    fs.writeFileSync(ledgerPath, JSON.stringify(rawDoc, null, 2), 'utf8');

    const byCuid = await execCli([
      'use',
      'cltest0000000000000000001',
      '--complete',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(byCuid.code).toBe(0);
    expect(JSON.parse(byCuid.stdout).benefitStatus).toMatchObject({
      id: 'cltest0000000000000000001',
      usedAmount: 75,
      isCompleted: true,
    });
  });

  it('recommends best card via `perks-reminder best` with --foreign, --cashback, --player, and --json', async () => {
    const ledgerPath = path.join(tmpDir, 'best-ledger.json');
    const addP1 = await execCli([
      'add',
      'amex gold, c1 savor, fidelity visa, prime visa',
      '--player',
      'P1',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(addP1.code).toBe(0);

    // Costco -> Visa only (Fidelity Visa 2% beats Prime Visa 1%, excludes Amex Gold & C1 Savor)
    const costco = await execCli(['best', 'Costco', '--ledger', ledgerPath, '--json']);
    expect(costco.code).toBe(0);
    const costcoData = JSON.parse(costco.stdout);
    expect(costcoData.bestCard.cardCatalogKey).toBe('card:fidelity-rewards-visa');
    expect(costcoData.excludedCards).toHaveLength(2);

    // Foreign dining in cashback mode -> C1 Savor 3% beats Amex Gold 4x MR (2.4% cash floor)
    const foreignCash = await execCli([
      'best',
      'Tokyo dining',
      '--foreign',
      '--cashback',
      '--player',
      'P1',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(foreignCash.code).toBe(0);
    const foreignData = JSON.parse(foreignCash.stdout);
    expect(foreignData.bestCard.cardCatalogKey).toBe('card:capital-one-savor');
    expect(foreignData.resolved.isForeignTransaction).toBe(true);
    expect(foreignData.resolved.valuationMode).toBe('cashback');

    // Human-readable output includes Active Perk Synergy for Resy
    const resyText = await execCli(['best', 'Resy dinner', '--ledger', ledgerPath]);
    expect(resyText.code).toBe(0);
    expect(resyText.stdout).toContain('Active Unused Perks');
    expect(resyText.stdout).toContain('American Express Gold Card');
  });
});
