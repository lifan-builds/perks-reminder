// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PerksCoreError, PerksErrorCode } from '@perks-reminder/core';
import { z } from 'zod';
import { atomicWriteFileSync } from './atomic-write.js';
import { expandUserPath, getDefaultConfigDir } from './config.js';

export const DEFAULT_WEB_URL = 'https://www.perks-reminder.com';
export const DEFAULT_CREDENTIALS_FILE_NAME = 'credentials.json';

export const StoredCredentialsSchema = z.object({
  webUrl: z.string().min(1),
  token: z.string().min(1),
  tokenPrefix: z.string().min(1),
  email: z.string().min(1),
  name: z.string().nullable().default(null),
  createdAt: z.string().min(1),
});

export type StoredCredentials = z.infer<typeof StoredCredentialsSchema>;

export interface PublicCredentialsSummary {
  webUrl: string;
  tokenPrefix: string;
  email: string;
  name: string | null;
  createdAt: string;
}

export interface CredentialsPathOptions {
  credentialsPath?: string;
  env?: Record<string, string | undefined>;
  homeDir?: string;
  cwd?: string;
}

export function normalizeWebUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Web URL must be a non-empty http(s) URL.'
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid --web URL "${raw}"; expected an http:// or https:// URL.`
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid --web URL "${raw}"; protocol must be http: or https:.`
    );
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function getDefaultCredentialsPath(homeDir?: string): string {
  return path.join(getDefaultConfigDir(homeDir), DEFAULT_CREDENTIALS_FILE_NAME);
}

/**
 * Resolves the credentials file path using precedence:
 * 1. Explicit runtime `credentialsPath` override
 * 2. `PERKS_CREDENTIALS_PATH` environment variable
 * 3. Default `~/.perks-reminder/credentials.json`
 */
export function resolveCredentialsPath(options: CredentialsPathOptions = {}): string {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();

  if (options.credentialsPath && options.credentialsPath.trim()) {
    return expandUserPath(options.credentialsPath, { homeDir, cwd });
  }

  if (env.PERKS_CREDENTIALS_PATH && env.PERKS_CREDENTIALS_PATH.trim()) {
    return expandUserPath(env.PERKS_CREDENTIALS_PATH, { homeDir, cwd });
  }

  return getDefaultCredentialsPath(homeDir);
}

export function resolveWebUrl(options: {
  cliWebUrl?: string | null;
  env?: Record<string, string | undefined>;
  storedWebUrl?: string | null;
} = {}): string {
  const env = options.env ?? process.env;
  const raw =
    options.cliWebUrl?.trim() ||
    env.PERKS_WEB_URL?.trim() ||
    options.storedWebUrl?.trim() ||
    DEFAULT_WEB_URL;
  return normalizeWebUrl(raw);
}

export function toPublicCredentialsSummary(
  creds: StoredCredentials
): PublicCredentialsSummary {
  return {
    webUrl: creds.webUrl,
    tokenPrefix: creds.tokenPrefix,
    email: creds.email,
    name: creds.name ?? null,
    createdAt: creds.createdAt,
  };
}

export function readStoredCredentials(
  options: CredentialsPathOptions = {}
): StoredCredentials | null {
  const resolvedPath = resolveCredentialsPath(options);
  let rawText: string;
  try {
    rawText = fs.readFileSync(resolvedPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') {
      return null;
    }
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Failed to read credentials file ${resolvedPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid JSON in credentials file ${resolvedPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const result = StoredCredentialsSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid credentials file ${resolvedPath}: ${result.error.issues[0]?.message ?? 'schema mismatch'}`,
      { details: { issues: result.error.issues } }
    );
  }

  return {
    ...result.data,
    webUrl: normalizeWebUrl(result.data.webUrl),
  };
}

export function writeStoredCredentials(
  creds: StoredCredentials,
  options: CredentialsPathOptions = {}
): string {
  const resolvedPath = resolveCredentialsPath(options);
  const validated = StoredCredentialsSchema.parse({
    ...creds,
    webUrl: normalizeWebUrl(creds.webUrl),
  });
  atomicWriteFileSync(resolvedPath, `${JSON.stringify(validated, null, 2)}\n`, 0o600);
  try {
    fs.chmodSync(resolvedPath, 0o600);
  } catch {
    // Best-effort on platforms where POSIX chmod is unsupported.
  }
  return resolvedPath;
}

export function deleteStoredCredentials(
  options: CredentialsPathOptions = {}
): { credentialsPath: string; deleted: boolean } {
  const credentialsPath = resolveCredentialsPath(options);
  try {
    fs.unlinkSync(credentialsPath);
    return { credentialsPath, deleted: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') {
      return { credentialsPath, deleted: false };
    }
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Failed to delete credentials file ${credentialsPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
