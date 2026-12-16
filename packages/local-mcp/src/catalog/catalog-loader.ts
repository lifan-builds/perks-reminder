// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import path from 'node:path';
import {
  assertCatalogLifecycle,
  BenefitCycleAlignmentSchema,
  BenefitFrequencySchema,
  createCatalogIndexFromSnapshot,
  getDefaultCatalogIndex,
  type CatalogIndex,
  type CatalogSnapshotJson,
} from '@perks-reminder/core';
import { z } from 'zod';
import { atomicWriteFileSync } from '../storage/atomic-write.js';
import { getDefaultConfigDir } from '../storage/config.js';

export const DEFAULT_CATALOG_URL = 'https://www.perks-reminder.com/catalog.json';
export const CATALOG_CACHE_FILENAME = 'catalog-cache.json';

const SnapshotScheduledChangeSchema = z.object({
  effectiveOn: z.string().min(1),
  summary: z.string().min(1),
  annualFee: z.number().finite().nonnegative().optional(),
  maxAmount: z.number().finite().nonnegative().optional(),
  description: z.string().min(1).optional(),
  usageTips: z.array(z.string()).optional(),
  sourceUrl: z.string().min(1).optional(),
});

const SnapshotBenefitSchema = z
  .object({
    id: z.string().min(1).optional(),
    catalogKey: z.string().startsWith('benefit:'),
    parentCatalogKey: z.string().startsWith('card:'),
    description: z.string().min(1),
    category: z.string().min(1),
    percentage: z.number().finite().default(0),
    maxAmount: z.number().finite().nonnegative(),
    frequency: BenefitFrequencySchema,
    cycleAlignment: BenefitCycleAlignmentSchema.optional(),
    fixedCycleStartMonth: z.number().int().min(1).max(12).optional(),
    fixedCycleDurationMonths: z.number().int().min(1).optional(),
    occurrencesInCycle: z.number().int().min(1).max(12).optional(),
    issuerSourceUrl: z.string().optional(),
    lastVerifiedAt: z.string().optional(),
    effectiveFrom: z.string().optional(),
    sunsetAfter: z.string().optional(),
    upcomingChanges: z.array(SnapshotScheduledChangeSchema).optional(),
    openDrift: z.string().optional(),
  })
  .passthrough();

const SnapshotCardSchema = z
  .object({
    id: z.string().min(1).optional(),
    catalogKey: z.string().startsWith('card:'),
    name: z.string().min(1),
    issuer: z.string().min(1),
    annualFee: z.number().finite().nonnegative(),
    imageUrl: z.string().nullable().default(null),
    benefits: z.array(SnapshotBenefitSchema),
    issuerSourceUrl: z.string().optional(),
    lastVerifiedAt: z.string().optional(),
    effectiveFrom: z.string().optional(),
    sunsetAfter: z.string().optional(),
    upcomingChanges: z.array(SnapshotScheduledChangeSchema).optional(),
    openDrift: z.string().optional(),
    closedToNewApplicants: z.string().optional(),
  })
  .passthrough();

const SnapshotUsageWaySchema = z
  .object({
    title: z.string().min(1),
    slug: z.string().min(1),
    description: z.string(),
    category: z.string(),
    content: z.string(),
    tips: z.array(z.string()),
  })
  .passthrough();

const CatalogSnapshotSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    catalogVersion: z.string().min(1),
    generatedAt: z.string().min(1),
    counts: z.object({
      cards: z.number().int().nonnegative(),
      benefits: z.number().int().nonnegative(),
      usageWays: z.number().int().nonnegative(),
    }),
    cards: z.array(SnapshotCardSchema).min(1),
    usageWays: z.array(SnapshotUsageWaySchema),
  })
  .passthrough();

const CachedCatalogFileSchema = z.object({
  schemaVersion: z.literal('1.0'),
  etag: z.string().nullable(),
  sourceUrl: z.string().min(1),
  fetchedAt: z.string().min(1),
  snapshot: CatalogSnapshotSchema,
});

export interface CachedCatalogFile {
  schemaVersion: '1.0';
  etag: string | null;
  sourceUrl: string;
  fetchedAt: string;
  snapshot: CatalogSnapshotJson;
}

export interface LoadCatalogOptions {
  cacheDir?: string;
  homeDir?: string;
}

export interface LoadedCatalog {
  catalog: CatalogIndex;
  source: 'bundled' | 'cache';
  catalogVersion: string;
  cachePath: string;
  etag: string | null;
}

