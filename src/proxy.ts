// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { hasSessionCookie, SESSION_HINT_COOKIE } from '@/lib/session-cookie';

/** Client-rendered card pages that only fetch the signed-in user's data. */
const SIGNED_IN_CARD_PATHS = new Set(['/cards', '/cards/new']);

/** Public entry paths that negotiate text/markdown via Accept header. */
const MARKDOWN_NEGOTIATED_PATHS = new Set(['/', '/landing']);

interface ParsedMediaRange {
  type: string;
  q: number;
}

function parseAcceptHeader(acceptHeader: string): ParsedMediaRange[] {
  const ranges: ParsedMediaRange[] = [];

  for (const rawPart of acceptHeader.split(',')) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;

    const segments = trimmed.split(';').map((segment) => segment.trim());
    const type = segments[0]?.toLowerCase();
    if (!type) continue;

    let q = 1;
    let valid = true;

    for (const param of segments.slice(1)) {
      const eqIndex = param.indexOf('=');
      if (eqIndex === -1) continue;
      const key = param.slice(0, eqIndex).trim().toLowerCase();
      if (key !== 'q') continue;

      const rawValue = param.slice(eqIndex + 1).trim();
      if (rawValue.length === 0) {
        valid = false;
        break;
      }

      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
        valid = false;
        break;
      }
      q = parsed;
    }

    if (valid) {
      ranges.push({ type, q });
    }
  }

  return ranges;
}

/**
 * Returns true only when the client explicitly requests `text/markdown` with a
 * positive quality factor that beats `text/html` (or matches a less specific
 * wildcard fallback per RFC 9110 specificity rules).
 */
export function prefersMarkdown(acceptHeader: string | null): boolean {
  if (!acceptHeader) return false;
  const ranges = parseAcceptHeader(acceptHeader);

  let markdownQ: number | null = null;
  let explicitHtmlQ: number | null = null;
  let textWildcardQ: number | null = null;
  let anyWildcardQ: number | null = null;

  for (const { type, q } of ranges) {
    if (type === 'text/markdown') {
      markdownQ = markdownQ === null ? q : Math.max(markdownQ, q);
    } else if (type === 'text/html') {
      explicitHtmlQ = explicitHtmlQ === null ? q : Math.max(explicitHtmlQ, q);
    } else if (type === 'text/*') {
      textWildcardQ = textWildcardQ === null ? q : Math.max(textWildcardQ, q);
    } else if (type === '*/*') {
      anyWildcardQ = anyWildcardQ === null ? q : Math.max(anyWildcardQ, q);
    }
  }

  if (markdownQ === null || markdownQ <= 0) {
    return false;
  }

  if (explicitHtmlQ !== null) {
    return markdownQ > explicitHtmlQ;
  }

  const fallbackHtmlQ = textWildcardQ ?? anyWildcardQ ?? 0;
  return markdownQ >= fallbackHtmlQ;
}

function redirectToSignin(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = '/auth/signin';
  url.searchParams.set('callbackUrl', request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

function withVaryAccept(response: NextResponse): NextResponse {
  const existing = response.headers.get('vary') ?? response.headers.get('Vary');
  if (!existing) {
    response.headers.set('vary', 'Accept');
    return response;
  }

  const tokens = existing
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  if (!tokens.includes('accept')) {
    response.headers.set('vary', `${existing}, Accept`);
  }
  return response;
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

  if (MARKDOWN_NEGOTIATED_PATHS.has(pathname)) {
    const isReadMethod = request.method === 'GET' || request.method === 'HEAD';
    if (isReadMethod && prefersMarkdown(request.headers.get('accept'))) {
      const url = request.nextUrl.clone();
      url.pathname = '/api/agent-markdown';
      return withVaryAccept(withSessionHintCookie(request, NextResponse.rewrite(url)));
    }

    if (pathname === '/' && !hasSessionCookie(request)) {
      const url = request.nextUrl.clone();
      url.pathname = '/landing';
      return withVaryAccept(withSessionHintCookie(request, NextResponse.rewrite(url)));
    }

    return withVaryAccept(withSessionHintCookie(request, NextResponse.next()));
  }

  return withSessionHintCookie(request, NextResponse.next());
}

export const config = {
  // Next.js requires static literals in config.matcher. Match / and /landing for
  // Accept: text/markdown negotiation and Vary: Accept cache separation, and
  // keep all catch-all rules scoped to one-time session-hint cookie sync.
  matcher: [
    { source: '/' },
    { source: '/landing' },
    {
      source:
        '/((?!_next/static|_next/image|favicon\\.png|favicon\\.ico|robots\\.txt|images/|icons/|api/|mcp|\\.well-known/).*)',
      has: [{ type: 'cookie', key: '__Secure-next-auth.session-token' }],
      missing: [{ type: 'cookie', key: 'pr_has_session', value: '1' }],
    },
    {
      source:
        '/((?!_next/static|_next/image|favicon\\.png|favicon\\.ico|robots\\.txt|images/|icons/|api/|mcp|\\.well-known/).*)',
      has: [{ type: 'cookie', key: 'next-auth.session-token' }],
      missing: [{ type: 'cookie', key: 'pr_has_session', value: '1' }],
    },
    {
      source:
        '/((?!_next/static|_next/image|favicon\\.png|favicon\\.ico|robots\\.txt|images/|icons/|api/|mcp|\\.well-known/).*)',
      has: [{ type: 'cookie', key: 'pr_has_session' }],
      missing: [
        { type: 'cookie', key: '__Secure-next-auth.session-token' },
        { type: 'cookie', key: 'next-auth.session-token' },
      ],
    },
  ],
};
