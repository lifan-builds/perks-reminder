// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  if (!token) {
    return (
      <div className="mx-auto flex w-full max-w-[440px] flex-col justify-center py-10 sm:py-16">
        <div className="surface-card p-6 text-center sm:p-9">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stamp-wash text-stamp-text">
            <ExclamationTriangleIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
            Invalid reset link
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            This password reset link is invalid or has expired.
          </p>
          <div className="mt-6">
            <Link href="/auth/forgot-password" className="btn-brand min-h-10 px-5">
              Request a new link
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Something went wrong.');
        return;
      }

      setSuccess(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="mx-auto flex w-full max-w-[440px] flex-col justify-center py-10 sm:py-16">
        <div className="surface-card p-6 text-center sm:p-9">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-visa-wash text-visa">
            <CheckCircleIcon className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
            Password reset
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Your password has been reset successfully. You can now sign in with your new password.
          </p>
          <div className="mt-6">
            <Link href="/auth/signin" className="btn-brand min-h-10 px-5">
              Sign In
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
            Set a new password
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Choose a strong password for your account.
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
            <label htmlFor="password" className="block text-sm font-medium text-foreground">
              New password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
              placeholder="At least 8 characters"
              minLength={8}
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-foreground">
              Confirm new password
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
              placeholder="Confirm your new password"
              minLength={8}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-brand min-h-11 w-full cursor-pointer px-4"
          >
            {loading ? 'Resetting...' : 'Reset Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <React.Suspense
      fallback={<div className="py-20 text-center text-sm text-muted-foreground">Loading...</div>}
    >
      <ResetPasswordContent />
    </React.Suspense>
  );
}
