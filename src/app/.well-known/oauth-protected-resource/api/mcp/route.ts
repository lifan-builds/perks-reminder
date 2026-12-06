// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  buildProtectedResourceMetadata,
  OAUTH_CORS_HEADERS,
  resolveOAuthIssuer,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...OAUTH_CORS_HEADERS,
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export async function GET(request: Request) {
  const issuer = resolveOAuthIssuer(request);
  return new Response(JSON.stringify(buildProtectedResourceMetadata(issuer, '/api/mcp'), null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      ...OAUTH_CORS_HEADERS,
    },
  });
}
