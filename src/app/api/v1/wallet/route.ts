// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  getDefaultCatalogIndex,
  getWalletSummary,
  isPerksCoreError,
  PerksErrorCode,
  type WalletStatusFilter,
} from '@perks-reminder/core';
import {
  buildWwwAuthenticateHeader,
  OAUTH_CORS_HEADERS,
  oauthJsonResponse,
  resolveOAuthIssuer,
  resolveRemoteMcpAuth,
} from '@/lib/oauth';
import { prisma } from '@/lib/prisma';
import { PrismaLedgerRepository } from '@/lib/prisma-ledger-repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_STATUS_FILTERS = new Set<WalletStatusFilter>(['open', 'completed', 'ignored', 'all']);
const AUTH_REQUIRED_DESCRIPTION =
  'Authentication required. Connect via OAuth 2.1 or pass a Bearer Personal Access Token.';

function perksErrorHttpStatus(code: PerksErrorCode): number {
  switch (code) {
    case PerksErrorCode.NOT_FOUND:
      return 404;
    case PerksErrorCode.CONFLICT_REVISION:
    case PerksErrorCode.AMBIGUOUS_CARD:
    case PerksErrorCode.AMBIGUOUS_BENEFIT:
      return 409;
    case PerksErrorCode.VALIDATION_ERROR:
    default:
      return 400;
  }
}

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
  const auth = await resolveRemoteMcpAuth(request);
  if (!auth) {
    const issuer = resolveOAuthIssuer(request);
    return oauthJsonResponse(
      {
        error: 'invalid_token',
        error_description: AUTH_REQUIRED_DESCRIPTION,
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

  if (
    auth.scopes.length > 0 &&
    !auth.scopes.includes('ledger:read') &&
    !auth.scopes.includes('mcp:tools')
  ) {
    const issuer = resolveOAuthIssuer(request);
    const description = 'Token requires ledger:read or mcp:tools scope.';
    return oauthJsonResponse(
      {
        error: 'insufficient_scope',
        error_description: description,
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

  const { searchParams } = new URL(request.url);
  const rawExpiring = searchParams.get('expiringWithinDays');
  let expiringWithinDays: number | undefined;
  if (rawExpiring !== null && rawExpiring.trim() !== '') {
    if (!/^\d+$/.test(rawExpiring.trim())) {
      return oauthJsonResponse(
        {
          error: {
            code: PerksErrorCode.VALIDATION_ERROR,
            message: 'expiringWithinDays must be a non-negative integer.',
          },
        },
        400
      );
    }
    expiringWithinDays = Number.parseInt(rawExpiring.trim(), 10);
  }

  const rawStatus = searchParams.get('status')?.trim();
  let status: WalletStatusFilter | undefined;
  if (rawStatus) {
    if (!ALLOWED_STATUS_FILTERS.has(rawStatus as WalletStatusFilter)) {
      return oauthJsonResponse(
        {
          error: {
            code: PerksErrorCode.VALIDATION_ERROR,
            message: 'status must be one of: open, completed, ignored, all.',
          },
        },
        400
      );
    }
    status = rawStatus as WalletStatusFilter;
  }

  const playerLabel = searchParams.get('playerLabel')?.trim() || undefined;
  const cardId = searchParams.get('cardId')?.trim() || undefined;

  try {
    const repo = new PrismaLedgerRepository(prisma, auth.userId);
    const catalog = getDefaultCatalogIndex();
    const summary = await getWalletSummary(repo, catalog, {
      expiringWithinDays,
      playerLabel,
      cardId,
      status,
    });
    return oauthJsonResponse(summary, 200);
  } catch (error) {
    if (isPerksCoreError(error)) {
      return oauthJsonResponse(
        { error: error.toPayload() },
        perksErrorHttpStatus(error.code)
      );
    }
    console.error('[api/v1/wallet] Unexpected error:', error);
    return oauthJsonResponse(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to load wallet summary.',
        },
      },
      500
    );
  }
}
