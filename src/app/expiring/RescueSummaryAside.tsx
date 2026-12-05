// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import {
  CalendarDaysIcon,
  CheckIcon,
  ShareIcon,
} from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import { POSTING_BUFFER_OPTIONS } from '@/lib/year-end-rescue';
import {
  formatRescueMoney,
  formatShortUtcDay,
  type RescuePlayerFilter,
} from '@/lib/year-end-rescue-export';

interface RescueSummaryAsideProps {
  year: number;
  chargeBy: string;
  daysToChargeBy: number;
  daysToDeadline: number;
  urgent: boolean;
  buffer: number;
  onBufferChange: (buffer: number) => void;
  anySelected: boolean;
  hasHouseholdCards: boolean;
  playerFilter: RescuePlayerFilter;
  total: number;
  scopedCount: number;
  cardCount: number;
  visibleCount: number;
  slowPostingSafeDay: string;
  icsFeedback: string | null;
  onExportIcs: () => void;
  onOpenShare: () => void;
}

export default function RescueSummaryAside({
  year,
  chargeBy,
  daysToChargeBy,
  daysToDeadline,
  urgent,
  buffer,
  onBufferChange,
  anySelected,
  hasHouseholdCards,
  playerFilter,
  total,
  scopedCount,
  cardCount,
  visibleCount,
  slowPostingSafeDay,
  icsFeedback,
  onExportIcs,
  onOpenShare,
}: RescueSummaryAsideProps) {
  const pastChargeBy = daysToChargeBy < 0;

  return (
    <aside
      aria-label="Charge-by date"
      className="document-frame relative self-start rounded-2xl p-6 sm:p-7"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="field-label">Charge by</p>
          <p className="font-display mt-1.5 text-5xl font-bold leading-none tracking-tight text-foreground sm:text-6xl tabular">
            <time dateTime={chargeBy}>{formatShortUtcDay(chargeBy)}</time>
          </p>
          <p
            className={cn(
              'mt-3 text-sm font-semibold',
              urgent ? 'text-stamp' : 'text-muted-foreground'
            )}
            aria-live="polite"
          >
            {pastChargeBy
              ? daysToDeadline >= 0
                ? `Past the safe date — ${daysToDeadline === 0 ? 'the window closes tonight' : `${daysToDeadline} day${daysToDeadline === 1 ? '' : 's'} until the window closes`}. Charge today and keep the receipt.`
                : 'This window has closed.'
              : daysToChargeBy === 0
                ? 'Today is the last safe day.'
                : `${daysToChargeBy} day${daysToChargeBy === 1 ? '' : 's'} left · window closes Dec 31, ${year}`}
          </p>
        </div>
        <div
          aria-hidden="true"
          className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-stamp/25 bg-stamp-wash px-3.5 py-2.5 text-center"
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-stamp">Safe day</span>
          <span className="mt-0.5 text-2xl font-bold leading-none text-stamp tabular">{chargeBy.slice(8)}</span>
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-stamp/80">Dec</span>
        </div>
      </div>

      <fieldset className="mt-6">
        <legend className="field-label">Posting buffer</legend>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted p-1">
          {POSTING_BUFFER_OPTIONS.map((option) => (
            <label
              key={option}
              className={cn(
                'flex min-h-9 cursor-pointer items-center justify-center rounded-md text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                buffer === option
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <input
                type="radio"
                name="posting-buffer"
                value={option}
                checked={buffer === option}
                onChange={() => onBufferChange(option)}
                className="sr-only"
              />
              {option} days
            </label>
          ))}
        </div>
        <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
          Most purchases post in 1–3 business days; holiday weekends stretch that. Four days early (Dec 27) covers the usual case; seven is for slow-posting merchants.
        </p>
      </fieldset>

      <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5">
        <div>
          <dt className="field-label">
            {anySelected
              ? hasHouseholdCards && playerFilter !== 'ALL'
                ? `At stake for ${playerFilter}`
                : 'At stake on your cards'
              : 'Across the catalog'}
          </dt>
          <dd className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl tabular">
            {formatRescueMoney(total)}
          </dd>
        </div>
        <div>
          <dt className="field-label">Credits</dt>
          <dd className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl tabular">
            <span>{scopedCount}</span>
            <span className="text-sm font-medium text-muted-foreground">
              on {cardCount} card{cardCount === 1 ? '' : 's'}
            </span>
          </dd>
        </div>
      </dl>

      <div className="mt-5 border-t border-border pt-5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={visibleCount === 0}
            onClick={onExportIcs}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <CalendarDaysIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Export .ics Calendar</span>
          </button>
          <button
            type="button"
            disabled={visibleCount === 0}
            onClick={onOpenShare}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ShareIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Share Rescue Card</span>
          </button>
        </div>
        <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
          Zero login · Slow-posting merchants (Saks, Dell, travel) auto-set to {slowPostingSafeDay} in your calendar.
        </p>
        {icsFeedback && (
          <p
            role="status"
            aria-live="polite"
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-visa"
          >
            <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {icsFeedback}
          </p>
        )}
      </div>
    </aside>
  );
}
