/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  buildCatalogSnapshotJson,
  getDefaultCatalogIndex,
  type CatalogSnapshotJson,
} from '@perks-reminder/core';
import {
  getCatalogCachePath,
  loadCatalog,
  refreshCatalog,
} from '../catalog/catalog-loader.js';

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

function makeSnapshotWithVersion(version: string, extraCardName?: string): CatalogSnapshotJson {
  const base = buildCatalogSnapshotJson({ generatedAt: `${version}T00:00:00.000Z` });
  const templateCard = base.cards.find((c) => c.benefits.length > 0) ?? base.cards[0];
  const cards = extraCardName
    ? [
        ...base.cards,
        {
          ...templateCard,
          id: 'card:test-future-card',
          catalogKey: 'card:test-future-card',
          name: extraCardName,
          benefits: [
            {
              ...templateCard.benefits[0],
              id: 'benefit:test-future-card:test-credit',
              catalogKey: 'benefit:test-future-card:test-credit',
              parentCatalogKey: 'card:test-future-card',
              description: '$100 Future Test Credit',
            },
          ],
        },
      ]
    : base.cards;

  return {
    ...base,
    catalogVersion: version,
    counts: {
      cards: cards.length,
      benefits: cards.reduce((sum, c) => sum + c.benefits.length, 0),
      usageWays: base.usageWays.length,
    },
    cards,
  };
}

