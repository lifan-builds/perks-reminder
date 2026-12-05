// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { buildAuthPathWithCallback, sanitizeCallbackUrl } from '../auth-redirect';

describe('auth callbackUrl sanitization and preservation', () => {
  it('preserves safe relative paths including /auth/cli with query params', () => {
    expect(sanitizeCallbackUrl('/auth/cli?code=ABCD-EFGH')).toBe('/auth/cli?code=ABCD-EFGH');
    expect(sanitizeCallbackUrl('/settings/agents')).toBe('/settings/agents');
    expect(buildAuthPathWithCallback('/auth/signin', '/auth/cli?code=ABCD-EFGH')).toBe(
      '/auth/signin?callbackUrl=%2Fauth%2Fcli%3Fcode%3DABCD-EFGH',
    );
    expect(buildAuthPathWithCallback('/auth/signup', '/auth/cli?code=ABCD-EFGH')).toBe(
      '/auth/signup?callbackUrl=%2Fauth%2Fcli%3Fcode%3DABCD-EFGH',
    );
    expect(buildAuthPathWithCallback('/auth/signin', '/')).toBe('/auth/signin');
  });

  it.each([
    'https://evil.com/phish',
    'http://evil.com/auth/cli',
    '//evil.com/auth/cli',
    '///evil.com/auth/cli',
    '/\\evil.com',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '/auth/cli\r\nLocation: https://evil.com',
    '',
    '   ',
    null,
    undefined,
  ])('rejects unsafe or open redirect callbackUrl %p', (unsafe) => {
    expect(sanitizeCallbackUrl(unsafe)).toBe('/');
    expect(buildAuthPathWithCallback('/auth/signin', unsafe as string)).toBe('/auth/signin');
  });
});