export interface RefreshCatalogOptions {
  url?: string;
  cacheDir?: string;
  homeDir?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}

export interface RefreshCatalogResult {
  status: 'updated' | 'not_modified' | 'offline_fallback';
  catalog: CatalogIndex;
  catalogVersion: string;
  source: 'remote' | 'cache' | 'bundled';
  url: string;
  cachePath: string;
  etag: string | null;
  counts: {
    cards: number;
    benefits: number;
    usageWays: number;
  };
  warning?: string;
}

export function getCatalogCachePath(options?: { cacheDir?: string; homeDir?: string }): string {
  const dir = options?.cacheDir ?? getDefaultConfigDir(options?.homeDir);
  return path.join(dir, CATALOG_CACHE_FILENAME);
}

function catalogCounts(catalog: CatalogIndex): {
  cards: number;
  benefits: number;
  usageWays: number;
} {
  return {
    cards: catalog.cards.length,
    benefits: catalog.cards.reduce((sum, card) => sum + card.benefits.length, 0),
    usageWays: catalog.usageWays.length,
  };
}

/**
 * Compares catalog versions (ISO dates such as `2026-11-22`, or semver-like strings).
 * Compares numeric segments numerically so `"1.10.0" > "1.9.0"`.
 * Returns > 0 if `a` is strictly newer than `b`.
 */
