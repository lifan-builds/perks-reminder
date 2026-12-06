// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { OAUTH_CORS_HEADERS, oauthJsonResponse, revokeOAuthToken } from '@/lib/oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
  let token = '';
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  try {
    if (contentType.includes('application/json')) {
      const raw = (await request.json()) as { token?: unknown };
      if (typeof raw?.token === 'string') token = raw.token.trim();
    } else {
      const params = new URLSearchParams(await request.text());
      token = (params.get('token') || '').trim();
    }
  } catch {
    // RFC 7009 recommends returning 200 even for unknown tokens, 400 only for malformed syntax.
    return oauthJsonResponse({ error: 'invalid_request' }, 400);
  }

  if (token) {
    await revokeOAuthToken(token);
  }

  return oauthJsonResponse({ revoked: true }, 200);
}
