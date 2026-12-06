// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowPathIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  CloudIcon,
  CommandLineIcon,
  KeyIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import PageHeader from '@/components/ui/PageHeader';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
import {
  CLI_WEB_SYNC_SNIPPET,
  LOCAL_MCP_SNIPPET,
  REMOTE_MCP_URL,
  OPENAPI_SPEC_URL,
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

export interface SerializedOAuthConnection {
  id: string;
  clientId: string;
  clientName: string;
  tokenPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  accessExpiresAt: string;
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

async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy below.
    }
  }
  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    }
    return false;
  } catch {
    return false;
  }
}

function CopyableCodeBlock({
  title,
  description,
  code,
  breakAll = false,
}: {
  title: string;
  description: string;
  code: string;
  breakAll?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(code);
    setCopied(ok);
    if (ok) {
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="surface-card flex min-w-0 flex-col p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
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
      <pre
        className={`mt-3.5 max-w-full flex-1 overflow-x-auto whitespace-pre-wrap rounded-xl bg-secondary/65 p-4 font-mono text-xs leading-6 text-foreground ${
          breakAll ? 'break-all' : 'break-words'
        }`}
      >
        {code}
      </pre>
    </div>
  );
}

export default function AgentsSettingsClient({
  initialTokens,
  initialConnections = [],
}: {
  initialTokens: SerializedPersonalAccessToken[];
  initialConnections?: SerializedOAuthConnection[];
}) {
  const [tokens, setTokens] = useState<SerializedPersonalAccessToken[]>(initialTokens);
  const [connections, setConnections] =
    useState<SerializedOAuthConnection[]>(initialConnections);
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingConnId, setRevokingConnId] = useState<string | null>(null);
  const [newTokenName, setNewTokenName] = useState('');
  const [creatingToken, setCreatingToken] = useState(false);
  const [freshRawToken, setFreshRawToken] = useState<string | null>(null);
  const [copiedFreshToken, setCopiedFreshToken] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeTokens = tokens.filter((t) => !t.revokedAt);
  const revokedTokens = tokens.filter((t) => Boolean(t.revokedAt));
  const activeConnections = connections.filter((c) => !c.revokedAt);

  const handleRefresh = async () => {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      const [patRes, oauthRes] = await Promise.all([
        fetch('/api/tokens', { cache: 'no-store' }),
        fetch('/api/oauth/connections', { cache: 'no-store' }),
      ]);
      const patData = await patRes.json();
      const oauthData = await oauthRes.json();
      if (!patRes.ok) {
        setErrorMessage(patData.error || 'Could not refresh tokens.');
        return;
      }
      setTokens(Array.isArray(patData.tokens) ? patData.tokens : []);
      if (oauthRes.ok && Array.isArray(oauthData.connections)) {
        setConnections(oauthData.connections);
      }
    } catch {
      setErrorMessage('Network error while refreshing connections.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateToken = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreatingToken(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setFreshRawToken(null);
    try {
      const res = await fetch('/api/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newTokenName.trim() || 'Cloud Agent Token' }),
      });
      const data = (await res.json()) as {
        token?: string;
        record?: SerializedPersonalAccessToken;
        error?: string;
      };
      if (!res.ok || !data.token || !data.record) {
        setErrorMessage(data.error || 'Could not create token.');
        return;
      }
      setFreshRawToken(data.token);
      setCopiedFreshToken(false);
      setTokens((prev) => [data.record!, ...prev]);
      setNewTokenName('');
    } catch {
      setErrorMessage('Network error while creating token.');
    } finally {
      setCreatingToken(false);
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

  const handleRevokeConnection = async (connection: SerializedOAuthConnection) => {
    setRevokingConnId(connection.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/oauth/connections/${encodeURIComponent(connection.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Could not revoke cloud agent connection.');
        return;
      }
      const revokedAtIso = new Date().toISOString();
      setConnections((prev) =>
        prev.map((item) =>
          item.id === connection.id ? { ...item, revokedAt: revokedAtIso } : item,
        ),
      );
      setStatusMessage(`Disconnected "${connection.clientName}" (${connection.tokenPrefix}…).`);
    } catch {
      setErrorMessage('Network error while disconnecting cloud agent.');
    } finally {
      setRevokingConnId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl py-6">
      <PageHeader
        title="Agents & CLI"
        description="Connect cloud AI agents via Remote MCP (OAuth 2.1) or local CLI tools via browser approval, and revoke access anytime."
      >
        <Link href="/settings" className="btn-secondary min-h-9 px-3.5 text-xs">
          Back to Settings
        </Link>
      </PageHeader>

      <div className="space-y-6">
        <section>
          <AgentOnboardingCard compact />
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CopyableCodeBlock
            title="Remote MCP Server (Cloud Agents)"
            description="Paste into ChatGPT / Dots, Claude.ai, Meta Muse, or Google Tasks in Gemini. Signs you in with OAuth 2.1 automatically."
            code={REMOTE_MCP_URL}
            breakAll
          />
          <CopyableCodeBlock
            title="OpenAPI Spec (Custom Connectors)"
            description="Use with Consumer Muse Custom Connectors or ChatGPT Actions using OAuth 2.1 or a Personal Access Token below."
            code={OPENAPI_SPEC_URL}
            breakAll
          />
          <CopyableCodeBlock
            title="CLI Web Sync"
            description="Sign in via browser approval, then pull or push your lossless ledger v2.0."
            code={CLI_WEB_SYNC_SNIPPET}
          />
          <CopyableCodeBlock
            title="Local MCP Server"
            description="Add to Claude Code, Codex, Gemini CLI, Cursor, Antigravity, or OpenClaw MCP configuration."
            code={LOCAL_MCP_SNIPPET}
          />
        </section>

        {/* Connected Cloud Agents (OAuth 2.1) */}
        <section className="surface-card p-5 sm:p-6">
          <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-wash text-brand-text">
                <CloudIcon className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground sm:text-lg">
                  Connected Cloud Agents (OAuth 2.1)
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Cloud assistants authorized via{' '}
                  <code className="inline-block max-w-full [overflow-wrap:anywhere] rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                    {REMOTE_MCP_URL}
                  </code>
                  . Every update stays live-synced with your dashboard.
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

          <div className="mt-4">
            {activeConnections.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-secondary/35 px-4 py-5 text-center text-xs leading-5 text-muted-foreground">
                No cloud agents connected yet. Add{' '}
                <code className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-foreground">
                  {REMOTE_MCP_URL}
                </code>{' '}
                in ChatGPT / Dots, Claude, Muse, or Gemini to connect with one-click OAuth login.
              </p>
            ) : (
              <ul
                role="list"
                className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
              >
                {activeConnections.map((conn) => (
                  <li
                    key={conn.id}
                    className="flex flex-col gap-3 p-4 transition-colors hover:bg-secondary/35 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{conn.clientName}</span>
                        <code className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs tabular-nums text-foreground">
                          {conn.tokenPrefix}…
                        </code>
                        {conn.scopes.map((scope) => (
                          <span
                            key={scope}
                            className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground"
                          >
                            {scope}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                        Connected {formatDate(conn.createdAt)} · Last used{' '}
                        {formatDate(conn.lastUsedAt)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={revokingConnId === conn.id}
                      onClick={() => handleRevokeConnection(conn)}
                      className="inline-flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-stamp/35 hover:bg-stamp-wash hover:text-stamp-text disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {revokingConnId === conn.id ? 'Disconnecting...' : 'Disconnect'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Personal Access Tokens (CLI + Muse Custom Connectors) */}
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
                  Works with{' '}
                  <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                    npx -y perks-reminder auth login
                  </code>
                  , Remote MCP, and Consumer Muse Custom Connectors (Bearer auth).
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleCreateToken}
            className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <input
              type="text"
              value={newTokenName}
              onChange={(e) => setNewTokenName(e.target.value)}
              placeholder="Token name (e.g., Meta Muse, ChatGPT Dot, Laptop CLI)"
              maxLength={80}
              className="h-10 flex-1 rounded-xl border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
            />
            <button
              type="submit"
              disabled={creatingToken}
              className="btn-brand h-10 shrink-0 cursor-pointer px-4 text-sm"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              {creatingToken ? 'Creating...' : 'Create token'}
            </button>
          </form>

          {freshRawToken && (
            <div role="status" className="mt-4 rounded-xl border border-visa/35 bg-visa-wash p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-visa">
                  Copy your new Personal Access Token (shown once):
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(freshRawToken);
                      setCopiedFreshToken(ok);
                    }}
                    className="btn-secondary !min-h-7 cursor-pointer !gap-1.5 !px-2.5 !py-0.5 !text-xs"
                  >
                    {copiedFreshToken ? (
                      <>
                        <CheckIcon className="h-3.5 w-3.5 text-visa" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <ClipboardDocumentIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy token
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFreshRawToken(null);
                      setCopiedFreshToken(false);
                    }}
                    className="btn-secondary !min-h-7 cursor-pointer !px-2.5 !py-0.5 !text-xs"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
              <pre className="mt-2 overflow-x-auto break-all whitespace-pre-wrap rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs text-foreground">
                {freshRawToken}
              </pre>
            </div>
          )}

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
              className="mt-4 rounded-xl border border-stamp/30 bg-stamp-wash px-4 py-2.5 text-sm text-stamp-text"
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
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground">
                  <CommandLineIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-foreground">
                  No active CLI or agent tokens yet
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Create a token above for cloud custom connectors, or run{' '}
                  <code className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-foreground">
                    npx -y perks-reminder auth login
                  </code>{' '}
                  in your terminal.
                </p>
              </div>
            ) : (
              <ul
                role="list"
                className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
              >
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
                      className="inline-flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-stamp/35 hover:bg-stamp-wash hover:text-stamp-text disabled:cursor-not-allowed disabled:opacity-50"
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
