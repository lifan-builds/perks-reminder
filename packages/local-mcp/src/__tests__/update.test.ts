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
import { compareVersions, CURRENT_VERSION, runUpdate } from '../update.js';

const execFileAsync = promisify(execFile);
const CLI_DIST_PATH = path.resolve(__dirname, '../../dist/cli.js');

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

describe('CLI version notices and explicit updates', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perks-update-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('compares numeric release components and prereleases', () => {
    expect(compareVersions('v0.3.10', '0.3.2')).toBeGreaterThan(0);
    expect(compareVersions('0.3.2', '0.3.2')).toBe(0);
    expect(compareVersions('0.3.2-beta.1', '0.3.2')).toBeLessThan(0);
    expect(compareVersions('0.3.2', '0.3.2-beta.1')).toBeGreaterThan(0);
  });

  it('checks npm only for interactive text, reuses the version, and leaves installation to update', async () => {
    fs.mkdirSync(path.join(tmpDir, '.perks-reminder'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.perks-reminder', '.star-hint-shown'), 'already shown\n');
    const fetchImpl = jest.fn(async () => Response.json({ version: '9.9.9' }));
    const runCommand = jest.fn();
    const writeStderr = jest.fn();
    const options = {
      env: {},
      homeDir: tmpDir,
      fetchImpl,
      runCommand,
      stderrIsTTY: true,
      writeStdout: jest.fn(),
      writeStderr,
    };

    await runCli(['status', '--json'], options);
    await runCli(['status'], { ...options, stderrIsTTY: false });
    for (const env of [{ CI: 'true' }, { NO_UPDATE_NOTIFIER: 'yes' }, { PERKS_REMINDER_NO_UPDATE_CHECK: '1' }]) {
      await runCli(['status'], { ...options, env });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(writeStderr).not.toHaveBeenCalled();

    expect(await runCli(['status'], options)).toBe(0);
    expect(writeStderr).toHaveBeenCalledWith(expect.stringContaining('v9.9.9'));
    expect(await runCli(['status'], options)).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    fetchImpl.mockImplementation(async () => Response.json({ version: CURRENT_VERSION }));
    expect(await runCli(['update', '--check', '--json'], options)).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(JSON.parse(options.writeStdout.mock.calls.at(-1)![0])).toMatchObject({
      ok: true, mode: 'check', update_available: false, latest_version: CURRENT_VERSION,
    });
    expect(runCommand).not.toHaveBeenCalled();
  });

  it('keeps registry failures quiet on normal commands and reports an explicit check failure', async () => {
    fs.mkdirSync(path.join(tmpDir, '.perks-reminder'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.perks-reminder', '.star-hint-shown'), 'already shown\n');
    const options = {
      env: {},
      homeDir: tmpDir,
      stderrIsTTY: true,
      fetchImpl: async () => new Response('', { status: 503 }),
      writeStdout: jest.fn(),
      writeStderr: jest.fn(),
    };
    expect(await runCli(['status'], options)).toBe(0);
    expect(options.writeStderr).not.toHaveBeenCalled();
    expect(await runCli(['update', '--check'], options)).toBe(1);
    expect(options.writeStderr).toHaveBeenCalledWith(expect.stringContaining('HTTP 503'));
    const invalid = await runUpdate({ checkOnly: true, fetchImpl: async () => Response.json({ version: 'bad' }) });
    expect(invalid.ok).toBe(false);
  });

  it.each([
    ['npm', 'lib/node_modules', 'npm install -g perks-reminder@latest'],
    ['pnpm', 'pnpm/global', 'pnpm add -g perks-reminder@latest'],
    ['yarn', '.config/yarn/global', 'yarn global add perks-reminder@latest'],
  ])('runs the explicit %s upgrade and reports the installed version', async (kind, prefix, command) => {
    const packageRoot = path.join(tmpDir, prefix, 'perks-reminder');
    fs.mkdirSync(packageRoot, { recursive: true });
    const runCommand = jest.fn(async (bin: string, args: string[]) => {
      expect([bin, ...args].join(' ')).toBe(command);
      fs.writeFileSync(path.join(packageRoot, 'package.json'), JSON.stringify({ version: '9.9.9' }));
      return { stdout: 'ok', stderr: '' };
    });
    const writeStdout = jest.fn();
    expect(await runCli(['update', '--json'], { env: {}, packageRoot, runCommand, writeStdout })).toBe(0);
    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(JSON.parse(writeStdout.mock.calls[0][0])).toMatchObject({
      mode: 'update', updated: true, install_kind: kind, new_version: '9.9.9',
    });
  });

  it('only installs into an existing npx cache and gives instructions for ephemeral and Homebrew installs', async () => {
    const prefix = path.join(tmpDir, '_npx', 'abc');
    const packageRoot = path.join(prefix, 'node_modules', 'perks-reminder');
    const runCommand = jest.fn(async () => ({ stdout: '', stderr: '' }));
    const ephemeral = await runUpdate({ packageRoot, env: {}, runCommand });
    expect(ephemeral.action_required).toBe(true);
    expect(ephemeral.upgrade_command).toBe('npx --yes perks-reminder@latest');
    const brew = await runUpdate({ packageRoot: '/opt/homebrew/Cellar/perks-reminder', env: {}, runCommand });
    expect(brew.upgrade_command).toBe('brew upgrade perks-reminder');
    expect(runCommand).not.toHaveBeenCalled();

    fs.mkdirSync(packageRoot, { recursive: true });
    fs.writeFileSync(path.join(prefix, 'package.json'), '{}');
    const result = await runUpdate({ packageRoot, env: {}, runCommand });
    expect(result.updated).toBe(true);
    expect(runCommand).toHaveBeenCalledWith(
      'npm', ['install', '--no-audit', '--no-fund', '--prefix', prefix, 'perks-reminder@latest'],
      expect.objectContaining({ cwd: prefix })
    );
  });

  it('stops after a failed git pull and surfaces the error', async () => {
    const packageRoot = path.join(tmpDir, 'packages/local-mcp');
    fs.mkdirSync(path.join(tmpDir, '.git'));
    const runCommand = jest.fn(async () => { throw new Error('pull failed'); });
    const result = await runUpdate({ packageRoot, env: {}, runCommand });
    expect(result).toMatchObject({ ok: false, updated: false, error: 'pull failed' });
    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(runCommand).toHaveBeenCalledWith('git', ['pull', '--ff-only'], { cwd: tmpDir, env: {} });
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
      expect(payload.upgrade_command).toBe('git pull --ff-only && npm ci');

      const human = await execFileAsync(process.execPath, [CLI_DIST_PATH, 'update', '--check'], { env });
      expect(human.stderr).toBe('');
      expect(human.stdout).toMatch(/Update available: perks-reminder v\S+ -> v9\.9\.9/);
    });
  });
});
