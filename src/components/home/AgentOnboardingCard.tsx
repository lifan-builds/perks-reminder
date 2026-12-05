// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import {
  CheckIcon,
  ClipboardDocumentIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import {
  AGENT_ONBOARDING_PROMPT,
  LLMS_TXT_URL,
  ONBOARDING_DOC_URL,
} from '@/lib/agent-onboarding-prompt';

interface AgentOnboardingCardProps {
  compact?: boolean;
}

export default function AgentOnboardingCard({ compact = false }: AgentOnboardingCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(AGENT_ONBOARDING_PROMPT);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = AGENT_ONBOARDING_PROMPT;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className={`rounded-xl border border-primary/25 bg-card shadow-xs ${compact ? 'p-5' : 'p-5 sm:p-6'}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            <SparklesIcon className="h-4 w-4" aria-hidden="true" />
            Fastest setup · 1-click agent onboarding
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
            Paste this prompt into your AI agent
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Works with Claude, ChatGPT, Codex, Gemini CLI, and OpenClaw — Local or Web sync, zero
            passwords in chat.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy AI agent setup prompt"
          className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold shadow-xs transition-colors ${
            copied
              ? 'bg-visa text-primary-foreground'
              : 'bg-primary text-primary-foreground hover:bg-primary/90'
          }`}
        >
          {copied ? (
            <>
              <CheckIcon className="h-4 w-4" aria-hidden="true" />
              Copied!
            </>
          ) : (
            <>
              <ClipboardDocumentIcon className="h-4 w-4" aria-hidden="true" />
              Copy prompt
            </>
          )}
        </button>
      </div>

      <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/60 p-4 font-mono text-xs leading-6 text-foreground">
        {AGENT_ONBOARDING_PROMPT}
      </pre>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span aria-live="polite" className="min-h-4">
          {copied
            ? 'Prompt copied to clipboard. Paste it into your AI assistant to begin.'
            : 'Your agent will read our static runbook, connect via browser approval if you choose Web sync, and log your cards.'}
        </span>
        <div className="flex flex-wrap items-center gap-3 font-medium">
          <a
            href="/onboarding.md"
            className="text-primary hover:underline"
            title={ONBOARDING_DOC_URL}
          >
            onboarding.md
          </a>
          <a
            href="/llms.txt"
            className="text-primary hover:underline"
            title={LLMS_TXT_URL}
          >
            llms.txt
          </a>
          <a href="/catalog.json" className="text-primary hover:underline">
            catalog.json
          </a>
        </div>
      </div>
    </div>
  );
}
