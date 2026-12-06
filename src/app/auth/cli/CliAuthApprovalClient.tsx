// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CheckCircleIcon,
  CommandLineIcon,
  ExclamationTriangleIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { buildAuthPathWithCallback } from '@/lib/auth-redirect';

export type CliSessionView =
  | { kind: 'missing_code' }
  | { kind: 'not_found'; enteredCode: string }
  | {
      kind: 'session';
      userCode: string;
      clientName: string;
      status: 'PENDING' | 'APPROVED' | 'CONSUMED' | 'EXPIRED' | 'DENIED';
      expiresAtIso: string;
    };

interface CliAuthApprovalClientProps {
  initialCode: string;
  sessionView: CliSessionView;
  signedInUser: { email: string; name: string | null } | null;
}

export default function CliAuthApprovalClient({
  initialCode,
  sessionView,
  signedInUser,
}: CliAuthApprovalClientProps) {
  const router = useRouter();
  const [manualCode, setManualCode] = useState(initialCode);
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState('');
  const [approvedPrefix, setApprovedPrefix] = useState<string | null>(null);
  const [deniedNow, setDeniedNow] = useState(false);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/auth/cli?code=${encodeURIComponent(cleaned)}`);
  };

  const handleApprove = async (userCode: string) => {
    setError('');
    setSubmitting('approve');
    try {
      const res = await fetch('/api/auth/cli/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not approve access.');
        return;
      }
      setApprovedPrefix(typeof data.tokenPrefix === 'string' ? data.tokenPrefix : 'pr_pat_');
    } catch {
      setError('Network error while approving access. Please try again.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleDeny = async (userCode: string) => {
    setError('');
    setSubmitting('deny');
    try {
      const res = await fetch('/api/auth/cli/deny', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not deny access.');
        return;
      }
      setDeniedNow(true);
    } catch {
      setError('Network error while denying access. Please try again.');
    } finally {
      setSubmitting(null);
    }
  };

  if (sessionView.kind === 'missing_code') {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8 sm:py-14">
        <div className="tensegrity-panel p-6 sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[2px] border border-border bg-muted/60 text-foreground">
            <CommandLineIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-center text-2xl font-bold tracking-tight text-foreground">
            Connect CLI or AI Agent
          </h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Enter the 8-character code displayed by{' '}
            <code className="whitespace-nowrap rounded-[2px] border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
              perks-reminder auth login
            </code>
            .
          </p>

          <form onSubmit={handleManualSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="cli-user-code" className="block text-sm font-medium text-foreground">
                Authorization code
              </label>
              <input
                id="cli-user-code"
                name="code"
                type="text"
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="ABCD-EFGH"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                className="mt-1.5 block min-h-12 w-full rounded-[2px] border border-input bg-background px-3.5 text-center font-mono text-lg font-semibold uppercase tracking-[0.2em] text-foreground placeholder:tracking-normal placeholder:text-muted-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30"
              />
            </div>
            <button
              type="submit"
              className="tensegrity-btn-primary min-h-11 w-full px-4"
            >
              Continue
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (sessionView.kind === 'not_found') {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8 sm:py-14">
        <div className="tensegrity-panel p-6 text-center sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[2px] border border-stamp/40 bg-stamp-wash text-stamp">
            <ExclamationTriangleIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-foreground">
            Authorization code not found
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            We couldn&apos;t find an active CLI login for{' '}
            <code className="rounded-[2px] border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
              {sessionView.enteredCode}
            </code>
            . Re-run{' '}
            <code className="whitespace-nowrap rounded-[2px] border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
              perks-reminder auth login
            </code>{' '}
            in your terminal or check the code and try again.
          </p>
          <div className="mt-6">
            <Link
              href="/auth/cli"
              className="tensegrity-btn-secondary min-h-10 px-4"
            >
              Enter another code
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const effectiveStatus = approvedPrefix
    ? 'APPROVED'
    : deniedNow
      ? 'DENIED'
      : sessionView.status;

  if (effectiveStatus === 'APPROVED' || effectiveStatus === 'CONSUMED') {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8 sm:py-14">
        <div className="tensegrity-panel p-6 text-center sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[2px] border border-visa/35 bg-visa-wash text-visa">
            <CheckCircleIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-foreground">
            Access approved
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {approvedPrefix ? (
              <>
                Issued token{' '}
                <code className="rounded-[2px] border border-border bg-background px-1.5 py-0.5 font-mono text-xs tabular-nums text-foreground">
                  {approvedPrefix}…
                </code>{' '}
                for <span className="font-semibold text-foreground">{sessionView.clientName}</span>.
                You can close this tab and return to your terminal or AI agent.
              </>
            ) : (
              <>
                This authorization request for{' '}
                <span className="font-semibold text-foreground">{sessionView.clientName}</span> has
                already been approved. You can close this tab and return to your terminal or AI
                agent.
              </>
            )}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/settings/agents"
              className="tensegrity-btn-primary min-h-10 px-4"
            >
              Manage Agents &amp; Tokens
            </Link>
            <Link
              href="/"
              className="tensegrity-btn-secondary min-h-10 px-4"
            >
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (effectiveStatus === 'DENIED') {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8 sm:py-14">
        <div className="tensegrity-panel p-6 text-center sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[2px] border border-stamp/40 bg-stamp-wash text-stamp">
            <XCircleIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-foreground">
            Authorization denied
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            No access token was issued for{' '}
            <span className="font-semibold text-foreground">{sessionView.clientName}</span>. You can
            safely close this tab.
          </p>
        </div>
      </div>
    );
  }

  if (effectiveStatus === 'EXPIRED') {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8 sm:py-14">
        <div className="tensegrity-panel p-6 text-center sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[2px] border border-stamp/40 bg-stamp-wash text-stamp">
            <ExclamationTriangleIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-foreground">
            Authorization code expired
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            The code{' '}
            <code className="rounded-[2px] border border-border bg-background px-1.5 py-0.5 font-mono text-xs tabular-nums text-foreground">
              {sessionView.userCode}
            </code>{' '}
            expired after 10 minutes. Run{' '}
            <code className="whitespace-nowrap rounded-[2px] border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">
              perks-reminder auth login
            </code>{' '}
            again to start a new login.
          </p>
        </div>
      </div>
    );
  }

  const cliCallbackUrl = `/auth/cli?code=${encodeURIComponent(sessionView.userCode)}`;
  const signInHref = buildAuthPathWithCallback('/auth/signin', cliCallbackUrl);
  const signUpHref = buildAuthPathWithCallback('/auth/signup', cliCallbackUrl);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-8 sm:py-14">
      <div className="tensegrity-panel p-6 sm:p-8">
        <div className="text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[2px] border border-border bg-muted/60 text-foreground">
            <CommandLineIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-foreground">
            Authorize {sessionView.clientName}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Confirm this verification code matches your terminal or AI agent:
          </p>
        </div>

        <div className="mt-5 rounded-[2px] border border-border bg-background px-4 py-4 text-center">
          <p className="field-label">Verification Code</p>
          <p
            data-testid="cli-user-code"
            className="mt-1 font-mono text-2xl font-bold tracking-[0.22em] text-foreground tabular-nums"
          >
            {sessionView.userCode}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-[2px] border border-stamp/40 bg-stamp-wash px-4 py-3 text-sm text-stamp"
          >
            {error}
          </div>
        )}

        {!signedInUser ? (
          <div className="mt-6 space-y-2.5">
            <p className="text-center text-sm text-muted-foreground">
              Sign in or create a free Perks Reminder account in your browser — your password never
              enters chat or your terminal.
            </p>
            <Link
              href={signInHref}
              className="tensegrity-btn-primary min-h-11 w-full px-4"
            >
              Sign in to existing account
            </Link>
            <Link
              href={signUpHref}
              className="tensegrity-btn-secondary min-h-11 w-full px-4"
            >
              Create a new account
            </Link>
            <p className="pt-1 text-center text-xs text-muted-foreground">
              Supports Google, GitHub, and Email + Password. After signing in or verifying your
              email, you&apos;ll land right back here to approve access.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            <div className="rounded-[2px] border border-border bg-background p-4 text-sm">
              <div className="flex items-start gap-3">
                <ShieldCheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-visa" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    Signed in as{' '}
                    <span className="font-mono text-xs font-semibold break-all">{signedInUser.email}</span>
                  </p>
                  <p className="field-label mt-2.5">
                    Requested permissions
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs leading-5 text-muted-foreground">
                    <li>• Read &amp; sync your cards, benefits, and tracking modes</li>
                    <li>
                      • Scopes:{' '}
                      <code className="rounded-[2px] border border-border bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                        ledger:read
                      </code>{' '}
                      <code className="rounded-[2px] border border-border bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                        ledger:write
                      </code>
                    </li>
                  </ul>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Revoke anytime from Settings → Agents &amp; CLI.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleApprove(sessionView.userCode)}
                className="tensegrity-btn-primary min-h-11 w-full px-4"
              >
                {submitting === 'approve' ? 'Approving...' : 'Approve Access'}
              </button>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleDeny(sessionView.userCode)}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-[2px] border border-stamp/40 bg-stamp-wash/60 px-4 text-sm font-semibold text-stamp transition-colors hover:bg-stamp hover:text-stamp-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting === 'deny' ? 'Denying...' : 'Deny'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
