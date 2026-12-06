/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { getServerSession } from 'next-auth/next';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { hashToken } from '@/lib/tokens';
import {
  exportUserLedgerV2,
  importUserLedgerV2,
  LedgerPortabilityValidationError,
  MAX_LEDGER_IMPORT_BYTES,
} from '@/lib/ledger-portability';
import { GET } from '../export/route';
import { POST } from '../import/route';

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

describe('/api/ledger/{export,import}', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects unauthenticated GET /api/ledger/export with 401', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce(null);
    const res = await GET(new Request('http://localhost/api/ledger/export'));
    expect(res.status).toBe(401);
  });

  it('returns lossless ledger v2.0 JSON attachment on authenticated GET /api/ledger/export', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'user-1' } });
    jest.mocked(exportUserLedgerV2).mockResolvedValueOnce({
      schemaVersion: '2.0',
      revision: 0,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-11-22',
      cards: [],
      customBenefits: [],
      benefitStatuses: [],
      trackingPreferences: [],
      statementClaims: [],
      auditLog: [],
    });

    const res = await GET(new Request('http://localhost/api/ledger/export'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('content-disposition')).toContain('perks_reminder_ledger_v2_');
    const body = await res.json();
    expect(body.schemaVersion).toBe('2.0');
  });

  it('rejects unauthenticated POST /api/ledger/import with 401', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce(null);
    const res = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
    );
    expect(res.status).toBe(401);
  });

  it('accepts JSON envelope { document, mode } and revalidates dashboard paths', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'user-1' } });
    jest.mocked(importUserLedgerV2).mockResolvedValueOnce({
      mode: 'replace',
      cardsCreated: 13,
      cardsUpdated: 0,
      eventsCreated: 1,
      customBenefitsUpserted: 0,
      benefitStatusesUpserted: 311,
      trackingPreferencesUpserted: 24,
      statementClaimsUpserted: 0,
      skippedUnknownCatalogKeys: [],
    });

    const res = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'replace', document: { schemaVersion: '2.0' } }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.result.cardsCreated).toBe(13);
    expect(data.result.benefitStatusesUpserted).toBe(311);
    expect(importUserLedgerV2).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      { schemaVersion: '2.0' },
      'replace'
    );
    expect(revalidatePath).toHaveBeenCalledWith('/benefits');
    expect(revalidatePath).toHaveBeenCalledWith('/cards');
  });

  it('accepts multipart/form-data file upload with application/octet-stream MIME type', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'user-1' } });
    jest.mocked(importUserLedgerV2).mockResolvedValueOnce({
      mode: 'merge',
      cardsCreated: 1,
      cardsUpdated: 0,
      eventsCreated: 0,
      customBenefitsUpserted: 0,
      benefitStatusesUpserted: 19,
      trackingPreferencesUpserted: 0,
      statementClaimsUpserted: 0,
      skippedUnknownCatalogKeys: [],
    });

    const fd = new FormData();
    fd.set(
      'file',
      new File([JSON.stringify({ schemaVersion: '2.0' })], 'ledger.json', {
        type: 'application/octet-stream',
      })
    );
    fd.set('mode', 'merge');

    const req = {
      url: 'http://localhost/api/ledger/import',
      headers: new Headers({ 'content-type': 'multipart/form-data; boundary=test' }),
      formData: async () => fd,
    } as unknown as Request;

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(importUserLedgerV2).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      { schemaVersion: '2.0' },
      'merge'
    );
  });

  it('rejects oversized uploads with 413 via content-length and multipart file size', async () => {
    jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1' } });

    const byHeader = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': String(MAX_LEDGER_IMPORT_BYTES + 1),
        },
        body: '{}',
      })
    );
    expect(byHeader.status).toBe(413);
    expect(importUserLedgerV2).not.toHaveBeenCalled();

    const fakeLargeBlob = {
      name: 'huge.json',
      type: 'application/json',
      size: MAX_LEDGER_IMPORT_BYTES + 10,
      text: async () => '{}',
    };
    const fakeFormData = {
      get: (k: string) => (k === 'file' ? fakeLargeBlob : null),
    };
    const byFileSize = await POST({
      url: 'http://localhost/api/ledger/import',
      headers: new Headers({ 'content-type': 'multipart/form-data; boundary=test' }),
      formData: async () => fakeFormData,
    } as unknown as Request);
    expect(byFileSize.status).toBe(413);
    expect(importUserLedgerV2).not.toHaveBeenCalled();

    const oversizedRawBody = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'x'.repeat(MAX_LEDGER_IMPORT_BYTES + 1),
      })
    );
    expect(oversizedRawBody.status).toBe(413);
    expect(importUserLedgerV2).not.toHaveBeenCalled();
  });

  it('returns 400 when multipart file field is a plain string instead of a File/Blob', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'user-1' } });
    const fd = new FormData();
    fd.set('file', 'not-a-blob-string');

    const res = await POST({
      url: 'http://localhost/api/ledger/import',
      headers: new Headers({ 'content-type': 'multipart/form-data; boundary=test' }),
      formData: async () => fd,
    } as unknown as Request);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ message: 'No file uploaded' });
  });

  it('returns 400 on LedgerPortabilityValidationError and generic 500 without leaking raw internal error text', async () => {
    jest.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'user-1' } });
    jest
      .mocked(importUserLedgerV2)
      .mockRejectedValueOnce(new LedgerPortabilityValidationError('Invalid schema', 400));

    const badReq = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ schemaVersion: '1.0' }),
      })
    );
    expect(badReq.status).toBe(400);
    expect(await badReq.json()).toMatchObject({ message: 'Invalid schema' });

    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      jest.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'user-1' } });
      jest
        .mocked(importUserLedgerV2)
        .mockRejectedValueOnce(new Error('Prisma P2025 secret internal SQL details'));

      const serverErr = await POST(
        new Request('http://localhost/api/ledger/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ schemaVersion: '2.0' }),
        })
      );
      expect(serverErr.status).toBe(500);
      const body = await serverErr.json();
      expect(body).toEqual({ message: 'Error importing ledger v2.0' });
      expect(JSON.stringify(body)).not.toContain('Prisma');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('authenticates GET /api/ledger/export and POST /api/ledger/import via Bearer PAT with strict tenant isolation', async () => {
    const patDelegate = {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    };
    (prisma as unknown as { personalAccessToken: typeof patDelegate }).personalAccessToken =
      patDelegate;

    const rawPat = 'pr_pat_valid_test_token_value_1234567890';
    patDelegate.findUnique.mockResolvedValue({
      id: 'pat-1',
      userId: 'user-pat-owner',
      name: 'CLI',
      tokenPrefix: rawPat.slice(0, 12),
      scopes: ['ledger:read', 'ledger:write'],
      lastUsedAt: null,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
      user: { id: 'user-pat-owner', email: 'pat@example.com', name: 'PAT User' },
    });

    // Even if a different browser session exists, Bearer PAT takes precedence and stays tenant-isolated
    jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'other-session-user' } });
    jest.mocked(exportUserLedgerV2).mockResolvedValueOnce({
      schemaVersion: '2.0',
      revision: 0,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-12-05',
      cards: [],
      customBenefits: [],
      benefitStatuses: [],
      trackingPreferences: [],
      statementClaims: [],
      auditLog: [],
    });

    const exportRes = await GET(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: `Bearer ${rawPat}` },
      }),
    );
    expect(exportRes.status).toBe(200);
    expect(patDelegate.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tokenHash: hashToken(rawPat) } }),
    );
    expect(exportUserLedgerV2).toHaveBeenCalledWith(expect.anything(), 'user-pat-owner');

    jest.mocked(importUserLedgerV2).mockResolvedValueOnce({
      mode: 'merge',
      cardsCreated: 1,
      cardsUpdated: 0,
      eventsCreated: 0,
      customBenefitsUpserted: 0,
      benefitStatusesUpserted: 1,
      trackingPreferencesUpserted: 0,
      statementClaimsUpserted: 0,
      skippedUnknownCatalogKeys: [],
    });

    const importRes = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${rawPat}`,
        },
        body: JSON.stringify({ mode: 'merge', document: { schemaVersion: '2.0' } }),
      }),
    );
    expect(importRes.status).toBe(200);
    expect(importUserLedgerV2).toHaveBeenCalledWith(
      expect.anything(),
      'user-pat-owner',
      { schemaVersion: '2.0' },
      'merge',
    );

    // Revoked PAT gets 401 and does NOT fall back to session cookie
    patDelegate.findUnique.mockResolvedValueOnce({
      id: 'pat-1',
      userId: 'user-pat-owner',
      name: 'CLI',
      tokenPrefix: rawPat.slice(0, 12),
      scopes: ['ledger:read', 'ledger:write'],
      lastUsedAt: null,
      expiresAt: null,
      revokedAt: new Date('2026-12-05T01:00:00.000Z'),
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
      user: { id: 'user-pat-owner', email: 'pat@example.com', name: 'PAT User' },
    });

    const revokedExport = await GET(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: `Bearer ${rawPat}` },
      }),
    );
    expect(revokedExport.status).toBe(401);

    // Malformed Authorization header also returns 401 without falling back to session
    const malformedExport = await GET(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: 'Bearer invalid_prefix_token' },
      }),
    );
    expect(malformedExport.status).toBe(401);
    expect(malformedExport.headers.get('www-authenticate')).toContain('resource_metadata=');
    expect(await malformedExport.json()).toMatchObject({
      error: 'invalid_token',
      message: 'Not authenticated',
    });

    // Valid PAT missing required scope returns 403 insufficient_scope (not 401)
    patDelegate.findUnique.mockResolvedValueOnce({
      id: 'pat-write-only',
      userId: 'user-pat-owner',
      name: 'Write Only',
      tokenPrefix: rawPat.slice(0, 12),
      scopes: ['ledger:write'],
      lastUsedAt: null,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
      user: { id: 'user-pat-owner', email: 'pat@example.com', name: 'PAT User' },
    });
    const wrongScopeExport = await GET(
      new Request('http://localhost/api/ledger/export', {
        headers: { authorization: `Bearer ${rawPat}` },
      }),
    );
    expect(wrongScopeExport.status).toBe(403);
    expect(wrongScopeExport.headers.get('www-authenticate')).toContain('error="insufficient_scope"');
    expect(await wrongScopeExport.json()).toMatchObject({ error: 'insufficient_scope' });

    patDelegate.findUnique.mockResolvedValueOnce({
      id: 'pat-read-only',
      userId: 'user-pat-owner',
      name: 'Read Only',
      tokenPrefix: rawPat.slice(0, 12),
      scopes: ['ledger:read'],
      lastUsedAt: null,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
      user: { id: 'user-pat-owner', email: 'pat@example.com', name: 'PAT User' },
    });
    const wrongScopeImport = await POST(
      new Request('http://localhost/api/ledger/import', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${rawPat}`,
        },
        body: '{}',
      }),
    );
    expect(wrongScopeImport.status).toBe(403);
    expect(wrongScopeImport.headers.get('www-authenticate')).toContain('error="insufficient_scope"');
    expect(await wrongScopeImport.json()).toMatchObject({ error: 'insufficient_scope' });
  });
});
