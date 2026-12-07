// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PERKS_REMINDER_VERSION } from '@perks-reminder/core';
import { atomicWriteFileSync, createFileExclusiveSync } from './storage/atomic-write.js';

const execFileAsync = promisify(execFile);

export const PACKAGE_NAME = 'perks-reminder';
export const CURRENT_VERSION = PERKS_REMINDER_VERSION;
export const GITHUB_PACKAGE_JSON_URL =
  'https://raw.githubusercontent.com/lifan-builds/perks-reminder/main/packages/local-mcp/package.json';

export const UPDATE_CHECK_TTL_SECONDS = 43_200; // 12 hours
export const UPDATE_FAILURE_BACKOFF_SECONDS = 1_800; // 30 minutes
export const UPDATE_NOTIFY_SNOOZE_SECONDS = 86_400; // 24 hours
export const UPDATE_CHECK_TIMEOUT_MS = 1_500;
export const AUTO_UPDATE_RETRY_COOLDOWN_SECONDS = 21_600; // 6 hours
export const AUTO_UPDATE_LOCK_STALE_SECONDS = 900; // 15 minutes

export type InstallKind = 'npx' | 'git' | 'homebrew' | 'pnpm' | 'yarn' | 'npm';

export interface UpdateCacheData {
  checked_ts?: number;
  checked_at?: string;
  failed_ts?: number;
  latest_version?: string;
  last_notified_version?: string;
  last_notified_ts?: number;
  auto_update_attempted_version?: string;
  auto_update_attempted_ts?: number;
  auto_updated_to?: string;
  auto_update_error?: string | null;
}

export interface UpdateStatus {
  current_version: string;
  latest_version: string | null;
  checked_at: string | null;
  update_available: boolean;
  should_notify: boolean;
  install_kind: InstallKind;
  upgrade_command: string;
  auto_update_enabled: boolean;
  auto_updated_to: string | null;
}

export type AutoUpdatePlan =
  | {
      eligible: false;
      reason: string;
      installKind: InstallKind;
      targetDir?: string;
    }
  | {
      eligible: true;
      installKind: InstallKind;
      targetDir: string;
      cwd: string;
      bin: string;
      args: string[];
    };

export interface CommandRunResult {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type CommandRunner = (
  command: string,
  args: string[],
  options: { cwd?: string; env?: Record<string, string | undefined> }
) => Promise<CommandRunResult>;

export interface UpdateStepResult extends CommandRunResult {
  step: string;
  command: string;
}

export interface RunUpdateResult {
  ok: boolean;
  mode: 'check' | 'update';
  updated?: boolean;
  action_required?: boolean;
  install_kind: InstallKind;
  current_version: string;
  latest_version?: string | null;
  checked_at?: string | null;
  update_available?: boolean;
  should_notify?: boolean;
  auto_update_enabled?: boolean;
  auto_updated_to?: string | null;
  new_version?: string;
  upgrade_command: string;
  message?: string;
  error?: string;
  steps: UpdateStepResult[];
}

export interface AutoUpdateTriggerResult {
  triggered: boolean;
  reason?: string;
  pid?: number | null;
  latest_version?: string;
  auto_updated_to?: string;
  install_kind?: InstallKind;
}

export interface BackgroundAutoUpdateResult {
  ok: boolean;
  updated: boolean;
  reason?: string;
  install_kind?: InstallKind;
  auto_updated_to?: string;
  command?: string;
  error?: string;
}

export type SpawnLike = (
  command: string,
  args: readonly string[],
  options: SpawnOptions
) => Pick<ChildProcess, 'pid' | 'unref'>;

export interface SharedUpdateOptions {
  packageRoot?: string | null;
  currentVersion?: string;
  packageName?: string;
  cachePath?: string;
  homeDir?: string;
  allowInTests?: boolean;
  env?: Record<string, string | undefined>;
  nowFn?: () => number;
  pathExists?: (targetPath: string) => boolean;
  isWritable?: (targetPath: string) => boolean;
}

function isTruthyEnv(env: Record<string, string | undefined> | undefined, name: string): boolean {
  return ['1', 'true', 'yes'].includes(String(env?.[name] ?? '').trim().toLowerCase());
}

export function resolvePackageRoot(entryScriptPath: string | undefined = process.argv[1]): string | null {
  if (!entryScriptPath) return null;
  let resolvedEntry: string;
  try {
    resolvedEntry = fs.realpathSync(entryScriptPath);
  } catch {
    resolvedEntry = path.resolve(entryScriptPath);
  }

  let current = path.dirname(resolvedEntry);
  for (let depth = 0; depth < 6; depth += 1) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: unknown };
        if (raw?.name === PACKAGE_NAME) {
          return current;
        }
      } catch {
        // Keep walking up.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

export function readPackageVersion(packageRoot: string | null | undefined): string | null {
  if (!packageRoot) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as {
      version?: unknown;
    };
    const version = typeof raw?.version === 'string' ? raw.version.trim() : '';
    return version || null;
  } catch {
    return null;
  }
}

export function parseVersionTuple(raw: string | null | undefined): number[] {
  if (!raw || typeof raw !== 'string') return [0, 0, 0];
  const core = raw.trim().replace(/^v/i, '').split('-', 1)[0];
  const nums = (core.match(/\d+/g) ?? []).map((part) => Number.parseInt(part, 10));
  while (nums.length < 3) nums.push(0);
  return nums;
}

