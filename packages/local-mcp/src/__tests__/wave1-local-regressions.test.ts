/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { deflateSync } from 'node:zlib';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import {
  addCards,
  buildCatalogSnapshotJson,
  createEmptyLedgerDocumentV2,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  setBenefitUsage,
  type LedgerDocumentV2,
} from '@perks-reminder/core';
import {
  compareCatalogVersions,
  getCatalogCachePath,
  loadCatalog,
  validateCatalogSnapshot,
} from '../catalog/catalog-loader.js';
import { runCli } from '../cli-runner.js';
import { startStdioMcpServer } from '../mcp-stdio.js';
import { extractTextFromPdfBuffer } from '../pdf-text.js';
import { writeStoredCredentials } from '../storage/credentials.js';

function createDuplexClientTransport() {
  const clientToServer = new PassThrough();
  const serverToClient = new PassThrough();

  class MemoryStreamClientTransport implements Transport {
    onclose?: () => void;
    onerror?: (error: Error) => void;
    onmessage?: (message: JSONRPCMessage) => void;
    private buffer = '';

    async start(): Promise<void> {
      serverToClient.on('data', (chunk: Buffer) => {
        this.buffer += chunk.toString('utf8');
        while (true) {
          const idx = this.buffer.indexOf('\n');
          if (idx === -1) break;
          const line = this.buffer.slice(0, idx).replace(/\r$/, '');
          this.buffer = this.buffer.slice(idx + 1);
          if (line) {
            this.onmessage?.(JSON.parse(line) as JSONRPCMessage);
          }
        }
      });
    }

    async send(message: JSONRPCMessage): Promise<void> {
      clientToServer.write(`${JSON.stringify(message)}\n`);
    }

    async close(): Promise<void> {
      clientToServer.end();
      this.onclose?.();
    }
  }

  return {
    serverStdin: clientToServer,
    serverStdout: serverToClient,
    clientTransport: new MemoryStreamClientTransport(),
  };
}

