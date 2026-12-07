// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import type { Readable, Writable } from 'node:stream';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createPerksMcpServer, type CatalogIndex } from '@perks-reminder/core';
import { getCatalogCachePath, loadCatalog } from './catalog/catalog-loader.js';
import { resolveLedgerPath } from './storage/config.js';
import { JsonLedgerRepository } from './storage/json-ledger-repository.js';
import {
  getUpdateStatus,
  isAutoUpdateDisabled,
  isUpdateCheckDisabled,
  maybeTriggerAutoUpdate,
  readCachedUpdateStatus,
  type SpawnLike,
} from './update.js';

export interface McpUpdateOptions {
  enabled?: boolean;
  cachePath?: string;
  packageRoot?: string | null;
  allowInTests?: boolean;
  fetchImpl?: typeof fetch;
  spawnImpl?: SpawnLike;
}

export interface StartStdioMcpServerOptions {
  ledgerPath?: string;
  catalog?: CatalogIndex;
  cacheDir?: string;
  homeDir?: string;
  configPath?: string;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  clientName?: string;
  stdin?: Readable;
  stdout?: Writable;
  updateOptions?: McpUpdateOptions;
}

export interface StartedStdioMcpServer {
  server: McpServer;
  transport: StdioServerTransport;
  repo: JsonLedgerRepository;
  catalog: CatalogIndex;
  ledgerPath: string;
  close: () => Promise<void>;
}

/**
 * Creates a dynamic catalog supplier that stats `catalog-cache.json`'s `mtimeMs`
 * lazily on each MCP tool call so `perks-reminder catalog refresh` takes effect
 * without requiring an MCP host restart.
 */
function createLiveCatalogSupplier(options: StartStdioMcpServerOptions): () => CatalogIndex {
  if (options.catalog) {
    const fixed = options.catalog;
    return () => fixed;
  }

  const cachePath = getCatalogCachePath({
    cacheDir: options.cacheDir,
    homeDir: options.homeDir,
  });
  let cachedCatalog = loadCatalog({
    cacheDir: options.cacheDir,
    homeDir: options.homeDir,
  }).catalog;
  let lastMtimeMs: number | null = null;
  try {
    lastMtimeMs = fs.statSync(cachePath).mtimeMs;
  } catch {
    lastMtimeMs = null;
  }

  return () => {
    let currentMtimeMs: number | null = null;
    try {
      currentMtimeMs = fs.statSync(cachePath).mtimeMs;
    } catch {
      currentMtimeMs = null;
    }
    if (currentMtimeMs !== lastMtimeMs) {
      lastMtimeMs = currentMtimeMs;
      cachedCatalog = loadCatalog({
        cacheDir: options.cacheDir,
        homeDir: options.homeDir,
      }).catalog;
    }
    return cachedCatalog;
  };
}

/**
 * Creates and connects the Perks Reminder Local stdio MCP server.
 * Strictly avoids writing anything to `stdout` outside the JSON-RPC transport.
 */
export async function startStdioMcpServer(
  options: StartStdioMcpServerOptions = {}
): Promise<StartedStdioMcpServer> {
  const resolved = resolveLedgerPath({
    cliLedgerPath: options.ledgerPath,
    env: options.env,
    homeDir: options.homeDir,
    configPath: options.configPath,
  });

  const getCatalog = createLiveCatalogSupplier(options);
  const catalog = getCatalog();

  const repo = new JsonLedgerRepository({
    ledgerPath: resolved.ledgerPath,
    catalog,
    getCatalog,
    now: options.now,
  });

  const server = createPerksMcpServer({
    repo,
    catalog,
    getCatalog,
    now: options.now,
    actor: 'agent',
    clientName: options.clientName ?? 'perks-reminder-local-mcp',
  });

  const transport = new StdioServerTransport(options.stdin, options.stdout);
  await server.connect(transport);

  let bgUpdateController: AbortController | null = null;
  const updateOpts = options.updateOptions;
  const env = options.env ?? process.env;
  const allowInTests = Boolean(updateOpts?.allowInTests);
  const shouldRunUpdateCheck =
    updateOpts?.enabled !== false &&
    (updateOpts?.enabled === true || !isUpdateCheckDisabled({ env, allowInTests }));

  if (shouldRunUpdateCheck) {
    const nowFn = options.now ? () => options.now!().getTime() / 1000 : undefined;
    const sharedUpdate = {
      packageRoot: updateOpts?.packageRoot,
      cachePath: updateOpts?.cachePath,
      homeDir: options.homeDir,
      env,
      allowInTests,
      nowFn,
    };
    const triggerIfEligible = (status: ReturnType<typeof readCachedUpdateStatus>) => {
      if (status.update_available && !isAutoUpdateDisabled({ env, allowInTests })) {
        maybeTriggerAutoUpdate({
          ...sharedUpdate,
          status,
          spawnImpl: updateOpts?.spawnImpl,
        });
      }
    };
    triggerIfEligible(readCachedUpdateStatus(sharedUpdate));
    bgUpdateController = new AbortController();
    void getUpdateStatus({
      ...sharedUpdate,
      cachedOnly: false,
      fetchImpl: updateOpts?.fetchImpl,
      signal: bgUpdateController.signal,
    })
      .then((fresh) => {
        if (fresh) triggerIfEligible(fresh);
      })
      .catch(() => {});
  }

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    bgUpdateController?.abort();
    await server.close();
  };

  return {
    server,
    transport,
    repo,
    catalog,
    ledgerPath: resolved.ledgerPath,
    close,
  };
}

/**
 * Runs the stdio MCP server until the transport closes, stdin ends, or SIGINT/SIGTERM arrives.
 */
export async function runStdioMcpServer(
  options: StartStdioMcpServerOptions = {}
): Promise<void> {
  const started = await startStdioMcpServer(options);
  const inputStream = options.stdin ?? process.stdin;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      inputStream.off('end', onInputDone);
      inputStream.off('close', onInputDone);
      void started.close().finally(resolve);
    };

    const onSignal = () => finish();
    const onInputDone = () => finish();

    const prevOnClose = started.transport.onclose;
    started.transport.onclose = () => {
      prevOnClose?.();
      finish();
    };

    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    inputStream.once('end', onInputDone);
    inputStream.once('close', onInputDone);
  });
}
