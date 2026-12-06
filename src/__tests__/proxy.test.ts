// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextRequest } from 'next/server';
import { config as proxyConfig, prefersMarkdown, proxy } from '../proxy';
import { GET as getAgentMarkdown, HEAD as headAgentMarkdown } from '@/app/api/agent-markdown/route';

function requestFor(
  url: string,
  options: { accept?: string; cookie?: string; method?: string } = {}
): NextRequest {
  const headers: Record<string, string> = {
    host: new URL(url).host,
  };
  if (options.accept !== undefined) {
    headers.accept = options.accept;
  }
  if (options.cookie !== undefined) {
    headers.cookie = options.cookie;
  }
  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
  });
}

describe('prefersMarkdown', () => {
  it('returns true when text/markdown is explicitly preferred over text/html', () => {
    expect(prefersMarkdown('text/markdown')).toBe(true);
    expect(prefersMarkdown('text/markdown; charset=utf-8')).toBe(true);
    expect(prefersMarkdown('text/markdown, text/html;q=0.9')).toBe(true);
    expect(prefersMarkdown('text/markdown;q=0.9, text/html;q=0.8')).toBe(true);
    expect(prefersMarkdown('text/markdown;q=1.0, text/html;q=0.8, */*;q=0.1')).toBe(true);
    expect(prefersMarkdown('text/markdown, */*;q=0.5')).toBe(true);
    expect(prefersMarkdown('text/markdown, */*')).toBe(true);
    expect(prefersMarkdown('text/markdown, text/*')).toBe(true);
    expect(prefersMarkdown('text/markdown;q=0.5, text/html;q=0')).toBe(true);
    expect(prefersMarkdown('text/markdown; charset=utf-8; q=0.9, text/html; q=0.5')).toBe(true);
  });

  it('returns false for standard browser headers, wildcards, ties, and lower or invalid q-values', () => {
    expect(prefersMarkdown(null)).toBe(false);
    expect(prefersMarkdown('')).toBe(false);
    expect(prefersMarkdown('*/*')).toBe(false);
    expect(prefersMarkdown('text/*')).toBe(false);
    expect(prefersMarkdown('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')).toBe(false);
    expect(prefersMarkdown('text/html, text/markdown;q=0.9')).toBe(false);
    expect(prefersMarkdown('text/html, text/markdown')).toBe(false);
    expect(prefersMarkdown('text/markdown, text/html')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=0.8, text/html;q=0.8')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=0.5, */*;q=0.8')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=0.5, text/*;q=0.8')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=0')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=invalid')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=1.5')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=')).toBe(false);
  });
});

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

  it('rewrites anonymous / to the static /landing route and sets Vary: Accept on HTML responses', () => {
    const anonymous = proxy(
      requestFor('https://www.perks-reminder.com/', {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      })
    );
    expect(anonymous.headers.get('x-middleware-rewrite')).toBe('https://www.perks-reminder.com/landing');
    expect(anonymous.headers.get('vary')).toBe('Accept');
    expect(anonymous.cookies.get('pr_has_session')).toBeUndefined();

    const landing = proxy(
      requestFor('https://www.perks-reminder.com/landing', {
        accept: 'text/html,*/*;q=0.8',
      })
    );
    expect(landing.headers.get('x-middleware-rewrite') ?? null).toBeNull();
    expect(landing.headers.get('vary')).toBe('Accept');

    const signedIn = proxy(
      requestFor('https://www.perks-reminder.com/', {
        accept: 'text/html,*/*;q=0.8',
        cookie: 'next-auth.session-token=fake-token',
      })
    );
    expect(signedIn.headers.get('x-middleware-rewrite') ?? null).toBeNull();
    expect(signedIn.headers.get('vary')).toBe('Accept');
    expect(signedIn.cookies.get('pr_has_session')?.value).toBe('1');
  });

  it.each(['/', '/landing'])(
    'rewrites %s to /api/agent-markdown when Accept explicitly prefers text/markdown',
    (path) => {
      const response = proxy(
        requestFor(`https://www.perks-reminder.com${path}`, {
          accept: 'text/markdown, text/html;q=0.9',
        })
      );
      expect(response.headers.get('x-middleware-rewrite')).toBe(
        'https://www.perks-reminder.com/api/agent-markdown'
      );
      expect(response.headers.get('vary')).toBe('Accept');
    }
  );

  it('negotiates HEAD requests for text/markdown but never rewrites POST requests', () => {
    const headResponse = proxy(
      requestFor('https://www.perks-reminder.com/', {
        method: 'HEAD',
        accept: 'text/markdown',
      })
    );
    expect(headResponse.headers.get('x-middleware-rewrite')).toBe(
      'https://www.perks-reminder.com/api/agent-markdown'
    );

    const postResponse = proxy(
      requestFor('https://www.perks-reminder.com/', {
        method: 'POST',
        accept: 'text/markdown',
        cookie: 'next-auth.session-token=fake-token',
      })
    );
    expect(postResponse.headers.get('x-middleware-rewrite') ?? null).toBeNull();
  });

  it('matches / and /landing directly while keeping catch-all rules scoped by cookie predicates', () => {
    const exactSources = new Set(
      proxyConfig.matcher
        .filter((rule) => typeof rule === 'object' && !rule.has && !rule.missing)
        .map((rule) => rule.source)
    );
    expect(exactSources).toEqual(new Set(['/', '/landing']));

    const catchAllRules = proxyConfig.matcher.filter(
      (rule) => typeof rule === 'object' && rule.source !== '/' && rule.source !== '/landing'
    );
    expect(catchAllRules.length).toBeGreaterThan(0);
    for (const rule of catchAllRules) {
      expect((rule.has?.length ?? 0) + (rule.missing?.length ?? 0)).toBeGreaterThan(0);
    }
  });
});

describe('/api/agent-markdown route handler', () => {
  it('serves public/onboarding.md with markdown discovery and cache headers', async () => {
    const response = await getAgentMarkdown();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(response.headers.get('content-signal')).toBe('ai-train=yes, search=yes, ai-input=yes');
    expect(response.headers.get('link')).toBe(
      '</onboarding.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby", </openapi.json>; rel="service-desc", </catalog.json>; rel="catalog"'
    );

    const body = await response.text();
    expect(body).toContain('# Perks Reminder — Agent Onboarding Runbook');
  });

  it('supports HEAD with the same markdown headers and empty body', async () => {
    const response = await headAgentMarkdown();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(response.headers.get('vary')).toBe('Accept');
    expect(response.headers.get('content-signal')).toBe('ai-train=yes, search=yes, ai-input=yes');
  });
});
