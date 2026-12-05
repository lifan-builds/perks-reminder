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
} from '@/lib/household-players';

interface HouseholdPlayerBarProps {
  summary: HouseholdPlayerSummary;
  activePlayer: string;
  onSelectPlayer?: (player: string) => void;
  buildHref?: (player: string) => string;
  manageHref?: string;
  className?: string;
}

export default function HouseholdPlayerBar({
  summary,
  activePlayer,
  onSelectPlayer,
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
          'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs text-muted-foreground',
          className
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <UserGroupIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span>Tracking cards for two players? Tag cards as P1 or P2 to keep credits separate.</span>
        </span>
        <Link
          href={manageHref}
          className="font-semibold text-primary underline-offset-4 hover:underline"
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
        'flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 shadow-sm shadow-black/[0.02]',
        className
      )}
    >
      <span className="mr-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <UserGroupIcon className="h-4 w-4" aria-hidden="true" />
        Cardholder
      </span>
      {orderedLabels.map((item) => {
        const isActive = activePlayer.toLowerCase() === item.value.toLowerCase();
        const pillClasses = cn(
          'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
          isActive
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-background text-foreground hover:bg-accent'
        );

        if (buildHref && !onSelectPlayer) {
          return (
            <Link
              key={item.value}
              href={buildHref(item.value)}
              aria-current={isActive ? 'true' : undefined}
              className={pillClasses}
            >
              <span>{item.label}</span>
              <span className="tabular opacity-65">{item.count}</span>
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
            <span className="tabular opacity-65">{item.count}</span>
          </button>
        );
      })}
    </div>
  );
}
