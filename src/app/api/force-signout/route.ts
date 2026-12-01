// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextRequest, NextResponse } from 'next/server';
import { getRootDomain } from '@/lib/site';
import { SESSION_HINT_COOKIE } from '@/lib/session-cookie';

const TRUSTED_PRODUCTION_HOSTS = new Set([
  'perks-reminder.com',
  'www.perks-reminder.com',
  'loyalty.perks-reminder.com',
]);

const SESSION_COOKIE_NAMES = [
  '__Secure-next-auth.session-token',
  'next-auth.session-token',
  'authjs.session-token',
];

const NON_SESSION_COOKIE_NAMES = [
  '__Secure-next-auth.callback-url',
  'next-auth.callback-url',
  'authjs.callback-url',
  '__Host-next-auth.csrf-token',
  '__Secure-next-auth.csrf-token',
  'next-auth.csrf-token',
  'authjs.csrf-token',
  SESSION_HINT_COOKIE,
];

function getCookieNames(): string[] {
  const names = new Set<string>();

  for (const name of SESSION_COOKIE_NAMES) {
    names.add(name);
    for (let index = 0; index < 4; index += 1) {
      names.add(`${name}.${index}`);
    }
  }

  for (const name of NON_SESSION_COOKIE_NAMES) {
    names.add(name);
  }

  return Array.from(names);
}

function isExactLocalhostHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === 'loyalty.localhost';
}

function getSharedCookieDomain(hostname: string): string | undefined {
  const lower = hostname.toLowerCase();
  if (!TRUSTED_PRODUCTION_HOSTS.has(lower)) return undefined;
  const rootDomain = getRootDomain(lower);

  return rootDomain ? `.${rootDomain}` : undefined;
}

function getRequestOrigin(request: NextRequest): URL {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host') || request.nextUrl.host;
  const protocol =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? `${forwardedProto}:`
      : request.nextUrl.protocol;

  try {
    return new URL(`${protocol}//${host}`);
  } catch {
    return new URL(request.nextUrl.origin);
  }
}

function serializeExpiredCookie(
  name: string,
  domain: string | undefined,
  secure: boolean,
  httpOnly: boolean
): string {
  const parts = [
    `${name}=`,
    'Path=/',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Max-Age=0',
  ];

  if (domain) parts.push(`Domain=${domain}`);
  if (secure) parts.push('Secure');
  if (httpOnly) parts.push('HttpOnly');
  parts.push('SameSite=Lax');

  return parts.join('; ');
}

function getSafeCallbackUrl(rawCallbackUrl: string | null, requestOrigin: URL): URL {
  const fallback = new URL('/', requestOrigin);

  if (!rawCallbackUrl || rawCallbackUrl.includes('\\')) return fallback;

  try {
    const url = new URL(rawCallbackUrl, requestOrigin);
    if (url.username || url.password) return fallback;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return fallback;

    const urlHost = url.hostname.toLowerCase();
    const requestHost = requestOrigin.hostname.toLowerCase();
    const isSameOrigin = url.origin === requestOrigin.origin;
    const isTrustedProductionHost =
      requestOrigin.protocol === 'https:' &&
      url.protocol === 'https:' &&
      url.port === '' &&
      TRUSTED_PRODUCTION_HOSTS.has(urlHost) &&
      TRUSTED_PRODUCTION_HOSTS.has(requestHost);
    const isTrustedLocalhost =
      process.env.NODE_ENV !== 'production' &&
      isExactLocalhostHost(urlHost) &&
      isExactLocalhostHost(requestHost) &&
      !(requestOrigin.protocol === 'https:' && url.protocol === 'http:');

    if (isSameOrigin || isTrustedProductionHost || isTrustedLocalhost) {
      return url;
    }
  } catch {
    // Fall through to the safe fallback.
  }

  return fallback;
}

export function GET() {
  return NextResponse.json(
    { error: 'Method not allowed' },
    {
      status: 405,
      headers: {
        Allow: 'POST',
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const requestOrigin = getRequestOrigin(request);
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return NextResponse.json(
      { error: 'Cross-site sign-out rejected' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const origin = request.headers.get('origin');
  if (!origin || origin !== requestOrigin.origin) {
    return NextResponse.json(
      { error: 'Invalid sign-out origin' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawCallbackUrl = request.nextUrl.searchParams.get('callbackUrl');
  let step = request.nextUrl.searchParams.get('step');
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const body = await request.json();
      if (body && typeof body === 'object') {
        if (typeof body.callbackUrl === 'string') rawCallbackUrl = body.callbackUrl;
        if (typeof body.step === 'string') step = body.step;
      }
    } catch {
      // Fall back to query params / safe defaults.
    }
  } else if (contentType.includes('application/x-www-form-urlencoded')) {
    try {
      const form = await request.formData();
      const formCallback = form.get('callbackUrl');
      const formStep = form.get('step');
      if (typeof formCallback === 'string') rawCallbackUrl = formCallback;
      if (typeof formStep === 'string') step = formStep;
    } catch {
      // Fall back to query params / safe defaults.
    }
  }

  const callbackUrl = getSafeCallbackUrl(rawCallbackUrl, requestOrigin);
  const sharedCookieDomain = getSharedCookieDomain(requestOrigin.hostname);
  const isDomainClearStep = step === 'domain';
  const nextStep = sharedCookieDomain && !isDomainClearStep ? 'domain' : null;
  const response = NextResponse.json(
    {
      ok: true,
      callbackUrl: callbackUrl.toString(),
      nextStep,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  const domains = isDomainClearStep && sharedCookieDomain ? [sharedCookieDomain] : [undefined];
  const isSecure = requestOrigin.protocol === 'https:';

  for (const name of getCookieNames()) {
    for (const domain of domains) {
      if (name.startsWith('__Host-') && domain) continue;

      response.headers.append(
        'Set-Cookie',
        serializeExpiredCookie(
          name,
          domain,
          isSecure,
          name.includes('session-token')
        )
      );
    }
  }

  return response;
}
