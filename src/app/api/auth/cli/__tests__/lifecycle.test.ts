/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { getServerSession } from 'next-auth/next';
import { prisma } from '@/lib/prisma';
import { hashToken } from '@/lib/tokens';
import { _resetCliAuthRateLimitsForTests } from '@/lib/cli-auth';
import { exportUserLedgerV2, importUserLedgerV2 } from '@/lib/ledger-portability';
import { POST as startCliAuth } from '../start/route';
import { POST as approveCliAuth } from '../approve/route';
import { POST as denyCliAuth } from '../deny/route';
import { POST as pollCliAuth } from '../poll/route';
import { GET as getCliMe } from '../me/route';
import { POST as postCliLogout } from '../logout/route';
import { GET as listTokens } from '@/app/api/tokens/route';
import { DELETE as revokeToken } from '@/app/api/tokens/[id]/route';
import { GET as exportLedger } from '@/app/api/ledger/export/route';
import { POST as importLedger } from '@/app/api/ledger/import/route';

type CliAuthStatus = 'PENDING' | 'APPROVED' | 'CONSUMED' | 'EXPIRED' | 'DENIED';

interface MockUserRow {
  id: string;
  email: string;
  name: string | null;
}

interface MockPatRow {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  tokenHash: string;
  scopes: string[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

interface MockCliSessionRow {
  id: string;
  userCode: string;
  deviceCodeHash: string;
  clientName: string;
  status: CliAuthStatus;
  userId: string | null;
  issuedTokenId: string | null;
  issuedTokenEncrypted: string | null;
  expiresAt: Date;
  approvedAt: Date | null;
  consumedAt: Date | null;
  createdAt: Date;
}

const users = new Map<string, MockUserRow>([
  ['user-alice', { id: 'user-alice', email: 'alice@example.com', name: 'Alice' }],
  ['user-bob', { id: 'user-bob', email: 'bob@example.com', name: 'Bob' }],
]);
const pats = new Map<string, MockPatRow>();
const cliSessions = new Map<string, MockCliSessionRow>();
let idCounter = 1;

function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  for (const [key, expected] of Object.entries(where)) {
    const actual = row[key];
    if (expected === null) {
      if (actual !== null) return false;
    } else if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      const cond = expected as { gt?: Date; in?: unknown[] };
      if (cond.gt instanceof Date) {
        if (!(actual instanceof Date) || actual.getTime() <= cond.gt.getTime()) return false;
      }
      if (Array.isArray(cond.in)) {
        if (!cond.in.includes(actual)) return false;
      }
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/ledger-portability', () => {
  const actual = jest.requireActual('@/lib/ledger-portability');
  return {
    ...actual,
    exportUserLedgerV2: jest.fn(),
    importUserLedgerV2: jest.fn(),
  };
});
jest.mock('next/server', () => ({
  NextResponse: class MockNextResponse extends Response {
    static json(data: unknown, init?: ResponseInit) {
      return new Response(JSON.stringify(data), init);
    }
  },
}));
jest.mock('@/lib/prisma', () => {
  const txMock: Record<string, unknown> = {};

  const cliAuthSession = {
    create: jest.fn(async ({ data }: { data: Partial<MockCliSessionRow> }) => {
      const row: MockCliSessionRow = {
        id: nextId('cli'),
        userCode: data.userCode!,
        deviceCodeHash: data.deviceCodeHash!,
        clientName: data.clientName!,
        status: (data.status as CliAuthStatus) ?? 'PENDING',
        userId: data.userId ?? null,
        issuedTokenId: data.issuedTokenId ?? null,
        issuedTokenEncrypted: data.issuedTokenEncrypted ?? null,
        expiresAt: data.expiresAt!,
        approvedAt: data.approvedAt ?? null,
        consumedAt: data.consumedAt ?? null,
        createdAt: new Date(),
      };
      cliSessions.set(row.id, row);
      return { ...row };
    }),
    findUnique: jest.fn(async ({ where }: { where: { userCode?: string; deviceCodeHash?: string } }) => {
      for (const row of cliSessions.values()) {
        if (
          (where.userCode && row.userCode === where.userCode) ||
          (where.deviceCodeHash && row.deviceCodeHash === where.deviceCodeHash)
        ) {
          const user = row.userId ? users.get(row.userId) ?? null : null;
          return { ...row, user };
        }
      }
      return null;
    }),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Partial<MockCliSessionRow>;
      }) => {
        let count = 0;
        for (const row of cliSessions.values()) {
          if (matchesWhere(row as unknown as Record<string, unknown>, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
    ),
  };

  const personalAccessToken = {
    create: jest.fn(async ({ data }: { data: Partial<MockPatRow> }) => {
      const row: MockPatRow = {
        id: nextId('pat'),
        userId: data.userId!,
        name: data.name!,
        tokenPrefix: data.tokenPrefix!,
        tokenHash: data.tokenHash!,
        scopes: [...(data.scopes ?? ['ledger:read', 'ledger:write'])],
        lastUsedAt: data.lastUsedAt ?? null,
        expiresAt: data.expiresAt ?? null,
        revokedAt: data.revokedAt ?? null,
        createdAt: new Date(),
      };
      pats.set(row.id, row);
      return { ...row };
    }),
    findUnique: jest.fn(async ({ where }: { where: { tokenHash?: string } }) => {
      for (const row of pats.values()) {
        if (where.tokenHash && row.tokenHash === where.tokenHash) {
          const user = users.get(row.userId) ?? null;
          return { ...row, user };
        }
      }
      return null;
    }),
    findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
      for (const row of pats.values()) {
        if (matchesWhere(row as unknown as Record<string, unknown>, where)) {
          return { ...row };
        }
      }
      return null;
    }),
    findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
      const out: MockPatRow[] = [];
      for (const row of pats.values()) {
        if (matchesWhere(row as unknown as Record<string, unknown>, where)) {
          out.push({ ...row });
        }
      }
      return out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockPatRow> }) => {
      const row = pats.get(where.id);
      if (!row) throw new Error('Not found');
      Object.assign(row, data);
      return { ...row };
    }),
    updateMany: jest.fn(
      async ({ where, data }: { where: Record<string, unknown>; data: Partial<MockPatRow> }) => {
        let count = 0;
        for (const row of pats.values()) {
          if (matchesWhere(row as unknown as Record<string, unknown>, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
    ),
  };

  Object.assign(txMock, {
    cliAuthSession,
    personalAccessToken,
    $transaction: jest.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => {
      const patsSnapshot = new Map(Array.from(pats.entries()).map(([k, v]) => [k, { ...v }]));
      const sessionsSnapshot = new Map(
        Array.from(cliSessions.entries()).map(([k, v]) => [k, { ...v }]),
      );
      try {
        return await fn(txMock);
      } catch (err) {
        pats.clear();
        patsSnapshot.forEach((v, k) => pats.set(k, v));
        cliSessions.clear();
        sessionsSnapshot.forEach((v, k) => cliSessions.set(k, v));
        throw err;
      }
    }),
  });

  return { prisma: txMock };
});

