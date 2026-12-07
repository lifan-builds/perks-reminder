/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { runCli } from '../cli-runner.js';
import {
  acquireAutoUpdateLock,
  AUTO_UPDATE_LOCK_STALE_SECONDS,
  AUTO_UPDATE_RETRY_COOLDOWN_SECONDS,
  candidateVersionUrls,
  clearUpdateCheckCache,
  compareVersions,
  detectInstallKind,
  formatUpgradeCommand,
  getAutoUpdateLockPath,
  getUpdateCheckCachePath,
  getUpdateStatus,
  GITHUB_PACKAGE_JSON_URL,
  isAutoUpdateDisabled,
  isUpdateCheckDisabled,
  markUpdateNotified,
  maybePrintUpdateNotice,
  maybeTriggerAutoUpdate,
  PACKAGE_NAME,
  parseRemoteVersionPayload,
  parseVersionTuple,
  readCachedUpdateStatus,
  readUpdateCacheFile,
  releaseAutoUpdateLock,
  resolveAutoUpdatePlan,
  resolveGitRepoRoot,
  resolveNpxCacheRoot,
  runBackgroundAutoUpdate,
  runUpdate,
  UPDATE_CHECK_TTL_SECONDS,
  UPDATE_FAILURE_BACKOFF_SECONDS,
  UPDATE_NOTIFY_SNOOZE_SECONDS,
  writeUpdateCacheFile,
} from '../update.js';

const execFileAsync = promisify(execFile);
const CLI_DIST_PATH = path.resolve(__dirname, '../../dist/cli.js');

function mockResponse(body: string | Record<string, unknown>, status = 200): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response;
}

