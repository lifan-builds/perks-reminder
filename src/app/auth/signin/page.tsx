// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { buildAuthPathWithCallback, sanitizeCallbackUrl } from '@/lib/auth-redirect';

function SignInContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error');
  const callbackUrl = sanitizeCallbackUrl(searchParams.get('callbackUrl'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'github' | null>(null);
  const [formError, setFormError] = useState('');

  const handleCredentialsSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setLoading(true);

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
        callbackUrl,
      });

      if (result?.error) {
        if (result.error === 'EMAIL_NOT_VERIFIED') {
          setFormError(
            'Please verify your email before signing in. Check your inbox for a verification link, or re-submit the Sign up form with the same email and password to resend it.'
          );
        } else {
          setFormError('Invalid email or password.');
        }
      } else if (result?.url) {
        // Evict any browser-cached anonymous landing response for `/` before redirecting.
        if (callbackUrl === '/') {
          await fetch('/', { cache: 'reload', credentials: 'same-origin' }).catch(() => {});
        }
        window.location.assign(result.url);
      }
    } catch {
      setFormError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthSignIn = (provider: 'google' | 'github') => {
    setOauthLoading(provider);
    // Bypass any browser-cached anonymous `/` landing response immediately after OAuth.
    const oauthCallbackUrl = callbackUrl === '/' ? '/?signed_in=1' : callbackUrl;
    signIn(provider, { callbackUrl: oauthCallbackUrl });
  };

  const displayError = formError || (error ? getErrorMessage(error) : '');

  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center py-8 sm:py-14">
      <div className="document-frame rounded-2xl p-6 sm:p-8">
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Sign in to your account
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Don&apos;t have an account?{' '}
            <Link
              href={buildAuthPathWithCallback('/auth/signup', callbackUrl)}
              className="font-semibold text-primary hover:underline"
            >
              Sign up free
            </Link>
          </p>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {displayError}
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-2.5">
          <button
            type="button"
            disabled={oauthLoading !== null || loading}
            onClick={() => handleOAuthSignIn('google')}
            className="inline-flex min-h-11 w-full items-center justify-center gap-3 rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            {oauthLoading === 'google' ? 'Redirecting to Google...' : 'Continue with Google'}
          </button>

          <button
            type="button"
            disabled={oauthLoading !== null || loading}
            onClick={() => handleOAuthSignIn('github')}
            className="inline-flex min-h-11 w-full items-center justify-center gap-3 rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/>
            </svg>
            {oauthLoading === 'github' ? 'Redirecting to GitHub...' : 'Continue with GitHub'}
          </button>
        </div>

        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase tracking-wider">
            <span className="bg-card px-2.5 text-muted-foreground">
              Or continue with email
            </span>
          </div>
        </div>

        <form className="space-y-4" onSubmit={handleCredentialsSignIn}>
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
              className="mt-1.5 block h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base text-foreground shadow-xs placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="password" className="block text-sm font-medium text-foreground">
                Password
              </label>
              <Link
                href="/auth/forgot-password"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 block h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base text-foreground shadow-xs placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
              placeholder="Your password"
            />
          </div>

          <button
            type="submit"
            disabled={loading || oauthLoading !== null}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

function getErrorMessage(error: string): string {
  const messages: Record<string, string> = {
    OAuthSignin: 'Error starting the sign in process.',
    OAuthCallback: 'Error completing the sign in process.',
    OAuthCreateAccount: 'Could not create your account.',
    EmailCreateAccount: 'Could not create your account.',
    Callback: 'Error in the callback handler.',
    OAuthAccountNotLinked: 'This email is already linked to another provider. Try signing in with the original provider.',
    EmailSignin: 'Check your email address.',
    CredentialsSignin: 'Invalid email or password.',
    Default: 'An error occurred during sign in.',
  };
  return messages[error] || messages.Default;
}

export default function SignInPage() {
  return (
    <React.Suspense fallback={<div className="py-20 text-center text-sm text-muted-foreground">Loading...</div>}>
      <SignInContent />
    </React.Suspense>
  );
}
