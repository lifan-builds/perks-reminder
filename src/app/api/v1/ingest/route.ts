// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { revalidatePath } from 'next/cache';
import {
  getDefaultCatalogIndex,
  ingestBenefitStatus,
  IngestBenefitStatusInputSchema,
  isPerksCoreError,
  PerksErrorCode,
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

const MAX_INGEST_BYTES = 2 * 1024 * 1024; // 2 MiB
const AUTH_REQUIRED_DESCRIPTION =
  'Authentication with ledger:write scope is required. Connect via OAuth 2.1 or pass a Bearer Personal Access Token.';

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

export async function POST(request: Request) {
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
    !auth.scopes.includes('ledger:write') &&
    !auth.scopes.includes('mcp:tools')
  ) {
    const issuer = resolveOAuthIssuer(request);
    const description = 'Token requires ledger:write or mcp:tools scope.';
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

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_INGEST_BYTES) {
      return oauthJsonResponse(
        {
          error: {
            code: PerksErrorCode.VALIDATION_ERROR,
            message: 'Request body exceeds the 2 MiB ingest size limit.',
          },
        },
        413
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return oauthJsonResponse(
      {
        error: {
          code: PerksErrorCode.VALIDATION_ERROR,
          message: 'Failed to read request body.',
        },
      },
      400
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_INGEST_BYTES) {
    return oauthJsonResponse(
      {
        error: {
          code: PerksErrorCode.VALIDATION_ERROR,
          message: 'Request body exceeds the 2 MiB ingest size limit.',
        },
      },
      413
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return oauthJsonResponse(
      {
        error: {
          code: PerksErrorCode.VALIDATION_ERROR,
          message: 'Request body must be valid JSON.',
        },
      },
      400
    );
  }

  const parsed = IngestBenefitStatusInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return oauthJsonResponse(
      {
        error: {
          code: PerksErrorCode.VALIDATION_ERROR,
          message: parsed.error.issues[0]?.message ?? 'Invalid ingest_benefit_status payload.',
          details: { issues: parsed.error.issues },
        },
      },
      400
    );
  }

  try {
    const repo = new PrismaLedgerRepository(prisma, auth.userId);
    const catalog = getDefaultCatalogIndex();
    const result = await ingestBenefitStatus(repo, catalog, {
      cards: parsed.data.cards,
      statementText: parsed.data.statementText,
      statementLines: parsed.data.statementLines,
      createMissingCards: parsed.data.createMissingCards,
      dryRun: parsed.data.dryRun,
      expectedRevision: parsed.data.expectedRevision,
      idempotencyKey: parsed.data.idempotencyKey,
      audit: {
        actor: 'agent',
        clientName: auth.clientName,
        toolName: 'ingest_benefit_status',
        ...(parsed.data.idempotencyKey ? { idempotencyKey: parsed.data.idempotencyKey } : {}),
      },
    });
    if (result.applied) {
      try {
        revalidatePath('/benefits');
        revalidatePath('/cards');
        revalidatePath('/cards/calendar');
        revalidatePath('/settings/benefit-tracking');
      } catch {
        // Outside Next.js request lifecycle in direct unit tests.
      }
    }
    return oauthJsonResponse(result, 200);
  } catch (error) {
    if (isPerksCoreError(error)) {
      return oauthJsonResponse(
        { error: error.toPayload() },
        perksErrorHttpStatus(error.code)
      );
    }
    console.error('[api/v1/ingest] Unexpected error:', error);
    return oauthJsonResponse(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to ingest benefit status.',
        },
      },
      500
    );
  }
}