describe('catalog-loader offline-first loading & ETag HTTP refresh', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir('perks-catalog-');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('loads bundled catalog offline when cache is absent, corrupt, or older than bundled', () => {
    const bundled = getDefaultCatalogIndex();
    const initial = loadCatalog({ cacheDir: tmpDir });
    expect(initial.source).toBe('bundled');
    expect(initial.catalogVersion).toBe(bundled.version);
    expect(initial.catalog.cards.length).toBe(bundled.cards.length);

    // Corrupt cache file falls back cleanly to bundled
    const cachePath = getCatalogCachePath({ cacheDir: tmpDir });
    fs.writeFileSync(cachePath, '{bad json', 'utf8');
    const afterCorrupt = loadCatalog({ cacheDir: tmpDir });
    expect(afterCorrupt.source).toBe('bundled');

    // Older cached snapshot falls back to newer bundled catalog
    const oldSnapshot = makeSnapshotWithVersion('2020-01-01');
    fs.writeFileSync(
      cachePath,
      JSON.stringify({
        schemaVersion: '1.0',
        etag: '"old-etag"',
        sourceUrl: 'https://www.perks-reminder.com/catalog.json',
        fetchedAt: '2020-01-01T00:00:00.000Z',
        snapshot: oldSnapshot,
      }),
      'utf8'
    );
    const afterStale = loadCatalog({ cacheDir: tmpDir });
    expect(afterStale.source).toBe('bundled');
    expect(afterStale.catalogVersion).toBe(bundled.version);
  });

  it('supports 200 OK ETag caching, 304 Not Modified via If-None-Match, atomic update on new ETag, and PERKS_CATALOG_URL env', async () => {
    let currentEtag = '"v-2099-01"';
    let currentSnapshot = makeSnapshotWithVersion('2099-01-15', 'Future Sapphire Test Card');
    const receivedIfNoneMatch: Array<string | undefined> = [];

    const server = http.createServer((req, res) => {
      receivedIfNoneMatch.push(
        typeof req.headers['if-none-match'] === 'string'
          ? req.headers['if-none-match']
          : undefined
      );
      if (req.headers['if-none-match'] === currentEtag) {
        res.writeHead(304, { ETag: currentEtag });
        res.end();
        return;
      }
      const body = JSON.stringify(currentSnapshot);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        ETag: currentEtag,
      });
      res.end(body);
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${port}/catalog.json`;

    const fetchImpl = createRealHttpFetch();
    try {
      // 1. First refresh -> 200 OK, written atomically to catalog-cache.json
      const first = await refreshCatalog({
        cacheDir: tmpDir,
        env: { PERKS_CATALOG_URL: url },
        fetchImpl,
      });
      expect(first.status).toBe('updated');
      expect(first.source).toBe('remote');
      expect(first.etag).toBe('"v-2099-01"');
      expect(first.catalogVersion).toBe('2099-01-15');
      expect(first.catalog.getCardByKey('card:test-future-card')?.name).toBe(
        'Future Sapphire Test Card'
      );
      expect(receivedIfNoneMatch[0]).toBeUndefined();

      // Offline loadCatalog now prefers the valid newer cached snapshot!
      const loadedFromCache = loadCatalog({ cacheDir: tmpDir });
      expect(loadedFromCache.source).toBe('cache');
      expect(loadedFromCache.catalogVersion).toBe('2099-01-15');
      expect(loadedFromCache.catalog.getCardByKey('card:test-future-card')).toBeDefined();

      // 2. Second refresh sends If-None-Match -> 304 Not Modified
      const second = await refreshCatalog({ url, cacheDir: tmpDir, fetchImpl });
      expect(second.status).toBe('not_modified');
      expect(second.etag).toBe('"v-2099-01"');
      expect(second.catalogVersion).toBe('2099-01-15');
      expect(receivedIfNoneMatch[1]).toBe('"v-2099-01"');

      // 3. Server updates catalog + ETag -> 200 OK updates cache atomically
      currentEtag = '"v-2099-02"';
      currentSnapshot = makeSnapshotWithVersion('2099-02-01', 'Future Sapphire V2');
      const third = await refreshCatalog({ url, cacheDir: tmpDir, fetchImpl });
      expect(third.status).toBe('updated');
      expect(third.etag).toBe('"v-2099-02"');
      expect(third.catalogVersion).toBe('2099-02-01');
      expect(third.catalog.getCardByKey('card:test-future-card')?.name).toBe('Future Sapphire V2');
      expect(receivedIfNoneMatch[2]).toBe('"v-2099-01"');

      // Confirm no stray temp files
      expect(fs.readdirSync(tmpDir)).toEqual(['catalog-cache.json']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('falls back gracefully when offline, receiving HTTP 503, or receiving invalid snapshot payloads', async () => {
    const server = http.createServer((req, res) => {
      if (req.url === '/error-503') {
        res.writeHead(503);
        res.end('Service Unavailable');
        return;
      }
      if (req.url === '/invalid-json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{invalid');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ schemaVersion: '1.0', catalogVersion: '2099-01-01', cards: [] }));
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const fetchImpl = createRealHttpFetch();
    try {
      // HTTP 503 fallback
      const res503 = await refreshCatalog({ url: `${baseUrl}/error-503`, cacheDir: tmpDir, fetchImpl });
      expect(res503.status).toBe('offline_fallback');
      expect(res503.source).toBe('bundled');
      expect(res503.warning).toContain('HTTP 503');

      // Invalid JSON fallback
      const resBadJson = await refreshCatalog({
        url: `${baseUrl}/invalid-json`,
        cacheDir: tmpDir,
        fetchImpl,
      });
      expect(resBadJson.status).toBe('offline_fallback');
      expect(resBadJson.source).toBe('bundled');

      // Invalid schema (empty cards[]) fallback
      const resBadSchema = await refreshCatalog({
        url: `${baseUrl}/invalid-schema`,
        cacheDir: tmpDir,
        fetchImpl,
      });
      expect(resBadSchema.status).toBe('offline_fallback');
      expect(resBadSchema.source).toBe('bundled');

      // Network failure (offline) fallback
      const resOffline = await refreshCatalog({
        url: 'http://127.0.0.1:1/catalog.json',
        cacheDir: tmpDir,
        fetchImpl: async () => {
          throw new Error('ECONNREFUSED');
        },
      });
      expect(resOffline.status).toBe('offline_fallback');
      expect(resOffline.source).toBe('bundled');
      expect(resOffline.warning).toContain('ECONNREFUSED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
