// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { NextResponse } from 'next/server';
import { resolveRequestUser } from '@/lib/cli-auth';
import {
  buildWwwAuthenticateHeader,
  OAUTH_CORS_HEADERS,
  oauthJsonResponse,
  resolveOAuthIssuer,
  resolveRemoteMcpAuth,
} from '@/lib/oauth';
import { prisma } from '@/lib/prisma';
import { exportUserLedgerV2 } from '@/lib/ledger-portability';

export const dynamic = 'force-dynamic';

const AUTH_REQUIRED_DESCRIPTION =
  'Authentication with ledger:read scope is required. Sign in, connect via OAuth 2.1, or pass a Bearer Personal Access Token.';

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...OAUTH_CORS_HEADERS,
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: Request) {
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
    if (!auth.scopes.includes('ledger:read') && !auth.scopes.includes('mcp:tools')) {
      const issuer = resolveOAuthIssuer(request);
      const description = 'Token requires ledger:read or mcp:tools scope.';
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
    const ledger = await exportUserLedgerV2(prisma, userId);
    const filename = `perks_reminder_ledger_v2_${new Date().toISOString().slice(0, 10)}.json`;

    return new NextResponse(`${JSON.stringify(ledger, null, 2)}\n`, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        ...OAUTH_CORS_HEADERS,
      },
    });
  } catch (error) {
    console.error('Ledger v2.0 export error:', error);
    return NextResponse.json(
      { message: 'Error exporting ledger v2.0' },
      { status: 500, headers: OAUTH_CORS_HEADERS }
    );
  }
}
