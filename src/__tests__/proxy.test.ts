// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextRequest } from 'next/server';
import { config as proxyConfig, proxy } from '../proxy';

function requestFor(url: string): NextRequest {
  return new NextRequest(url, {
    headers: {
      host: new URL(url).host,
    },
  });
}

describe('proxy', () => {
  it.each(['/cards', '/cards/new'])('sends anonymous visitors on %s to sign-in instead of a 401 fetch', (path) => {
    const response = proxy(requestFor(`https://www.perks-reminder.com${path}`));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      `https://www.perks-reminder.com/auth/signin?callbackUrl=${encodeURIComponent(path)}`
    );
  });

  it('keeps public legal and landing paths open', () => {
    for (const path of ['/landing', '/privacy', '/terms']) {
      expect(proxy(requestFor(`https://www.perks-reminder.com${path}`)).headers.get('location') ?? null).toBeNull();
    }
  });

  it('rewrites anonymous / to the static /landing route while passing signed-in / through', () => {
    const anonymous = proxy(requestFor('https://www.perks-reminder.com/'));
    expect(anonymous.headers.get('x-middleware-rewrite')).toBe('https://www.perks-reminder.com/landing');
    expect(anonymous.cookies.get('pr_has_session')).toBeUndefined();

    const signedIn = proxy(new NextRequest('https://www.perks-reminder.com/', {
      headers: {
        host: 'www.perks-reminder.com',
        cookie: 'next-auth.session-token=fake-token',
      },
    }));
    expect(signedIn.headers.get('x-middleware-rewrite') ?? null).toBeNull();
    expect(signedIn.cookies.get('pr_has_session')?.value).toBe('1');
  });

  it('scopes proxy matcher rules with cookie predicates to avoid running on public traffic', () => {
    expect(proxyConfig.matcher.length).toBeGreaterThan(0);
    for (const rule of proxyConfig.matcher) {
      expect(typeof rule).toBe('object');
      expect((rule.has?.length ?? 0) + (rule.missing?.length ?? 0)).toBeGreaterThan(0);
    }
  });
});
