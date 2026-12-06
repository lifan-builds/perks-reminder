// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

const MAX_CALLBACK_URL_LENGTH = 2048;
const DUMMY_ORIGIN = 'https://perks-reminder.invalid';

/**
 * Validates that a user-supplied `callbackUrl` resolves strictly to a relative
 * same-origin path (e.g. `/auth/cli?code=ABCD-EFGH`), rejecting external URLs,
 * protocol-relative redirects (`//evil.com`), backslashes, and control chars.
 */
export function sanitizeCallbackUrl(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_CALLBACK_URL_LENGTH) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return fallback;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;

  try {
    const parsed = new URL(trimmed, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) return fallback;
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function buildAuthPathWithCallback(
  authPath: '/auth/signin' | '/auth/signup',
  callbackUrl: string | null | undefined,
): string {
  const safe = sanitizeCallbackUrl(callbackUrl);
  if (safe === '/') return authPath;
  return `${authPath}?callbackUrl=${encodeURIComponent(safe)}`;
}
