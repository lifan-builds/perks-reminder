// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { resolveRequestUser } from '@/lib/cli-auth';
import {
  buildWwwAuthenticateHeader,
  OAUTH_CORS_HEADERS,
  oauthJsonResponse,
  resolveOAuthIssuer,
  resolveRemoteMcpAuth,
} from '@/lib/oauth';
import { prisma } from '@/lib/prisma';
import {
  importUserLedgerV2,
  LedgerPortabilityValidationError,
  MAX_LEDGER_IMPORT_BYTES,
  type WebLedgerImportMode,
} from '@/lib/ledger-portability';

export const dynamic = 'force-dynamic';

const AUTH_REQUIRED_DESCRIPTION =
  'Authentication with ledger:write scope is required. Sign in, connect via OAuth 2.1, or pass a Bearer Personal Access Token.';

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...OAUTH_CORS_HEADERS,
      'Cache-Control': 'no-store',
    },
  });
}

function parseImportMode(raw: string | null | undefined): WebLedgerImportMode {
  const normalized = (raw ?? 'merge').trim().toLowerCase();
  if (normalized === 'merge' || normalized === 'replace') {
    return normalized;
  }
  throw new LedgerPortabilityValidationError(
    `Invalid mode "${raw}"; expected "merge" or "replace".`,
    400
  );
}

function payloadTooLargeResponse() {
  return NextResponse.json(
    { message: 'Ledger file exceeds the 5 MB upload limit.' },
    { status: 413 }
  );
}

function isBlobLike(value: unknown): value is Blob & { name?: string } {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as { text?: unknown }).text === 'function'
  );
}

export async function POST(request: Request) {
  const hasBearer = Boolean(request.headers.get('authorization')?.trim());
  let userId: string | null = null;

  if (hasBearer) {
    const auth = await resolveRemoteMcpAuth(request);
    if (!auth) {
      const issuer = resolveOAuthIssuer(request);
      return oauthJsonResponse(
        {
          error: 'invalid_token',
          error_description: AUTH_REQUIRED_DESCRIPTION,
          message: 'Not authenticated',
        },
        401,
        {
          'WWW-Authenticate': buildWwwAuthenticateHeader(issuer, {
            error: 'invalid_token',
            errorDescription: AUTH_REQUIRED_DESCRIPTION,
          }),
        }
      );
    }
    if (!auth.scopes.includes('ledger:write') && !auth.scopes.includes('mcp:tools')) {
      const issuer = resolveOAuthIssuer(request);
      const description = 'Token requires ledger:write or mcp:tools scope.';
      return oauthJsonResponse(
        {
          error: 'insufficient_scope',
          error_description: description,
          message: description,
        },
        403,
        {
          'WWW-Authenticate': buildWwwAuthenticateHeader(issuer, {
            error: 'insufficient_scope',
            errorDescription: description,
          }),
        }
      );
    }
    userId = auth.userId;
  } else {
    const sessionUser = await resolveRequestUser(request);
    if (!sessionUser) {
      const issuer = resolveOAuthIssuer(request);
      return oauthJsonResponse(
        {
          error: 'invalid_token',
          error_description: AUTH_REQUIRED_DESCRIPTION,
          message: 'Not authenticated',
        },
        401,
        {
          'WWW-Authenticate': buildWwwAuthenticateHeader(issuer, {
            error: 'invalid_token',
            errorDescription: AUTH_REQUIRED_DESCRIPTION,
          }),
        }
      );
    }
    userId = sessionUser.userId;
  }

  try {
    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_LEDGER_IMPORT_BYTES) {
        return payloadTooLargeResponse();
      }
    }

    const url = new URL(request.url);
    const contentType = request.headers.get('content-type') ?? '';
    let rawDocument: unknown;
    let mode: WebLedgerImportMode = parseImportMode(url.searchParams.get('mode'));

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawFile = formData.get('file');
      const modeField = formData.get('mode');
      if (typeof modeField === 'string' && modeField.trim()) {
        mode = parseImportMode(modeField);
      }

      if (!isBlobLike(rawFile)) {
        return NextResponse.json({ message: 'No file uploaded' }, { status: 400 });
      }

      if (typeof rawFile.size === 'number' && rawFile.size > MAX_LEDGER_IMPORT_BYTES) {
        return payloadTooLargeResponse();
      }

      const fileName = typeof rawFile.name === 'string' ? rawFile.name.toLowerCase() : '';
      const fileType = typeof rawFile.type === 'string' ? rawFile.type : '';
      const allowedMime =
        fileType === '' ||
        fileType === 'application/json' ||
        fileType === 'application/octet-stream' ||
        fileType === 'text/plain';
      if (!allowedMime && !fileName.endsWith('.json')) {
        return NextResponse.json(
          { message: 'Invalid file type. Please upload a ledger.json v2.0 file.' },
          { status: 400 }
        );
      }

      const text = await rawFile.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_LEDGER_IMPORT_BYTES) {
        return payloadTooLargeResponse();
      }

      try {
        rawDocument = JSON.parse(text);
      } catch {
        return NextResponse.json({ message: 'Invalid JSON file format' }, { status: 400 });
      }
    } else {
      const rawText = await request.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_LEDGER_IMPORT_BYTES) {
        return payloadTooLargeResponse();
      }

      let body: unknown;
      try {
        body = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ message: 'Invalid JSON request body' }, { status: 400 });
      }

      if (
        body !== null &&
        typeof body === 'object' &&
        'document' in body &&
        (body as { document?: unknown }).document !== undefined
      ) {
        const envelope = body as { document: unknown; mode?: string };
        rawDocument = envelope.document;
        if (envelope.mode !== undefined) {
          mode = parseImportMode(envelope.mode);
        }
      } else {
        rawDocument = body;
      }
    }

    const result = await importUserLedgerV2(prisma, userId, rawDocument, mode);

    revalidatePath('/');
    revalidatePath('/cards');
    revalidatePath('/cards/calendar');
    revalidatePath('/benefits');
    revalidatePath('/settings/benefit-tracking');

    return NextResponse.json(
      {
        message: `Imported ledger v2.0 (${result.mode}): ${result.cardsCreated} cards added, ${result.cardsUpdated} updated, ${result.benefitStatusesUpserted} benefit statuses, ${result.trackingPreferencesUpserted} tracking preferences, ${result.statementClaimsUpserted} statement claims.`,
        result,
      },
      { status: 200, headers: OAUTH_CORS_HEADERS }
    );
  } catch (error) {
    if (error instanceof LedgerPortabilityValidationError) {
      return NextResponse.json(
        { message: error.message, ...(error.details ? { details: error.details } : {}) },
        { status: error.statusCode }
      );
    }
    console.error('Ledger v2.0 import error:', error);
    return NextResponse.json({ message: 'Error importing ledger v2.0' }, { status: 500 });
  }
}
