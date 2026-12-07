/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  createEmptyLedgerDocumentV2,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  addCards,
  setBenefitUsage,
  setTrackingMode,
  BenefitTrackingMode,
} from '@perks-reminder/core';
import { runCli, type CliRuntimeOptions } from '../cli-runner.js';
import {
  DEFAULT_WEB_URL,
  deleteStoredCredentials,
  readStoredCredentials,
  resolveCredentialsPath,
  resolveWebUrl,
  toPublicCredentialsSummary,
  writeStoredCredentials,
} from '../storage/credentials.js';
import { isSafeBrowserUrl, openUrlInBrowser, startCliAuth } from '../web-sync.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createRealHttpFetch(): typeof fetch {
  if (typeof globalThis.fetch === 'function' && !jest.isMockFunction(globalThis.fetch)) {
    return globalThis.fetch;
  }
  return ((input: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      const targetUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const headers = (init?.headers as Record<string, string> | undefined) ?? {};
      const bodyStr = typeof init?.body === 'string' ? init.body : undefined;
      const req = http.request(
        targetUrl,
        {
          method: init?.method ?? 'GET',
          headers,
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
      if (bodyStr !== undefined) req.write(bodyStr);
      req.end();
    })) as typeof fetch;
}

describe('credentials storage (0o600 atomic writes & env precedence)', () => {
  let tmpDir: string;
  let homeDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir('perks-creds-');
    homeDir = path.join(tmpDir, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('resolves PERKS_CREDENTIALS_PATH over default ~/.perks-reminder/credentials.json and writes atomically with 0o600 permissions', () => {
    const defaultPath = resolveCredentialsPath({ env: {}, homeDir });
    expect(defaultPath).toBe(path.join(homeDir, '.perks-reminder', 'credentials.json'));

    const customEnvPath = path.join(tmpDir, 'custom', 'creds.json');
    const resolvedEnv = resolveCredentialsPath({
      env: { PERKS_CREDENTIALS_PATH: customEnvPath },
      homeDir,
    });
    expect(resolvedEnv).toBe(customEnvPath);

    const rawPat = 'pr_pat_SUPER_SECRET_NEVER_PRINT_TOKEN_1234567890';
    const savedPath = writeStoredCredentials(
      {
        webUrl: 'https://www.perks-reminder.com/',
        token: rawPat,
        tokenPrefix: 'pr_pat_SUPER',
        email: 'alice@example.com',
        name: 'Alice',
        createdAt: '2026-12-05T12:00:00.000Z',
      },
      { env: { PERKS_CREDENTIALS_PATH: customEnvPath }, homeDir }
    );
    expect(savedPath).toBe(customEnvPath);

    if (process.platform !== 'win32') {
      const stat = fs.statSync(savedPath);
      expect(stat.mode & 0o777).toBe(0o600);
    }

    const loaded = readStoredCredentials({
      env: { PERKS_CREDENTIALS_PATH: customEnvPath },
      homeDir,
    });
    expect(loaded).toEqual({
      webUrl: DEFAULT_WEB_URL,
      token: rawPat,
      tokenPrefix: 'pr_pat_SUPER',
      email: 'alice@example.com',
      name: 'Alice',
      createdAt: '2026-12-05T12:00:00.000Z',
    });

    const pub = toPublicCredentialsSummary(loaded!);
    expect(pub).not.toHaveProperty('token');
    expect(JSON.stringify(pub)).not.toContain(rawPat);

    expect(resolveWebUrl({ env: {}, storedWebUrl: 'http://127.0.0.1:4321/' })).toBe(
      'http://127.0.0.1:4321'
    );
    expect(
      resolveWebUrl({
        env: { PERKS_WEB_URL: 'https://staging.example.com/' },
        storedWebUrl: 'http://127.0.0.1:4321',
      })
    ).toBe('https://staging.example.com');
    expect(
      resolveWebUrl({
        cliWebUrl: 'http://127.0.0.1:9999/',
        env: { PERKS_WEB_URL: 'https://staging.example.com' },
        storedWebUrl: 'http://127.0.0.1:4321',
      })
    ).toBe('http://127.0.0.1:9999');

    const del1 = deleteStoredCredentials({
      env: { PERKS_CREDENTIALS_PATH: customEnvPath },
      homeDir,
    });
    expect(del1.deleted).toBe(true);
    const del2 = deleteStoredCredentials({
      env: { PERKS_CREDENTIALS_PATH: customEnvPath },
      homeDir,
    });
    expect(del2.deleted).toBe(false);
    expect(
      readStoredCredentials({ env: { PERKS_CREDENTIALS_PATH: customEnvPath }, homeDir })
    ).toBeNull();
  });
});

describe('perks-reminder CLI auth, pull, push, ingest, and non-monetary status formatting', () => {
  const fixedNow = new Date('2026-12-05T12:00:00.000Z');
  let tmpDir: string;
  let homeDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir('perks-cli-sync-');
    homeDir = path.join(tmpDir, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function execCli(
    argv: string[],
    extra: Partial<CliRuntimeOptions> = {}
  ): Promise<{ code: number; stdout: string; stderr: string }> {
    let stdout = '';
    let stderr = '';
    const code = await runCli(argv, {
      env: {},
      homeDir,
      cacheDir: path.join(homeDir, '.perks-reminder'),
      cwd: tmpDir,
      now: () => fixedNow,
      isTTY: false,
      sleep: async () => {},
      openBrowser: () => true,
      writeStdout: (chunk) => {
        stdout += chunk;
      },
      writeStderr: (chunk) => {
        stderr += chunk;
      },
      ...extra,
    });
    return { code, stdout, stderr };
  }

  it('completes auth login -> auth status -> pull -> push -> auth logout against mock Web server without ever leaking raw PAT', async () => {
    const rawPat = 'pr_pat_LIVE_SECRET_VALUE_SHOULD_NEVER_BE_PRINTED_999';
    const tokenPrefix = rawPat.slice(0, 12);
    let tokenRevoked = false;
    let pollCalls = 0;
    let receivedClientName = '';
    let lastImportMode = '';
    let lastImportCardCount = 0;

    // Build a realistic remote LedgerDocumentV2 on the mock Web server
    const catalog = getDefaultCatalogIndex();
    const remoteRepo = new InMemoryLedgerRepository({
      initialDocument: createEmptyLedgerDocumentV2({
        now: fixedNow,
        catalogVersion: catalog.version,
      }),
      catalog,
      now: () => fixedNow,
    });
    const addedRemote = await addCards(remoteRepo, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          playerLabel: 'P1',
          lastFourDigits: '10001',
        },
      ],
      now: fixedNow,
    });
    await setBenefitUsage(remoteRepo, catalog, {
      cardId: addedRemote.cards[0].id,
      benefitQuery: 'Lululemon',
      usedAmount: 75,
      now: fixedNow,
    });
    await setTrackingMode(remoteRepo, catalog, {
      cardId: addedRemote.cards[0].id,
      benefitQuery: 'Equinox',
      mode: BenefitTrackingMode.IGNORE,
      now: fixedNow,
    });
    const remoteLedger = await remoteRepo.exportLedgerV2();

    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const bodyText = Buffer.concat(chunks).toString('utf8');
        const bodyJson = bodyText ? JSON.parse(bodyText) : {};
        const auth = req.headers.authorization;

        if (req.method === 'POST' && url.pathname === '/api/auth/cli/start') {
          receivedClientName = bodyJson.clientName ?? '';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              deviceCode: 'dev_code_123',
              userCode: 'ABCD-EFGH',
              verificationUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth/cli?code=ABCD-EFGH`,
              expiresIn: 600,
              intervalSeconds: 2,
            })
          );
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/auth/cli/poll') {
          pollCalls += 1;
          if (pollCalls === 1) {
            res.writeHead(202, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'pending' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              status: 'approved',
              token: rawPat,
              tokenPrefix,
              user: { email: 'alice@example.com', name: 'Alice' },
            })
          );
          return;
        }

        const isAuthed = auth === `Bearer ${rawPat}` && !tokenRevoked;

        if (req.method === 'GET' && url.pathname === '/api/auth/cli/me') {
          if (!isAuthed) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Not authenticated' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              email: 'alice@example.com',
              name: 'Alice',
              tokenName: receivedClientName,
              tokenPrefix,
              scopes: ['ledger:read', 'ledger:write'],
              createdAt: fixedNow.toISOString(),
            })
          );
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/auth/cli/logout') {
          if (!isAuthed) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Not authenticated' }));
            return;
          }
          tokenRevoked = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'revoked', tokenPrefix }));
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/ledger/export') {
          if (!isAuthed) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Not authenticated' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(remoteLedger));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/ledger/import') {
          if (!isAuthed) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Not authenticated' }));
            return;
          }
          lastImportMode = bodyJson.mode ?? url.searchParams.get('mode') ?? 'merge';
          lastImportCardCount = Array.isArray(bodyJson.document?.cards)
            ? bodyJson.document.cards.length
            : 0;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              message: 'Imported ledger v2.0',
              result: {
                mode: lastImportMode,
                cardsCreated: 0,
                cardsUpdated: lastImportCardCount,
                eventsCreated: 0,
                customBenefitsUpserted: 0,
                benefitStatusesUpserted: 12,
                trackingPreferencesUpserted: 1,
                statementClaimsUpserted: 0,
                skippedUnknownCatalogKeys: ['card:legacy-retired'],
              },
            })
          );
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const webUrl = `http://127.0.0.1:${port}`;
    const fetchImpl = createRealHttpFetch();
    const ledgerPath = path.join(tmpDir, 'sync-ledger.json');
    const openedUrls: string[] = [];

    try {
      // 1. Unauthenticated auth status -> exit 0, authenticated: false
      const beforeStatus = await execCli(['auth', 'status', '--web', webUrl, '--json'], {
        fetchImpl,
      });
      expect(beforeStatus.code).toBe(0);
      expect(JSON.parse(beforeStatus.stdout)).toMatchObject({
        authenticated: false,
        valid: false,
      });

      // 2. auth login with interactive TTY opens browser unless --no-open
      const loginRes = await execCli(
        [
          'auth',
          'login',
          '--web',
          webUrl,
          '--client-name',
          'Test Agent CLI',
          '--json',
        ],
        {
          fetchImpl,
          isTTY: true,
          openBrowser: (u) => {
            openedUrls.push(u);
            return true;
          },
        }
      );
      expect(loginRes.code).toBe(0);
      expect(receivedClientName).toBe('Test Agent CLI');
      expect(openedUrls).toEqual([`${webUrl}/auth/cli?code=ABCD-EFGH`]);
      // Pending verification link printed to stderr in --json mode, final JSON on stdout
      expect(JSON.parse(loginRes.stderr)).toMatchObject({
        status: 'pending',
        userCode: 'ABCD-EFGH',
        verificationUrl: `${webUrl}/auth/cli?code=ABCD-EFGH`,
      });
      expect(JSON.parse(loginRes.stdout)).toEqual({
        authenticated: true,
        email: 'alice@example.com',
        name: 'Alice',
        tokenPrefix,
        webUrl,
      });
      // CRITICAL: Raw PAT must NEVER appear in stdout or stderr!
      expect(loginRes.stdout).not.toContain(rawPat);
      expect(loginRes.stderr).not.toContain(rawPat);

      // Saved credentials file must have 0o600 permissions
      const credsPath = resolveCredentialsPath({ env: {}, homeDir });
      expect(fs.existsSync(credsPath)).toBe(true);
      if (process.platform !== 'win32') {
        expect(fs.statSync(credsPath).mode & 0o777).toBe(0o600);
      }

      // 3. auth status verifies live validity against /api/auth/cli/me & never leaks raw PAT
      const statusJson = await execCli(['auth', 'status', '--json'], { fetchImpl });
      expect(statusJson.code).toBe(0);
      expect(JSON.parse(statusJson.stdout)).toMatchObject({
        authenticated: true,
        valid: true,
        email: 'alice@example.com',
        name: 'Alice',
        tokenPrefix,
        scopes: ['ledger:read', 'ledger:write'],
        webUrl,
      });
      expect(statusJson.stdout).not.toContain(rawPat);

      const statusHuman = await execCli(['auth', 'status'], { fetchImpl });
      expect(statusHuman.code).toBe(0);
      expect(statusHuman.stdout).toContain('alice@example.com');
      expect(statusHuman.stdout).toContain(tokenPrefix);
      expect(statusHuman.stdout).not.toContain(rawPat);

      // 4. pull downloads remote ledger & merges safely into local JsonLedgerRepository (default: merge)
      const pullRes = await execCli(['pull', '--ledger', ledgerPath, '--json'], { fetchImpl });
      expect(pullRes.code).toBe(0);
      const pullData = JSON.parse(pullRes.stdout);
      expect(pullData).toMatchObject({
        synced: true,
        direction: 'pull',
        mode: 'merge',
        counts: {
          cards: 1,
          trackingPreferences: 1,
        },
      });
      expect(pullRes.stdout).not.toContain(rawPat);

      // Verify local ledger now has the pulled card & Lululemon $75 claimed
      const localStatus = await execCli(['status', '--ledger', ledgerPath, '--json']);
      expect(JSON.parse(localStatus.stdout).totals.claimedUsd).toBe(75);

      // 5. push uploads local ledger to Web (default: merge) & prints skippedUnknownCatalogKeys
      const pushHuman = await execCli(['push', '--ledger', ledgerPath], { fetchImpl });
      expect(pushHuman.code).toBe(0);
      expect(lastImportMode).toBe('merge');
      expect(lastImportCardCount).toBe(1);
      expect(pushHuman.stdout).toContain('Pushed ledger');
      expect(pushHuman.stdout).toContain('Skipped unknown catalog keys: card:legacy-retired');
      expect(pushHuman.stdout).not.toContain(rawPat);

      // 6. auth logout revokes token remotely and deletes local credentials file
      const logoutRes = await execCli(['auth', 'logout', '--json'], { fetchImpl });
      expect(logoutRes.code).toBe(0);
      expect(JSON.parse(logoutRes.stdout)).toMatchObject({
        loggedOut: true,
        remoteRevoked: true,
        localCleared: true,
        tokenPrefix,
      });
      expect(logoutRes.stdout).not.toContain(rawPat);
      expect(tokenRevoked).toBe(true);
      expect(fs.existsSync(credsPath)).toBe(false);

      // 7. Subsequent pull fails cleanly because unauthenticated
      const unauthPull = await execCli(['pull', '--ledger', ledgerPath, '--json'], { fetchImpl });
      expect(unauthPull.code).toBe(1);
      expect(JSON.parse(unauthPull.stderr).error.message).toContain('perks-reminder auth login');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('respects --no-open and handles denied (403), expired (410), timeout, and revoked status (401)', async () => {
    let pollResponse: { status: number; body: Record<string, unknown> } = {
      status: 403,
      body: { status: 'denied' },
    };
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method === 'POST' && url.pathname === '/api/auth/cli/start') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            deviceCode: 'dev_x',
            userCode: 'WXYZ-2345',
            verificationUrl: 'http://127.0.0.1/auth/cli?code=WXYZ-2345',
            expiresIn: 600,
            intervalSeconds: 2,
          })
        );
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/cli/poll') {
        res.writeHead(pollResponse.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(pollResponse.body));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/auth/cli/me') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not authenticated' }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const webUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const fetchImpl = createRealHttpFetch();
    const openedUrls: string[] = [];

    try {
      // Denied + --no-open skips browser open even on TTY
      const denied = await execCli(
        ['auth', 'login', '--web', webUrl, '--no-open', '--json'],
        {
          fetchImpl,
          isTTY: true,
          openBrowser: (u) => {
            openedUrls.push(u);
            return true;
          },
        }
      );
      expect(denied.code).toBe(1);
      expect(openedUrls).toHaveLength(0);
      expect(JSON.parse(denied.stderr.split('\n').slice(1).join('\n')).error.message).toContain(
        'denied'
      );

      // Expired (410)
      pollResponse = { status: 410, body: { status: 'expired' } };
      const expired = await execCli(['auth', 'login', '--web', webUrl, '--no-open'], {
        fetchImpl,
      });
      expect(expired.code).toBe(1);
      expect(expired.stderr).toContain('expired');

      // Timeout (pending forever with --timeout 3)
      pollResponse = { status: 202, body: { status: 'pending' } };
      const timedOut = await execCli(
        ['auth', 'login', '--web', webUrl, '--no-open', '--timeout', '3'],
        { fetchImpl }
      );
      expect(timedOut.code).toBe(1);
      expect(timedOut.stderr).toContain('Timed out');

      // Revoked credentials -> auth status returns exit 0, valid: false, never prints raw PAT
      const revokedPat = 'pr_pat_REVOKED_SECRET_NEVER_PRINT_12345';
      writeStoredCredentials(
        {
          webUrl,
          token: revokedPat,
          tokenPrefix: revokedPat.slice(0, 12),
          email: 'revoked@example.com',
          name: null,
          createdAt: fixedNow.toISOString(),
        },
        { env: {}, homeDir }
      );
      const revStatus = await execCli(['auth', 'status', '--json'], { fetchImpl });
      expect(revStatus.code).toBe(0);
      expect(JSON.parse(revStatus.stdout)).toMatchObject({
        authenticated: false,
        valid: false,
        email: 'revoked@example.com',
        tokenPrefix: revokedPat.slice(0, 12),
      });
      expect(revStatus.stdout).not.toContain(revokedPat);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('runs perks-reminder ingest from file and stdin with --dry-run, idempotency replay, and formats non-monetary perks cleanly in status & ingest', async () => {
    const ledgerPath = path.join(tmpDir, 'ingest-ledger.json');
    const payloadPath = path.join(tmpDir, 'payload.json');

    const payload = {
      cards: [
        {
          card: 'Amex Plat',
          lastFourDigits: '10001',
          playerLabel: 'P1',
          benefits: [
            { benefit: 'Monthly Uber Cash', trackingMode: 'AUTO_CLAIM' },
            { benefit: 'Equinox', trackingMode: 'IGNORE' },
            { benefit: 'Lululemon', status: 'completed', usedAmount: 75 },
            { benefit: 'Uber Cash', status: 'completed' },
          ],
        },
        {
          card: 'Hilton Aspire',
          lastFourDigits: '30003',
          playerLabel: 'P1',
          benefits: [
            { benefit: 'Annual Free Night Reward', status: 'completed' },
          ],
        },
        {
          card: 'Totally Fake Mystery Card',
        },
      ],
      idempotencyKey: 'cli-ingest-key-1',
    };
    fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), 'utf8');

    // 1. Dry-run preview does not mutate ledger
    const dryRunRes = await execCli([
      'ingest',
      payloadPath,
      '--dry-run',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(dryRunRes.code).toBe(0);
    const dryRunData = JSON.parse(dryRunRes.stdout);
    expect(dryRunData.applied).toBe(false);
    expect(dryRunData.cardsCreated).toHaveLength(2);
    expect(dryRunData.unresolved).toHaveLength(1);

    // Ledger should still be empty after dry-run
    const afterDry = await execCli(['status', '--ledger', ledgerPath, '--json']);
    expect(JSON.parse(afterDry.stdout).isEmpty).toBe(true);

    // 2. Apply via human-readable CLI output
    const applyRes = await execCli(['ingest', payloadPath, '--ledger', ledgerPath]);
    expect(applyRes.code).toBe(0);
    expect(applyRes.stdout).toContain('Ingest (applied)');
    expect(applyRes.stdout).toContain('Cards created (2):');
    expect(applyRes.stdout).toContain('Annual Free Night Reward: completed (non-monetary)');
    expect(applyRes.stdout).toContain('Tracking modes updated (2):');
    expect(applyRes.stdout).toContain('Needs disambiguation (1):');
    expect(applyRes.stdout).toContain('Unresolved (1):');
    expect(applyRes.stdout).toContain('Undo with: perks-reminder undo aud_');

    // 3. Replay with identical payload over stdin (-) returns replayed: true
    const replayRes = await execCli(['ingest', '-', '--ledger', ledgerPath, '--json'], {
      readStdinBuffer: async () => Buffer.from(JSON.stringify(payload), 'utf8'),
    });
    expect(replayRes.code).toBe(0);
    expect(JSON.parse(replayRes.stdout).replayed).toBe(true);

    // 4. Verify non-monetary status formatting on Hilton Aspire Annual Free Night Reward
    // Completed non-monetary perk should render "completed (non-monetary)" (never "$0 left (used $0/$0)")
    const completedStatus = await execCli([
      'status',
      '--status',
      'completed',
      '--ledger',
      ledgerPath,
    ]);
    expect(completedStatus.code).toBe(0);
    expect(completedStatus.stdout).toContain(
      'Annual Free Night Reward: completed (non-monetary)'
    );
    expect(completedStatus.stdout).not.toContain('used $0/$0');

    // Mark Annual Free Night Reward unused -> open status should render "open (non-monetary)"
    const markUnused = await execCli([
      'use',
      'Hilton Aspire',
      'Annual Free Night Reward',
      '--unused',
      '--ledger',
      ledgerPath,
      '--json',
    ]);
    expect(markUnused.code).toBe(0);

    const openStatus = await execCli(['status', '--status', 'open', '--ledger', ledgerPath]);
    expect(openStatus.code).toBe(0);
    expect(openStatus.stdout).toContain('Annual Free Night Reward: open (non-monetary)');
    expect(openStatus.stdout).not.toContain('$0 left (used $0/$0)');
  });

  it('rejects non-http(s) and shell-metacharacter verificationUrl values in startCliAuth and openUrlInBrowser', async () => {
    expect(isSafeBrowserUrl('https://www.perks-reminder.com/auth/cli?code=ABCD-EFGH')).toBe(true);
    expect(isSafeBrowserUrl('http://127.0.0.1:3000/auth/cli?code=ABCD-EFGH')).toBe(true);

    const maliciousUrls = [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'https://evil.example/auth/cli?code=ABCD&calc.exe',
      'https://evil.example/auth/cli?code=ABCD|whoami',
      'https://evil.example/auth/cli?code=ABCD;id',
      'https://evil.example/auth/cli?code=ABCD^calc',
      'https://evil.example/auth/cli?code=ABCD>out',
      'https://evil.example/auth/cli?code=ABCD\ncalc',
      'https://evil.example/auth/cli?code=ABCD EFGH',
      'https://user:pass@evil.example/auth/cli?code=ABCD-EFGH',
    ];

    for (const badUrl of maliciousUrls) {
      expect(isSafeBrowserUrl(badUrl)).toBe(false);
      expect(openUrlInBrowser(badUrl, 'win32')).toBe(false);
      expect(openUrlInBrowser(badUrl, 'darwin')).toBe(false);

      const mockFetch = (async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            deviceCode: 'dev_1',
            userCode: 'ABCD-EFGH',
            verificationUrl: badUrl,
            expiresIn: 600,
            intervalSeconds: 2,
          }),
      })) as unknown as typeof fetch;

      await expect(
        startCliAuth('https://www.perks-reminder.com', { fetchImpl: mockFetch })
      ).rejects.toThrow(/invalid or unsafe verificationUrl/i);
    }
  });
});
