// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useEffect, useSyncExternalStore } from 'react';

export type LandingViewMode = 'human' | 'agent';

let currentMode: LandingViewMode = 'human';
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function readModeFromLocation(): LandingViewMode {
  if (typeof window === 'undefined') {
    return 'human';
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'agent' ? 'agent' : 'human';
  } catch {
    return 'human';
  }
}

export function getLandingViewMode(): LandingViewMode {
  return currentMode;
}

export function setLandingViewMode(
  mode: LandingViewMode,
  options?: { syncUrl?: boolean },
): void {
  if (currentMode !== mode) {
    currentMode = mode;
    notify();
  }

  if (options?.syncUrl !== false && typeof window !== 'undefined') {
    try {
      const url = new URL(window.location.href);
      if (mode === 'agent') {
        url.searchParams.set('view', 'agent');
      } else {
        url.searchParams.delete('view');
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', nextUrl || '/');
    } catch {
      // Ignore history API restrictions in embedded/test environments.
    }
  }
}

function subscribeLandingViewMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function syncLandingViewModeFromLocation(): void {
  const mode = readModeFromLocation();
  if (mode !== currentMode) {
    currentMode = mode;
    notify();
  }
}

export function useLandingViewMode(): [LandingViewMode, (mode: LandingViewMode) => void] {
  const mode = useSyncExternalStore<LandingViewMode>(
    subscribeLandingViewMode,
    getLandingViewMode,
    () => 'human',
  );

  useEffect(() => {
    syncLandingViewModeFromLocation();
    const onPopState = () => syncLandingViewModeFromLocation();
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  return [mode, setLandingViewMode];
}
