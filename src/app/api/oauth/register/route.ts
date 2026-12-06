// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  checkOAuthRegisterRateLimit,
  OAUTH_CORS_HEADERS,
  oauthJsonResponse,
  OAuthProtocolError,
  registerDynamicOAuthClient,
} from '@/lib/oauth';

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
  const rate = checkOAuthRegisterRateLimit(request);
  if (!rate.allowed) {
    return oauthJsonResponse(
      {
        error: 'slow_down',
        error_description: 'Too many dynamic client registrations. Try again shortly.',
      },
      429,
      rate.retryAfterSeconds ? { 'Retry-After': String(rate.retryAfterSeconds) } : undefined,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return oauthJsonResponse(
      { error: 'invalid_client_metadata', error_description: 'Request body must be valid JSON.' },
      400,
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return oauthJsonResponse(
      { error: 'invalid_client_metadata', error_description: 'Request body must be a JSON object.' },
      400,
    );
  }

  try {
    const client = await registerDynamicOAuthClient(body as Record<string, unknown>);
    return oauthJsonResponse(client, 201);
  } catch (error) {
    if (error instanceof OAuthProtocolError) {
      return oauthJsonResponse(
        { error: error.oauthError, error_description: error.message },
        error.statusCode,
      );
    }
    console.error('[oauth/register] Unexpected error:', error);
    return oauthJsonResponse(
      { error: 'server_error', error_description: 'Failed to register OAuth client.' },
      500,
    );
  }
}
