// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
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
    <div className="mx-auto flex w-full max-w-[440px] flex-col justify-center py-10 sm:py-16">
      <div className="surface-card p-6 text-center sm:p-9">
        {status === 'loading' && (
          <div>
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-[3px] border-border border-t-brand" />
            <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
              Verifying your email...
            </h1>
          </div>
        )}

        {status === 'success' && (
          <div>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-visa-wash text-visa">
              <CheckCircleIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
              Email verified
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {message}
              {returningToCliAuth
                ? ' Sign in below to return and approve CLI access.'
                : returningToOAuth
                  ? ' Sign in below to finish connecting your AI assistant.'
                  : ''}
            </p>
            <div className="mt-6">
              <Link href={signInHref} className="btn-brand min-h-11 w-full px-5">
                {returningToCliAuth
                  ? 'Sign In & Continue to CLI Approval'
                  : returningToOAuth
                    ? 'Sign In & Continue to Agent Authorization'
                    : 'Sign In'}
              </Link>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stamp-wash text-stamp-text">
              <XCircleIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
              Verification failed
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{message}</p>
            <div className="mt-6 space-y-3">
              <Link href={signUpHref} className="btn-brand min-h-11 w-full px-5">
                Try signing up again
              </Link>
              <p className="text-sm text-muted-foreground">
                or{' '}
                <Link href={signInHref} className="font-medium text-brand-text hover:underline">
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
    <React.Suspense
      fallback={<div className="py-20 text-center text-sm text-muted-foreground">Loading...</div>}
    >
      <VerifyEmailContent />
    </React.Suspense>
  );
}
