// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import NextAuth from 'next-auth';
import { authOptions } from '@/lib/auth';
import { SESSION_HINT_COOKIE } from '@/lib/session-cookie';

const nextAuthHandler = NextAuth(authOptions);

const SESSION_TOKEN_PATTERN = /(?:^|__Secure-)next-auth\.session-token(?:\.\d+)?=/;

function syncSessionHintCookie(request: Request, response: Response): Response {
  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  const sessionCookieHeader = setCookies.find((cookie) =>
    SESSION_TOKEN_PATTERN.test(cookie)
  );
  if (!sessionCookieHeader) {
    return response;
  }

  const isClearing =
    /(?:^|;\s*)(?:Max-Age=0|Expires=Thu,\s*01 Jan 1970)/i.test(sessionCookieHeader) ||
    /(?:^|__Secure-)next-auth\.session-token(?:\.\d+)?=(?:;|$)/.test(sessionCookieHeader);
  const isHttps =
    request.url.startsWith('https://') ||
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https';

  const hintParts = isClearing
    ? [`${SESSION_HINT_COOKIE}=`, 'Path=/', 'Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT', 'SameSite=Lax']
    : [`${SESSION_HINT_COOKIE}=1`, 'Path=/', 'SameSite=Lax'];
  if (isHttps) {
    hintParts.push('Secure');
  }

  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', hintParts.join('; '));

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handler(
  request: Request,
  context: { params: Promise<{ nextauth: string[] }> }
) {
  const response = await nextAuthHandler(request, context);
  if (response instanceof Response) {
    return syncSessionHintCookie(request, response);
  }
  return response;
}

export { handler as GET, handler as POST };
