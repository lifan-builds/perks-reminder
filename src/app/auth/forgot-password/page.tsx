// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { EnvelopeIcon } from '@heroicons/react/24/outline';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Something went wrong.');
        return;
      }

      setSubmitted(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="mx-auto flex w-full max-w-[440px] flex-col justify-center py-10 sm:py-16">
        <div className="surface-card p-6 text-center sm:p-9">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-wash text-brand-text">
            <EnvelopeIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
            Check your email
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            If an account with that email exists, we&apos;ve sent a password reset link. Check your
            inbox and spam folder.
          </p>
          <div className="mt-6">
            <Link href="/auth/signin" className="btn-secondary min-h-10 px-4">
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[440px] flex-col justify-center py-10 sm:py-16">
      <div className="surface-card p-6 sm:p-9">
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-[1.75rem]">
            Reset your password
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Enter your email address and we&apos;ll send you a link to reset your password.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-stamp/30 bg-stamp-wash px-4 py-3 text-sm text-stamp-text"
          >
            {error}
          </div>
        )}

        <form method="post" className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-foreground">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
              placeholder="you@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-brand min-h-11 w-full cursor-pointer px-4"
          >
            {loading ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          Remember your password?{' '}
          <Link href="/auth/signin" className="font-medium text-brand-text hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
