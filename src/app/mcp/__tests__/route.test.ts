/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { getDefaultCatalogIndex, PERKS_TOOL_NAMES } from '@perks-reminder/core';
import { hashToken } from '@/lib/tokens';

const OAUTH_RAW_TOKEN = 'pr_oat_test_streamable_http_access_token_123456';
const OAUTH_HASH = hashToken(OAUTH_RAW_TOKEN);
const PAT_RAW_TOKEN = 'pr_pat_test_personal_access_token_654321';
const PAT_HASH = hashToken(PAT_RAW_TOKEN);
const TEST_USER_ID = 'user_mcp_route_test_1';

const catalog = getDefaultCatalogIndex();
const predefinedCards = catalog.cards.map((card) => ({
  id: `pc_${card.catalogKey}`,
  catalogKey: card.catalogKey,
  name: card.name,
  issuer: card.issuer,
  annualFee: card.annualFee,
  productKey: card.catalogKey,
}));
const predefinedBenefits = catalog.cards.flatMap((card) =>
  card.benefits.map((benefit) => ({
    id: `pb_${benefit.catalogKey}`,
    catalogKey: benefit.catalogKey,
    predefinedCardId: `pc_${card.catalogKey}`,
  }))
);
const pcById = new Map(predefinedCards.map((c) => [c.id, c]));
const pbById = new Map(predefinedBenefits.map((b) => [b.id, b]));

const dbState = {
  userLedgerStates: [] as Array<{ userId: string; revision: number; auditLog: unknown }>,
  cards: [] as Array<Record<string, any>>,
  events: [] as Array<Record<string, any>>,
  benefits: [] as Array<Record<string, any>>,
  statuses: [] as Array<Record<string, any>>,
  prefs: [] as Array<Record<string, any>>,
  claims: [] as Array<Record<string, any>>,
};

function resetDbState() {
  dbState.userLedgerStates = [];
  dbState.cards = [];
  dbState.events = [];
  dbState.benefits = [];
  dbState.statuses = [];
  dbState.prefs = [];
  dbState.claims = [];
}

const mockTx = {
  userLedgerState: {
    create: jest.fn(async ({ data }: { data: { userId: string; revision: number; auditLog: unknown } }) => {
      const row = { ...data };
      dbState.userLedgerStates.push(row);
      return row;
    }),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: { userId: string; revision: number };
        data: { revision: number; auditLog: unknown };
      }) => {
        const idx = dbState.userLedgerStates.findIndex(
          (s) => s.userId === where.userId && s.revision === where.revision
        );
        if (idx === -1) return { count: 0 };
        dbState.userLedgerStates[idx] = {
          ...dbState.userLedgerStates[idx],
          revision: data.revision,
          auditLog: data.auditLog,
        };
        return { count: 1 };
      }
    ),
  },
  globalBenefitCategoryRepairOccurrence: { deleteMany: jest.fn(async () => ({ count: 0 })) },
  globalBenefitCategoryRepair: { deleteMany: jest.fn(async () => ({ count: 0 })) },
  catalogMigrationLedger: { deleteMany: jest.fn(async () => ({ count: 0 })) },
  creditCard: {
    create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
      const row = { ...data, createdAt: new Date() };
      dbState.cards.push(row);
      return row;
    }),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, any> }) => {
      const idx = dbState.cards.findIndex((c) => c.id === where.id);
      dbState.cards[idx] = { ...dbState.cards[idx], ...data };
      return dbState.cards[idx];
    }),
    deleteMany: jest.fn(async ({ where }: { where: { userId: string; id: { in: string[] } } }) => {
      dbState.cards = dbState.cards.filter(
        (c) => !(c.userId === where.userId && where.id.in.includes(c.id))
      );
      return { count: 1 };
    }),
  },
  creditCardEvent: {
    createMany: jest.fn(async ({ data }: { data: Array<Record<string, any>> }) => {
      dbState.events.push(...data);
      return { count: data.length };
    }),
    deleteMany: jest.fn(async () => ({ count: 0 })),
  },
  benefit: {
    create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
      const row = { ...data, createdAt: new Date() };
      dbState.benefits.push(row);
      return row;
    }),
    update: jest.fn(async () => ({})),
    deleteMany: jest.fn(async () => ({ count: 0 })),
  },
  benefitStatus: {
    createMany: jest.fn(async ({ data }: { data: Array<Record<string, any>> }) => {
      for (const row of data) {
        if (!dbState.statuses.some((s) => s.id === row.id)) {
          dbState.statuses.push({ ...row, orderIndex: null });
        }
      }
      return { count: data.length };
    }),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, any> }) => {
      const idx = dbState.statuses.findIndex((s) => s.id === where.id);
      dbState.statuses[idx] = { ...dbState.statuses[idx], ...data };
      return dbState.statuses[idx];
    }),
    deleteMany: jest.fn(async ({ where }: { where: { userId: string; id?: { in: string[] } } }) => {
      if (where.id?.in) {
        dbState.statuses = dbState.statuses.filter(
          (s) => !(s.userId === where.userId && where.id!.in.includes(s.id))
        );
      }
      return { count: 1 };
    }),
  },
  benefitTrackingPreference: {
    createMany: jest.fn(async ({ data }: { data: Array<Record<string, any>> }) => {
      dbState.prefs.push(...data.map((d) => ({ ...d, createdAt: new Date() })));
      return { count: data.length };
    }),
    update: jest.fn(async () => ({})),
    deleteMany: jest.fn(async () => ({ count: 0 })),
  },
  statementCreditClaim: {
    createMany: jest.fn(async ({ data }: { data: Array<Record<string, any>> }) => {
      dbState.claims.push(...data);
      return { count: data.length };
    }),
    update: jest.fn(async () => ({})),
    deleteMany: jest.fn(async () => ({ count: 0 })),
  },
};

