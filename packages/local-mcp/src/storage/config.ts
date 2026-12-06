// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PerksCoreError, PerksErrorCode } from '@perks-reminder/core';
import { z } from 'zod';
import { atomicWriteFileSync } from './atomic-write.js';

export const DEFAULT_CONFIG_DIR_NAME = '.perks-reminder';
export const DEFAULT_CONFIG_FILE_NAME = 'config.json';
export const DEFAULT_LEDGER_FILE_NAME = 'ledger.json';

export const LocalConfigSchema = z
  .object({
    ledgerPath: z.string().min(1).optional(),
  })
  .passthrough();

export type LocalConfig = z.infer<typeof LocalConfigSchema>;

export type LedgerPathSource =
  | 'cli'
  | 'env:PERKS_LEDGER_PATH'
  | 'env:PERKS_REMINDER_LEDGER'
  | 'config'
  | 'default';

export interface ResolveLedgerPathOptions {
  cliLedgerPath?: string | null;
  env?: Record<string, string | undefined>;
  homeDir?: string;
  configPath?: string;
  cwd?: string;
}

export interface ResolvedLedgerPath {
  ledgerPath: string;
  source: LedgerPathSource;
  configPath: string;
  configuredLedgerPath: string | null;
}

export function getDefaultConfigDir(homeDir?: string): string {
  return path.join(homeDir ?? os.homedir(), DEFAULT_CONFIG_DIR_NAME);
}

export function getDefaultConfigPath(homeDir?: string): string {
  return path.join(getDefaultConfigDir(homeDir), DEFAULT_CONFIG_FILE_NAME);
}

export function getDefaultLedgerPath(homeDir?: string): string {
  return path.join(getDefaultConfigDir(homeDir), DEFAULT_LEDGER_FILE_NAME);
}

/**
 * Expands a leading `~` to `homeDir` and resolves relative paths against `cwd`.
 */
export function expandUserPath(
  inputPath: string,
  options?: { homeDir?: string; cwd?: string }
): string {
  const trimmed = inputPath.trim();
  const homeDir = options?.homeDir ?? os.homedir();
  const cwd = options?.cwd ?? process.cwd();

  if (trimmed === '~') {
    return homeDir;
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(homeDir, trimmed.slice(2));
  }
  return path.resolve(cwd, trimmed);
}

export function readLocalConfig(configPath?: string): LocalConfig {
  const resolvedPath = configPath ?? getDefaultConfigPath();
  let rawText: string;
  try {
    rawText = fs.readFileSync(resolvedPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') {
      return {};
    }
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Failed to read config file ${resolvedPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid JSON in config file ${resolvedPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const result = LocalConfigSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid config file ${resolvedPath}: ${result.error.issues[0]?.message ?? 'schema mismatch'}`,
      { details: { issues: result.error.issues } }
    );
  }
  return result.data;
}

export function writeLocalConfig(config: LocalConfig, configPath?: string): void {
  const resolvedPath = configPath ?? getDefaultConfigPath();
  const validated = LocalConfigSchema.parse(config);
  atomicWriteFileSync(resolvedPath, `${JSON.stringify(validated, null, 2)}\n`);
}

export function setConfiguredLedgerPath(
  ledgerPath: string,
  options?: { homeDir?: string; configPath?: string; cwd?: string }
): { configPath: string; ledgerPath: string } {
  const trimmed = ledgerPath.trim();
  if (!trimmed) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'ledgerPath must be a non-empty file path.'
    );
  }
  const configPath = options?.configPath ?? getDefaultConfigPath(options?.homeDir);
  const resolvedLedger = expandUserPath(trimmed, {
    homeDir: options?.homeDir,
    cwd: options?.cwd,
  });
  const existing = readLocalConfig(configPath);
  writeLocalConfig({ ...existing, ledgerPath: resolvedLedger }, configPath);
  return { configPath, ledgerPath: resolvedLedger };
}

export function clearConfiguredLedgerPath(options?: {
  homeDir?: string;
  configPath?: string;
}): { configPath: string; cleared: boolean } {
  const configPath = options?.configPath ?? getDefaultConfigPath(options?.homeDir);
  const existing = readLocalConfig(configPath);
  const hadLedgerPath = typeof existing.ledgerPath === 'string' && existing.ledgerPath.length > 0;
  const next = { ...existing };
  delete next.ledgerPath;
  if (fs.existsSync(configPath) || hadLedgerPath) {
    writeLocalConfig(next, configPath);
  }
  return { configPath, cleared: hadLedgerPath };
}

/**
 * Resolves the active local ledger path using strict precedence:
 * 1. Explicit `--ledger <path>` CLI argument
 * 2. `PERKS_LEDGER_PATH` environment variable
 * 3. `PERKS_REMINDER_LEDGER` environment variable (SKILL.md / cheatsheet alias)
 * 4. `~/.perks-reminder/config.json` (`{ "ledgerPath": "..." }`)
 * 5. Default `~/.perks-reminder/ledger.json`
 */
export function resolveLedgerPath(options: ResolveLedgerPathOptions = {}): ResolvedLedgerPath {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();
  const configPath = options.configPath ?? getDefaultConfigPath(homeDir);
  const config = readLocalConfig(configPath);
  const configuredLedgerPath = config.ledgerPath?.trim()
    ? expandUserPath(config.ledgerPath, { homeDir, cwd })
    : null;

  if (options.cliLedgerPath && options.cliLedgerPath.trim()) {
    return {
      ledgerPath: expandUserPath(options.cliLedgerPath, { homeDir, cwd }),
      source: 'cli',
      configPath,
      configuredLedgerPath,
    };
  }

  if (env.PERKS_LEDGER_PATH && env.PERKS_LEDGER_PATH.trim()) {
    return {
      ledgerPath: expandUserPath(env.PERKS_LEDGER_PATH, { homeDir, cwd }),
      source: 'env:PERKS_LEDGER_PATH',
      configPath,
      configuredLedgerPath,
    };
  }

  if (env.PERKS_REMINDER_LEDGER && env.PERKS_REMINDER_LEDGER.trim()) {
    return {
      ledgerPath: expandUserPath(env.PERKS_REMINDER_LEDGER, { homeDir, cwd }),
      source: 'env:PERKS_REMINDER_LEDGER',
      configPath,
      configuredLedgerPath,
    };
  }

  if (configuredLedgerPath) {
    return {
      ledgerPath: configuredLedgerPath,
      source: 'config',
      configPath,
      configuredLedgerPath,
    };
  }

  return {
    ledgerPath: getDefaultLedgerPath(homeDir),
    source: 'default',
    configPath,
    configuredLedgerPath: null,
  };
}
