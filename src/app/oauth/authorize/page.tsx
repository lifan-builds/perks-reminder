// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  isValidCodeChallenge,
  normalizeOAuthScopes,
  normalizeResourceIndicator,
  resolveOAuthIssuer,
} from '@/lib/oauth';
import OAuthAuthorizeClient, { type OAuthAuthorizeView } from './OAuthAuthorizeClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Connect AI Assistant',
  description: 'Authorize a cloud AI assistant to connect with Perks Reminder via Remote MCP.',
  robots: { index: false, follow: false },
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function firstParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0].trim();
  return '';
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const responseType = firstParam(params, 'response_type');
  const clientId = firstParam(params, 'client_id');
  const redirectUri = firstParam(params, 'redirect_uri');
  const codeChallenge = firstParam(params, 'code_challenge');
  const codeChallengeMethod = firstParam(params, 'code_challenge_method') || 'S256';
  const state = firstParam(params, 'state') || null;
  const rawScope = firstParam(params, 'scope');
  const rawResource = firstParam(params, 'resource');

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (typeof v === 'string' && v.length > 0) {
      query.set(key, v);
    }
  }
  const currentCallbackUrl = `/oauth/authorize${query.toString() ? `?${query.toString()}` : ''}`;

  let view: OAuthAuthorizeView;

  if (responseType !== 'code') {
    view = {
      kind: 'error',
      title: 'Unsupported OAuth request',
      message: 'Only response_type=code (OAuth 2.1 Authorization Code + PKCE) is supported.',
    };
  } else if (!clientId || !redirectUri) {
    view = {
      kind: 'error',
      title: 'Missing client details',
      message: 'This authorization link is missing required client_id or redirect_uri parameters.',
    };
  } else if (codeChallengeMethod !== 'S256' || !isValidCodeChallenge(codeChallenge)) {
    view = {
      kind: 'error',
      title: 'PKCE verification required',
      message: 'Perks Reminder requires OAuth 2.1 PKCE with code_challenge_method=S256.',
    };
  } else {
    const reqHeaders = await headers();
    const hostHeader = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host');
    const protoHeader = reqHeaders.get('x-forwarded-proto') || (hostHeader?.startsWith('localhost') || hostHeader?.startsWith('127.0.0.1') ? 'http' : 'https');
    const headerRequest = hostHeader
      ? new Request(`${protoHeader}://${hostHeader}/oauth/authorize`)
      : undefined;
    const issuer = resolveOAuthIssuer(headerRequest);
    const resource = normalizeResourceIndicator(rawResource || null, issuer);
    const client = await prisma.oAuthClient.findUnique({
      where: { clientId },
    });

    if (!client) {
      view = {
        kind: 'error',
        title: 'Unknown AI client',
        message: 'This client_id is not registered. Ask your AI client to re-register via OAuth discovery.',
      };
    } else if (!client.redirectUris.includes(redirectUri)) {
      view = {
        kind: 'error',
        title: 'Unrecognized redirect URL',
        message: 'The requested redirect_uri does not match this registered client.',
      };
    } else if (!resource) {
      view = {
        kind: 'error',
        title: 'Invalid resource target',
        message: 'The requested OAuth resource does not match Perks Reminder Remote MCP.',
      };
    } else {
      let redirectHost = redirectUri;
      try {
        const parsed = new URL(redirectUri);
        redirectHost =
          parsed.protocol === 'https:' || parsed.protocol === 'http:'
            ? parsed.host
            : `${parsed.protocol}//${parsed.host || parsed.pathname}`;
      } catch {
        // keep full string fallback
      }
      view = {
        kind: 'consent',
        clientId: client.clientId,
        clientName: client.clientName,
        redirectUri,
        redirectHost,
        codeChallenge,
        state,
        scope: normalizeOAuthScopes(rawScope),
        resource,
      };
    }
  }

  const session = await getServerSession(authOptions);
  const signedInUser = session?.user?.id
    ? {
        email: session.user.email ?? 'Signed-in account',
        name: session.user.name ?? null,
      }
    : null;

  return (
    <OAuthAuthorizeClient
      view={view}
      signedInUser={signedInUser}
      currentCallbackUrl={currentCallbackUrl}
    />
  );
}
