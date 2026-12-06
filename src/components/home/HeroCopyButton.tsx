// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { AGENT_ONBOARDING_PROMPT } from '@/lib/agent-onboarding-prompt';

export interface HeroCopyButtonProps {
  label?: string;
  className?: string;
}

async function copyPrompt(text: string): Promise<boolean> {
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

export default function HeroCopyButton({
  label = 'Copy agent prompt',
  className = 'btn-brand h-11 cursor-pointer px-5 text-[0.9375rem]',
}: HeroCopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = async () => {
    const ok = await copyPrompt(AGENT_ONBOARDING_PROMPT);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2600);
  };

  return (
    <button type="button" onClick={handleClick} className={className}>
      {copied ? (
        <>
          <CheckIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Copied — paste into your AI</span>
        </>
      ) : (
        <>
          <ClipboardDocumentIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