describe('CLI Device-Browser Auth & PAT full lifecycle', () => {
  const originalSecret = process.env.NEXTAUTH_SECRET;
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  beforeEach(() => {
    jest.clearAllMocks();
    pats.clear();
    cliSessions.clear();
    _resetCliAuthRateLimitsForTests();
    process.env.NEXTAUTH_SECRET = 'test-cli-auth-secret-32-bytes-minimum';
    process.env.NEXTAUTH_URL = 'https://www.perks-reminder.com';

    jest.mocked(exportUserLedgerV2).mockResolvedValue({
      schemaVersion: '2.0',
      revision: 1,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-12-05',
      cards: [],
      customBenefits: [],
      benefitStatuses: [],
      trackingPreferences: [],
      statementClaims: [],
      auditLog: [],
    });
    jest.mocked(importUserLedgerV2).mockResolvedValue({
      mode: 'merge',
      cardsCreated: 1,
      cardsUpdated: 0,
      eventsCreated: 0,
      customBenefitsUpserted: 0,
      benefitStatusesUpserted: 2,
      trackingPreferencesUpserted: 0,
      statementClaimsUpserted: 0,
      skippedUnknownCatalogKeys: [],
    });
  });

  afterAll(() => {
    process.env.NEXTAUTH_SECRET = originalSecret;
    process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  it('completes start -> pending -> approve -> single-use poll -> me -> ledger export/import -> logout -> 401', async () => {
    // 1. Start CLI auth
    const startRes = await startCliAuth(
      new Request('http://localhost/api/auth/cli/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
        body: JSON.stringify({ clientName: '  Claude Code CLI\n\t ' }),
      }),
    );
    expect(startRes.status).toBe(200);
    expect(startRes.headers.get('cache-control')).toBe('no-store');
    const started = await startRes.json();
    expect(started.userCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(started.deviceCode).toBeTruthy();
    expect(started.verificationUrl).toBe(
      `https://www.perks-reminder.com/auth/cli?code=${encodeURIComponent(started.userCode)}`,
    );
    expect(started.expiresIn).toBe(600);
    expect(started.intervalSeconds).toBe(2);

    // Stored session has hashed deviceCode (never plaintext) and sanitized clientName
    const storedSession = Array.from(cliSessions.values())[0];
    expect(storedSession.deviceCodeHash).toBe(hashToken(started.deviceCode));
    expect(storedSession.deviceCodeHash).not.toBe(started.deviceCode);
    expect(storedSession.clientName).toBe('Claude Code CLI');

    // 2. Poll while PENDING -> 202
    const pendingRes = await pollCliAuth(
      new Request('http://localhost/api/auth/cli/poll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode: started.deviceCode }),
      }),
    );
    expect(pendingRes.status).toBe(202);
    expect(await pendingRes.json()).toEqual({ status: 'pending' });

    // 3. Approve without session -> 401
    jest.mocked(getServerSession).mockResolvedValueOnce(null);
    const unauthApprove = await approveCliAuth(
      new Request('http://localhost/api/auth/cli/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userCode: started.userCode }),
      }),
    );
    expect(unauthApprove.status).toBe(401);

    // 4. Approve as Alice -> 200 (never leaks raw PAT to browser; encrypts at rest)
    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com', name: 'Alice' },
    });
    const approveRes = await approveCliAuth(
      new Request('http://localhost/api/auth/cli/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userCode: started.userCode.toLowerCase().replace('-', ' ') }),
      }),
    );
    expect(approveRes.status).toBe(200);
    const approvedBody = await approveRes.json();
    expect(approvedBody.status).toBe('approved');
    expect(approvedBody.token).toBeUndefined();
    expect(approvedBody.tokenPrefix).toMatch(/^pr_pat_/);

    // Check DB row: encrypted pending token is NOT plaintext PAT
    const approvedSessionRow = Array.from(cliSessions.values())[0];
    expect(approvedSessionRow.status).toBe('APPROVED');
    expect(approvedSessionRow.issuedTokenEncrypted).toMatch(/^v1:/);
    expect(approvedSessionRow.issuedTokenEncrypted).not.toContain('pr_pat_');

    // 5. Concurrent poll race: exactly ONE wins with 200, second gets 410 consumed
    const [pollA, pollB] = await Promise.all([
      pollCliAuth(
        new Request('http://localhost/api/auth/cli/poll', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ deviceCode: started.deviceCode }),
        }),
      ),
      pollCliAuth(
        new Request('http://localhost/api/auth/cli/poll', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ deviceCode: started.deviceCode }),
        }),
      ),
    ]);

    const statuses = [pollA.status, pollB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 410]);

    const winnerRes = pollA.status === 200 ? pollA : pollB;
    const loserRes = pollA.status === 410 ? pollA : pollB;
    const winnerBody = await winnerRes.json();
    expect(winnerBody).toMatchObject({
      status: 'approved',
      tokenPrefix: approvedBody.tokenPrefix,
      user: { email: 'alice@example.com', name: 'Alice' },
    });
    expect(winnerBody.token).toMatch(/^pr_pat_/);
    expect(await loserRes.json()).toEqual({ status: 'consumed' });

    // Encrypted payload was scrubbed immediately in Postgres
    const consumedRow = Array.from(cliSessions.values())[0];
    expect(consumedRow.status).toBe('CONSUMED');
    expect(consumedRow.issuedTokenEncrypted).toBeNull();
    expect(consumedRow.consumedAt).toBeInstanceOf(Date);

    // 6. Replay poll -> 410 consumed
    const replayRes = await pollCliAuth(
      new Request('http://localhost/api/auth/cli/poll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode: started.deviceCode }),
      }),
    );
    expect(replayRes.status).toBe(410);
    expect(await replayRes.json()).toEqual({ status: 'consumed' });

    const pat = winnerBody.token as string;
    const storedPat = Array.from(pats.values())[0];
    expect(storedPat.tokenHash).toBe(hashToken(pat));
    expect(storedPat.tokenHash).not.toBe(pat);

    // 7. GET /api/auth/cli/me with Bearer PAT
    const meRes = await getCliMe(
      new Request('http://localhost/api/auth/cli/me', {
        headers: { authorization: `Bearer ${pat}` },
      }),
    );
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody).toMatchObject({
      email: 'alice@example.com',
      name: 'Alice',
      tokenName: 'Claude Code CLI',
      tokenPrefix: approvedBody.tokenPrefix,
      scopes: ['ledger:read', 'ledger:write'],
    });
    expect(JSON.stringify(meBody)).not.toContain(pat);
    expect(JSON.stringify(meBody)).not.toContain(storedPat.tokenHash);
    expect(storedPat.lastUsedAt).toBeInstanceOf(Date);

    // 8. Bearer PAT authenticates /api/ledger/export & /api/ledger/import scoped strictly to Alice
    //    even if a different session (Bob) would have been returned by getServerSession!
    jest.mocked(getServerSession).mockResolvedValue({
      user: { id: 'user-bob', email: 'bob@example.com' },
    });

    const exportRes = await exportLedger(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: `Bearer ${pat}` },
      }),
    );
    expect(exportRes.status).toBe(200);
    expect(exportUserLedgerV2).toHaveBeenCalledWith(prisma, 'user-alice');

    const importRes = await importLedger(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${pat}`,
        },
        body: JSON.stringify({ mode: 'merge', document: { schemaVersion: '2.0' } }),
      }),
    );
    expect(importRes.status).toBe(200);
    expect(importUserLedgerV2).toHaveBeenCalledWith(
      prisma,
      'user-alice',
      { schemaVersion: '2.0' },
      'merge',
    );

    // 9. Logout revokes PAT
    const logoutRes = await postCliLogout(
      new Request('http://localhost/api/auth/cli/logout', {
        method: 'POST',
        headers: { authorization: `Bearer ${pat}` },
      }),
    );
    expect(logoutRes.status).toBe(200);
    expect(await logoutRes.json()).toEqual({
      status: 'revoked',
      tokenPrefix: approvedBody.tokenPrefix,
    });
    expect(storedPat.revokedAt).toBeInstanceOf(Date);

    // 10. Revoked PAT gets 401 EVERYWHERE and NEVER falls back to Bob's session cookie!
    const meAfterLogout = await getCliMe(
      new Request('http://localhost/api/auth/cli/me', {
        headers: { authorization: `Bearer ${pat}` },
      }),
    );
    expect(meAfterLogout.status).toBe(401);

    const exportAfterLogout = await exportLedger(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: `Bearer ${pat}` },
      }),
    );
    expect(exportAfterLogout.status).toBe(401);

    const importAfterLogout = await importLedger(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${pat}`,
        },
        body: JSON.stringify({ mode: 'merge', document: { schemaVersion: '2.0' } }),
      }),
    );
    expect(importAfterLogout.status).toBe(401);
  });

  it('rejects expired sessions with 410 and scrubs any pending encrypted token', async () => {
    const startRes = await startCliAuth(
      new Request('http://localhost/api/auth/cli/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
        body: JSON.stringify({}),
      }),
    );
    const { deviceCode, userCode } = await startRes.json();

    // Approve first, then expire the session before polling
    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com' },
    });
    const approveRes = await approveCliAuth(
      new Request('http://localhost/api/auth/cli/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userCode }),
      }),
    );
    expect(approveRes.status).toBe(200);

    const row = Array.from(cliSessions.values())[0];
    row.expiresAt = new Date(Date.now() - 1_000);

    const pollRes = await pollCliAuth(
      new Request('http://localhost/api/auth/cli/poll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode }),
      }),
    );
    expect(pollRes.status).toBe(410);
    expect(await pollRes.json()).toEqual({ status: 'expired' });
    expect(row.status).toBe('EXPIRED');
    expect(row.issuedTokenEncrypted).toBeNull();
  });

  it('rejects denied sessions with 403 and issues no PAT', async () => {
    const startRes = await startCliAuth(
      new Request('http://localhost/api/auth/cli/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.12' },
        body: JSON.stringify({ clientName: 'Unknown Client' }),
      }),
    );
    const { deviceCode, userCode } = await startRes.json();

    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com' },
    });
    const denyRes = await denyCliAuth(
      new Request('http://localhost/api/auth/cli/deny', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userCode }),
      }),
    );
    expect(denyRes.status).toBe(200);
    expect(await denyRes.json()).toEqual({ status: 'denied' });
    expect(pats.size).toBe(0);

    const pollRes = await pollCliAuth(
      new Request('http://localhost/api/auth/cli/poll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode }),
      }),
    );
    expect(pollRes.status).toBe(403);
    expect(await pollRes.json()).toEqual({ status: 'denied' });

    // Approving a denied session fails with 409
    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com' },
    });
    const lateApprove = await approveCliAuth(
      new Request('http://localhost/api/auth/cli/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userCode }),
      }),
    );
    expect(lateApprove.status).toBe(409);
  });

  it('enforces session-only auth and strict tenant isolation on /api/tokens and /api/tokens/[id]', async () => {
    // Issue a PAT for Alice
    const startRes = await startCliAuth(
      new Request('http://localhost/api/auth/cli/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.13' },
        body: JSON.stringify({ clientName: 'Alice MacBook' }),
      }),
    );
    const { deviceCode, userCode } = await startRes.json();

    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com' },
    });
    const approveRes = await approveCliAuth(
      new Request('http://localhost/api/auth/cli/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userCode }),
      }),
    );
    const { tokenId } = await approveRes.json();

    const pollRes = await pollCliAuth(
      new Request('http://localhost/api/auth/cli/poll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode }),
      }),
    );
    const { token: alicePat } = await pollRes.json();

    // Unauthenticated list -> 401
    jest.mocked(getServerSession).mockResolvedValueOnce(null);
    const unauthList = await listTokens();
    expect(unauthList.status).toBe(401);

    // Bob cannot see or revoke Alice's token
    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-bob', email: 'bob@example.com' },
    });
    const bobList = await listTokens();
    expect(bobList.status).toBe(200);
    expect(await bobList.json()).toEqual({ tokens: [] });

    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-bob', email: 'bob@example.com' },
    });
    const bobDelete = await revokeToken(
      new Request(`http://localhost/api/tokens/${tokenId}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: tokenId }) },
    );
    expect(bobDelete.status).toBe(404);

    // Alice lists her token and revokes it via web UI API
    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com' },
    });
    const aliceList = await listTokens();
    expect(aliceList.status).toBe(200);
    const aliceTokens = (await aliceList.json()).tokens;
    expect(aliceTokens).toHaveLength(1);
    expect(aliceTokens[0].name).toBe('Alice MacBook');

    jest.mocked(getServerSession).mockResolvedValueOnce({
      user: { id: 'user-alice', email: 'alice@example.com' },
    });
    const aliceDelete = await revokeToken(
      new Request(`http://localhost/api/tokens/${tokenId}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: tokenId }) },
    );
    expect(aliceDelete.status).toBe(200);
    expect(await aliceDelete.json()).toEqual({ id: tokenId, revoked: true });

    // Revoked PAT immediately gets 401 on /api/ledger/export
    const afterRevoke = await exportLedger(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: `Bearer ${alicePat}` },
      }),
    );
    expect(afterRevoke.status).toBe(401);
  });

  it('rate-limits excessive /api/auth/cli/start requests per IP with 429', async () => {
    for (let i = 0; i < 20; i += 1) {
      const res = await startCliAuth(
        new Request('http://localhost/api/auth/cli/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.42' },
          body: '{}',
        }),
      );
      expect(res.status).toBe(200);
    }

    const blocked = await startCliAuth(
      new Request('http://localhost/api/auth/cli/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.42' },
        body: '{}',
      }),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
  });
});
