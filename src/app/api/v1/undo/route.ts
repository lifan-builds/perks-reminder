// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  isPerksCoreError,
  PerksErrorCode,
  undoOrListAuditEntries,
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

const AUTH_REQUIRED_DESCRIPTION =
  'Authentication with ledger:write scope is required. Connect via OAuth 2.1 or pass a Bearer Personal Access Token.';

const UndoRequestSchema = z.object({
  auditId: z.string().min(1).optional(),
  listRecentLimit: z.number().int().min(1).max(500).optional(),
});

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

  let rawBody: unknown = {};
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      rawBody = JSON.parse(rawText);
    }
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

  const parsed = UndoRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return oauthJsonResponse(
      {
        error: {
          code: PerksErrorCode.VALIDATION_ERROR,
          message: parsed.error.issues[0]?.message ?? 'Invalid undo request payload.',
          details: { issues: parsed.error.issues },
        },
      },
      400
    );
  }

  try {
    const repo = new PrismaLedgerRepository(prisma, auth.userId);
    const result = await undoOrListAuditEntries(repo, {
      auditId: parsed.data.auditId,
      listRecentLimit: parsed.data.listRecentLimit,
      audit: {
        actor: 'agent',
        clientName: auth.clientName,
        toolName: 'undo_audit_entry',
      },
    });
    if (parsed.data.auditId) {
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
    console.error('[api/v1/undo] Unexpected error:', error);
    return oauthJsonResponse(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to process undo request.',
        },
      },
      500
    );
  }
}
