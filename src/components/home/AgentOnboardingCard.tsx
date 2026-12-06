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

  return (
    <div
      id="handoff"
      className="tensegrity-panel flex flex-col overflow-hidden"
      data-active={isCopied ? 'true' : undefined}
    >
      {/* Segmented client tabs */}
      <div
        role="tablist"
        aria-label="Agent client setup"
        className="grid grid-cols-3 gap-px border-b border-border bg-border sm:grid-cols-6"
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
              className={`relative inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 px-2 py-2 text-[0.72rem] font-medium whitespace-nowrap transition-colors ${
                selected
                  ? 'bg-card font-semibold text-foreground'
                  : 'bg-background/85 text-muted-foreground hover:bg-card/70 hover:text-foreground'
              }`}
            >
              <span
                className={`tensegrity-node ${selected ? 'tensegrity-node-active' : ''}`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
              {selected && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-stamp"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Active tab body — flush inside the outer panel, separated only by hairline dividers */}
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={activeTabDomId}
        className="flex flex-1 flex-col justify-between"
      >
        <div>
          <div className="flex items-center justify-between border-b border-hairline bg-background/45 px-4 py-2 font-mono text-[0.6875rem] text-muted-foreground sm:px-5">
            <span>
              {activeTab.kind === 'prompt'
                ? 'AGENT PROMPT'
                : activeTab.kind === 'shell'
                  ? 'TERMINAL · STDIO MCP'
                  : 'MCP CONFIG · JSON'}
            </span>
            <span className="tabular-nums">14 TOOLS · MCP + SKILLS</span>
          </div>
          <pre
            className={`overflow-x-auto whitespace-pre-wrap break-words bg-background/25 px-4 py-4 font-mono text-[0.79rem] leading-[1.62] text-foreground sm:px-5 ${
              compact ? 'max-h-52' : 'min-h-[8.75rem]'
            }`}
          >
            {activeTab.code}
          </pre>
        </div>

        {/* Action trigger row + live status caption */}
        <div className="border-t border-hairline px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCopy}
              data-active={isCopied ? 'true' : undefined}
              className="tensegrity-btn-primary min-h-10 cursor-pointer px-4"
            >
              {isCopied ? (
                <>
                  <CheckIcon className="h-4 w-4 text-stamp" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <ClipboardDocumentIcon className="h-4 w-4" aria-hidden="true" />
                  <span>{activeTab.buttonLabel}</span>
                </>
              )}
            </button>

            {showAuthActions && (
              <>
                <Link
                  href="/auth/signin"
                  className="tensegrity-btn-secondary min-h-10 px-4"
                >
                  Sign in
                </Link>
                <Link
                  href="/auth/signup"
                  className="inline-flex min-h-10 items-center px-1 text-sm font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-stamp"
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
              isCopied ? 'font-medium text-stamp-text' : 'text-muted-foreground'
            }`}
          >
            {isCopied ? activeTab.copiedHint : activeTab.idleHint}
          </p>
        </div>
      </div>
    </div>
  );
}
