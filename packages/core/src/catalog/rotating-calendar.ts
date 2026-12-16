// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { EarnCap, EarnRateRule, SpendCategory } from './earn-rates.js';

export type CalendarQuarter = 1 | 2 | 3 | 4;
export type QuarterKey = `${number}-Q${CalendarQuarter}`;

export interface RotatingQuarterEntry {
  quarter: QuarterKey;
  categories: readonly SpendCategory[];
  merchants?: readonly string[];
  label: string;
  cap: EarnCap;
}

const STANDARD_ROTATING_CAP: EarnCap = {
  amountUsd: 1500,
  period: 'quarterly',
  scope: 'combined_bonus',
  fallbackRate: 1,
};

export const ROTATING_CALENDAR_CARDS = [
  'card:freedom-flex',
  'card:chase-freedom-og',
  'card:discover-it',
] as const;

export type RotatingCalendarCardKey = (typeof ROTATING_CALENDAR_CARDS)[number];

const CHASE_FREEDOM_ROTATING_QUARTERS: readonly RotatingQuarterEntry[] = [
  {
    quarter: '2026-Q1',
    categories: ['groceries', 'entertainment'],
    label: 'Q1 2026: Grocery Stores, Fitness Clubs & Spa Services',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2026-Q2',
    categories: ['online_retail', 'hotels', 'dining'],
    merchants: ['amazon'],
    label: 'Q2 2026: Amazon.com, Select Streaming & Hotels',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2026-Q3',
    categories: ['gas_ev', 'entertainment'],
    label: 'Q3 2026: Gas Stations, EV Charging & Live Entertainment',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2026-Q4',
    categories: ['online_retail', 'wholesale_clubs'],
    merchants: ['paypal', 'costco'],
    label: 'Q4 2026: PayPal, Department Stores & Wholesale Clubs',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2027-Q1',
    categories: ['groceries', 'streaming'],
    label: 'Q1 2027: Grocery Stores & Top Streaming Services',
    cap: STANDARD_ROTATING_CAP,
  },
];

const DISCOVER_IT_ROTATING_QUARTERS: readonly RotatingQuarterEntry[] = [
  {
    quarter: '2026-Q1',
    categories: ['dining', 'drugstores'],
    label: 'Q1 2026: Restaurants & Drug Stores',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2026-Q2',
    categories: ['groceries', 'wholesale_clubs'],
    label: 'Q2 2026: Grocery Stores & Wholesale Clubs (Discover network)',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2026-Q3',
    categories: ['gas_ev', 'transit', 'utilities'],
    label: 'Q3 2026: Gas Stations, EV Charging, Public Transit & Utilities',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2026-Q4',
    categories: ['online_retail'],
    merchants: ['amazon', 'target'],
    label: 'Q4 2026: Amazon.com & Target',
    cap: STANDARD_ROTATING_CAP,
  },
  {
    quarter: '2027-Q1',
    categories: ['groceries', 'other'],
    merchants: ['home_improvement', 'department_store', 'saks'],
    label: 'Q1 2027: Grocery Stores, Home Improvement Stores & Department Stores',
    cap: STANDARD_ROTATING_CAP,
  },
];

export const ROTATING_CALENDAR: Readonly<
  Record<RotatingCalendarCardKey, readonly RotatingQuarterEntry[]>
> = {
  'card:freedom-flex': CHASE_FREEDOM_ROTATING_QUARTERS,
  'card:chase-freedom-og': CHASE_FREEDOM_ROTATING_QUARTERS,
  'card:discover-it': DISCOVER_IT_ROTATING_QUARTERS,
};

export function getQuarterKey(date: Date): QuarterKey {
  const year = date.getUTCFullYear();
  const quarter = (Math.floor(date.getUTCMonth() / 3) + 1) as CalendarQuarter;
  return `${year}-Q${quarter}`;
}

export function getNextQuarterKey(date: Date): QuarterKey {
  const year = date.getUTCFullYear();
  const quarter = (Math.floor(date.getUTCMonth() / 3) + 1) as CalendarQuarter;
  if (quarter === 4) {
    return `${year + 1}-Q1`;
  }
  return `${year}-Q${(quarter + 1) as CalendarQuarter}`;
}

export function getQuarterEndIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const quarter = (Math.floor(date.getUTCMonth() / 3) + 1) as CalendarQuarter;
  const endMonth = quarter * 3;
  const lastDay = new Date(Date.UTC(year, endMonth, 0));
  return lastDay.toISOString().slice(0, 10);
}

export function getRotatingQuarterEntry(
  cardCatalogKey: string,
  now: Date,
): RotatingQuarterEntry | undefined {
  const entries = ROTATING_CALENDAR[cardCatalogKey as RotatingCalendarCardKey];
  if (!entries) return undefined;
  const currentQuarter = getQuarterKey(now);
  return entries.find((entry) => entry.quarter === currentQuarter);
}

export function getActiveRotatingRules(
  cardCatalogKey: string,
  now: Date,
): EarnRateRule[] {
  const entry = getRotatingQuarterEntry(cardCatalogKey, now);
  if (!entry) return [];

  return entry.categories.map((category) => ({
    category,
    rate: 5,
    isRotating: true,
    ...(entry.merchants && entry.merchants.length > 0 && (category === 'online_retail' || category === 'other')
      ? { merchantWhitelist: entry.merchants }
      : {}),
    cap: entry.cap,
    note: `${entry.label} (up to $${entry.cap.amountUsd.toLocaleString('en-US')}/qtr; activation required)`,
  }));
}

export function hasRotatingCalendarQuarter(
  cardCatalogKey: RotatingCalendarCardKey,
  quarter: QuarterKey,
): boolean {
  const entries = ROTATING_CALENDAR[cardCatalogKey];
  return entries.some((entry) => entry.quarter === quarter);
}