describe('Wave 1 local-mcp regressions (Audit 3 H6, M4, M5, M7)', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perks-local-wave1-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('Audit 3 H6 & M4: fixes numeric catalog version compare, loads >=0 hotfix caches lazily in MCP stdio, and validates lifecycle dates', async () => {
    expect(compareCatalogVersions('1.10.0', '1.9.0')).toBe(1);
    expect(compareCatalogVersions('2026-12-06', '2026-12-06')).toBe(0);

    const bundled = getDefaultCatalogIndex();
    const baseSnapshot = buildCatalogSnapshotJson();
    // Inject a same-day hotfix card into catalog-cache.json using exact bundled version (>= 0 check!)
    const cachePath = getCatalogCachePath({ cacheDir: tmpDir });
    const hotfixCard = {
      ...baseSnapshot.cards[0],
      id: 'card:same-day-hotfix-card',
      catalogKey: 'card:same-day-hotfix-card',
      name: 'Same Day Hotfix Card',
      benefits: [],
    };
    const sameDaySnapshot = {
      ...baseSnapshot,
      catalogVersion: bundled.version,
      counts: {
        ...baseSnapshot.counts,
        cards: baseSnapshot.cards.length + 1,
      },
      cards: [...baseSnapshot.cards, hotfixCard],
    };
    fs.writeFileSync(
      cachePath,
      JSON.stringify({
        schemaVersion: '1.0',
        etag: '"hotfix-1"',
        sourceUrl: 'https://www.perks-reminder.com/catalog.json',
        fetchedAt: '2026-12-06T12:00:00.000Z',
        snapshot: sameDaySnapshot,
      }),
      'utf8'
    );

    const loaded = loadCatalog({ cacheDir: tmpDir });
    expect(loaded.source).toBe('cache');
    expect(loaded.catalog.getCardByKey('card:same-day-hotfix-card')).toBeDefined();

    // Audit 3 M4: invalid lifecycle dates fail validateCatalogSnapshot
    expect(() =>
      validateCatalogSnapshot({
        ...baseSnapshot,
        cards: [
          {
            ...baseSnapshot.cards[0],
            effectiveFrom: '2027-01-01',
            sunsetAfter: '2026-01-01',
          },
        ],
      })
    ).toThrow(/sunsetAfter precedes effectiveFrom/i);

    // Audit 3 H6: running stdio MCP server observes updated cache on disk without restart
    fs.rmSync(cachePath, { force: true });
    const ledgerPath = path.join(tmpDir, 'ledger.json');
    const duplex = createDuplexClientTransport();
    const server = await startStdioMcpServer({
      ledgerPath,
      cacheDir: tmpDir,
      stdin: duplex.serverStdin,
      stdout: duplex.serverStdout,
    });
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(duplex.clientTransport);

    try {
      const before = await client.callTool({
        name: 'list_catalog',
        arguments: { cardCatalogKey: 'card:same-day-hotfix-card' },
      });
      const beforeJson = JSON.parse((before.content[0] as { text: string }).text);
      expect(beforeJson.totalMatches).toBe(0);

      // Write updated catalog-cache.json while MCP server stays running
      fs.writeFileSync(
        cachePath,
        JSON.stringify({
          schemaVersion: '1.0',
          etag: '"hotfix-2"',
          sourceUrl: 'https://www.perks-reminder.com/catalog.json',
          fetchedAt: '2026-12-06T12:05:00.000Z',
          snapshot: sameDaySnapshot,
        }),
        'utf8'
      );

      const after = await client.callTool({
        name: 'list_catalog',
        arguments: { cardCatalogKey: 'card:same-day-hotfix-card' },
      });
      const afterJson = JSON.parse((after.content[0] as { text: string }).text);
      expect(afterJson.totalMatches).toBe(1);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('Audit 3 M5: supports --nickname on add shorthand, prints (1/2) occurrence slots, supports --occurrence, and defaults pull safely to merge', async () => {
    const ledgerPath = path.join(tmpDir, 'cli-ledger.json');
    const homeDir = path.join(tmpDir, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
    const fixedNow = new Date('2026-07-15T12:00:00.000Z');

    const run = async (argv: string[]) => {
      let stdout = '';
      let stderr = '';
      const code = await runCli(argv, {
        env: {},
        homeDir,
        cacheDir: path.join(homeDir, '.perks-reminder'),
        cwd: tmpDir,
        now: () => fixedNow,
        writeStdout: (c) => { stdout += c; },
        writeStderr: (c) => { stderr += c; },
      });
      return { code, stdout, stderr };
    };

    // add_cards shorthand accepts --nickname directly for multiple copies
    const added = await run([
      'add',
      'plat x2',
      '--nickname',
      'Corp',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(added.code).toBe(0);
    expect(JSON.parse(added.stdout).cards.every((c: { nickname: string }) => c.nickname === 'Corp')).toBe(true);

    // Add CSR and check (1/2) & (2/2) occurrence display and --occurrence 1 selection
    await run(['add', 'csr', '--opened', '2025-01-01', '--ledger', ledgerPath, '--json']);
    const statusOut = await run(['status', '--ledger', ledgerPath]);
    expect(statusOut.code).toBe(0);
    expect(statusOut.stdout).toContain('(1/2)');
    expect(statusOut.stdout).toContain('(2/2)');

    const useSecondSlot = await run([
      'use',
      'csr',
      'The Edit',
      '--occurrence',
      '1',
      '--amount',
      '250',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(useSecondSlot.code).toBe(0);
    expect(JSON.parse(useSecondSlot.stdout).benefitStatus.occurrenceIndex).toBe(1);

    // pull without --mode defaults to merge and preserves local $250 progress!
    const catalog = getDefaultCatalogIndex();
    const emptyRemoteRepo = new InMemoryLedgerRepository({
      initialDocument: createEmptyLedgerDocumentV2({ now: fixedNow, catalogVersion: catalog.version }),
      catalog,
      now: () => fixedNow,
    });
    await addCards(emptyRemoteRepo, catalog, { shorthand: 'gold', now: fixedNow });
    const remoteDoc: LedgerDocumentV2 = await emptyRemoteRepo.exportLedgerV2();

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(remoteDoc));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const webUrl = `http://127.0.0.1:${port}`;

    writeStoredCredentials(
      {
        webUrl,
        token: 'pr_pat_test_secret_value_123456',
        tokenPrefix: 'pr_pat_test_',
        email: 'user@example.com',
        name: 'User',
        createdAt: fixedNow.toISOString(),
      },
      { env: {}, homeDir }
    );

    try {
      let stdout = '';
      const code = await runCli(['pull', '--ledger', ledgerPath, '--json'], {
        env: {},
        homeDir,
        cacheDir: path.join(homeDir, '.perks-reminder'),
        cwd: tmpDir,
        now: () => fixedNow,
        writeStdout: (c) => { stdout += c; },
      });
      expect(code).toBe(0);
      expect(JSON.parse(stdout).mode).toBe('merge');

      // Local $250 CSR The Edit claim MUST remain intact while remote Gold card merged in!
      const afterStatus = await run(['status', '--ledger', ledgerPath, '--json']);
      const parsedAfter = JSON.parse(afterStatus.stdout);
      expect(parsedAfter.totals.claimedUsd).toBe(250);
      expect(parsedAfter.cards.some((c: { name: string }) => c.name === 'American Express Gold Card')).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('Audit 3 M7: extracts text from PDF FlateDecode streams using PNG Predictor 12 and dictionaries exceeding 1 KB', () => {
    const rawContent = 'BT 1 0 0 1 48 720 Tm (12/04/2026 AMEX RESY CREDIT -$100.00) Tj ET';
    const rawBytes = Buffer.from(rawContent, 'latin1');
    const columns = rawBytes.length;
    // Wrap single row with PNG Up filter (filter byte 2, zeros previous row -> same bytes)
    const predictedPayload = Buffer.concat([Buffer.from([2]), rawBytes]);
    const compressed = deflateSync(predictedPayload);
    const largeCommentPadding = `%${'x'.repeat(1500)}\n`;

    const pdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj\n', 'latin1'),
      Buffer.from(
        `<< /Filter /FlateDecode ${largeCommentPadding}/DecodeParms << /Predictor 12 /Columns ${columns} /Colors 1 /BitsPerComponent 8 >> /Length ${compressed.length} >>\nstream\n`,
        'latin1'
      ),
      compressed,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ]);

    const extracted = extractTextFromPdfBuffer(pdf);
    expect(extracted).toContain('AMEX RESY CREDIT');
    expect(extracted).toContain('-$100.00');
  });
});
