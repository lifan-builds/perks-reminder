// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Image from 'next/image';
import { cn } from '@/lib/utils';
import type { PublicStaticCard } from '@/lib/static-catalog';
import { buildCycleLedger, yearPosition } from '@/lib/cycle-ledger';

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const money = (amount: number) => `$${Math.round(amount).toLocaleString('en-US')}`;

interface CycleLedgerProps {
  card: PublicStaticCard;
  now: Date;
  rows?: number;
  className?: string;
}

/**
 * One card's calendar credits drawn as a 12-month cycle timeline with today's
 * vertical marker. Open windows render in primary cobalt; windows closing in
 * the current or next month render in vermilion.
 */
export default function CycleLedger({ card, now, rows = 6, className }: CycleLedgerProps) {
  const ledger = buildCycleLedger(card, rows);
  const position = yearPosition(now);
  const month = now.getUTCMonth() + 1;
  const todayLabel = `${now.getUTCDate()} ${MONTH_NAMES[now.getUTCMonth()]}`;

  return (
    <figure className={cn('min-w-0', className)}>
      <figcaption className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          {card.imageUrl && (
            <Image
              src={card.imageUrl}
              alt=""
              width={64}
              height={40}
              unoptimized
              priority
              className="h-10 w-16 shrink-0 rounded-[5px] object-cover shadow-sm shadow-black/20"
            />
          )}
          <div className="min-w-0">
            <p className="field-label">Validity record · {now.getUTCFullYear()}</p>
            <p className="truncate text-sm font-semibold text-foreground">{card.name}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-stamp" />
            Closing soon
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-primary" />
            Open window
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] border border-border bg-muted" />
            Past
          </span>
        </div>
      </figcaption>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
        <div className="hidden sm:block" aria-hidden="true" />
        <div className="relative col-span-2 grid grid-cols-12 text-center text-[0.6875rem] font-semibold tracking-wider text-muted-foreground sm:col-span-1" aria-hidden="true">
          {MONTHS.map((label, index) => (
            <span key={index} className={cn(index + 1 === month && 'text-foreground')}>
              {label}
            </span>
          ))}
        </div>
        <div className="hidden w-16 sm:block" aria-hidden="true" />

        <div className="relative col-span-2 sm:col-span-3">
          <ul className="mt-2 divide-y divide-border/60" aria-label={`${card.name} calendar credits`}>
            {ledger.map((row) => {
              const open = row.windows.find((window) => window.start <= month && month <= window.end);
              const closingSoon = open && open.end - month <= 1;
              return (
                <li
                  key={row.key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]"
                >
                  <div className="min-w-0 sm:pr-2">
                    <p
                      className="truncate text-sm font-medium leading-5 text-foreground"
                      title={row.label}
                    >
                      {row.label.replace(/^\$[\d,.]+\s+/, '')}
                    </p>
                    <p className="text-xs leading-4 text-muted-foreground">{row.cadence}</p>
                  </div>
                  <p className="text-sm font-semibold leading-none text-foreground tabular sm:order-last sm:w-16 sm:text-right">
                    {money(row.annual)}
                  </p>
                  <div
                    className="relative col-span-2 grid h-3.5 grid-cols-12 gap-[3px] sm:col-span-1"
                    role="img"
                    aria-label={`${row.cadence}${open ? `; current window ends ${MONTH_NAMES[open.end - 1]}` : ''}`}
                  >
                    {row.windows.map((window) => {
                      const isOpen = window === open;
                      const isPast = window.end < month;
                      return (
                        <span
                          key={`${window.start}-${window.end}`}
                          style={{ gridColumn: `${window.start} / ${window.end + 1}` }}
                          className={cn(
                            'rounded-[4px] border transition-colors',
                            isOpen
                              ? closingSoon
                                ? 'border-stamp/80 bg-stamp/90'
                                : 'border-primary/80 bg-primary/90'
                              : isPast
                                ? 'border-border/80 bg-muted'
                                : 'border-primary/30 bg-primary/10'
                          )}
                        />
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>

          <div
            className="pointer-events-none absolute inset-y-0 left-0 right-0 grid grid-cols-[minmax(0,1fr)] sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_4rem] sm:gap-x-4"
            aria-hidden="true"
          >
            <div className="hidden sm:block" />
            <div className="relative">
              <span
                className="absolute -top-1 bottom-0 w-px bg-stamp"
                style={{ left: `${(position / 12) * 100}%` }}
              />
              <span
                className="absolute -bottom-6 -translate-x-1/2 whitespace-nowrap rounded-full bg-stamp px-2.5 py-0.5 text-[0.625rem] font-bold tracking-[0.1em] text-stamp-foreground shadow-xs"
                style={{ left: `${(position / 12) * 100}%` }}
              >
                TODAY · {todayLabel.toUpperCase()}
              </span>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