async function withLocalServer<T>(
  handler: http.RequestListener,
  callback: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    return await callback(baseUrl);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('perks-reminder auto-update & explicit update command', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perks-update-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('parses and compares semver strings, v-prefixes, and prereleases', () => {
    expect(parseVersionTuple('0.3.1')).toEqual([0, 3, 1]);
    expect(parseVersionTuple('v0.3.10')).toEqual([0, 3, 10]);
    expect(parseVersionTuple('1.2')).toEqual([1, 2, 0]);
    expect(parseVersionTuple('')).toEqual([0, 0, 0]);
    expect(parseVersionTuple(null)).toEqual([0, 0, 0]);

    expect(compareVersions('0.3.10', '0.3.2')).toBe(1);
    expect(compareVersions('0.3.1', '0.3.1')).toBe(0);
    expect(compareVersions('0.3.1', '0.3.2')).toBe(-1);
    expect(compareVersions('0.3.2', '0.3.2-beta.1')).toBe(1);
    expect(compareVersions('0.3.2-beta.1', '0.3.1')).toBe(1);
    expect(compareVersions('0.3.2-beta.1', '0.3.2')).toBe(-1);
  });

  it('resolves ~/.cache/perks-reminder cache and lock paths', () => {
    const cachePath = getUpdateCheckCachePath({ homeDir: '/Users/demo' });
    expect(cachePath).toBe(path.join('/Users/demo', '.cache', 'perks-reminder', 'update-check.json'));
    expect(getAutoUpdateLockPath({ cachePath })).toBe(
      path.join('/Users/demo', '.cache', 'perks-reminder', 'auto-update.lock')
    );
  });

  it('honors update-check and auto-update opt-out environment variables including DISABLE_AUTOUPDATER', () => {
    expect(isUpdateCheckDisabled({ env: {}, allowInTests: true })).toBe(false);
    expect(isUpdateCheckDisabled({ env: { PERKS_REMINDER_NO_UPDATE_CHECK: '1' }, allowInTests: true })).toBe(true);
    expect(isUpdateCheckDisabled({ env: { PERKS_REMINDER_NO_UPDATE_CHECK: '0' }, allowInTests: true })).toBe(false);
    expect(isUpdateCheckDisabled({ env: { NO_UPDATE_NOTIFIER: 'yes' }, allowInTests: true })).toBe(true);
    expect(isUpdateCheckDisabled({ env: { CI: 'true' }, allowInTests: true })).toBe(true);
    expect(isUpdateCheckDisabled({ env: { JEST_WORKER_ID: '1' } })).toBe(true);
    expect(isUpdateCheckDisabled({ env: { NODE_ENV: 'test' } })).toBe(true);
    expect(isUpdateCheckDisabled({ env: { JEST_WORKER_ID: '1' }, allowInTests: true })).toBe(false);

    expect(isAutoUpdateDisabled({ env: {}, allowInTests: true })).toBe(false);
    expect(isAutoUpdateDisabled({ env: { DISABLE_AUTOUPDATER: '1' }, allowInTests: true })).toBe(true);
    expect(isAutoUpdateDisabled({ env: { DISABLE_AUTOUPDATER: 'true' }, allowInTests: true })).toBe(true);
    expect(isAutoUpdateDisabled({ env: { PERKS_REMINDER_NO_AUTO_UPDATE: 'yes' }, allowInTests: true })).toBe(true);
    expect(isAutoUpdateDisabled({ env: { NO_UPDATE_NOTIFIER: '1' }, allowInTests: true })).toBe(true);
    expect(isAutoUpdateDisabled({ env: { CI: '1' }, allowInTests: true })).toBe(true);
  });

  it('detects install kind for npx, monorepo git, homebrew, pnpm, yarn, and global npm', () => {
    const npxRoot = '/Users/demo/.npm/_npx/abc123/node_modules/perks-reminder';
    expect(detectInstallKind({ packageRoot: npxRoot, env: {}, pathExists: () => false })).toBe('npx');
    expect(formatUpgradeCommand({ packageRoot: npxRoot, env: {}, pathExists: () => false })).toBe(
      `npx --yes ${PACKAGE_NAME}@latest`
    );
    expect(detectInstallKind({ packageRoot: '/tmp/any', env: { npm_command: 'exec' }, pathExists: () => false })).toBe(
      'npx'
    );

    const monoRepoRoot = '/Users/demo/Project/perks-reminder';
    const monoPkgRoot = path.join(monoRepoRoot, 'packages', 'local-mcp');
    const monoExists = (p: string) => p === path.join(monoRepoRoot, '.git');
    expect(resolveGitRepoRoot(monoPkgRoot, monoExists)).toBe(path.resolve(monoRepoRoot));
    expect(detectInstallKind({ packageRoot: monoPkgRoot, env: {}, pathExists: monoExists })).toBe('git');
    expect(formatUpgradeCommand({ packageRoot: monoPkgRoot, env: {}, pathExists: monoExists })).toBe(
      'git pull --ff-only && npm ci && npm run build'
    );

    const brewRoot = '/opt/homebrew/Cellar/perks-reminder/0.3.1/libexec/lib/node_modules/perks-reminder';
    expect(detectInstallKind({ packageRoot: brewRoot, env: {}, pathExists: () => false })).toBe('homebrew');
    expect(formatUpgradeCommand({ packageRoot: brewRoot, env: {}, pathExists: () => false })).toBe(
      `brew upgrade ${PACKAGE_NAME}`
    );

    const pnpmRoot = '/Users/demo/Library/pnpm/global/5/node_modules/perks-reminder';
    expect(detectInstallKind({ packageRoot: pnpmRoot, env: {}, pathExists: () => false })).toBe('pnpm');
    expect(formatUpgradeCommand({ packageRoot: pnpmRoot, env: {}, pathExists: () => false })).toBe(
      `pnpm add -g ${PACKAGE_NAME}@latest`
    );

    const yarnRoot = '/Users/demo/.config/yarn/global/node_modules/perks-reminder';
    expect(detectInstallKind({ packageRoot: yarnRoot, env: {}, pathExists: () => false })).toBe('yarn');
    expect(formatUpgradeCommand({ packageRoot: yarnRoot, env: {}, pathExists: () => false })).toBe(
      `yarn global add ${PACKAGE_NAME}@latest`
    );

    const npmRoot = '/opt/homebrew/lib/node_modules/perks-reminder';
    expect(detectInstallKind({ packageRoot: npmRoot, env: {}, pathExists: () => false })).toBe('npm');
    expect(formatUpgradeCommand({ packageRoot: npmRoot, env: {}, pathExists: () => false })).toBe(
      `npm install -g ${PACKAGE_NAME}@latest`
    );
  });

  it('builds candidate version URLs and parses remote version payloads safely', () => {
    expect(candidateVersionUrls({ env: {} })).toEqual([
      `https://registry.npmjs.org/${PACKAGE_NAME}/latest`,
      GITHUB_PACKAGE_JSON_URL,
    ]);
    expect(
      candidateVersionUrls({ env: { PERKS_REMINDER_VERSION_CHECK_URL: 'http://127.0.0.1:9999/v.json' } })
    ).toEqual(['http://127.0.0.1:9999/v.json']);

    expect(parseRemoteVersionPayload('{"name":"perks-reminder","version":"0.4.0"}')).toEqual({
      latest_version: '0.4.0',
    });
    expect(parseRemoteVersionPayload('{"latest_version":"0.4.1"}')).toEqual({
      latest_version: '0.4.1',
    });
    expect(parseRemoteVersionPayload('')).toBeNull();
    expect(parseRemoteVersionPayload('not json')).toBeNull();
    expect(parseRemoteVersionPayload('{"version":""}')).toBeNull();
    expect(parseRemoteVersionPayload('[]')).toBeNull();
  });

  it('caches registry checks for 12h atomically, falls back to GitHub, and enforces 30m failure backoff', async () => {
    const cachePath = path.join(tmpDir, 'cache', 'update-check.json');
    const seenUrls: string[] = [];
    let nowSec = 1_700_000_000;

    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      seenUrls.push(url);
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      if (url.includes('registry.npmjs.org')) {
        return mockResponse('service unavailable', 503);
      }
      return mockResponse({ name: PACKAGE_NAME, version: '0.4.0' });
    }) as typeof fetch;

    const first = await getUpdateStatus({
      packageRoot: '/opt/homebrew/lib/node_modules/perks-reminder',
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      allowInTests: true,
      fetchImpl,
      nowFn: () => nowSec,
      pathExists: () => false,
    });

    expect(first.latest_version).toBe('0.4.0');
    expect(first.update_available).toBe(true);
    expect(first.should_notify).toBe(true);
    expect(seenUrls[seenUrls.length - 1]).toBe(GITHUB_PACKAGE_JSON_URL);
    expect(fs.readdirSync(path.dirname(cachePath))).toEqual(['update-check.json']);

    // Within 12h TTL: zero network calls.
    const countAfterFirst = seenUrls.length;
    nowSec += UPDATE_CHECK_TTL_SECONDS - 60;
    const cached = await getUpdateStatus({
      packageRoot: '/opt/homebrew/lib/node_modules/perks-reminder',
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      allowInTests: true,
      fetchImpl,
      nowFn: () => nowSec,
      pathExists: () => false,
    });
    expect(seenUrls.length).toBe(countAfterFirst);
    expect(cached.latest_version).toBe('0.4.0');

    // After 12h TTL: fetches again.
    nowSec += 120;
    await getUpdateStatus({
      packageRoot: '/opt/homebrew/lib/node_modules/perks-reminder',
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      allowInTests: true,
      fetchImpl,
      nowFn: () => nowSec,
      pathExists: () => false,
    });
    expect(seenUrls.length).toBeGreaterThan(countAfterFirst);

    // Failure backoff (30m) + forceRefresh bypass.
    const failCachePath = path.join(tmpDir, 'fail-cache.json');
    let failCalls = 0;
    const failingFetch = (async () => {
      failCalls += 1;
      throw new Error('offline');
    }) as unknown as typeof fetch;

    await getUpdateStatus({
      currentVersion: '0.3.1',
      cachePath: failCachePath,
      env: { PERKS_REMINDER_VERSION_CHECK_URL: 'http://127.0.0.1:1/fail' },
      allowInTests: true,
      fetchImpl: failingFetch,
      nowFn: () => nowSec,
    });
    expect(failCalls).toBe(1);

    nowSec += UPDATE_FAILURE_BACKOFF_SECONDS - 10;
    await getUpdateStatus({
      currentVersion: '0.3.1',
      cachePath: failCachePath,
      env: { PERKS_REMINDER_VERSION_CHECK_URL: 'http://127.0.0.1:1/fail' },
      allowInTests: true,
      fetchImpl: failingFetch,
      nowFn: () => nowSec,
    });
    expect(failCalls).toBe(1);

    await getUpdateStatus({
      currentVersion: '0.3.1',
      cachePath: failCachePath,
      env: { PERKS_REMINDER_VERSION_CHECK_URL: 'http://127.0.0.1:1/fail' },
      forceRefresh: true,
      fetchImpl: failingFetch,
      nowFn: () => nowSec,
    });
    expect(failCalls).toBe(2);
  });

  it('snoozes update notifications for 24h and alerts immediately on newer versions', () => {
    const cachePath = path.join(tmpDir, 'snooze.json');
    let nowSec = 1_700_000_000;
    writeUpdateCacheFile(cachePath, {
      checked_ts: nowSec,
      checked_at: '2026-12-06T00:00:00Z',
      latest_version: '0.4.0',
    });

    expect(readCachedUpdateStatus({ currentVersion: '0.3.1', cachePath, nowFn: () => nowSec }).should_notify).toBe(
      true
    );
    markUpdateNotified('0.4.0', { cachePath, nowFn: () => nowSec });

    nowSec += 3600;
    expect(readCachedUpdateStatus({ currentVersion: '0.3.1', cachePath, nowFn: () => nowSec }).should_notify).toBe(
      false
    );

    writeUpdateCacheFile(cachePath, { ...readUpdateCacheFile(cachePath), latest_version: '0.5.0' });
    expect(readCachedUpdateStatus({ currentVersion: '0.3.1', cachePath, nowFn: () => nowSec }).should_notify).toBe(
      true
    );

    writeUpdateCacheFile(cachePath, { ...readUpdateCacheFile(cachePath), latest_version: '0.4.0' });
    nowSec += UPDATE_NOTIFY_SNOOZE_SECONDS;
    expect(readCachedUpdateStatus({ currentVersion: '0.3.1', cachePath, nowFn: () => nowSec }).should_notify).toBe(
      true
    );
  });

  it('guards auto-update plans for git, homebrew, npx, and read-only prefixes', () => {
    const monoRoot = '/Users/demo/Project/perks-reminder';
    const monoPkg = path.join(monoRoot, 'packages', 'local-mcp');
    expect(
      resolveAutoUpdatePlan({
        packageRoot: monoPkg,
        env: {},
        pathExists: (p) => p === path.join(monoRoot, '.git'),
        isWritable: () => true,
      })
    ).toEqual({ eligible: false, reason: 'unsupported_install_kind', installKind: 'git' });

    const npxRoot = '/Users/demo/.npm/_npx/deadbeef';
    const npxPkg = path.join(npxRoot, 'node_modules', 'perks-reminder');
    expect(resolveNpxCacheRoot(npxPkg, (p) => p === path.join(npxRoot, 'package.json'))).toBe(path.resolve(npxRoot));
    expect(resolveNpxCacheRoot(npxPkg, () => false)).toBeNull();

    const npxPlan = resolveAutoUpdatePlan({
      packageRoot: npxPkg,
      env: {},
      pathExists: (p) => p === path.join(npxRoot, 'package.json'),
      isWritable: () => true,
    });
    expect(npxPlan.eligible).toBe(true);
    if (npxPlan.eligible) {
      expect(npxPlan.bin).toBe('npm');
      expect(npxPlan.args).toEqual([
        'install',
        '--no-audit',
        '--no-fund',
        '--prefix',
        path.resolve(npxRoot),
        `${PACKAGE_NAME}@latest`,
      ]);
    }

    // Real filesystem read-only guard.
    const nodeModulesDir = path.join(tmpDir, 'lib', 'node_modules');
    const pkgDir = path.join(nodeModulesDir, 'perks-reminder');
    fs.mkdirSync(pkgDir, { recursive: true });
    try {
      expect(resolveAutoUpdatePlan({ packageRoot: pkgDir, env: {} }).eligible).toBe(true);
      if (typeof process.getuid === 'function' && process.getuid() !== 0) {
        fs.chmodSync(nodeModulesDir, 0o555);
        const roPlan = resolveAutoUpdatePlan({ packageRoot: pkgDir, env: {} });
        expect(roPlan).toEqual({
          eligible: false,
          reason: 'not_writable',
          installKind: 'npm',
          targetDir: nodeModulesDir,
        });
      }
    } finally {
      fs.chmodSync(nodeModulesDir, 0o755);
    }
  });

  it('acquires exclusive auto-update locks and recovers stale locks after 15m', () => {
    const lockPath = path.join(tmpDir, 'auto-update.lock');
    let nowSec = 1_700_000_000;

    const first = acquireAutoUpdateLock(lockPath, { nowFn: () => nowSec });
    expect(first.acquired).toBe(true);

    const second = acquireAutoUpdateLock(lockPath, { nowFn: () => nowSec + 10 });
    expect(second).toEqual({ acquired: false, reason: 'locked' });

    // Stale lock recovery after 15 minutes.
    nowSec += AUTO_UPDATE_LOCK_STALE_SECONDS + 5;
    const recovered = acquireAutoUpdateLock(lockPath, { nowFn: () => nowSec });
    expect(recovered.acquired).toBe(true);
    if (recovered.acquired) {
      expect(recovered.recoveredStale).toBe(true);
      recovered.release();
    }
    expect(fs.existsSync(lockPath)).toBe(false);
    releaseAutoUpdateLock(lockPath);
  });

  it('triggers detached background auto-update with cooldown, lock, and DISABLE_AUTOUPDATER guards', async () => {
    const cachePath = path.join(tmpDir, 'update-check.json');
    const pkgRoot = path.join(tmpDir, 'lib', 'node_modules', 'perks-reminder');
    const workerCli = path.join(pkgRoot, 'dist', 'cli.js');
    fs.mkdirSync(path.dirname(workerCli), { recursive: true });
    fs.writeFileSync(workerCli, '#!/usr/bin/env node\n', 'utf8');

    let nowSec = 1_700_000_000;
    writeUpdateCacheFile(cachePath, { checked_ts: nowSec, latest_version: '0.4.0' });

    // Respects DISABLE_AUTOUPDATER=1.
    const disabled = maybeTriggerAutoUpdate({
      packageRoot: pkgRoot,
      currentVersion: '0.3.1',
      cachePath,
      env: { DISABLE_AUTOUPDATER: '1' },
      allowInTests: true,
      nowFn: () => nowSec,
    });
    expect(disabled).toEqual({ triggered: false, reason: 'disabled' });

    // Spawns detached worker and sets anti-recursion env flags.
    const spawnCalls: Array<{ cmd: string; args: readonly string[]; env: Record<string, string | undefined> }> = [];
    let unrefCalled = false;
    const triggered = maybeTriggerAutoUpdate({
      packageRoot: pkgRoot,
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      allowInTests: true,
      nowFn: () => nowSec,
      spawnImpl: (cmd, args, opts) => {
        spawnCalls.push({ cmd, args, env: (opts.env ?? {}) as Record<string, string | undefined> });
        expect(opts.detached).toBe(true);
        expect(opts.stdio).toBe('ignore');
        return {
          pid: 4242,
          unref: () => {
            unrefCalled = true;
            return {} as never;
          },
        };
      },
    });
    expect(triggered).toEqual({
      triggered: true,
      pid: 4242,
      latest_version: '0.4.0',
      install_kind: 'npm',
    });
    expect(unrefCalled).toBe(true);
    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].args).toEqual([
      workerCli,
      'update',
      '--background-apply',
      '--target-version',
      '0.4.0',
      '--package-root',
      pkgRoot,
      '--cache-path',
      cachePath,
      '--package-name',
      PACKAGE_NAME,
    ]);
    expect(spawnCalls[0].env.DISABLE_AUTOUPDATER).toBe('1');
    expect(spawnCalls[0].env.PERKS_REMINDER_NO_AUTO_UPDATE).toBe('1');
    expect(spawnCalls[0].env.PERKS_REMINDER_NO_UPDATE_CHECK).toBe('1');

    // Cooldown prevents immediate retry within 6 hours.
    const cooled = maybeTriggerAutoUpdate({
      packageRoot: pkgRoot,
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      allowInTests: true,
      nowFn: () => nowSec + AUTO_UPDATE_RETRY_COOLDOWN_SECONDS - 60,
    });
    expect(cooled).toEqual({ triggered: false, reason: 'cooldown', latest_version: '0.4.0' });

    // Background apply installs, records auto_updated_to, and releases lock.
    const ran: Array<{ bin: string; args: string[]; disableEnv?: string }> = [];
    const applied = await runBackgroundAutoUpdate({
      targetVersion: '0.4.0',
      packageRoot: pkgRoot,
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      nowFn: () => nowSec + 10,
      readVersion: () => '0.4.0',
      runCommand: async (bin, args, opts) => {
        ran.push({ bin, args, disableEnv: opts.env?.DISABLE_AUTOUPDATER });
        return { ok: true, exitCode: 0, stdout: 'added 1 package', stderr: '' };
      },
    });
    expect(applied.ok).toBe(true);
    expect(applied.updated).toBe(true);
    expect(applied.auto_updated_to).toBe('0.4.0');
    expect(ran).toEqual([
      {
        bin: 'npm',
        args: ['install', '--no-audit', '--no-fund', '-g', `${PACKAGE_NAME}@latest`],
        disableEnv: '1',
      },
    ]);
    expect(fs.existsSync(getAutoUpdateLockPath({ cachePath }))).toBe(false);
    expect(readUpdateCacheFile(cachePath).auto_updated_to).toBe('0.4.0');

    // Subsequent trigger skips already updated version.
    const skipped = maybeTriggerAutoUpdate({
      packageRoot: pkgRoot,
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      allowInTests: true,
      nowFn: () => nowSec + AUTO_UPDATE_RETRY_COOLDOWN_SECONDS + 100,
    });
    expect(skipped).toEqual({ triggered: false, reason: 'already_updated', auto_updated_to: '0.4.0' });
  });

  it('runs explicit update across checkOnly, git monorepo, npm, homebrew, and npx installs', async () => {
    const cachePath = path.join(tmpDir, 'run-update.json');

    const checkRes = await runUpdate({
      checkOnly: true,
      currentVersion: '0.3.1',
      cachePath,
      env: { PERKS_REMINDER_VERSION_CHECK_URL: 'http://example.test/latest' },
      fetchImpl: (async () => mockResponse({ version: '0.4.2' })) as typeof fetch,
      packageRoot: '/opt/homebrew/lib/node_modules/perks-reminder',
      pathExists: () => false,
    });
    expect(checkRes.ok).toBe(true);
    expect(checkRes.mode).toBe('check');
    expect(checkRes.update_available).toBe(true);
    expect(checkRes.latest_version).toBe('0.4.2');

    const monoRoot = '/Users/demo/Project/perks-reminder';
    const monoPkg = path.join(monoRoot, 'packages', 'local-mcp');
    const gitCalls: Array<{ bin: string; args: string[]; cwd?: string }> = [];
    const gitRes = await runUpdate({
      packageRoot: monoPkg,
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      pathExists: (p) => p === path.join(monoRoot, '.git'),
      readVersion: () => '0.4.2',
      runCommand: async (bin, args, opts) => {
        gitCalls.push({ bin, args, cwd: opts.cwd });
        return { ok: true, exitCode: 0, stdout: 'ok', stderr: '' };
      },
    });
    expect(gitRes.ok).toBe(true);
    expect(gitRes.updated).toBe(true);
    expect(gitRes.new_version).toBe('0.4.2');
    expect(gitCalls).toEqual([
      { bin: 'git', args: ['pull', '--ff-only'], cwd: path.resolve(monoRoot) },
      { bin: 'npm', args: ['ci'], cwd: path.resolve(monoRoot) },
      { bin: 'npm', args: ['run', 'build'], cwd: path.resolve(monoRoot) },
    ]);
    expect(fs.existsSync(cachePath)).toBe(false);

    const brewRes = await runUpdate({
      packageRoot: '/opt/homebrew/Cellar/perks-reminder/0.3.1/libexec/lib/node_modules/perks-reminder',
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      pathExists: () => false,
    });
    expect(brewRes.ok).toBe(true);
    expect(brewRes.action_required).toBe(true);
    expect(brewRes.upgrade_command).toBe(`brew upgrade ${PACKAGE_NAME}`);

    const ephemeralNpx = await runUpdate({
      packageRoot: '/Users/demo/.npm/_npx/1234/node_modules/perks-reminder',
      currentVersion: '0.3.1',
      cachePath,
      env: {},
      pathExists: () => false,
    });
    expect(ephemeralNpx.ok).toBe(true);
    expect(ephemeralNpx.action_required).toBe(true);
    expect(ephemeralNpx.upgrade_command).toBe(`npx --yes ${PACKAGE_NAME}@latest`);

    clearUpdateCheckCache({ cachePath });
  });

  it('prints TTY-only stderr notices, never pollutes --json output, and wires CLI update command', async () => {
    const cachePath = path.join(tmpDir, 'notice.json');
    const nowSec = 1_700_000_000;
    writeUpdateCacheFile(cachePath, { checked_ts: nowSec, latest_version: '0.9.0' });

    let nonTty = '';
    expect(
      await maybePrintUpdateNotice({
        stderrIsTTY: false,
        writeStderr: (s) => {
          nonTty += s;
        },
        currentVersion: '0.3.1',
        cachePath,
        nowFn: () => nowSec,
      })
    ).toBe(false);
    expect(nonTty).toBe('');

    let jsonStderr = '';
    expect(
      await maybePrintUpdateNotice({
        stderrIsTTY: true,
        jsonOutput: true,
        writeStderr: (s) => {
          jsonStderr += s;
        },
        currentVersion: '0.3.1',
        cachePath,
        nowFn: () => nowSec,
      })
    ).toBe(false);
    expect(jsonStderr).toBe('');

    let ttyOut = '';
    expect(
      await maybePrintUpdateNotice({
        stderrIsTTY: true,
        writeStderr: (s) => {
          ttyOut += s;
        },
        currentVersion: '0.3.1',
        cachePath,
        nowFn: () => nowSec,
      })
    ).toBe(true);
    expect(ttyOut).toContain('Update available: perks-reminder v0.3.1 -> v0.9.0');

    // Auto-updated notice takes precedence when auto_updated_to is recorded.
    writeUpdateCacheFile(cachePath, {
      checked_ts: nowSec,
      latest_version: '0.9.0',
      auto_updated_to: '0.9.0',
    });
    let bgOut = '';
    expect(
      await maybePrintUpdateNotice({
        stderrIsTTY: true,
        writeStderr: (s) => {
          bgOut += s;
        },
        currentVersion: '0.3.1',
        cachePath,
        nowFn: () => nowSec + 10,
      })
    ).toBe(true);
    expect(bgOut).toContain('Updated perks-reminder to v0.9.0 in the background');

    // CLI `--help` advertises `update`, and `status --json` emits zero stderr even on TTY.
    let helpOut = '';
    const helpCode = await runCli(['--help'], {
      env: {},
      homeDir: tmpDir,
      writeStdout: (s) => {
        helpOut += s;
      },
      writeStderr: () => {},
    });
    expect(helpCode).toBe(0);
    expect(helpOut).toContain('update [--check] [--json]');

    let statusOut = '';
    let statusErr = '';
    const statusCode = await runCli(['status', '--json'], {
      env: {},
      homeDir: tmpDir,
      updateCachePath: cachePath,
      allowUpdateCheckInTests: true,
      stderrIsTTY: true,
      writeStdout: (s) => {
        statusOut += s;
      },
      writeStderr: (s) => {
        statusErr += s;
      },
    });
    expect(statusCode).toBe(0);
    expect(JSON.parse(statusOut).isEmpty).toBe(true);
    expect(statusErr).toBe('');

    // Interactive non-JSON `status` triggers detached auto-update unless DISABLE_AUTOUPDATER=1.
    const pkgRoot = path.join(tmpDir, 'global', 'node_modules', 'perks-reminder');
    const workerCli = path.join(pkgRoot, 'dist', 'cli.js');
    fs.mkdirSync(path.dirname(workerCli), { recursive: true });
    fs.writeFileSync(workerCli, '#!/usr/bin/env node\n', 'utf8');

    const freshCache = path.join(tmpDir, 'trigger-cache.json');
    writeUpdateCacheFile(freshCache, { checked_ts: nowSec, latest_version: '0.9.5' });

    let spawnedCount = 0;
    const fakeSpawn = () => {
      spawnedCount += 1;
      return { pid: 9999, unref: () => ({}) as never };
    };

    const blockedCode = await runCli(['status'], {
      env: { DISABLE_AUTOUPDATER: '1' },
      homeDir: tmpDir,
      packageRoot: pkgRoot,
      updateCachePath: freshCache,
      allowUpdateCheckInTests: true,
      now: () => new Date(nowSec * 1000),
      spawnImpl: fakeSpawn,
      writeStdout: () => {},
      writeStderr: () => {},
    });
    expect(blockedCode).toBe(0);
    expect(spawnedCount).toBe(0);

    const enabledCode = await runCli(['status'], {
      env: {},
      homeDir: tmpDir,
      packageRoot: pkgRoot,
      updateCachePath: freshCache,
      allowUpdateCheckInTests: true,
      now: () => new Date(nowSec * 1000),
      spawnImpl: fakeSpawn,
      writeStdout: () => {},
      writeStderr: () => {},
    });
    expect(enabledCode).toBe(0);
    expect(spawnedCount).toBe(1);

    // `--background-apply` worker flag executes `runBackgroundAutoUpdate` silently.
    const bgCache = path.join(tmpDir, 'bg-apply-cache.json');
    const bgRuns: string[][] = [];
    const bgCode = await runCli(
      [
        'update',
        '--background-apply',
        '--target-version',
        '0.9.5',
        '--package-root',
        pkgRoot,
        '--cache-path',
        bgCache,
      ],
      {
        env: {},
        homeDir: tmpDir,
        now: () => new Date(nowSec * 1000),
        runCommand: async (bin, args) => {
          bgRuns.push([bin, ...args]);
          return { ok: true, exitCode: 0, stdout: 'ok', stderr: '' };
        },
        writeStdout: () => {},
        writeStderr: () => {},
      }
    );
    expect(bgCode).toBe(0);
    expect(bgRuns).toHaveLength(1);
    expect(readUpdateCacheFile(bgCache).auto_updated_to).toBe('0.9.5');
  });

  it('executes built CLI `update --check --json` against a local HTTP server without live network', async () => {
    expect(fs.existsSync(CLI_DIST_PATH)).toBe(true);
    const tempHome = path.join(tmpDir, 'cli-home');
    fs.mkdirSync(tempHome, { recursive: true });

    await withLocalServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ version: '9.9.9' }));
    }, async (baseUrl) => {
      const env = {
        ...process.env,
        HOME: tempHome,
        PERKS_REMINDER_VERSION_CHECK_URL: `${baseUrl}/latest`,
      };
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [CLI_DIST_PATH, 'update', '--check', '--json'],
        { env }
      );
      expect(stderr).toBe('');
      const payload = JSON.parse(stdout);
      expect(payload.ok).toBe(true);
      expect(payload.mode).toBe('check');
      expect(payload.latest_version).toBe('9.9.9');
      expect(payload.update_available).toBe(true);
      expect(payload.install_kind).toBe('git');
      expect(payload.upgrade_command).toBe('git pull --ff-only && npm ci && npm run build');

      const human = await execFileAsync(process.execPath, [CLI_DIST_PATH, 'update', '--check'], { env });
      expect(human.stderr).toBe('');
      expect(human.stdout).toMatch(/Update available: perks-reminder v\S+ -> v9\.9\.9/);
    });
  });
});
