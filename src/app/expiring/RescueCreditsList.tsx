// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRightIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import {
  creditSafeByDate,
  isSlowPostingCredit,
  RESCUE_WINDOW_LABEL,
  type RescueWindow,
} from '@/lib/year-end-rescue';
import {
  formatRescueMoney,
  formatShortUtcDay,
  RESCUE_WINDOW_ORDER,
  type RescuePlayerFilter,
  type ScopedRescueCredit,
} from '@/lib/year-end-rescue-export';

interface RescueCreditsListProps {
  year: number;
  buffer: number;
  urgent: boolean;
  anySelected: boolean;
  hasHouseholdCards: boolean;
  selectedCount: number;
  p2SelectedCount: number;
  playerFilter: RescuePlayerFilter;
  onPlayerFilterChange: (filter: RescuePlayerFilter) => void;
  windowFilter: RescueWindow | 'all';
  onWindowFilterChange: (window: RescueWindow | 'all') => void;
  scoped: readonly ScopedRescueCredit[];
  visible: readonly ScopedRescueCredit[];
  anniversaryCount: number;
}

export default function RescueCreditsList({
  year,
  buffer,
  urgent,
  anySelected,
  hasHouseholdCards,
  selectedCount,
  p2SelectedCount,
  playerFilter,
  onPlayerFilterChange,
  windowFilter,
  onWindowFilterChange,
  scoped,
  visible,
  anniversaryCount,
}: RescueCreditsListProps) {
  return (
    <section
      aria-labelledby="rescue-list-heading"
      className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8"
    >
      {hasHouseholdCards && anySelected && (
        <div
          role="group"
          aria-label="Filter by cardholder"
          className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2"
        >
          <span className="mr-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <UserGroupIcon className="h-4 w-4" aria-hidden="true" />
            Cardholder
          </span>
          {(
            [
              { value: 'ALL', label: 'All household', count: selectedCount + p2SelectedCount },
              { value: 'P1', label: 'P1', count: selectedCount },
              { value: 'P2', label: 'P2', count: p2SelectedCount },
            ] as const
          ).map((item) => {
            const active = playerFilter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => onPlayerFilterChange(item.value)}
                className={cn(
                  'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:bg-accent'
                )}
              >
                <span>{item.label}</span>
                <span className="tabular opacity-65">{item.count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="rescue-list-heading" className="font-display text-3xl text-foreground sm:text-4xl">
            {anySelected ? 'Your Dec 31 credits' : 'Every Dec 31 credit in the catalog'}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {anySelected
              ? 'Biggest first. Each one links to the usage guide that explains what qualifies.'
              : 'Pick your cards above to narrow this to what you actually hold.'}
          </p>
        </div>
        <div role="group" aria-label="Filter by window" className="flex flex-wrap gap-1.5">
          {(['all', ...RESCUE_WINDOW_ORDER] as const).map((value) => {
            const count =
              value === 'all'
                ? scoped.length
                : scoped.filter((credit) => credit.window === value).length;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={windowFilter === value}
                disabled={count === 0 && value !== 'all'}
                onClick={() => onWindowFilterChange(value)}
                className={cn(
                  'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  windowFilter === value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:bg-muted'
                )}
              >
                <span>{value === 'all' ? 'All' : RESCUE_WINDOW_LABEL[value]}</span>
                <span className="tabular opacity-75">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="document-frame mt-8 rounded-xl p-8 text-center">
          <p className="font-display text-2xl text-foreground">
            Nothing on these cards closes on Dec 31.
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Their credits reset on the card anniversary or in another month. Sign in to track each card&apos;s exact dates.
          </p>
        </div>
      ) : (
        <ol className="mt-8 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {visible.map((credit) => {
            const creditChargeBy = creditSafeByDate(credit, year, buffer);
            const slowPosting = isSlowPostingCredit(credit);
            return (
              <li
                key={credit.instanceKey}
                className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:p-5"
              >
                {credit.imageUrl ? (
                  <Image
                    src={credit.imageUrl}
                    alt=""
                    width={76}
                    height={48}
                    unoptimized
                    className="h-12 w-[76px] rounded-[5px] object-cover shadow-sm shadow-black/20"
                  />
                ) : (
                  <span className="h-12 w-[76px] rounded-[5px] bg-muted" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span>{credit.cardName}</span>
                    {credit.playerLabel && (
                      <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                        {credit.playerLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-semibold leading-snug text-foreground">
                    {credit.description}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    <span className="field-label !text-[0.625rem]">
                      {RESCUE_WINDOW_LABEL[credit.window]}
                    </span>
                    <span className="text-muted-foreground">
                      Valid until <time dateTime={`${year}-12-31`}>Dec 31</time>
                    </span>
                    <span
                      className={cn(
                        'font-semibold',
                        urgent || slowPosting ? 'text-stamp' : 'text-foreground'
                      )}
                    >
                      Charge by{' '}
                      <time dateTime={creditChargeBy}>{formatShortUtcDay(creditChargeBy)}</time>
                      {slowPosting && (
                        <span className="ml-1 font-normal text-muted-foreground"> (slow posting)</span>
                      )}
                    </span>
                    {credit.endsForGood && (
                      <span className="rounded-full border border-stamp/40 bg-stamp-wash px-2 py-0.5 font-semibold text-stamp">
                        Last time — not renewed in {year + 1}
                      </span>
                    )}
                  </div>
                  {credit.changeNote && (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      From Jan 1: {credit.changeNote}
                    </p>
                  )}
                </div>
                <div className="col-span-2 flex items-center justify-between gap-4 border-t border-border pt-3 sm:col-span-1 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
                  <p className="text-xl font-bold leading-none text-foreground tabular">
                    {credit.amount > 0 ? formatRescueMoney(credit.amount) : 'Certificate'}
                  </p>
                  {credit.usageGuide && (
                    <Link
                      href={`/benefits/how-to-use/${credit.usageGuide.slug}`}
                      className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      How to use
                      <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-10 grid gap-6 border-t border-border pt-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div>
          <h2 className="font-display text-2xl text-foreground">Already used some of these?</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {anniversaryCount > 0
              ? `Your cards also carry ${anniversaryCount} anniversary credit${anniversaryCount === 1 ? '' : 's'} that reset on each card's open date, not Dec 31. `
              : ''}
            Track P1 and P2 household cards separately, upload a monthly statement PDF or CSV to auto-check posted credits, and get an email before each window closes. Free, no bank connection.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/auth/signup?callbackUrl=%2Fbenefits%3Frescue%3D1"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm shadow-black/10 transition-colors hover:bg-primary/90"
          >
            Track my cards free
          </Link>
          <Link
            href="/benefits?reconcile=1"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
          >
            Reconcile a statement
          </Link>
        </div>
      </div>
    </section>
  );
}
