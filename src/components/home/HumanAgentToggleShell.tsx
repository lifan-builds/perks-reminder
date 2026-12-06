// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';

export interface HumanAgentToggleShellProps {
  onboardingMarkdown: string;
  children: React.ReactNode;
}

const MACHINE_ENDPOINTS = [
  {
    href: '/onboarding.md',
    label: '/onboarding.md',
    mediaType: 'text/markdown',
    purpose: '3-step agent setup runbook',
  },
  {
    href: '/llms.txt',
    label: '/llms.txt',
    mediaType: 'text/plain',
    purpose: 'Concise agent endpoint index',
  },
  {
    href: '/catalog.json',
    label: '/catalog.json',
    mediaType: 'application/json',
    purpose: '45 cards, 166 perks, 34 guides',
  },
  {
    href: '/.well-known/mcp/server-card.json',
    label: '/.well-known/mcp/server-card.json',
    mediaType: 'application/json',
    purpose: 'MCP server capability manifest',
  },
] as const;

async function copyMarkdown(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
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

export default function HumanAgentToggleShell({
  onboardingMarkdown,
  children,
}: HumanAgentToggleShellProps) {
  const [viewMode, setViewMode] = useState<'human' | 'agent'>('human');
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopyMarkdown = async () => {
    const ok = await copyMarkdown(onboardingMarkdown);
    if (!ok) {
      setCopied(false);
      return;
    }
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2500);
  };

  return (
    <div className="w-full">
      {/* Top structural utility strip directly beneath Navbar */}
      <div className="flex flex-col gap-3 border-b border-border py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Page representation mode"
            className="inline-flex items-center rounded-[2px] border border-border bg-card p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'human'}
              onClick={() => setViewMode('human')}
              className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[1px] px-3 text-xs font-semibold transition-colors ${
                viewMode === 'human'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span
                className={`tensegrity-node ${viewMode === 'human' ? 'tensegrity-node-active' : ''}`}
                aria-hidden="true"
              />
              <span>Human</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'agent'}
              onClick={() => setViewMode('agent')}
              className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[1px] px-3 font-mono text-xs font-semibold transition-colors ${
                viewMode === 'agent'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span
                className={`tensegrity-node ${viewMode === 'agent' ? 'tensegrity-node-active' : ''}`}
                aria-hidden="true"
              />
              <span>Agent .md</span>
            </button>
          </div>

          <span className="hidden font-mono text-[0.6875rem] text-muted-foreground md:inline">
            Vary: Accept · text/markdown
          </span>
        </div>

        <nav
          aria-label="Machine-readable endpoints"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.75rem]"
        >
          {MACHINE_ENDPOINTS.map((endpoint) => (
            <a
              key={endpoint.href}
              href={endpoint.href}
              className="text-muted-foreground transition-colors hover:text-foreground hover:underline hover:decoration-stamp"
            >
              {endpoint.label}
            </a>
          ))}
        </nav>
      </div>

      {/* Main representation body */}
      {viewMode === 'human' ? (
        children
      ) : (
        <section
          aria-label="Raw agent onboarding markdown specification"
          className="py-8 sm:py-10"
        >
          <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="font-display text-3xl leading-tight tracking-tight text-foreground sm:text-4xl">
                onboarding.md
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Static Markdown specification served directly to AI agents when requesting{' '}
                <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                  Accept: text/markdown
                </code>{' '}
                on <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">/</code> or{' '}
                <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">/onboarding.md</code>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                data-active={copied ? 'true' : undefined}
                className="tensegrity-btn-primary min-h-10 cursor-pointer px-4"
              >
                {copied ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-stamp" aria-hidden="true" />
                    <span>Copied Markdown</span>
                  </>
                ) : (
                  <>
                    <ClipboardDocumentIcon className="h-4 w-4" aria-hidden="true" />
                    <span>Copy Markdown</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('human')}
                className="tensegrity-btn-secondary min-h-10 cursor-pointer px-3.5"
              >
                Human view
              </button>
            </div>
          </div>

          {/* Machine endpoint manifest */}
          <div className="mt-6 grid grid-cols-1 gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {MACHINE_ENDPOINTS.map((endpoint) => (
              <a
                key={endpoint.href}
                href={endpoint.href}
                className="block bg-card p-3.5 transition-colors hover:bg-background"
              >
                <div className="font-mono text-xs font-semibold text-foreground break-all">
                  {endpoint.label}
                </div>
                <div className="mt-1 font-mono text-[0.6875rem] text-muted-foreground">
                  {endpoint.mediaType}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{endpoint.purpose}</div>
              </a>
            ))}
          </div>

          <div className="tensegrity-panel mt-6 overflow-hidden" data-active={copied ? 'true' : undefined}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/60 px-4 py-2 font-mono text-[0.72rem] text-muted-foreground">
              <span>curl -H &quot;Accept: text/markdown&quot; https://www.perks-reminder.com/</span>
              <span aria-live="polite" className={copied ? 'font-semibold text-stamp' : ''}>
                {copied ? 'Copied raw specification to clipboard' : 'ZERO DB · STATIC FILE'}
              </span>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-6 text-foreground sm:p-6 sm:text-[0.8125rem]">
              {onboardingMarkdown}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
}
