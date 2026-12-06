// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Link from 'next/link';
import { UserGroupIcon } from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import {
  ALL_PLAYERS_FILTER,
  buildHouseholdPlayerOptions,
  type HouseholdPlayerSummary,
} from '@perks-reminder/core';

interface HouseholdPlayerBarProps {
  summary: HouseholdPlayerSummary;
  activePlayer: string;
  onSelectPlayer?: (player: string) => void;
  basePath?: string;
  buildHref?: (player: string) => string;
  manageHref?: string;
  className?: string;
}

export default function HouseholdPlayerBar({
  summary,
  activePlayer,
  onSelectPlayer,
  basePath,
  buildHref,
  manageHref = '/cards',
  className,
}: HouseholdPlayerBarProps) {
  if (summary.totalCount === 0 && activePlayer === ALL_PLAYERS_FILTER) {
    return null;
  }

  if (!summary.hasAnyPlayerLabels && activePlayer === ALL_PLAYERS_FILTER) {
    return (
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary/60 px-4 py-2.5 text-xs text-muted-foreground',
          className
        )}
      >
        <span className="inline-flex items-center gap-2">
          <UserGroupIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <span>Tracking cards for two players? Tag cards as P1 or P2 to keep credits separate.</span>
        </span>
        <Link
          href={manageHref}
          className="font-medium text-brand-text underline decoration-brand-text/30 transition-colors hover:decoration-brand-text"
        >
          Set P1 / P2
        </Link>
      </div>
    );
  }

  const orderedLabels = buildHouseholdPlayerOptions(summary);

  return (
    <div
      role="group"
      aria-label="Filter by cardholder"
      className={cn(
        'surface-card flex flex-wrap items-center gap-2 px-3.5 py-2.5',
        className
      )}
    >
      <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <UserGroupIcon className="h-3.5 w-3.5" aria-hidden="true" />
        Cardholder
      </span>
      {orderedLabels.map((item) => {
        const isActive = activePlayer.toLowerCase() === item.value.toLowerCase();
        const pillClasses = cn(
          'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
          isActive
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border/70 bg-secondary/70 text-foreground hover:bg-accent'
        );

        const resolvedHref =
          !onSelectPlayer
            ? buildHref
              ? buildHref(item.value)
              : basePath
                ? item.value === ALL_PLAYERS_FILTER
                  ? basePath
                  : `${basePath}?player=${encodeURIComponent(item.value)}`
                : null
            : null;

        if (resolvedHref) {
          return (
            <Link
              key={item.value}
              href={resolvedHref}
              aria-current={isActive ? 'true' : undefined}
              className={pillClasses}
            >
              <span>{item.label}</span>
              <span className="text-[11px] tabular-nums opacity-70">{item.count}</span>
            </Link>
          );
        }

        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectPlayer?.(item.value)}
            className={pillClasses}
          >
            <span>{item.label}</span>
            <span className="text-[11px] tabular-nums opacity-70">{item.count}</span>
          </button>
        );
      })}
    </div>
  );
}