export function compareVersions(left: string | null | undefined, right: string | null | undefined): number {
  const leftTuple = parseVersionTuple(left);
  const rightTuple = parseVersionTuple(right);
  const length = Math.max(leftTuple.length, rightTuple.length);
  for (let index = 0; index < length; index += 1) {
    const a = leftTuple[index] ?? 0;
    const b = rightTuple[index] ?? 0;
    if (a !== b) return a > b ? 1 : -1;
  }
  const leftPre = typeof left === 'string' && left.includes('-') ? left.split('-').slice(1).join('-') : '';
  const rightPre = typeof right === 'string' && right.includes('-') ? right.split('-').slice(1).join('-') : '';
  if (!leftPre && rightPre) return 1;
  if (leftPre && !rightPre) return -1;
  if (leftPre !== rightPre) return leftPre > rightPre ? 1 : -1;
  return 0;
}

export function getUpdateCheckCachePath(options: { homeDir?: string } = {}): string {
  const homeDir = options.homeDir ?? os.homedir();
  return path.join(homeDir, '.cache', PACKAGE_NAME, 'update-check.json');
}

export function getAutoUpdateLockPath(options: { cachePath?: string; homeDir?: string } = {}): string {
  const resolvedCachePath = options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  return path.join(path.dirname(resolvedCachePath), 'auto-update.lock');
}

export function isUpdateCheckDisabled(
  options: { env?: Record<string, string | undefined>; allowInTests?: boolean } = {}
): boolean {
  const env = options.env ?? process.env;
  if (
    isTruthyEnv(env, 'PERKS_REMINDER_NO_UPDATE_CHECK') ||
    isTruthyEnv(env, 'NO_UPDATE_NOTIFIER') ||
    isTruthyEnv(env, 'CI')
  ) {
    return true;
  }
  if (options.allowInTests) return false;
  return Boolean(
    String(env?.JEST_WORKER_ID ?? '').trim() ||
      String(env?.NODE_TEST_CONTEXT ?? '').trim() ||
      String(env?.NODE_ENV ?? '').trim().toLowerCase() === 'test'
  );
}

export function isAutoUpdateDisabled(
  options: { env?: Record<string, string | undefined>; allowInTests?: boolean } = {}
): boolean {
  if (isUpdateCheckDisabled(options)) return true;
  const env = options.env ?? process.env;
  return (
    isTruthyEnv(env, 'PERKS_REMINDER_NO_AUTO_UPDATE') ||
    isTruthyEnv(env, 'DISABLE_AUTOUPDATER')
  );
}

