// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { buildAuthPathWithCallback } from '@/lib/auth-redirect';

export type OAuthAuthorizeView =
  | {
      kind: 'error';
      title: string;
      message: string;
    }
  | {
      kind: 'consent';
      clientId: string;
      clientName: string;
      redirectUri: string;
      redirectHost: string;
      codeChallenge: string;
      state: string | null;
      scope: string;
      resource: string;
    };

export interface OAuthAuthorizeClientProps {
  view: OAuthAuthorizeView;
  signedInUser: { email: string; name: string | null } | null;
  currentCallbackUrl: string;
}

const PERMISSION_ITEMS = [
  'Read your tracked credit cards, statement credits, and annual-fee ROI',
  'Log used credits, add or update cards, and reconcile pasted statements',
  'Roll back any agent update in one click via the audit log',
] as const;

export default function OAuthAuthorizeClient({
  view,
  signedInUser,
  currentCallbackUrl,
}: OAuthAuthorizeClientProps) {
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (view.kind === 'error') {
    return (
      <div className="mx-auto flex w-full max-w-[460px] flex-col justify-center py-10 sm:py-16">
        <div className="surface-card p-6 text-center sm:p-9">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stamp-wash text-stamp-text">
            <ExclamationTriangleIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
            {view.title}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{view.message}</p>
          <div className="mt-6">
            <Link href="/" className="btn-secondary min-h-10 px-4">
              Back to Perks Reminder
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const signInHref = buildAuthPathWithCallback('/auth/signin', currentCallbackUrl);
  const signUpHref = buildAuthPathWithCallback('/auth/signup', currentCallbackUrl);

  const handleDecision = async (decision: 'approve' | 'deny') => {
    setSubmitting(decision);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          clientId: view.clientId,
          redirectUri: view.redirectUri,
          codeChallenge: view.codeChallenge,
          state: view.state,
          scope: view.scope,
          resource: view.resource,
        }),
      });
      const data = (await response.json()) as { redirectTo?: string; error?: string };
      if (!response.ok || !data.redirectTo) {
        setErrorMessage(data.error || 'Could not complete authorization. Please try again.');
        setSubmitting(null);
        return;
      }
      window.location.assign(data.redirectTo);
    } catch {
      setErrorMessage('Network error while contacting Perks Reminder. Please try again.');
      setSubmitting(null);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col justify-center py-10 sm:py-16">
      <div className="surface-card p-6 sm:p-9">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-wash text-brand-text">
            <SparklesIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
            Connect {view.clientName}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {view.clientName} wants to sync with your Perks Reminder account via Remote MCP.
          </p>
        </div>

        <div className="mt-6 rounded-xl bg-secondary/70 p-4">
          <p className="text-xs font-medium text-foreground">This connection will be able to:</p>
          <ul className="mt-2.5 space-y-2 text-xs leading-5 text-muted-foreground">
            {PERMISSION_ITEMS.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-visa" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
            <LockClosedIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Zero bank logins · Redirects to{' '}
              <span className="font-medium text-foreground">{view.redirectHost}</span>
            </span>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-xl bg-stamp-wash px-3.5 py-2.5 text-xs text-stamp-text">
            {errorMessage}
          </div>
        )}

        {!signedInUser ? (
          <div className="mt-6 space-y-2.5">
            <p className="text-center text-xs text-muted-foreground">
              Sign in or create a free Perks Reminder account to connect {view.clientName}.
            </p>
            <Link href={signInHref} className="btn-brand min-h-11 w-full">
              Sign in to existing account
            </Link>
            <Link href={signUpHref} className="btn-secondary min-h-11 w-full">
              Create a new account
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="text-muted-foreground">Signed in as</p>
                <p className="truncate font-medium text-foreground">{signedInUser.email}</p>
              </div>
              <Link href={signInHref} className="shrink-0 font-medium text-brand-text hover:underline">
                Switch
              </Link>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => handleDecision('approve')}
                disabled={submitting !== null}
                className="btn-brand min-h-11 w-full cursor-pointer"
              >
                {submitting === 'approve' ? 'Authorizing...' : `Authorize ${view.clientName}`}
              </button>
              <button
                type="button"
                onClick={() => handleDecision('deny')}
                disabled={submitting !== null}
                className="btn-secondary min-h-10 w-full cursor-pointer"
              >
                {submitting === 'deny' ? 'Canceling...' : 'Cancel'}
              </button>
            </div>

            <p className="text-center text-xs text-muted-foreground">
              Revoke anytime in{' '}
              <Link href="/settings/agents" className="font-medium text-foreground underline">
                Settings → Agents
              </Link>
              .
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
