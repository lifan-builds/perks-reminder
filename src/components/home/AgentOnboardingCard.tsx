// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import {
  AGENT_CLIENT_TABS,
  type AgentClientTabId,
} from '@/lib/agent-onboarding-prompt';

export interface AgentOnboardingCardProps {
  compact?: boolean;
  showAuthActions?: boolean;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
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

export default function AgentOnboardingCard({
  compact = false,
  showAuthActions = false,
}: AgentOnboardingCardProps) {
  const [activeTabId, setActiveTabId] = useState<AgentClientTabId>('prompt');
  const [copiedTabId, setCopiedTabId] = useState<AgentClientTabId | null>(null);
  const timerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const idPrefix = useId();

  const activeTab =
    AGENT_CLIENT_TABS.find((tab) => tab.id === activeTabId) ?? AGENT_CLIENT_TABS[0];
  const isCopied = copiedTabId === activeTab.id;

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleSelectTab = (tabId: AgentClientTabId) => {
    setActiveTabId(tabId);
    setCopiedTabId(null);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = AGENT_CLIENT_TABS.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % count;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = count - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = AGENT_CLIENT_TABS[nextIndex];
      handleSelectTab(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(activeTab.code);
    if (!ok) {
      setCopiedTabId(null);
      return;
    }
    setCopiedTabId(activeTab.id);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedTabId(null);
      timerRef.current = null;
    }, 2600);
  };

  const tabPanelId = `${idPrefix}-panel-${activeTab.id}`;
  const activeTabDomId = `${idPrefix}-tab-${activeTab.id}`;
  const isNaturalPrompt = activeTab.kind === 'prompt';

  return (
    <div id="handoff" className="surface-card overflow-hidden">
      {/* Clean Notion-style horizontal pill tabs */}
      <div
        role="tablist"
        aria-label="Agent client setup"
        className="flex flex-wrap items-center gap-1 border-b border-border bg-secondary/50 px-3 py-2.5 sm:px-4"
      >
        {AGENT_CLIENT_TABS.map((tab, index) => {
          const selected = tab.id === activeTab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`${idPrefix}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => handleSelectTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors sm:text-[0.8125rem] ${
                selected
                  ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-muted-foreground hover:bg-card/60 hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active tab body */}
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={activeTabDomId}
        className="flex flex-col justify-between p-4 sm:p-6"
      >
        <div
          className={`rounded-xl bg-secondary/55 p-4 sm:p-5 ${
            compact ? 'max-h-52 overflow-y-auto' : ''
          }`}
        >
          <pre
            className={`overflow-x-auto whitespace-pre-wrap break-words text-foreground ${
              isNaturalPrompt
                ? 'font-sans text-[0.9375rem] leading-7'
                : 'font-mono text-[0.8125rem] leading-6'
            }`}
          >
            {activeTab.code}
          </pre>
        </div>

        {/* Action row */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="btn-brand h-10 cursor-pointer px-4"
          >
            {isCopied ? (
              <>
                <CheckIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <ClipboardDocumentIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{activeTab.buttonLabel}</span>
              </>
            )}
          </button>

          {showAuthActions && (
            <>
              <Link href="/auth/signin" className="btn-secondary h-10 px-4">
                Sign in
              </Link>
              <Link
                href="/auth/signup"
                className="inline-flex h-10 items-center px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Create Web account
              </Link>
            </>
          )}
        </div>

        {/* Live status caption */}
        <p
          aria-live="polite"
          className={`mt-3 text-xs leading-5 ${
            isCopied ? 'font-medium text-visa' : 'text-muted-foreground'
          }`}
        >
          {isCopied ? activeTab.copiedHint : activeTab.idleHint}
        </p>
      </div>
    </div>
  );
}
