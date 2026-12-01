// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { GET, POST } from '../route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: ResponseInit) => {
      return new Response(JSON.stringify(data), init);
    },
  },
}));

function makePostRequest(
  url: string,
  options: {
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  } = {}
) {
  const parsed = new URL(url);
  const rawHeaders: Record<string, string> = {
    host: parsed.host,
    origin: parsed.origin,
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
    ...options.headers,
  };
  const headerMap = new Map<string, string>(
    Object.entries(rawHeaders).map(([k, v]) => [k.toLowerCase(), v])
  );
  return {
    url,
    nextUrl: parsed,
    headers: {
      get: (name: string) => headerMap.get(name.toLowerCase()) ?? null,
      delete: (name: string) => headerMap.delete(name.toLowerCase()),
    },
    json: async () => options.body ?? {},
    formData: async () => new FormData(),
  } as never;
}

describe('/api/force-signout', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    Object.defineProperty(process.env, 'NODE_ENV', {
      value: originalNodeEnv,
      configurable: true,
    });
  });

  it('rejects unguarded GET requests with 405 and emits no Set-Cookie headers', async () => {
    const response = GET();
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
    expect(response.headers.get('set-cookie')).toBeUndefined();
  });

  it.each<[string, Record<string, string>]>([
    ['cross-site sec-fetch-site', { 'sec-fetch-site': 'cross-site' }],
    ['same-site sec-fetch-site', { 'sec-fetch-site': 'same-site' }],
    ['mismatched origin', { origin: 'https://evil.example' }],
    ['missing origin', { origin: '' }],
  ])('rejects CSRF POST attempt (%s) without clearing cookies', async (_, overrides) => {
    const headers: Record<string, string> = { ...overrides };
    const req = makePostRequest('https://www.perks-reminder.com/api/force-signout', { headers });
    if (overrides.origin === '') {
      (req as { headers: { delete: (name: string) => void } }).headers.delete('origin');
    }

    const response = await POST(req);
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeUndefined();
  });

  it('clears host-only cookies first on production and signals the domain step', async () => {
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });
    const response = await POST(
      makePostRequest('https://www.perks-reminder.com/api/force-signout', {
        body: { callbackUrl: 'https://loyalty.perks-reminder.com/' },
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      callbackUrl: 'https://loyalty.perks-reminder.com/',
      nextStep: 'domain',
    });
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('__Secure-next-auth.session-token=');
    expect(setCookie).toContain('Secure');
    expect(setCookie).not.toContain('Domain=.perks-reminder.com');

    const domainResponse = await POST(
      makePostRequest('https://www.perks-reminder.com/api/force-signout', {
        body: { callbackUrl: '/', step: 'domain' },
      })
    );
    expect(domainResponse.status).toBe(200);
    expect(await domainResponse.json()).toEqual({
      ok: true,
      callbackUrl: 'https://www.perks-reminder.com/',
      nextStep: null,
    });
    const domainCookies = domainResponse.headers.get('set-cookie') ?? '';
    expect(domainCookies).toContain('Domain=.perks-reminder.com');
  });

  it('rejects http:// downgrade and localhost-substring spoofing callbacks', async () => {
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });
    for (const badCallback of [
      'http://www.perks-reminder.com/',
      'http://loyalty.perks-reminder.com/',
      'https://evil.perks-reminder.com/',
      'https://localhost.evil.com/',
      'https://evil-localhost.com/',
      'https://user:pass@www.perks-reminder.com/',
      '//evil.example/phish',
      '/\\evil.example',
      'javascript:alert(1)',
    ]) {
      const response = await POST(
        makePostRequest('https://www.perks-reminder.com/api/force-signout', {
          body: { callbackUrl: badCallback },
        })
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        ok: true,
        callbackUrl: 'https://www.perks-reminder.com/',
      });
    }
  });

  it('allows exact localhost and loyalty.localhost in non-production while rejecting spoofed localhost hosts', async () => {
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'test', configurable: true });

    const allowed = await POST(
      makePostRequest('http://localhost:3000/api/force-signout', {
        body: { callbackUrl: 'http://loyalty.localhost:3000/' },
      })
    );
    expect(await allowed.json()).toEqual({
      ok: true,
      callbackUrl: 'http://loyalty.localhost:3000/',
      nextStep: null,
    });

    for (const spoofed of [
      'http://evil-localhost.com/',
      'http://localhost.attacker.example/',
      'http://sub.localhost/',
    ]) {
      const rejected = await POST(
        makePostRequest('http://localhost:3000/api/force-signout', {
          body: { callbackUrl: spoofed },
        })
      );
      expect(await rejected.json()).toEqual({
        ok: true,
        callbackUrl: 'http://localhost:3000/',
        nextStep: null,
      });
    }
  });

  it('rejects https to http downgrade on localhost as well', async () => {
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'test', configurable: true });
    const response = await POST(
      makePostRequest('https://localhost:3000/api/force-signout', {
        body: { callbackUrl: 'http://loyalty.localhost:3000/' },
      })
    );
    expect(await response.json()).toEqual({
      ok: true,
      callbackUrl: 'https://localhost:3000/',
      nextStep: null,
    });
  });

  it('uses x-forwarded-proto and x-forwarded-host behind a TLS proxy', async () => {
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });
    const response = await POST(
      makePostRequest('http://0.0.0.0:10000/api/force-signout', {
        headers: {
          host: 'www.perks-reminder.com',
          'x-forwarded-proto': 'https',
          origin: 'https://www.perks-reminder.com',
        },
        body: { callbackUrl: '/' },
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      callbackUrl: 'https://www.perks-reminder.com/',
      nextStep: 'domain',
    });
    expect(response.headers.get('set-cookie')).toContain('Secure');
  });
});
