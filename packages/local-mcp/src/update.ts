// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PERKS_REMINDER_VERSION } from '@perks-reminder/core';

export const PACKAGE_NAME = 'perks-reminder';
export const CURRENT_VERSION = PERKS_REMINDER_VERSION;
const LATEST = `${PACKAGE_NAME}@latest`;
const REGISTRY_URL = `https://registry.npmjs.org/${PACKAGE_NAME}/latest`;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

type Env = Record<string, string | undefined>;
type InstallKind = 'npm' | 'npx' | 'git' | 'homebrew' | 'pnpm' | 'yarn';

interface VersionOptions {
  env?: Env;
  fetchImpl?: typeof fetch;
}

export function compareVersions(left: string, right: string): number {
  const [a, preA] = left.replace(/^v/, '').split('+')[0].split('-');
  const [b, preB] = right.replace(/^v/, '').split('+')[0].split('-');
  const diff = a.localeCompare(b, 'en', { numeric: true });
  if (diff) return diff;
  if (!preA || !preB) return Number(!!preB) - Number(!!preA);
  return preA.localeCompare(preB, 'en', { numeric: true });
}

async function latestVersion(options: VersionOptions, timeoutMs: number): Promise<string> {
  const url = (options.env ?? process.env).PERKS_REMINDER_VERSION_CHECK_URL || REGISTRY_URL;
  const response = await (options.fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Version request failed (HTTP ${response.status}).`);
  const { version } = await response.json() as { version?: string };
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) {
    throw new Error('Invalid version from npm registry.');
  }
  return version;
}

export async function maybePrintUpdateNotice(
  options: VersionOptions & { homeDir?: string; writeStderr: (text: string) => void }
): Promise<void> {
  const env = options.env ?? process.env;
  const disabled = [env.CI, env.NO_UPDATE_NOTIFIER, env.PERKS_REMINDER_NO_UPDATE_CHECK];
  if (disabled.some((value) => /^(1|true|yes)$/i.test(value ?? ''))) return;

  const dir = path.join(options.homeDir ?? os.homedir(), '.cache', PACKAGE_NAME);
  const file = path.join(dir, 'latest-version');
  let version: string;
  try {
    const cached = fs.statSync(file, { throwIfNoEntry: false });
    if (cached && Date.now() - cached.mtimeMs < CACHE_TTL_MS) {
      version = fs.readFileSync(file, 'utf8');
    } else {
      version = await latestVersion(options, 400);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, version);
    }
  } catch {
    // A registry or cache failure should not interrupt a local command.
    return;
  }
  if (compareVersions(version, CURRENT_VERSION) > 0) {
    options.writeStderr(`Update available: ${PACKAGE_NAME} v${CURRENT_VERSION} -> v${version} · perks-reminder update\n`);
  }
}

interface InstallStep {
  step: string;
  bin: string;
  args: string[];
}

interface Install {
  kind: InstallKind;
  cwd?: string;
  steps: InstallStep[];
  manual?: string;
}

function installFor(root: string | undefined, env: Env): Install {
  const dir = root?.replaceAll('\\', '/').replace(/\/$/, '') ?? '';
  if (root && dir.endsWith('/packages/local-mcp') && fs.existsSync(path.resolve(root, '../../.git'))) {
    return {
      kind: 'git',
      cwd: path.resolve(root, '../..'),
      steps: [
        { step: 'git_pull', bin: 'git', args: ['pull', '--ff-only'] },
        // The workspace postinstall builds both packages.
        { step: 'npm_ci', bin: 'npm', args: ['ci'] },
      ],
    };
  }
  if (/\/(?:_npx|pnpm-dlx|dlx)\//.test(dir) || env.npm_command === 'exec') {
    const prefix = root && path.resolve(root, '../..');
    if (prefix && path.basename(path.dirname(prefix)) === '_npx' && fs.existsSync(path.join(prefix, 'package.json'))) {
      return {
        kind: 'npx',
        cwd: prefix,
        steps: [{
          step: 'npx_install',
          bin: 'npm',
          args: ['install', '--no-audit', '--no-fund', '--prefix', prefix, LATEST],
        }],
      };
    }
    return { kind: 'npx', manual: `npx --yes ${LATEST}`, steps: [] };
  }
  if (/\/Cellar\/|\/opt\/perks-reminder\//.test(dir)) {
    return { kind: 'homebrew', manual: `brew upgrade ${PACKAGE_NAME}`, steps: [] };
  }
  if (/\/(?:\.pnpm|pnpm|pnpm-global)\//.test(dir) || env.npm_config_user_agent?.startsWith('pnpm/')) {
    return { kind: 'pnpm', steps: [{ step: 'pnpm_install', bin: 'pnpm', args: ['add', '-g', LATEST] }] };
  }
  if (/\/(?:\.yarn|yarn\/global)\//.test(dir) || env.npm_config_user_agent?.startsWith('yarn/')) {
    return { kind: 'yarn', steps: [{ step: 'yarn_install', bin: 'yarn', args: ['global', 'add', LATEST] }] };
  }
  return { kind: 'npm', steps: [{ step: 'npm_install', bin: 'npm', args: ['install', '-g', LATEST] }] };
}

export type CommandRunner = (
  bin: string,
  args: string[],
  options: { cwd?: string; env: Env }
) => Promise<{ stdout: string; stderr: string }>;

export interface RunUpdateResult {
  ok: boolean;
  mode: 'check' | 'update';
  install_kind: InstallKind;
  current_version: string;
  upgrade_command: string;
  latest_version?: string;
  checked_at?: string;
  update_available?: boolean;
  updated?: boolean;
  new_version?: string;
  action_required?: boolean;
  message?: string;
  error?: string;
  steps: {
    step: string;
    command: string;
    ok: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
  }[];
}

const execFileAsync = promisify(execFile);

export async function runUpdate(
  options: VersionOptions & {
    checkOnly?: boolean;
    packageRoot?: string;
    runCommand?: CommandRunner;
  } = {}
): Promise<RunUpdateResult> {
  const root = options.packageRoot;
  const env = options.env ?? process.env;
  const install = installFor(root, env);
  const commands = install.steps.map(({ bin, args }) => [bin, ...args].join(' '));
  const steps: RunUpdateResult['steps'] = [];
  const common: RunUpdateResult = {
    ok: true,
    mode: options.checkOnly ? 'check' : 'update',
    install_kind: install.kind,
    current_version: CURRENT_VERSION,
    upgrade_command: install.manual ?? commands.join(' && '),
    steps,
  };

  if (options.checkOnly) {
    try {
      const version = await latestVersion(options, 1500);
      return {
        ...common,
        latest_version: version,
        checked_at: new Date().toISOString(),
        update_available: compareVersions(version, CURRENT_VERSION) > 0,
      };
    } catch (error) {
      return { ...common, ok: false, error: (error as Error).message };
    }
  }

  if (install.manual) {
    return {
      ...common,
      updated: false,
      action_required: true,
      message: `Run \`${install.manual}\` to use the latest release.`,
    };
  }

  const runCommand = options.runCommand ?? execFileAsync;
  for (const [index, { step, bin, args }] of install.steps.entries()) {
    const command = commands[index];
    try {
      const executable = process.platform === 'win32' && bin !== 'git' ? `${bin}.cmd` : bin;
      const { stdout, stderr } = await runCommand(executable, args, { cwd: install.cwd, env });
      steps.push({
        step, command, ok: true, exitCode: 0,
        stdout: stdout.trim().slice(-400),
        stderr: stderr.trim().slice(-400),
      });
    } catch (error) {
      const { code, message } = error as Error & { code?: number | string };
      steps.push({
        step, command, ok: false, exitCode: typeof code === 'number' ? code : 1,
        stdout: '', stderr: message.slice(-400),
      });
      return { ...common, ok: false, updated: false, error: message };
    }
  }

  let newVersion: string | undefined;
  const manifest = root && path.join(root, 'package.json');
  if (manifest && fs.existsSync(manifest)) {
    newVersion = JSON.parse(fs.readFileSync(manifest, 'utf8')).version;
  }
  return { ...common, updated: true, new_version: newVersion };
}