const mockPrisma = {
  oAuthToken: {
    findUnique: jest.fn(async ({ where }: { where: { accessTokenHash: string } }) => {
      if (where.accessTokenHash !== OAUTH_HASH) return null;
      return {
        id: 'oat_row_1',
        clientId: 'pr_cli_claude',
        userId: TEST_USER_ID,
        accessTokenHash: OAUTH_HASH,
        accessTokenPrefix: OAUTH_RAW_TOKEN.slice(0, 12),
        scope: 'mcp:tools ledger:read ledger:write',
        accessExpiresAt: new Date(Date.now() + 3600_000),
        lastUsedAt: new Date(),
        revokedAt: null,
        client: { clientId: 'pr_cli_claude', clientName: 'Claude Desktop' },
        user: { id: TEST_USER_ID, email: 'tester@example.com', name: 'Test User' },
      };
    }),
    update: jest.fn(async () => ({})),
  },
  personalAccessToken: {
    findUnique: jest.fn(async ({ where }: { where: { tokenHash: string } }) => {
      if (where.tokenHash !== PAT_HASH) return null;
      return {
        id: 'pat_row_1',
        userId: TEST_USER_ID,
        name: 'Perks Reminder CLI',
        tokenPrefix: PAT_RAW_TOKEN.slice(0, 12),
        scopes: ['ledger:read', 'ledger:write'],
        lastUsedAt: new Date(),
        expiresAt: null,
        revokedAt: null,
        createdAt: new Date(),
        user: { id: TEST_USER_ID, email: 'tester@example.com', name: 'Test User' },
      };
    }),
    update: jest.fn(async () => ({})),
  },
  userLedgerState: {
    findUnique: jest.fn(async ({ where }: { where: { userId: string } }) => {
      const found = dbState.userLedgerStates.find((s) => s.userId === where.userId);
      return found ? structuredClone(found) : null;
    }),
  },
  creditCard: {
    findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
      dbState.cards
        .filter((c) => c.userId === where.userId)
        .map((c) => ({
          ...c,
          predefinedCard: c.predefinedCardId ? (pcById.get(c.predefinedCardId) ?? null) : null,
          events: dbState.events.filter((e) => e.creditCardId === c.id),
        }))
    ),
  },
  benefitStatus: {
    findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
      dbState.statuses
        .filter((s) => s.userId === where.userId)
        .map((s) => ({
          ...s,
          predefinedBenefit: s.predefinedBenefitId
            ? (pbById.get(s.predefinedBenefitId) ?? null)
            : null,
        }))
    ),
  },
  benefitTrackingPreference: {
    findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
      dbState.prefs
        .filter((p) => p.userId === where.userId && p.mode !== 'TRACK')
        .map((p) => ({
          ...p,
          predefinedBenefit: p.predefinedBenefitId
            ? (pbById.get(p.predefinedBenefitId) ?? null)
            : null,
        }))
    ),
  },
  statementCreditClaim: {
    findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
      dbState.claims.filter((c) => c.userId === where.userId)
    ),
  },
  benefit: {
    findMany: jest.fn(async () => dbState.benefits),
  },
  catalogMigrationLedger: { findMany: jest.fn(async () => []) },
  globalBenefitCategoryRepair: { findMany: jest.fn(async () => []) },
  predefinedCard: {
    findMany: jest.fn(async () => predefinedCards),
  },
  predefinedBenefit: {
    findMany: jest.fn(async () => predefinedBenefits),
  },
  $transaction: jest.fn(async (fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
};

jest.mock('@/lib/prisma', () => ({
  prisma: new Proxy(
    {},
    {
      get(_target, prop) {
        return (mockPrisma as Record<PropertyKey, unknown>)[prop];
      },
    }
  ),
}));

import {
  DELETE as deleteMcp,
  GET as getMcp,
  OPTIONS as optionsMcp,
  POST as postMcp,
} from '../route';
import { POST as postApiMcpAlias } from '@/app/api/mcp/route';
import { GET as getWallet } from '@/app/api/v1/wallet/route';
import { POST as postIngest } from '@/app/api/v1/ingest/route';
import { POST as postUndo } from '@/app/api/v1/undo/route';

function makeMcpPostRequest(
  body: unknown,
  token?: string,
  acceptHeader: string | null = 'application/json, text/event-stream'
): Request {
  const jsonText = JSON.stringify(body);
  const headerInit: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (acceptHeader !== null) {
    headerInit.Accept = acceptHeader;
  }
  if (token) {
    headerInit.Authorization = `Bearer ${token}`;
  }
  const encoded = new TextEncoder().encode(jsonText);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoded);
      controller.close();
    },
  });
  const req = new Request('https://www.perks-reminder.com/mcp', {
    method: 'POST',
    headers: headerInit,
    body: stream,
  });
  // Restore Web Standard Headers semantics (.get() returns null when missing, not Map's undefined).
  Object.defineProperty(req, 'headers', { value: new Headers(headerInit) });
  return req;
}

