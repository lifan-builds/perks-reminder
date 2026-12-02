// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Link from 'next/link';
import { UserGroupIcon } from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import {
  ALL_PLAYERS_FILTER,
  PRESET_PLAYER_LABELS,
  UNASSIGNED_PLAYER_FILTER,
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

interface PillItem {
  value: string;
  label: string;
  count: number;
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

  const byKey = new Map(summary.players.map((p) => [p.label.toLowerCase(), p]));
  const orderedLabels: PillItem[] = [
    { value: ALL_PLAYERS_FILTER, label: 'All household', count: summary.totalCount },
  ];

  // Ensure both P1 and P2 appear together once household mode is active with either P1 or P2
  const hasP1OrP2 = summary.players.some((p) => p.label === 'P1' || p.label === 'P2');
  const seenKeys = new Set<string>();

  if (hasP1OrP2) {
    for (const preset of PRESET_PLAYER_LABELS) {
      const existing = byKey.get(preset.toLowerCase());
      orderedLabels.push({
        value: preset,
        label: preset,
        count: existing?.cardCount ?? 0,
      });
      seenKeys.add(preset.toLowerCase());
    }
  }

  for (const player of summary.players) {
    const key = player.label.toLowerCase();
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    orderedLabels.push({
      value: player.label,
      label: player.label,
      count: player.cardCount,
    });
  }

  if (summary.unassignedCount > 0) {
    orderedLabels.push({
      value: UNASSIGNED_PLAYER_FILTER,
      label: 'Unassigned',
      count: summary.unassignedCount,
    });
  }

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
            ? 'border-foreground bg-foreground text-background'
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
