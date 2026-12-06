// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { useLandingViewMode } from '@/lib/landing-view-mode';

export interface HumanAgentToggleShellProps {
  onboardingMarkdown: string;
  children: React.ReactNode;
}

const MACHINE_ENDPOINTS = [
  {
    href: '/onboarding.md',
    label: '/onboarding.md',
    mediaType: 'text/markdown',
    purpose: '3-step agent setup guide',
  },
  {
    href: '/llms.txt',
    label: '/llms.txt',
    mediaType: 'text/plain',
    purpose: 'Concise endpoint index',
  },
  {
    href: '/catalog.json',
    label: '/catalog.json',
    mediaType: 'application/json',
    purpose: '45 cards, 166 perks, 34 guides',
  },
  {
    href: '/openapi.json',
    label: '/openapi.json',
    mediaType: 'application/json',
    purpose: 'REST OpenAPI 3.1 contract',
  },
  {
    href: '/.well-known/mcp/server-card.json',
    label: '/.well-known/mcp/server-card.json',
    mediaType: 'application/json',
    purpose: 'MCP capability manifest',
  },
] as const;

async function copyMarkdown(text: string): Promise<boolean> {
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

export default function HumanAgentToggleShell({
  onboardingMarkdown,
  children,
}: HumanAgentToggleShellProps) {
  const [viewMode, setViewMode] = useLandingViewMode();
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

  if (viewMode === 'human') {
    return <div className="w-full">{children}</div>;
  }

  return (
    <div className="w-full">
      <section
        aria-label="Raw agent onboarding markdown specification"
        className="py-10 sm:py-14"
      >
        <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl leading-tight tracking-tight text-foreground sm:text-4xl">
              onboarding.md
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Static Markdown specification served directly to AI agents requesting{' '}
              <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                Accept: text/markdown
              </code>{' '}
              on{' '}
              <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                /
              </code>{' '}
              or{' '}
              <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                /onboarding.md
              </code>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="btn-brand h-10 cursor-pointer px-4"
            >
              {copied ? (
                <>
                  <CheckIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Copied Markdown</span>
                </>
              ) : (
                <>
                  <ClipboardDocumentIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('human')}
              className="btn-secondary h-10 cursor-pointer px-4"
            >
              Human view
            </button>
          </div>
        </div>

        {/* Clean rounded endpoint cards */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {MACHINE_ENDPOINTS.map((endpoint) => (
            <a
              key={endpoint.href}
              href={endpoint.href}
              className="block rounded-xl border border-border bg-secondary/45 p-4 transition-colors hover:bg-secondary"
            >
              <div className="font-mono text-[0.72rem] font-medium text-foreground break-words">
                {endpoint.label}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{endpoint.purpose}</div>
              <div className="mt-1.5 font-mono text-[0.6875rem] text-muted-foreground">
                {endpoint.mediaType}
              </div>
            </a>
          ))}
        </div>

        <div className="surface-card mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/50 px-4 py-2.5 font-mono text-xs text-muted-foreground">
            <span>curl -H &quot;Accept: text/markdown&quot; https://www.perks-reminder.com/</span>
            <span aria-live="polite" className={copied ? 'font-medium text-visa' : ''}>
              {copied ? 'Copied to clipboard' : 'Static file · Zero DB'}
            </span>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words p-5 font-mono text-xs leading-6 text-foreground sm:p-6 sm:text-[0.8125rem]">
            {onboardingMarkdown}
          </pre>
        </div>
      </section>
    </div>
  );
}