describe('Remote Streamable HTTP MCP (/mcp) and Cloud-Agent REST (/api/v1/*)', () => {
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  beforeEach(() => {
    process.env.NEXTAUTH_URL = 'https://www.perks-reminder.com';
    resetDbState();
    jest.clearAllMocks();
  });

  afterAll(() => {
    process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  it('returns 401 with RFC 9728 WWW-Authenticate header when POST /mcp is unauthenticated', async () => {
    const response = await postMcp(
      makeMcpPostRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      })
    );

    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');

    const wwwAuth = response.headers.get('www-authenticate') ?? '';
    expect(wwwAuth).toContain('Bearer ');
    expect(wwwAuth).toContain(
      'resource_metadata="https://www.perks-reminder.com/.well-known/oauth-protected-resource"'
    );

    const payload = await response.json();
    expect(payload.error).toBe('invalid_token');

    const preflight = await optionsMcp();
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');

    const unauthGet = await getMcp(
      new Request('https://www.perks-reminder.com/mcp', { method: 'GET' })
    );
    expect(unauthGet.status).toBe(401);
    expect(unauthGet.headers.get('www-authenticate')).toContain('resource_metadata=');

    const unauthDelete = await deleteMcp(
      new Request('https://www.perks-reminder.com/mcp', { method: 'DELETE' })
    );
    expect(unauthDelete.status).toBe(401);
    expect(unauthDelete.headers.get('www-authenticate')).toContain('resource_metadata=');
  });

  it('handles authenticated initialize + tools/list returning all 14 tools over Streamable HTTP (OAuth & PAT)', async () => {
    // 1. initialize via OAuth 2.1 access token
    const initRes = await postMcp(
      makeMcpPostRequest(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'claude-connector', version: '1.0.0' },
          },
        },
        OAUTH_RAW_TOKEN
      )
    );

    expect(initRes.status).toBe(200);
    expect(initRes.headers.get('cache-control')).toBe('no-store');
    expect(initRes.headers.get('access-control-allow-origin')).toBe('*');

    const initJson = await initRes.json();
    expect(initJson.result.serverInfo.name).toBe('perks-reminder');
    expect(initJson.result.serverInfo.version).toBe('0.1.0');

    // 2. tools/list via legacy PAT (['ledger:read', 'ledger:write']) on /api/mcp alias
    const listRes = await postApiMcpAlias(
      makeMcpPostRequest(
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        },
        PAT_RAW_TOKEN
      )
    );

    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    const returnedNames = listJson.result.tools.map((t: { name: string }) => t.name);
    expect(returnedNames).toHaveLength(14);
    expect(new Set(returnedNames)).toEqual(new Set(PERKS_TOOL_NAMES));
  });

  it('executes authenticated tools/call (list_catalog) returning Capital One Venture X', async () => {
    const callRes = await postMcp(
      makeMcpPostRequest(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'list_catalog',
            arguments: { query: 'Venture X' },
          },
        },
        OAUTH_RAW_TOKEN
      )
    );

    expect(callRes.status).toBe(200);
    const callJson = await callRes.json();
    expect(callJson.result.isError).toBeFalsy();

    const textBlock = callJson.result.content[0]?.text;
    const catalogPayload = JSON.parse(textBlock);
    expect(catalogPayload.totalMatches).toBeGreaterThanOrEqual(1);
    expect(
      catalogPayload.cards.some(
        (c: { cardCatalogKey: string; name: string }) =>
          c.cardCatalogKey === 'card:venture-x' && c.name === 'Capital One Venture X'
      )
    ).toBe(true);
  });

  it('enforces auth with WWW-Authenticate on /api/v1/wallet, /api/v1/ingest, /api/v1/undo and supports OAuth & PAT round-trips', async () => {
    // Unauthenticated GET /api/v1/wallet -> 401 + WWW-Authenticate
    const unauthWallet = await getWallet(
      new Request('https://www.perks-reminder.com/api/v1/wallet', { method: 'GET' })
    );
    expect(unauthWallet.status).toBe(401);
    expect(unauthWallet.headers.get('www-authenticate')).toContain(
      'resource_metadata="https://www.perks-reminder.com/.well-known/oauth-protected-resource"'
    );

    // Unauthenticated POST /api/v1/ingest -> 401 + WWW-Authenticate
    const unauthIngest = await postIngest(
      new Request('https://www.perks-reminder.com/api/v1/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cards: [{ card: 'Venture X' }] }),
      })
    );
    expect(unauthIngest.status).toBe(401);
    expect(unauthIngest.headers.get('www-authenticate')).toContain(
      'resource_metadata="https://www.perks-reminder.com/.well-known/oauth-protected-resource"'
    );

    // Authenticated GET /api/v1/wallet via PAT -> 200 empty wallet
    const emptyWalletRes = await getWallet(
      new Request('https://www.perks-reminder.com/api/v1/wallet', {
        method: 'GET',
        headers: { Authorization: `Bearer ${PAT_RAW_TOKEN}` },
      })
    );
    expect(emptyWalletRes.status).toBe(200);
    expect(emptyWalletRes.headers.get('cache-control')).toBe('no-store');
    expect(emptyWalletRes.headers.get('access-control-allow-origin')).toBe('*');
    const emptyWalletJson = await emptyWalletRes.json();
    expect(emptyWalletJson.isEmpty).toBe(true);

    // Authenticated POST /api/v1/ingest via OAuth -> 200 creates Venture X & updates credit
    const ingestRes = await postIngest(
      new Request('https://www.perks-reminder.com/api/v1/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${OAUTH_RAW_TOKEN}`,
        },
        body: JSON.stringify({
          cards: [
            {
              card: 'Capital One Venture X',
              lastFourDigits: '4242',
              benefits: [{ benefit: '$300 Annual Travel Credit', usedAmount: 100 }],
            },
          ],
          idempotencyKey: 'rest-ingest-1',
        }),
      })
    );
    expect(ingestRes.status).toBe(200);
    const ingestJson = await ingestRes.json();
    expect(ingestJson.applied).toBe(true);
    expect(ingestJson.auditId).toBeTruthy();
    expect(ingestJson.cardsCreated).toHaveLength(1);
    expect(ingestJson.walletTotals.cardCount).toBe(1);

    // Authenticated GET /api/v1/wallet via OAuth -> 200 returns the ingested card
    const populatedWalletRes = await getWallet(
      new Request('https://www.perks-reminder.com/api/v1/wallet?status=all', {
        method: 'GET',
        headers: { Authorization: `Bearer ${OAUTH_RAW_TOKEN}` },
      })
    );
    expect(populatedWalletRes.status).toBe(200);
    const populatedWalletJson = await populatedWalletRes.json();
    expect(populatedWalletJson.isEmpty).toBe(false);
    expect(populatedWalletJson.cards).toHaveLength(1);
    expect(populatedWalletJson.cards[0].cardCatalogKey).toBe('card:venture-x');

    // Authenticated POST /api/v1/undo via PAT -> reverts the ingest cleanly
    const undoRes = await postUndo(
      new Request('https://www.perks-reminder.com/api/v1/undo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${PAT_RAW_TOKEN}`,
        },
        body: JSON.stringify({ auditId: ingestJson.auditId }),
      })
    );
    expect(undoRes.status).toBe(200);
    const undoJson = await undoRes.json();
    expect(undoJson.undoneAuditId).toBe(ingestJson.auditId);
    expect(undoJson.alreadyUndone).toBe(false);

    // Invalid body -> 400; stale expectedRevision -> 409 CONFLICT_REVISION
    const badIngestRes = await postIngest(
      new Request('https://www.perks-reminder.com/api/v1/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${OAUTH_RAW_TOKEN}`,
        },
        body: JSON.stringify({}),
      })
    );
    expect(badIngestRes.status).toBe(400);

    const conflictIngestRes = await postIngest(
      new Request('https://www.perks-reminder.com/api/v1/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${OAUTH_RAW_TOKEN}`,
        },
        body: JSON.stringify({
          cards: [{ card: 'Capital One Venture X' }],
          expectedRevision: 999,
        }),
      })
    );
    expect(conflictIngestRes.status).toBe(409);
    const conflictJson = await conflictIngestRes.json();
    expect(conflictJson.error.code).toBe('CONFLICT_REVISION');
  });

  it('normalizes JSON-only/wildcard/missing Accept headers on POST /mcp and returns 405 on GET / 204 on DELETE when authenticated', async () => {
    for (const accept of ['application/json', '*/*', null]) {
      const res = await postMcp(
        makeMcpPostRequest(
          {
            jsonrpc: '2.0',
            id: 10,
            method: 'tools/list',
            params: {},
          },
          OAUTH_RAW_TOKEN,
          accept
        )
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.result.tools).toHaveLength(14);
    }

    const authGet = await getMcp(
      new Request('https://www.perks-reminder.com/mcp', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${OAUTH_RAW_TOKEN}`,
          Accept: 'text/event-stream',
        },
      })
    );
    expect(authGet.status).toBe(405);
    expect(authGet.headers.get('allow')).toBe('POST, DELETE, OPTIONS');

    const unauthApiMcp = await postMcp(
      new Request('https://www.perks-reminder.com/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/list', params: {} }),
      })
    );
    expect(unauthApiMcp.status).toBe(401);
    expect(unauthApiMcp.headers.get('www-authenticate')).toContain(
      '/.well-known/oauth-protected-resource/api/mcp'
    );

    const authDelete = await deleteMcp(
      new Request('https://www.perks-reminder.com/mcp', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${OAUTH_RAW_TOKEN}` },
      })
    );
    expect(authDelete.status).toBe(204);
  });
});
