/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { PerksErrorCode } from '@perks-reminder/core';
import { runCli } from '../cli-runner.js';
import { startStdioMcpServer } from '../mcp-stdio.js';
import { writeStoredCredentials } from '../storage/credentials.js';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'perks-report-issue-'));
}

describe('Local CLI & stdio MCP report_issue channel', () => {
  let tmpDir: string;
  let homeDir: string;
  let ledgerPath: string;
  let credentialsPath: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
    homeDir = path.join(tmpDir, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
    ledgerPath = path.join(tmpDir, 'ledger.json');
    credentialsPath = path.join(homeDir, '.perks-reminder', 'credentials.json');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('submits a validated issue via CLI report-issue when logged in and rejects PII/missing auth', async () => {
    let stdout = '';
    let stderr = '';

    // 1. Fails cleanly without stored credentials
    const noAuthCode = await runCli(
      [
        'report-issue',
        '--category',
        'bug',
        '--title',
        'Wrong cycle reset date',
        '--description',
        'The Saks credit shows a yearly cycle instead of semi-annual.',
        '--json',
      ],
      {
        env: {},
        homeDir,
        credentialsPath,
        writeStdout: (s) => {
          stdout += s;
        },
        writeStderr: (s) => {
          stderr += s;
        },
      }
    );
    expect(noAuthCode).toBe(1);
    expect(JSON.parse(stderr).error.message).toMatch(/auth login/i);

    // 2. Rejects card number BEFORE checking credentials or hitting network
    stderr = '';
    const fetchSpy = jest.fn();
    const piiCode = await runCli(
      [
        'report-issue',
        '--category',
        'bug',
        '--title',
        'Card number leak test',
        '--description',
        'Card 4111-1111-1111-1111 failed to match.',
        '--json',
      ],
      {
        env: {},
        homeDir,
        credentialsPath,
        fetchImpl: fetchSpy as unknown as typeof fetch,
        writeStdout: (s) => {
          stdout += s;
        },
        writeStderr: (s) => {
          stderr += s;
        },
      }
    );
    expect(piiCode).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(JSON.parse(stderr).error.code).toBe(PerksErrorCode.VALIDATION_ERROR);

    // 3. Succeeds when logged in and posts to /api/agent/issues
    writeStoredCredentials(
      {
        webUrl: 'https://www.perks-reminder.com',
        token: 'pr_pat_local_test_token_123456',
        tokenPrefix: 'pr_pat_local',
        email: 'user@example.com',
        name: 'Test',
        createdAt: '2026-12-24T00:00:00.000Z',
      },
      { credentialsPath }
    );

    const mockFetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://www.perks-reminder.com/api/agent/issues');
      expect(init?.method).toBe('POST');
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer pr_pat_local_test_token_123456');
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({
        category: 'missing_perk',
        title: 'Add new Hilton resort credit',
        description: 'Official issuer terms now include a $50 quarterly Hilton credit.',
        cardSlug: 'amex-surpass',
        sourceContext: 'cli-test',
      });
      return new Response(
        JSON.stringify({
          issueId: 'iss_cli_123',
          status: 'open',
          category: 'missing_perk',
          title: 'Add new Hilton resort credit',
          cardSlug: 'amex-surpass',
          submittedAt: '2026-12-24T12:00:00.000Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    });

    stdout = '';
    stderr = '';
    const okCode = await runCli(
      [
        'report-issue',
        '--category',
        'missing_perk',
        '--title',
        'Add new Hilton resort credit',
        '--description',
        'Official issuer terms now include a $50 quarterly Hilton credit.',
        '--card-slug',
        'amex-surpass',
        '--context',
        'cli-test',
        '--json',
      ],
      {
        env: {},
        homeDir,
        credentialsPath,
        fetchImpl: mockFetch as unknown as typeof fetch,
        writeStdout: (s) => {
          stdout += s;
        },
        writeStderr: (s) => {
          stderr += s;
        },
      }
    );
    expect(okCode).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(stdout)).toMatchObject({
      issueId: 'iss_cli_123',
      status: 'open',
      category: 'missing_perk',
      cardSlug: 'amex-surpass',
    });
  });

  it('forwards report_issue from startStdioMcpServer to /api/agent/issues using stored credentials', async () => {
    writeStoredCredentials(
      {
        webUrl: 'https://www.perks-reminder.com',
        token: 'pr_pat_stdio_test_token_123456',
        tokenPrefix: 'pr_pat_stdio',
        email: 'user@example.com',
        name: 'Test',
        createdAt: '2026-12-24T00:00:00.000Z',
      },
      { credentialsPath }
    );

    const mockFetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          issueId: 'iss_stdio_456',
          status: 'open',
          category: 'wrong_benefit',
          title: 'Uber Cash amount mismatch',
          submittedAt: '2026-12-24T12:00:00.000Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const started = await startStdioMcpServer({
      ledgerPath,
      homeDir,
      credentialsPath,
      env: {},
      fetchImpl: mockFetch as unknown as typeof fetch,
      stdin: new PassThrough(),
      stdout: new PassThrough(),
    });

    // Reconnect the configured server to an in-memory transport for direct tool call verification
    await started.transport.close();
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'local-mcp-test', version: '1.0.0' });
    await Promise.all([started.server.connect(st), client.connect(ct)]);

    try {
      const res = await client.callTool({
        name: 'report_issue',
        arguments: {
          category: 'wrong_benefit',
          title: 'Uber Cash amount mismatch',
          description: 'December Amex Platinum Uber Cash should be $35 instead of $15.',
        },
      });
      expect(res.isError).toBeFalsy();
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const parsed = JSON.parse((res.content as Array<{ text: string }>)[0].text);
      expect(parsed.issueId).toBe('iss_stdio_456');
    } finally {
      await client.close();
      await started.close();
    }
  });
});
