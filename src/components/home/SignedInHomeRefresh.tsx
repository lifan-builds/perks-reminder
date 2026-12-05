// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useEffect } from 'react';
import { SESSION_HINT_COOKIE } from '@/lib/session-cookie';

const RELOAD_GUARD_KEY = 'pr_home_auth_reload_ts';
const RELOAD_GUARD_WINDOW_MS = 10_000;

/**
 * If a browser serves a cached anonymous `/` landing response immediately after
 * OAuth/email sign-in (e.g. from a CDN Browser TTL override), revalidate `/`
 * unconditionally so the authenticated Dashboard replaces the stale cache entry.
 * Anonymous visitors never trigger any network call.
 */
export default function SignedInHomeRefresh() {
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== '/') return;
    const hasHint = document.cookie
      .split('; ')
      .some((entry) => entry === `${SESSION_HINT_COOKIE}=1`);
    if (!hasHint) return;

    try {
      const lastAttempt = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
      if (Number.isFinite(lastAttempt) && Date.now() - lastAttempt < RELOAD_GUARD_WINDOW_MS) {
        return;
      }
    } catch {
      // sessionStorage unavailable in restricted contexts; proceed once.
    }

    let cancelled = false;
    fetch('/api/auth/session', { cache: 'no-store', credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then(async (session) => {
        if (cancelled || !session?.user?.id) return;
        try {
          window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        } catch {
          // ignore
        }
        await fetch('/', { cache: 'reload', credentials: 'same-origin' }).catch(() => {});
        if (!cancelled) {
          window.location.replace('/');
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
