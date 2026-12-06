// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { buildAuthPathWithCallback, sanitizeCallbackUrl } from '@/lib/auth-redirect';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const callbackUrl = sanitizeCallbackUrl(searchParams.get('callbackUrl'));
  const signInHref = buildAuthPathWithCallback('/auth/signin', callbackUrl);
  const signUpHref = buildAuthPathWithCallback('/auth/signup', callbackUrl);
  const returningToCliAuth = callbackUrl.startsWith('/auth/cli');
  const returningToOAuth = callbackUrl.startsWith('/oauth/authorize');
  const [verification, setVerification] = useState<{
    token: string;
    status: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const verify = async () => {
      try {
        const res = await fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
        const data = await res.json();
        if (cancelled) return;

        if (res.ok) {
          setVerification({ token, status: 'success', message: data.message });
        } else {
          setVerification({ token, status: 'error', message: data.error || 'Verification failed.' });
        }
      } catch {
        if (cancelled) return;
        setVerification({ token, status: 'error', message: 'Network error. Please try again.' });
      }
    };

    void verify();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const activeVerification = token && verification?.token === token ? verification : null;
  const status: 'loading' | 'success' | 'error' = !token
    ? 'error'
    : activeVerification
      ? activeVerification.status
      : 'loading';
  const message = !token
    ? 'No verification token provided.'
    : activeVerification?.message ?? '';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md text-center">
        {status === 'loading' && (
          <div>
            <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-gray-200 border-t-blue-600" />
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
              Verifying your email...
            </h2>
          </div>
        )}

        {status === 'success' && (
          <div>
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <svg className="h-8 w-8 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="mb-2 text-xl font-semibold text-gray-900 dark:text-white">
              Email Verified!
            </h2>
            <p className="mb-6 text-gray-600 dark:text-gray-400">
              {message}
              {returningToCliAuth
                ? ' Sign in below to return and approve CLI access.'
                : returningToOAuth
                  ? ' Sign in below to finish connecting your AI assistant.'
                  : ''}
            </p>
            <Link
              href={signInHref}
              className="btn-brand px-6 py-3"
            >
              {returningToCliAuth
                ? 'Sign In & Continue to CLI Approval'
                : returningToOAuth
                  ? 'Sign In & Continue to Agent Authorization'
                  : 'Sign In'}
            </Link>
          </div>
        )}

        {status === 'error' && (
          <div>
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
              <svg className="h-8 w-8 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h2 className="mb-2 text-xl font-semibold text-gray-900 dark:text-white">
              Verification Failed
            </h2>
            <p className="mb-6 text-gray-600 dark:text-gray-400">{message}</p>
            <div className="space-y-3">
              <Link
                href={signUpHref}
                className="inline-flex items-center justify-center rounded-md bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-500"
              >
                Try signing up again
              </Link>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                or{' '}
                <Link href={signInHref} className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400">
                  sign in
                </Link>{' '}
                if you already have an account
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center">Loading...</div>}>
      <VerifyEmailContent />
    </React.Suspense>
  );
}
