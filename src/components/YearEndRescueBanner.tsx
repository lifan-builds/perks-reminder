// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { DisplayBenefitStatus } from '@/lib/benefit-dashboard-client';
import { formatRescueMoney, formatShortUtcDay } from '@/lib/format-currency-date';
import {
  chargeByDate,
  closesAtYearEnd,
  daysUntil,
  DEFAULT_POSTING_BUFFER_DAYS,
  isRescueSeason,
} from '@/lib/year-end-rescue';

export interface YearEndRescueSummary {
  year: number;
  count: number;
  unclaimed: number;
  chargeBy: string;
  daysToChargeBy: number;
}

/** Unclaimed value in open statuses whose Benefit Cycle closes at this year's Dec 31 deadline. */
export function summarizeYearEndRescue(statuses: readonly DisplayBenefitStatus[], now: Date): YearEndRescueSummary | null {
  if (!isRescueSeason(now)) return null;
  const year = now.getUTCFullYear();
  const closing = statuses.filter((status) =>
    !status.isCompleted && !status.isNotUsable && closesAtYearEnd(status.cycleEndDate, year));
  if (closing.length === 0) return null;
  const unclaimed = closing.reduce(
    (sum, status) => sum + Math.max(0, (status.benefit.maxAmount ?? 0) - Math.max(0, status.usedAmount ?? 0)),
    0
  );
  const chargeBy = chargeByDate(year, DEFAULT_POSTING_BUFFER_DAYS);
  return { year, count: closing.length, unclaimed, chargeBy, daysToChargeBy: daysUntil(now, chargeBy) };
}

interface YearEndRescueBannerProps {
  summary: YearEndRescueSummary;
  rescueOnly: boolean;
  onToggle: () => void;
  activePlayer?: string;
  onOpenReconciler?: () => void;
}

export default function YearEndRescueBanner({
  summary,
  rescueOnly,
  onToggle,
  activePlayer,
  onOpenReconciler,
}: YearEndRescueBannerProps) {
  const chargeByLabel = formatShortUtcDay(summary.chargeBy);
  const amount = formatRescueMoney(summary.unclaimed);
  const playerSuffix =
    activePlayer && activePlayer !== 'ALL' && activePlayer !== 'UNASSIGNED'
      ? ` for ${activePlayer}`
      : '';
  const timing = summary.daysToChargeBy > 0
    ? `${summary.daysToChargeBy} day${summary.daysToChargeBy === 1 ? '' : 's'} to the safe charge date`
    : summary.daysToChargeBy === 0
      ? 'Today is the last safe charge date'
      : 'Past the safe charge date; charge today';

  return (
    <section
      aria-label="Year-end rescue"
      className="mb-5 flex flex-col gap-4 rounded-xl border border-stamp/30 bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:gap-5 sm:px-5"
    >
      <div
        aria-hidden="true"
        className="hidden h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-stamp/25 bg-stamp-wash text-center sm:flex"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stamp">Dec</span>
        <span className="text-xl font-bold leading-none text-stamp tabular">{summary.chargeBy.slice(8)}</span>
      </div>

      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold tracking-tight text-foreground tabular sm:text-xl">
          {amount} closes on Dec 31{playerSuffix}
        </h2>
        <p className="mt-0.5 text-sm leading-5 text-muted-foreground">
          {summary.count} unclaimed credit{summary.count === 1 ? '' : 's'} reset at year end. Charge by{' '}
          <time dateTime={summary.chargeBy} className="font-semibold text-stamp">{chargeByLabel}</time> so the post date clears before Jan 1.{' '}
          <span className={cn(summary.daysToChargeBy <= 7 && 'font-semibold text-stamp')}>{timing}.</span>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={rescueOnly}
          onClick={onToggle}
          className={cn(
            'inline-flex min-h-9 items-center justify-center rounded-lg px-3.5 text-sm font-semibold transition-colors',
            rescueOnly
              ? 'bg-stamp text-stamp-foreground hover:bg-stamp/90'
              : 'bg-primary text-primary-foreground hover:bg-primary/90'
          )}
        >
          {rescueOnly ? 'Show all benefits' : 'Show only these'}
        </button>
        {onOpenReconciler && (
          <button
            type="button"
            onClick={onOpenReconciler}
            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            Reconcile statement
          </button>
        )}
        <Link
          href="/expiring"
          className="inline-flex min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
        >
          Rescue guide
        </Link>
      </div>
    </section>
  );
}