export function compareCatalogVersions(a: string, b: string): number {
  const normA = a.trim().replace(/^v/i, '');
  const normB = b.trim().replace(/^v/i, '');
  if (normA === normB) return 0;

  const segsA = normA.split(/[.\-+]/);
  const segsB = normB.split(/[.\-+]/);
  const len = Math.max(segsA.length, segsB.length);
  for (let i = 0; i < len; i += 1) {
    const sa = segsA[i] ?? '0';
    const sb = segsB[i] ?? '0';
    if (sa === sb) continue;
    const isNumA = /^\d+$/.test(sa);
    const isNumB = /^\d+$/.test(sb);
    if (isNumA && isNumB) {
      const diff = Number(sa) - Number(sb);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else {
      const cmp = sa.localeCompare(sb, 'en', { numeric: true });
      if (cmp !== 0) return cmp > 0 ? 1 : -1;
    }
  }
  return 0;
}

export function validateCatalogSnapshot(raw: unknown): {
  snapshot: CatalogSnapshotJson;
  catalog: CatalogIndex;
} {
  const parsed = CatalogSnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid catalog snapshot JSON: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`
    );
  }
  const snapshot = parsed.data as unknown as CatalogSnapshotJson;
  const catalog = createCatalogIndexFromSnapshot(snapshot);
  if (catalog.cards.length === 0) {
    throw new Error('Invalid catalog snapshot: cards list is empty.');
  }
  for (const card of catalog.cards) {
    assertCatalogLifecycle(card.catalogKey, card);
    for (const benefit of card.benefits) {
      assertCatalogLifecycle(benefit.catalogKey, benefit);
    }
  }
  return { snapshot, catalog };
}

function readValidCacheFile(cachePath: string): {
  cacheFile: CachedCatalogFile;
  catalog: CatalogIndex;
} | null {
  try {
    const rawText = fs.readFileSync(cachePath, 'utf8');
    const rawJson = JSON.parse(rawText);
    const parsedFile = CachedCatalogFileSchema.safeParse(rawJson);
    if (!parsedFile.success) {
      return null;
    }
    const { snapshot, catalog } = validateCatalogSnapshot(parsedFile.data.snapshot);
    return {
      cacheFile: {
        schemaVersion: '1.0',
        etag: parsedFile.data.etag,
        sourceUrl: parsedFile.data.sourceUrl,
        fetchedAt: parsedFile.data.fetchedAt,
        snapshot,
      },
      catalog,
    };
  } catch {
    return null;
  }
}

/**
 * Offline-first catalog loader. Never performs network I/O.
 * Returns the cached snapshot from `~/.perks-reminder/catalog-cache.json` if it is
 * valid and at least as new as (`>= 0`) the bundled `@perks-reminder/core` catalog
 * so same-day catalog hotfixes are preserved; otherwise returns the bundled catalog.
 */
export function loadCatalog(options: LoadCatalogOptions = {}): LoadedCatalog {
  const cachePath = getCatalogCachePath(options);
  const bundled = getDefaultCatalogIndex();
  const cached = readValidCacheFile(cachePath);

  if (cached && compareCatalogVersions(cached.catalog.version, bundled.version) >= 0) {
    return {
      catalog: cached.catalog,
      source: 'cache',
      catalogVersion: cached.catalog.version,
      cachePath,
      etag: cached.cacheFile.etag,
    };
  }

  return {
    catalog: bundled,
    source: 'bundled',
    catalogVersion: bundled.version,
    cachePath,
    etag: cached?.cacheFile.etag ?? null,
  };
}

/**
 * Refreshes the local catalog cache from `https://www.perks-reminder.com/catalog.json`
 * (overridable via `--url` or `PERKS_CATALOG_URL`) using HTTP ETag (`If-None-Match`).
 * Handles `304 Not Modified`, `200 OK` (validated via `createCatalogIndexFromSnapshot`
 * and written atomically), and graceful offline fallback.
 */
export async function refreshCatalog(
  options: RefreshCatalogOptions = {}
): Promise<RefreshCatalogResult> {
  const env = options.env ?? process.env;
  const url = options.url?.trim() || env.PERKS_CATALOG_URL?.trim() || DEFAULT_CATALOG_URL;
  const cachePath = getCatalogCachePath(options);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? 10_000;

  const existing = readValidCacheFile(cachePath);

  const fallback = (warning: string): RefreshCatalogResult => {
    const loaded = loadCatalog(options);
    return {
      status: 'offline_fallback',
      catalog: loaded.catalog,
      catalogVersion: loaded.catalogVersion,
      source: loaded.source,
      url,
      cachePath,
      etag: loaded.etag,
      counts: catalogCounts(loaded.catalog),
      warning,
    };
  };

  if (typeof fetchImpl !== 'function') {
    return fallback('Fetch API is unavailable in this runtime; using offline catalog.');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (existing?.cacheFile.etag) {
    headers['If-None-Match'] = existing.cacheFile.etag;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    return fallback(
      `Unable to reach ${url} (${error instanceof Error ? error.message : String(error)}); using offline catalog.`
    );
  } finally {
    clearTimeout(timer);
  }

  const responseEtag = response.headers.get('etag') ?? existing?.cacheFile.etag ?? null;

  if (response.status === 304) {
    if (existing) {
      const updatedMeta: CachedCatalogFile = {
        ...existing.cacheFile,
        etag: responseEtag,
        sourceUrl: url,
        fetchedAt: now().toISOString(),
      };
      atomicWriteFileSync(cachePath, `${JSON.stringify(updatedMeta, null, 2)}\n`);
    }
    const loaded = loadCatalog(options);
    return {
      status: 'not_modified',
      catalog: loaded.catalog,
      catalogVersion: loaded.catalogVersion,
      source: loaded.source,
      url,
      cachePath,
      etag: responseEtag,
      counts: catalogCounts(loaded.catalog),
    };
  }

  if (!response.ok) {
    return fallback(
      `Catalog refresh failed with HTTP ${response.status} from ${url}; using offline catalog.`
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    return fallback(
      `Catalog response from ${url} was not valid JSON (${error instanceof Error ? error.message : String(error)}); using offline catalog.`
    );
  }

  let validated: { snapshot: CatalogSnapshotJson; catalog: CatalogIndex };
  try {
    validated = validateCatalogSnapshot(body);
  } catch (error) {
    return fallback(
      `${error instanceof Error ? error.message : String(error)}; using offline catalog.`
    );
  }

  const nextCache: CachedCatalogFile = {
    schemaVersion: '1.0',
    etag: response.headers.get('etag'),
    sourceUrl: url,
    fetchedAt: now().toISOString(),
    snapshot: validated.snapshot,
  };
  atomicWriteFileSync(cachePath, `${JSON.stringify(nextCache, null, 2)}\n`);

  const bundled = getDefaultCatalogIndex();
  const activeCatalog =
    compareCatalogVersions(validated.catalog.version, bundled.version) >= 0
      ? validated.catalog
      : bundled;

  return {
    status: 'updated',
    catalog: activeCatalog,
    catalogVersion: activeCatalog.version,
    source: activeCatalog === validated.catalog ? 'remote' : 'bundled',
    url,
    cachePath,
    etag: nextCache.etag,
    counts: catalogCounts(activeCatalog),
  };
}
