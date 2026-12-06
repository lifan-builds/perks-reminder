// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  OAUTH_CORS_HEADERS,
  oauthJsonResponse,
  OAuthProtocolError,
  resolveOAuthIssuer,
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

function parseBasicAuth(request: Request): { clientId: string; clientSecret: string } | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Basic\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  try {
    const decoded = Buffer.from(match[1], 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return null;
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return null;
  }
}

async function readTokenParams(request: Request): Promise<Record<string, string>> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const raw = await request.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new OAuthProtocolError('invalid_request', 'Token request body must be a JSON object.');
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }

  const text = await request.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

export async function POST(request: Request) {
  let params: Record<string, string>;
  try {
    params = await readTokenParams(request);
  } catch (error) {
    if (error instanceof OAuthProtocolError) {
      return oauthJsonResponse(
        { error: error.oauthError, error_description: error.message },
        error.statusCode,
      );
    }
    return oauthJsonResponse(
      { error: 'invalid_request', error_description: 'Malformed token request body.' },
      400,
    );
  }

  const basic = parseBasicAuth(request);
  const clientId = basic?.clientId || params.client_id || '';
  const clientSecret = basic?.clientSecret || params.client_secret || null;
  const grantType = params.grant_type || '';
  const origin = resolveOAuthIssuer(request);

  try {
    if (grantType === 'authorization_code') {
      const code = params.code || '';
      const redirectUri = params.redirect_uri || '';
      const codeVerifier = params.code_verifier || '';

      if (!clientId || !code || !redirectUri || !codeVerifier) {
        throw new OAuthProtocolError(
          'invalid_request',
          'authorization_code grant requires client_id, code, redirect_uri, and code_verifier (PKCE).',
        );
      }

      const tokenResponse = await exchangeAuthorizationCode({
        code,
        clientId,
        clientSecret,
        redirectUri,
        codeVerifier,
        resource: params.resource || null,
        origin,
      });
      return oauthJsonResponse(tokenResponse, 200);
    }

    if (grantType === 'refresh_token') {
      const refreshToken = params.refresh_token || '';
      if (!refreshToken) {
        throw new OAuthProtocolError('invalid_request', 'refresh_token grant requires refresh_token.');
      }

      const tokenResponse = await exchangeRefreshToken({
        refreshToken,
        clientId: clientId || null,
        clientSecret,
      });
      return oauthJsonResponse(tokenResponse, 200);
    }

    throw new OAuthProtocolError(
      'unsupported_grant_type',
      'Supported grant_types: authorization_code, refresh_token.',
    );
  } catch (error) {
    if (error instanceof OAuthProtocolError) {
      return oauthJsonResponse(
        { error: error.oauthError, error_description: error.message },
        error.statusCode,
      );
    }
    console.error('[oauth/token] Unexpected error:', error);
    return oauthJsonResponse(
      { error: 'server_error', error_description: 'Failed to issue OAuth token.' },
      500,
    );
  }
}