export function isPathWritable(targetPath: string | null | undefined): boolean {
  if (!targetPath || typeof targetPath !== 'string') return false;
  try {
    fs.accessSync(targetPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveNpxCacheRoot(
  packageRoot: string | null | undefined,
  pathExists: (targetPath: string) => boolean = fs.existsSync
): string | null {
  if (!packageRoot || typeof packageRoot !== 'string') return null;
  let current = path.resolve(packageRoot);
  while (true) {
    const parent = path.dirname(current);
    if (parent === current) return null;
    if (path.basename(current) === 'node_modules') {
      const candidateRoot = parent;
      const candidateParent = path.dirname(candidateRoot);
      if (
        path.basename(candidateParent) === '_npx' &&
        pathExists(path.join(candidateRoot, 'package.json'))
      ) {
        return candidateRoot;
      }
    }
    current = parent;
  }
}

export function resolveGitRepoRoot(
  packageRoot: string | null | undefined,
  pathExists: (targetPath: string) => boolean = fs.existsSync
): string | null {
  if (!packageRoot) return null;
  const root = path.resolve(packageRoot);
  if (pathExists(path.join(root, '.git'))) return root;
  // Support monorepo checkout (<repo>/packages/local-mcp).
  if (path.basename(path.dirname(root)) === 'packages') {
    const repoRoot = path.resolve(root, '..', '..');
    if (pathExists(path.join(repoRoot, '.git'))) return repoRoot;
  }
  return null;
}

function resolveGlobalNodeModulesDir(packageRoot: string): string {
  let current = path.resolve(packageRoot);
  while (true) {
    const parent = path.dirname(current);
    if (parent === current) return path.dirname(path.resolve(packageRoot));
    if (path.basename(current) === 'node_modules') return current;
    current = parent;
  }
}

export function detectInstallKind(
  options: {
    packageRoot?: string | null;
    env?: Record<string, string | undefined>;
    pathExists?: (targetPath: string) => boolean;
  } = {}
): InstallKind {
  const env = options.env ?? process.env;
  const pathExists = options.pathExists ?? fs.existsSync;
  const rawRoot = options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot();
  const root = rawRoot ? path.resolve(rawRoot) : '';
  const normalized = root.replace(/\\/g, '/');

  if (
    /(?:^|\/)(?:_npx|pnpm-dlx|dlx)\//.test(normalized) ||
    String(env?.npm_command ?? '').trim() === 'exec'
  ) {
    return 'npx';
  }
  if (root && resolveGitRepoRoot(root, pathExists)) {
    return 'git';
  }
  if (
    /(?:^|\/)Cellar\//.test(normalized) ||
    /(?:^|\/)(?:opt\/homebrew|usr\/local|home\/linuxbrew\/\.linuxbrew)\/opt\//.test(normalized)
  ) {
    return 'homebrew';
  }
  const userAgent = String(env?.npm_config_user_agent ?? '');
  if (
    /(?:^|\/)(?:\.local\/share\/pnpm|Library\/pnpm|pnpm\/global|pnpm-global|\.pnpm)\//.test(normalized) ||
    (normalized.includes('/node_modules/') && /^pnpm\//i.test(userAgent))
  ) {
    return 'pnpm';
  }
  if (
    /(?:^|\/)(?:\.config\/yarn\/global|yarn\/global|\.yarn)\//.test(normalized) ||
    (normalized.includes('/node_modules/') && /^yarn\//i.test(userAgent))
  ) {
    return 'yarn';
  }
  return 'npm';
}

export function resolveAutoUpdatePlan(
  options: {
    packageRoot?: string | null;
    packageName?: string;
    env?: Record<string, string | undefined>;
    pathExists?: (targetPath: string) => boolean;
    isWritable?: (targetPath: string) => boolean;
  } = {}
): AutoUpdatePlan {
  const packageRoot = options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot();
  const packageName = options.packageName ?? PACKAGE_NAME;
  const env = options.env ?? process.env;
  const pathExists = options.pathExists ?? fs.existsSync;
  const isWritable = options.isWritable ?? isPathWritable;

  const installKind = detectInstallKind({ packageRoot, env, pathExists });
  if (installKind === 'git' || installKind === 'homebrew') {
    return { eligible: false, reason: 'unsupported_install_kind', installKind };
  }
  if (!packageRoot) {
    return { eligible: false, reason: 'package_root_not_found', installKind };
  }
  if (installKind === 'npx') {
    const npxRoot = resolveNpxCacheRoot(packageRoot, pathExists);
    if (!npxRoot) {
      return { eligible: false, reason: 'npx_root_not_found', installKind };
    }
    if (!isWritable(npxRoot)) {
      return { eligible: false, reason: 'not_writable', installKind, targetDir: npxRoot };
    }
    return {
      eligible: true,
      installKind,
      targetDir: npxRoot,
      cwd: npxRoot,
      bin: 'npm',
      args: ['install', '--no-audit', '--no-fund', '--prefix', npxRoot, `${packageName}@latest`],
    };
  }

  const resolvedRoot = path.resolve(packageRoot);
  const targetDir = resolveGlobalNodeModulesDir(resolvedRoot);
  const writable = Boolean(
    isWritable(targetDir) && (!pathExists(resolvedRoot) || isWritable(resolvedRoot))
  );
  if (!writable) {
    return { eligible: false, reason: 'not_writable', installKind, targetDir };
  }
  const commandSpec =
    installKind === 'pnpm'
      ? { bin: 'pnpm', args: ['add', '-g', `${packageName}@latest`] }
      : installKind === 'yarn'
        ? { bin: 'yarn', args: ['global', 'add', `${packageName}@latest`] }
        : { bin: 'npm', args: ['install', '--no-audit', '--no-fund', '-g', `${packageName}@latest`] };
  return {
    eligible: true,
    installKind,
    targetDir,
    cwd: targetDir,
    ...commandSpec,
  };
}

export function formatUpgradeCommand(
  options: {
    packageRoot?: string | null;
    installKind?: InstallKind;
    packageName?: string;
    env?: Record<string, string | undefined>;
    pathExists?: (targetPath: string) => boolean;
  } = {}
): string {
  const packageName = options.packageName ?? PACKAGE_NAME;
  const kind =
    options.installKind ??
    detectInstallKind({
      packageRoot: options.packageRoot,
      env: options.env,
      pathExists: options.pathExists,
    });
  if (kind === 'git') return 'git pull --ff-only && npm ci && npm run build';
  if (kind === 'homebrew') return `brew upgrade ${packageName}`;
  if (kind === 'npx') return `npx --yes ${packageName}@latest`;
  if (kind === 'pnpm') return `pnpm add -g ${packageName}@latest`;
  if (kind === 'yarn') return `yarn global add ${packageName}@latest`;
  return `npm install -g ${packageName}@latest`;
}

export function candidateVersionUrls(
  options: { env?: Record<string, string | undefined>; packageName?: string } = {}
): string[] {
  const env = options.env ?? process.env;
  const packageName = options.packageName ?? PACKAGE_NAME;
  const override = String(env?.PERKS_REMINDER_VERSION_CHECK_URL ?? '').trim();
  if (override) return [override];
  return [`https://registry.npmjs.org/${packageName}/latest`, GITHUB_PACKAGE_JSON_URL];
}

export function parseRemoteVersionPayload(text: string): { latest_version: string } | null {
  if (typeof text !== 'string') return null;
  const stripped = text.trim();
  if (!stripped || !stripped.startsWith('{')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const version = String(obj.version ?? obj.latest_version ?? '').trim();
  if (!version || !/\d/.test(version)) return null;
  return { latest_version: version };
}

export function readUpdateCacheFile(cachePath: string | undefined): UpdateCacheData {
  if (!cachePath) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as UpdateCacheData)
      : {};
  } catch {
    return {};
  }
}

export function writeUpdateCacheFile(cachePath: string | undefined, data: UpdateCacheData): void {
  if (!cachePath) return;
  try {
    atomicWriteFileSync(cachePath, `${JSON.stringify(data, null, 2)}\n`);
  } catch {
    // Ignore read-only or unavailable cache filesystem.
  }
}

function buildUpdateStatusFromCache(
  cacheData: UpdateCacheData,
  options: {
    packageRoot: string | null;
    currentVersion: string;
    packageName: string;
    allowInTests: boolean;
    env: Record<string, string | undefined>;
    pathExists: (targetPath: string) => boolean;
    isWritable: (targetPath: string) => boolean;
    nowTs: number;
  }
): UpdateStatus {
  const { packageRoot, currentVersion, packageName, allowInTests, env, pathExists, isWritable, nowTs } =
    options;
  const installKind = detectInstallKind({ packageRoot, env, pathExists });
  const upgradeCommand = formatUpgradeCommand({
    packageRoot,
    installKind,
    packageName,
    env,
    pathExists,
  });
  const latestVersion = String(cacheData?.latest_version ?? '').trim() || null;
  const checkedAt = String(cacheData?.checked_at ?? '').trim() || null;
  const updateAvailable = Boolean(latestVersion && compareVersions(latestVersion, currentVersion) > 0);
  const rawAutoUpdatedTo = String(cacheData?.auto_updated_to ?? '').trim() || null;
  const autoUpdatedTo =
    rawAutoUpdatedTo && compareVersions(rawAutoUpdatedTo, currentVersion) > 0
      ? rawAutoUpdatedTo
      : null;
  const plan = resolveAutoUpdatePlan({ packageRoot, packageName, env, pathExists, isWritable });
  const autoUpdateEnabled = Boolean(!isAutoUpdateDisabled({ allowInTests, env }) && plan.eligible);

  const lastNotifiedVersion = String(cacheData?.last_notified_version ?? '').trim();
  const lastNotifiedTs = Number(cacheData?.last_notified_ts ?? 0);
  const shouldNotify = Boolean(
    updateAvailable &&
      latestVersion &&
      (lastNotifiedVersion !== latestVersion || nowTs - lastNotifiedTs >= UPDATE_NOTIFY_SNOOZE_SECONDS)
  );

  return {
    current_version: currentVersion,
    latest_version: latestVersion,
    checked_at: checkedAt,
    update_available: updateAvailable,
    should_notify: shouldNotify,
    install_kind: installKind,
    upgrade_command: upgradeCommand,
    auto_update_enabled: autoUpdateEnabled,
    auto_updated_to: autoUpdatedTo,
  };
}

export function readCachedUpdateStatus(options: SharedUpdateOptions = {}): UpdateStatus {
  const nowTs = (options.nowFn ?? (() => Date.now() / 1000))();
  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  const cached = readUpdateCacheFile(resolvedCachePath);
  return buildUpdateStatusFromCache(cached, {
    packageRoot: options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot(),
    currentVersion: options.currentVersion ?? CURRENT_VERSION,
    packageName: options.packageName ?? PACKAGE_NAME,
    allowInTests: Boolean(options.allowInTests),
    env: options.env ?? process.env,
    pathExists: options.pathExists ?? fs.existsSync,
    isWritable: options.isWritable ?? isPathWritable,
    nowTs,
  });
}

function createRequestSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }
  const controller = new AbortController();
  const onAbort = () => {
    if (!controller.signal.aborted) controller.abort();
  };
  if (externalSignal.aborted || timeoutSignal.aborted) {
    controller.abort();
    return { signal: controller.signal, cleanup: () => {} };
  }
  externalSignal.addEventListener('abort', onAbort, { once: true });
  timeoutSignal.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      externalSignal.removeEventListener('abort', onAbort);
      timeoutSignal.removeEventListener('abort', onAbort);
    },
  };
}

