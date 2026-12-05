// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { hasSessionCookie, SESSION_HINT_COOKIE } from '@/lib/session-cookie';

/** Client-rendered card pages that only fetch the signed-in user's data. */
const SIGNED_IN_CARD_PATHS = new Set(['/cards', '/cards/new']);

function redirectToSignin(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = '/auth/signin';
  url.searchParams.set('callbackUrl', request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

function withSessionHintCookie(request: NextRequest, response: NextResponse): NextResponse {
  const signedIn = hasSessionCookie(request);
  const currentHint = request.cookies.get(SESSION_HINT_COOKIE)?.value;
  if (signedIn && currentHint !== '1') {
    response.cookies.set(SESSION_HINT_COOKIE, '1', {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
    });
  } else if (!signedIn && currentHint !== undefined) {
    response.cookies.delete(SESSION_HINT_COOKIE);
  }
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (SIGNED_IN_CARD_PATHS.has(pathname) && !hasSessionCookie(request)) {
    return withSessionHintCookie(request, redirectToSignin(request));
  }

  if (pathname === '/' && !hasSessionCookie(request)) {
    const url = request.nextUrl.clone();
    url.pathname = '/landing';
    return withSessionHintCookie(request, NextResponse.rewrite(url));
  }

  return withSessionHintCookie(request, NextResponse.next());
}

export const config = {
  // Next.js requires static literals in config.matcher. Only invoke middleware
  // for one-time session-hint cookie sync; anonymous /, /cards, and public pages
  // route via next.config.ts / CDN.
  matcher: [
    {
      source:
        '/((?!_next/static|_next/image|favicon\\.png|favicon\\.ico|robots\\.txt|images/|icons/|api/).*)',
      has: [{ type: 'cookie', key: '__Secure-next-auth.session-token' }],
      missing: [{ type: 'cookie', key: 'pr_has_session', value: '1' }],
    },
    {
      source:
        '/((?!_next/static|_next/image|favicon\\.png|favicon\\.ico|robots\\.txt|images/|icons/|api/).*)',
      has: [{ type: 'cookie', key: 'next-auth.session-token' }],
      missing: [{ type: 'cookie', key: 'pr_has_session', value: '1' }],
    },
    {
      source:
        '/((?!_next/static|_next/image|favicon\\.png|favicon\\.ico|robots\\.txt|images/|icons/|api/).*)',
      has: [{ type: 'cookie', key: 'pr_has_session' }],
      missing: [
        { type: 'cookie', key: '__Secure-next-auth.session-token' },
        { type: 'cookie', key: 'next-auth.session-token' },
      ],
    },
  ],
};
