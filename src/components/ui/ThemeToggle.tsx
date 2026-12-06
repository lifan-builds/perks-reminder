// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { SunIcon, MoonIcon, ComputerDesktopIcon } from '@heroicons/react/24/outline';

const emptySubscribe = () => () => {};

export default function ThemeToggle() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const { theme, setTheme } = useTheme();

  if (!mounted) {
    return (
      <button
        type="button"
        className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] border border-border bg-card text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground"
        aria-label="Toggle theme"
      >
        <div className="h-4 w-4" />
      </button>
    );
  }

  const cycleTheme = () => {
    if (theme === 'light') {
      setTheme('dark');
    } else if (theme === 'dark') {
      setTheme('system');
    } else {
      setTheme('light');
    }
  };

  return (
    <button
      type="button"
      onClick={cycleTheme}
      className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] border border-border bg-card text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground"
      aria-label={`Current theme: ${theme}. Click to change.`}
      title={`Theme: ${theme}`}
    >
      {theme === 'light' && (
        <SunIcon className="h-4 w-4 text-foreground" aria-hidden="true" />
      )}
      {theme === 'dark' && (
        <MoonIcon className="h-4 w-4 text-foreground" aria-hidden="true" />
      )}
      {theme === 'system' && (
        <ComputerDesktopIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      )}
    </button>
  );
}
