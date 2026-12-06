// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowPathIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  CommandLineIcon,
  KeyIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import PageHeader from '@/components/ui/PageHeader';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
import {
  CLI_WEB_SYNC_SNIPPET,
  LOCAL_MCP_SNIPPET,
} from '@/lib/agent-onboarding-prompt';

export interface SerializedPersonalAccessToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function CopyableCodeBlock({
  title,
  description,
  code,
}: {
  title: string;
  description: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="surface-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground sm:text-base">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="btn-secondary !min-h-8 shrink-0 cursor-pointer !gap-1.5 !px-3 !py-1 !text-xs"
        >
          {copied ? (
            <>
              <CheckIcon className="h-3.5 w-3.5 text-visa" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <ClipboardDocumentIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="mt-3.5 overflow-x-auto rounded-xl bg-secondary/65 p-4 font-mono text-xs leading-6 text-foreground">
        {code}
      </pre>
    </div>
  );
}

export default function AgentsSettingsClient({
  initialTokens,
}: {
  initialTokens: SerializedPersonalAccessToken[];
}) {
  const [tokens, setTokens] = useState<SerializedPersonalAccessToken[]>(initialTokens);
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeTokens = tokens.filter((t) => !t.revokedAt);
  const revokedTokens = tokens.filter((t) => Boolean(t.revokedAt));

  const handleRefresh = async () => {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/tokens', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Could not refresh tokens.');
        return;
      }
      setTokens(Array.isArray(data.tokens) ? data.tokens : []);
    } catch {
      setErrorMessage('Network error while refreshing tokens.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRevoke = async (token: SerializedPersonalAccessToken) => {
    setRevokingId(token.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/tokens/${encodeURIComponent(token.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Could not revoke token.');
        return;
      }
      const revokedAtIso = new Date().toISOString();
      setTokens((prev) =>
        prev.map((item) => (item.id === token.id ? { ...item, revokedAt: revokedAtIso } : item)),
      );
      setStatusMessage(`Revoked token "${token.name}" (${token.tokenPrefix}…).`);
    } catch {
      setErrorMessage('Network error while revoking token.');
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Agents & CLI"
        description="Connect AI assistants and the local CLI via browser approval, and revoke Personal Access Tokens anytime."
      >
        <Link
          href="/settings"
          className="btn-secondary min-h-9 px-3.5 text-xs"
        >
          Back to Settings
        </Link>
      </PageHeader>

      <div className="space-y-6">
        <section>
          <AgentOnboardingCard compact />
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <CopyableCodeBlock
            title="CLI Web Sync"
            description="Sign in via browser approval, then pull or push your lossless ledger v2.0."
            code={CLI_WEB_SYNC_SNIPPET}
          />
          <CopyableCodeBlock
            title="Local MCP Server"
            description="Add to Claude Code, Codex, Gemini CLI, or OpenClaw MCP configuration."
            code={LOCAL_MCP_SNIPPET}
          />
        </section>

        <section className="surface-card p-5 sm:p-6">
          <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground">
                <KeyIcon className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground sm:text-lg">
                  Personal Access Tokens
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Tokens issued through{' '}
                  <code className="whitespace-nowrap rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                    perks-reminder auth login
                  </code>
                  . Revoking a token immediately blocks CLI sync access.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="btn-secondary !min-h-8 shrink-0 cursor-pointer !gap-1.5 !px-3 !py-1 !text-xs"
            >
              <ArrowPathIcon
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>

          {statusMessage && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-visa/30 bg-visa-wash px-4 py-2.5 text-sm text-visa"
            >
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-stamp/30 bg-stamp-wash px-4 py-2.5 text-sm text-stamp"
            >
              {errorMessage}
            </div>
          )}

          <div className="mt-5">
            <h3 className="text-xs font-medium text-muted-foreground">
              Active tokens (<span className="tabular-nums">{activeTokens.length}</span>)
            </h3>

            {activeTokens.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-border bg-secondary/35 p-7 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-card text-muted-foreground border border-border">
                  <CommandLineIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-foreground">
                  No active CLI or agent tokens yet
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Run{' '}
                  <code className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-foreground">
                    npx -y perks-reminder auth login
                  </code>{' '}
                  in your terminal and approve the browser link to issue a scoped token.
                </p>
              </div>
            ) : (
              <ul role="list" className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {activeTokens.map((token) => (
                  <li
                    key={token.id}
                    className="flex flex-col gap-3 p-4 transition-colors hover:bg-secondary/35 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{token.name}</span>
                        <code className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs tabular-nums text-foreground">
                          {token.tokenPrefix}…
                        </code>
                        {token.scopes.map((scope) => (
                          <span
                            key={scope}
                            className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground"
                          >
                            {scope}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                        Created {formatDate(token.createdAt)} · Last used{' '}
                        {formatDate(token.lastUsedAt)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={revokingId === token.id}
                      onClick={() => handleRevoke(token)}
                      className="inline-flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-stamp/35 hover:bg-stamp-wash hover:text-stamp disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {revokingId === token.id ? 'Revoking...' : 'Revoke'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {revokedTokens.length > 0 && (
            <div className="mt-6 border-t border-border pt-4">
              <h3 className="text-xs font-medium text-muted-foreground">
                Revoked tokens (<span className="tabular-nums">{revokedTokens.length}</span>)
              </h3>
              <ul role="list" className="mt-2 divide-y divide-border">
                {revokedTokens.map((token) => (
                  <li
                    key={token.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs text-muted-foreground"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium line-through">{token.name}</span>
                      <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono tabular-nums">
                        {token.tokenPrefix}…
                      </code>
                    </div>
                    <span className="text-xs tabular-nums">
                      Revoked {formatDate(token.revokedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
