// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { NO_STORE_HEADERS } from '@/lib/cli-auth';
import {
  createOAuthAuthorizationCode,
  isValidCodeChallenge,
  normalizeOAuthScopes,
  normalizeResourceIndicator,
  resolveOAuthIssuer,
} from '@/lib/oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
    });
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return new Response(JSON.stringify({ error: 'Invalid request body' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
      });
    }
    body = raw as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
    });
  }

  const decision = body.decision === 'deny' ? 'deny' : 'approve';
  const clientId = typeof body.clientId === 'string' ? body.clientId.trim() : '';
  const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri.trim() : '';
  const codeChallenge = typeof body.codeChallenge === 'string' ? body.codeChallenge.trim() : '';
  const state = typeof body.state === 'string' ? body.state : null;
  const scope = normalizeOAuthScopes(body.scope);
  const issuer = resolveOAuthIssuer(request);
  const resource = normalizeResourceIndicator(
    typeof body.resource === 'string' ? body.resource : null,
    issuer,
  );

  if (!clientId || !redirectUri) {
    return new Response(JSON.stringify({ error: 'Missing clientId or redirectUri' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
    });
  }

  const client = await prisma.oAuthClient.findUnique({ where: { clientId } });
  if (!client || !client.redirectUris.includes(redirectUri)) {
    return new Response(
      JSON.stringify({ error: 'Unknown OAuth client or unregistered redirect_uri' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
      },
    );
  }

  const target = new URL(redirectUri);

  if (decision === 'deny') {
    target.searchParams.set('error', 'access_denied');
    target.searchParams.set('error_description', 'The user declined to authorize this agent.');
    if (state) target.searchParams.set('state', state);
    return new Response(JSON.stringify({ redirectTo: target.toString() }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
    });
  }

  if (!isValidCodeChallenge(codeChallenge)) {
    return new Response(JSON.stringify({ error: 'Invalid PKCE code_challenge' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
    });
  }

  if (!resource) {
    return new Response(JSON.stringify({ error: 'Invalid resource indicator' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
    });
  }

  const code = await createOAuthAuthorizationCode({
    clientId: client.clientId,
    userId: session.user.id,
    redirectUri,
    codeChallenge,
    scope,
    resource,
  });

  target.searchParams.set('code', code);
  if (state) target.searchParams.set('state', state);

  return new Response(JSON.stringify({ redirectTo: target.toString() }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...NO_STORE_HEADERS },
  });
}