export async function getUpdateStatus(
  options: SharedUpdateOptions & {
    cachedOnly?: boolean;
    forceRefresh?: boolean;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<UpdateStatus> {
  const nowFn = options.nowFn ?? (() => Date.now() / 1000);
  const nowTs = nowFn();
  const packageRoot = options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot();
  const currentVersion = options.currentVersion ?? CURRENT_VERSION;
  const packageName = options.packageName ?? PACKAGE_NAME;
  const allowInTests = Boolean(options.allowInTests);
  const env = options.env ?? process.env;
  const pathExists = options.pathExists ?? fs.existsSync;
  const isWritable = options.isWritable ?? isPathWritable;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? UPDATE_CHECK_TIMEOUT_MS;
  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  const cached = readUpdateCacheFile(resolvedCachePath);

  const statusArgs = {
    packageRoot,
    currentVersion,
    packageName,
    allowInTests,
    env,
    pathExists,
    isWritable,
    nowTs,
  };

  const checkedTs = Number(cached.checked_ts ?? 0);
  const failedTs = Number(cached.failed_ts ?? 0);
  const cacheFresh = checkedTs > 0 && nowTs - checkedTs < UPDATE_CHECK_TTL_SECONDS;
  const inBackoff = failedTs > 0 && nowTs - failedTs < UPDATE_FAILURE_BACKOFF_SECONDS;

  if (
    !options.forceRefresh &&
    (options.cachedOnly ||
      isUpdateCheckDisabled({ env, allowInTests }) ||
      cacheFresh ||
      inBackoff)
  ) {
    return buildUpdateStatusFromCache(cached, statusArgs);
  }

  let fetched: { latest_version: string } | null = null;
  if (typeof fetchImpl === 'function') {
    for (const url of candidateVersionUrls({ env, packageName })) {
      if (options.signal?.aborted) break;
      const { signal: reqSignal, cleanup } = createRequestSignal(timeoutMs, options.signal);
      try {
        const response = await fetchImpl(url, {
          headers: {
            'User-Agent': `${PACKAGE_NAME}/${currentVersion}`,
            Accept: 'application/json',
          },
          signal: reqSignal,
        });
        if (!response || !response.ok) continue;
        const parsed = parseRemoteVersionPayload(await response.text());
        if (parsed) {
          fetched = parsed;
          break;
        }
      } catch {
        // Fall through to next candidate URL.
      } finally {
        cleanup();
      }
    }
  }

  if (fetched) {
    const checkedAt = new Date(Math.round(nowTs * 1000)).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const updatedCache: UpdateCacheData = {
      ...cached,
      checked_ts: nowTs,
      checked_at: checkedAt,
      failed_ts: 0,
      latest_version: fetched.latest_version,
    };
    writeUpdateCacheFile(resolvedCachePath, updatedCache);
    return buildUpdateStatusFromCache(updatedCache, statusArgs);
  }

  if (!options.signal?.aborted) {
    writeUpdateCacheFile(resolvedCachePath, { ...cached, failed_ts: nowTs });
  }
  return buildUpdateStatusFromCache(cached, statusArgs);
}

function readLockTimestamp(lockPath: string): number {
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { started_ts?: unknown };
    const parsedTs = Number(raw?.started_ts ?? 0);
    if (Number.isFinite(parsedTs) && parsedTs > 0) return parsedTs;
  } catch {
    // Fall back to mtime when lock content is empty or non-JSON.
  }
  try {
    return fs.statSync(lockPath).mtimeMs / 1000;
  } catch {
    return 0;
  }
}

function isAutoUpdateLockActive(lockPath: string, nowTs: number): boolean {
  if (!fs.existsSync(lockPath)) return false;
  const lockTs = readLockTimestamp(lockPath);
  return lockTs > 0 && nowTs - lockTs < AUTO_UPDATE_LOCK_STALE_SECONDS;
}

export function releaseAutoUpdateLock(lockPath: string | undefined): void {
  if (!lockPath) return;
  try {
    fs.rmSync(lockPath, { force: true });
  } catch {
    // Ignore missing/unremovable lockfile.
  }
}

export function acquireAutoUpdateLock(
  lockPath: string | undefined,
  options: { nowFn?: () => number } = {}
):
  | { acquired: true; recoveredStale: boolean; lockPath: string; release: () => void }
  | { acquired: false; reason: 'locked' | 'lock_error' } {
  if (!lockPath) return { acquired: false, reason: 'lock_error' };
  const nowTs = (options.nowFn ?? (() => Date.now() / 1000))();
  const payload = `${JSON.stringify({ pid: process.pid, started_ts: nowTs })}\n`;

  try {
    if (createFileExclusiveSync(lockPath, payload, 0o600)) {
      return {
        acquired: true,
        recoveredStale: false,
        lockPath,
        release: () => releaseAutoUpdateLock(lockPath),
      };
    }
  } catch {
    return { acquired: false, reason: 'lock_error' };
  }

  const lockTs = readLockTimestamp(lockPath);
  if (lockTs > 0 && nowTs - lockTs < AUTO_UPDATE_LOCK_STALE_SECONDS) {
    return { acquired: false, reason: 'locked' };
  }

  releaseAutoUpdateLock(lockPath);
  try {
    if (createFileExclusiveSync(lockPath, payload, 0o600)) {
      return {
        acquired: true,
        recoveredStale: true,
        lockPath,
        release: () => releaseAutoUpdateLock(lockPath),
      };
    }
    return { acquired: false, reason: 'locked' };
  } catch {
    return { acquired: false, reason: 'lock_error' };
  }
}

function resolveCliWorkerScriptPath(
  packageRoot: string | null,
  pathExists: (targetPath: string) => boolean
): string | null {
  if (packageRoot) {
    const distCli = path.join(path.resolve(packageRoot), 'dist', 'cli.js');
    if (pathExists(distCli)) return distCli;
  }
  const argvEntry = process.argv[1];
  if (argvEntry) {
    try {
      const real = fs.realpathSync(argvEntry);
      if (real.endsWith('cli.js') && pathExists(real)) return real;
    } catch {
      // Ignore unresolvable argv[1].
    }
  }
  return null;
}

export function maybeTriggerAutoUpdate(
  options: SharedUpdateOptions & {
    status?: UpdateStatus | null;
    spawnImpl?: SpawnLike;
    workerScriptPath?: string | null;
  } = {}
): AutoUpdateTriggerResult {
  const env = options.env ?? process.env;
  const allowInTests = Boolean(options.allowInTests);
  if (isAutoUpdateDisabled({ allowInTests, env })) {
    return { triggered: false, reason: 'disabled' };
  }

  const packageRoot = options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot();
  const currentVersion = options.currentVersion ?? CURRENT_VERSION;
  const packageName = options.packageName ?? PACKAGE_NAME;
  const pathExists = options.pathExists ?? fs.existsSync;
  const isWritable = options.isWritable ?? isPathWritable;
  const nowFn = options.nowFn ?? (() => Date.now() / 1000);
  const spawnImpl: SpawnLike = options.spawnImpl ?? spawn;

  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  const cached = readUpdateCacheFile(resolvedCachePath);
  const latestVersion =
    String(options.status?.latest_version ?? cached.latest_version ?? '').trim() || null;
  if (!latestVersion || compareVersions(latestVersion, currentVersion) <= 0) {
    return { triggered: false, reason: 'up_to_date' };
  }

  const autoUpdatedTo = String(cached.auto_updated_to ?? '').trim();
  if (autoUpdatedTo && compareVersions(autoUpdatedTo, latestVersion) >= 0) {
    return { triggered: false, reason: 'already_updated', auto_updated_to: autoUpdatedTo };
  }

  const nowTs = nowFn();
  const attemptedVersion = String(cached.auto_update_attempted_version ?? '').trim();
  const attemptedTs = Number(cached.auto_update_attempted_ts ?? 0);
  if (
    attemptedVersion === latestVersion &&
    attemptedTs > 0 &&
    nowTs - attemptedTs < AUTO_UPDATE_RETRY_COOLDOWN_SECONDS
  ) {
    return { triggered: false, reason: 'cooldown', latest_version: latestVersion };
  }

  const plan = resolveAutoUpdatePlan({ packageRoot, packageName, env, pathExists, isWritable });
  if (!plan.eligible) {
    return { triggered: false, reason: plan.reason, install_kind: plan.installKind };
  }

  const lockPath = getAutoUpdateLockPath({ cachePath: resolvedCachePath });
  if (isAutoUpdateLockActive(lockPath, nowTs)) {
    return { triggered: false, reason: 'locked', install_kind: plan.installKind };
  }

  const workerScriptPath =
    options.workerScriptPath !== undefined
      ? options.workerScriptPath
      : resolveCliWorkerScriptPath(packageRoot, pathExists);
  if (!workerScriptPath) {
    return { triggered: false, reason: 'worker_not_found', install_kind: plan.installKind };
  }

  const childEnv: Record<string, string | undefined> = {
    ...env,
    PERKS_REMINDER_NO_AUTO_UPDATE: '1',
    PERKS_REMINDER_NO_UPDATE_CHECK: '1',
    DISABLE_AUTOUPDATER: '1',
  };
  const workerArgs = [
    workerScriptPath,
    'update',
    '--background-apply',
    '--target-version',
    latestVersion,
    '--package-root',
    path.resolve(packageRoot!),
    '--cache-path',
    resolvedCachePath,
    '--package-name',
    packageName,
  ];

  let child: Pick<ChildProcess, 'pid' | 'unref'>;
  try {
    child = spawnImpl(process.execPath, workerArgs, {
      detached: true,
      stdio: 'ignore',
      env: childEnv,
      windowsHide: true,
    });
    child?.unref?.();
  } catch {
    return { triggered: false, reason: 'spawn_failed', install_kind: plan.installKind };
  }

  writeUpdateCacheFile(resolvedCachePath, {
    ...cached,
    auto_update_attempted_version: latestVersion,
    auto_update_attempted_ts: nowTs,
  });

  return {
    triggered: true,
    pid: child?.pid ?? null,
    latest_version: latestVersion,
    install_kind: plan.installKind,
  };
}

async function defaultRunCommand(
  command: string,
  args: string[],
  options: { cwd?: string; env?: Record<string, string | undefined> } = {}
): Promise<CommandRunResult> {
  const executable =
    process.platform === 'win32' && ['npm', 'pnpm', 'yarn'].includes(command)
      ? `${command}.cmd`
      : command;
  try {
    const { stdout = '', stderr = '' } = await execFileAsync(executable, args, {
      cwd: options.cwd,
      env: options.env,
      timeout: 300_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return {
      ok: true,
      exitCode: 0,
      stdout: String(stdout).trim().slice(-400),
      stderr: String(stderr).trim().slice(-400),
    };
  } catch (error: unknown) {
    const err = error as { code?: unknown; stdout?: unknown; stderr?: unknown; message?: string };
    return {
      ok: false,
      exitCode: typeof err?.code === 'number' ? err.code : 1,
      stdout: String(err?.stdout ?? '').trim().slice(-400),
      stderr: String(err?.stderr ?? err?.message ?? '').trim().slice(-400),
    };
  }
}

export async function runBackgroundAutoUpdate(
  options: SharedUpdateOptions & {
    targetVersion?: string;
    runCommand?: CommandRunner;
    readVersion?: (packageRoot: string | null) => string | null;
  } = {}
): Promise<BackgroundAutoUpdateResult> {
  const packageRoot = options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot();
  const currentVersion = options.currentVersion ?? CURRENT_VERSION;
  const packageName = options.packageName ?? PACKAGE_NAME;
  const env = options.env ?? process.env;
  const pathExists = options.pathExists ?? fs.existsSync;
  const isWritable = options.isWritable ?? isPathWritable;
  const nowFn = options.nowFn ?? (() => Date.now() / 1000);
  const runCommand = options.runCommand ?? defaultRunCommand;
  const readVersion = options.readVersion ?? readPackageVersion;

  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  const initialCache = readUpdateCacheFile(resolvedCachePath);
  const latestVersion = String(options.targetVersion ?? initialCache.latest_version ?? '').trim();
  if (!latestVersion || compareVersions(latestVersion, currentVersion) <= 0) {
    return { ok: false, updated: false, reason: 'up_to_date' };
  }

  const plan = resolveAutoUpdatePlan({ packageRoot, packageName, env, pathExists, isWritable });
  if (!plan.eligible) {
    return { ok: false, updated: false, reason: plan.reason, install_kind: plan.installKind };
  }

  const lockPath = getAutoUpdateLockPath({ cachePath: resolvedCachePath });
  const lock = acquireAutoUpdateLock(lockPath, { nowFn });
  if (!lock.acquired) {
    return { ok: false, updated: false, reason: lock.reason, install_kind: plan.installKind };
  }

  try {
    const startTs = nowFn();
    const lockedCache = readUpdateCacheFile(resolvedCachePath);
    const existingAutoUpdatedTo = String(lockedCache.auto_updated_to ?? '').trim();
    if (existingAutoUpdatedTo && compareVersions(existingAutoUpdatedTo, latestVersion) >= 0) {
      return {
        ok: true,
        updated: false,
        reason: 'already_updated',
        install_kind: plan.installKind,
        auto_updated_to: existingAutoUpdatedTo,
      };
    }

    writeUpdateCacheFile(resolvedCachePath, {
      ...lockedCache,
      auto_update_attempted_version: latestVersion,
      auto_update_attempted_ts: startTs,
    });

    const childEnv = {
      ...env,
      PERKS_REMINDER_NO_AUTO_UPDATE: '1',
      PERKS_REMINDER_NO_UPDATE_CHECK: '1',
      DISABLE_AUTOUPDATER: '1',
    };
    const result = await runCommand(plan.bin, plan.args, { cwd: plan.cwd, env: childEnv });
    const finishTs = nowFn();
    const freshCache = readUpdateCacheFile(resolvedCachePath);

    if (result.ok) {
      const installedVersion = readVersion(packageRoot);
      const updatedVersion =
        installedVersion && compareVersions(installedVersion, latestVersion) >= 0
          ? installedVersion
          : latestVersion;
      writeUpdateCacheFile(resolvedCachePath, {
        ...freshCache,
        auto_update_attempted_version: latestVersion,
        auto_update_attempted_ts: finishTs,
        auto_updated_to: updatedVersion,
        auto_update_error: null,
      });
      return {
        ok: true,
        updated: true,
        install_kind: plan.installKind,
        auto_updated_to: updatedVersion,
        command: `${plan.bin} ${plan.args.join(' ')}`,
      };
    }

    const detail = String(result.stderr || result.stdout || `exit code ${result.exitCode}`)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    writeUpdateCacheFile(resolvedCachePath, {
      ...freshCache,
      auto_update_attempted_version: latestVersion,
      auto_update_attempted_ts: finishTs,
      auto_update_error: detail,
    });
    return {
      ok: false,
      updated: false,
      install_kind: plan.installKind,
      error: detail,
    };
  } finally {
    lock.release();
  }
}

export function markUpdateNotified(
  latestVersion: string,
  options: { cachePath?: string; homeDir?: string; nowFn?: () => number } = {}
): void {
  if (!latestVersion) return;
  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  const cached = readUpdateCacheFile(resolvedCachePath);
  writeUpdateCacheFile(resolvedCachePath, {
    ...cached,
    last_notified_version: latestVersion,
    last_notified_ts: (options.nowFn ?? (() => Date.now() / 1000))(),
  });
}

export function clearUpdateCheckCache(options: { cachePath?: string; homeDir?: string } = {}): void {
  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });
  try {
    fs.rmSync(resolvedCachePath, { force: true });
  } catch {
    // Ignore missing/unremovable cache file.
  }
}

export async function runUpdate(
  options: SharedUpdateOptions & {
    checkOnly?: boolean;
    fetchImpl?: typeof fetch;
    runCommand?: CommandRunner;
    timeoutMs?: number;
    readVersion?: (packageRoot: string | null) => string | null;
  } = {}
): Promise<RunUpdateResult> {
  const packageRoot = options.packageRoot !== undefined ? options.packageRoot : resolvePackageRoot();
  const currentVersion = options.currentVersion ?? CURRENT_VERSION;
  const packageName = options.packageName ?? PACKAGE_NAME;
  const env = options.env ?? process.env;
  const pathExists = options.pathExists ?? fs.existsSync;
  const isWritable = options.isWritable ?? isPathWritable;
  const nowFn = options.nowFn ?? (() => Date.now() / 1000);
  const runCommand = options.runCommand ?? defaultRunCommand;
  const readVersion = options.readVersion ?? readPackageVersion;
  const resolvedCachePath =
    options.cachePath ?? getUpdateCheckCachePath({ homeDir: options.homeDir });

  if (options.checkOnly) {
    const status = await getUpdateStatus({
      packageRoot,
      currentVersion,
      packageName,
      cachePath: resolvedCachePath,
      forceRefresh: true,
      allowInTests: true,
      env,
      fetchImpl: options.fetchImpl,
      nowFn,
      timeoutMs: options.timeoutMs,
      pathExists,
      isWritable,
    });
    const ok = status.latest_version !== null;
    return {
      ok,
      mode: 'check',
      ...status,
      steps: [],
      ...(ok ? {} : { error: 'Could not reach npm registry or GitHub to check for updates.' }),
    };
  }

  const installKind = detectInstallKind({ packageRoot, env, pathExists });
  const upgradeCommand = formatUpgradeCommand({
    packageRoot,
    installKind,
    packageName,
    env,
    pathExists,
  });
  const childEnv = {
    ...env,
    PERKS_REMINDER_NO_UPDATE_CHECK: '1',
    PERKS_REMINDER_NO_AUTO_UPDATE: '1',
    DISABLE_AUTOUPDATER: '1',
  };
  const steps: UpdateStepResult[] = [];

  if (installKind === 'homebrew') {
    clearUpdateCheckCache({ cachePath: resolvedCachePath });
    return {
      ok: true,
      mode: 'update',
      updated: false,
      action_required: true,
      install_kind: installKind,
      current_version: currentVersion,
      upgrade_command: upgradeCommand,
      message: `Homebrew install detected; run \`${upgradeCommand}\` to upgrade.`,
      steps: [],
    };
  }

  if (installKind === 'npx') {
    const npxRoot = resolveNpxCacheRoot(packageRoot, pathExists);
    if (!npxRoot) {
      clearUpdateCheckCache({ cachePath: resolvedCachePath });
      return {
        ok: true,
        mode: 'update',
        updated: false,
        action_required: true,
        install_kind: installKind,
        current_version: currentVersion,
        upgrade_command: upgradeCommand,
        message: `Ephemeral npx install detected; run \`${upgradeCommand}\` directly to use the latest release.`,
        steps: [],
      };
    }
    const npxArgs = ['install', '--no-audit', '--no-fund', '--prefix', npxRoot, `${packageName}@latest`];
    const npxCommand = `npm ${npxArgs.join(' ')}`;
    const installResult = await runCommand('npm', npxArgs, { cwd: npxRoot, env: childEnv });
    steps.push({ step: 'npx_install', command: npxCommand, ...installResult });
    if (!installResult.ok) {
      return {
        ok: false,
        mode: 'update',
        updated: false,
        install_kind: installKind,
        current_version: currentVersion,
        upgrade_command: npxCommand,
        steps,
        error: `Upgrade command failed: ${npxCommand}`,
      };
    }
    clearUpdateCheckCache({ cachePath: resolvedCachePath });
    const newVersion = readVersion(packageRoot) ?? currentVersion;
    return {
      ok: true,
      mode: 'update',
      updated: true,
      install_kind: installKind,
      current_version: currentVersion,
      new_version: newVersion,
      upgrade_command: npxCommand,
      steps,
    };
  }

  if (installKind === 'git') {
    const gitRoot = resolveGitRepoRoot(packageRoot, pathExists) ?? packageRoot ?? process.cwd();
    const pullResult = await runCommand('git', ['pull', '--ff-only'], { cwd: gitRoot, env: childEnv });
    steps.push({ step: 'git_pull', command: 'git pull --ff-only', ...pullResult });
    if (!pullResult.ok) {
      return {
        ok: false,
        mode: 'update',
        updated: false,
        install_kind: installKind,
        current_version: currentVersion,
        upgrade_command: upgradeCommand,
        steps,
        error: 'git pull --ff-only failed; commit or stash local changes and retry.',
      };
    }

    const ciResult = await runCommand('npm', ['ci'], { cwd: gitRoot, env: childEnv });
    steps.push({ step: 'npm_ci', command: 'npm ci', ...ciResult });
    if (!ciResult.ok) {
      return {
        ok: false,
        mode: 'update',
        updated: false,
        install_kind: installKind,
        current_version: currentVersion,
        upgrade_command: upgradeCommand,
        steps,
        error: 'npm ci failed after git pull.',
      };
    }

    const buildResult = await runCommand('npm', ['run', 'build'], { cwd: gitRoot, env: childEnv });
    steps.push({ step: 'npm_build', command: 'npm run build', ...buildResult });
    if (!buildResult.ok) {
      return {
        ok: false,
        mode: 'update',
        updated: false,
        install_kind: installKind,
        current_version: currentVersion,
        upgrade_command: upgradeCommand,
        steps,
        error: 'npm run build failed after npm ci.',
      };
    }

    clearUpdateCheckCache({ cachePath: resolvedCachePath });
    const newVersion = readVersion(packageRoot) ?? currentVersion;
    return {
      ok: true,
      mode: 'update',
      updated: true,
      install_kind: installKind,
      current_version: currentVersion,
      new_version: newVersion,
      upgrade_command: upgradeCommand,
      steps,
    };
  }

  const commandSpec =
    installKind === 'pnpm'
      ? { bin: 'pnpm', args: ['add', '-g', `${packageName}@latest`] }
      : installKind === 'yarn'
        ? { bin: 'yarn', args: ['global', 'add', `${packageName}@latest`] }
        : { bin: 'npm', args: ['install', '-g', `${packageName}@latest`] };

  const installResult = await runCommand(commandSpec.bin, commandSpec.args, {
    cwd: packageRoot ?? undefined,
    env: childEnv,
  });
  steps.push({ step: `${installKind}_install`, command: upgradeCommand, ...installResult });
  if (!installResult.ok) {
    return {
      ok: false,
      mode: 'update',
      updated: false,
      install_kind: installKind,
      current_version: currentVersion,
      upgrade_command: upgradeCommand,
      steps,
      error: `Upgrade command failed: ${upgradeCommand}`,
    };
  }

  clearUpdateCheckCache({ cachePath: resolvedCachePath });
  const newVersion = readVersion(packageRoot) ?? undefined;
  return {
    ok: true,
    mode: 'update',
    updated: true,
    install_kind: installKind,
    current_version: currentVersion,
    ...(newVersion ? { new_version: newVersion } : {}),
    upgrade_command: upgradeCommand,
    steps,
  };
}

export async function maybePrintUpdateNotice(
  options: SharedUpdateOptions & {
    writeStderr?: (text: string) => void;
    stderrIsTTY?: boolean;
    jsonOutput?: boolean;
  } = {}
): Promise<boolean> {
  const isTTY = options.stderrIsTTY ?? Boolean(process.stderr.isTTY);
  if (options.jsonOutput || !isTTY) return false;
  const writeStderr = options.writeStderr ?? ((text: string) => process.stderr.write(text));
  const status = await getUpdateStatus({ cachedOnly: true, ...options });

  if (status.auto_updated_to && compareVersions(status.auto_updated_to, status.current_version) > 0) {
    writeStderr(
      `Updated ${PACKAGE_NAME} to v${status.auto_updated_to} in the background (active on next run).\n`
    );
    markUpdateNotified(status.auto_updated_to, {
      cachePath: options.cachePath,
      homeDir: options.homeDir,
      nowFn: options.nowFn,
    });
    return true;
  }
  if (!status.should_notify || !status.latest_version) return false;
  writeStderr(
    `Update available: ${PACKAGE_NAME} v${status.current_version} -> v${status.latest_version} · ${status.upgrade_command}\n`
  );
  markUpdateNotified(status.latest_version, {
    cachePath: options.cachePath,
    homeDir: options.homeDir,
    nowFn: options.nowFn,
  });
  return true;
}
