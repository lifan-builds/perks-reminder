// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { isCatalogIsoDate } from '../catalog/lifecycle.js';

export interface BiltAccount {
  openedDate?: string | null;
  /** First Card Anniversary Date shown by Bilt, not the date the card was opened. */
  biltFirstAnniversary?: string | null;
  /** null means the holder has not confirmed whether they elected legacy rewards. */
  biltLegacyElection?: boolean | null;
}

export const BILT_OLD_CASH = 'benefit:bilt-palladium:200-annual-bilt-cash-credit';
const change = '2027-01-01';
const pacific = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function biltDay(instant: Date): string {
  const parts = pacific.formatToParts(instant);
  return ['year', 'month', 'day'].map(key => parts.find(p => p.type === key)!.value).join('-');
}

export function isBiltCard(key: string): boolean {
  return key === 'card:bilt-obsidian' || key === 'card:bilt-palladium';
}

export function isBiltCredit(key?: string | null): key is string {
  return !!key && /^benefit:bilt-(obsidian|palladium):\d+-(annual-bilt-cash-credit|semi-annual-bilt-travel-hotel-credit)/.test(key);
}

function anniversary(first: string, year: number) {
  const day = year + first.slice(4);
  return isCatalogIsoDate(day) ? day : year + '-02-28';
}

export function biltAccountError(account: BiltAccount): string | null {
  const { openedDate, biltFirstAnniversary: first, biltLegacyElection: legacy } = account;
  if (first && (!isCatalogIsoDate(first) || (openedDate &&
      first <= anniversary(openedDate, Number(openedDate.slice(0, 4)) + 1)))) {
    return 'Use the anniversary of the first billing cycle that started after opening, more than a year from the opening date.';
  }
  if (legacy && openedDate && openedDate >= change) return 'Legacy Election requires a Bilt account opened before 2027.';
  return null;
}

export function biltEligibility(account: BiltAccount, now: Date) {
  const { openedDate, biltFirstAnniversary: first, biltLegacyElection: legacy } = account;
  const today = biltDay(now);
  const earlier = !!openedDate && openedDate < change;
  const missing: string[] = [];
  if (!openedDate) missing.push('opening date');
  if (!first) missing.push('first Bilt billing anniversary');
  if ((!openedDate || earlier) && legacy == null) missing.push('Legacy Election');
  const transition = earlier && first ? anniversary(first, Math.max(2027, Number(first.slice(0, 4)))) : null;
  const structure = !openedDate || today < openedDate ? 'UNCONFIRMED'
    : !earlier ? 'CONSOLIDATED'
    : legacy ? 'LEGACY'
    : today < change || (transition && today < transition) ? 'ORIGINAL'
    : !transition || legacy == null ? 'UNCONFIRMED' : 'CONSOLIDATED';
  return { structure, transition: legacy === false ? transition : null, missing };
}

// Ledger keys are civil dates. Store the actual last Pacific instant for time comparisons.
export function biltDayEnd(day: string): Date {
  const midnight = Date.parse(day) + 86400000;
  const seven = new Date(midnight + 7 * 3600000);
  return new Date(seven.getTime() + (biltDay(seven) === day ? 3600000 : 0) - 1);
}

export function biltCashExpiry(earned: string): Date {
  const date = new Date(earned);
  const last = new Date(Date.UTC(date.getUTCFullYear() + 1, date.getUTCMonth() + 1, 0));
  return biltDayEnd(last.toISOString().slice(0, 10));
}

export type BiltWindow = { cycleStartDate: Date; cycleEndDate: Date; occurrenceIndex: number };

/** A null result delegates unrelated benefits to the ordinary cycle engine. */
export function biltWindows(key: string | null | undefined, account: BiltAccount, now: Date): BiltWindow[] | null {
  if (!isBiltCredit(key)) return null;
  const { openedDate, biltFirstAnniversary: first, biltLegacyElection: legacy } = account;
  const today = biltDay(now);
  const year = Number(today.slice(0, 4));
  if (openedDate && openedDate > today) return [];
  if (key.includes('hotel-credit')) {
    const { structure, transition } = biltEligibility(account, now);
    if (structure === 'CONSOLIDATED' || (today >= change && structure === 'UNCONFIRMED')) return [];
    const h1 = key.endsWith('jan-jun');
    if (h1 !== (today.slice(5, 7) <= '06')) return [];
    const start = year + (h1 ? '-01-01' : '-07-01');
    let end = year + (h1 ? '-06-30' : '-12-31');
    if (transition && transition <= end) end = new Date(Date.parse(transition) - 86400000).toISOString().slice(0, 10);
    return [{ cycleStartDate: new Date(start), cycleEndDate: biltDayEnd(end), occurrenceIndex: 0 }];
  }
  if (!openedDate) return [];
  // Include the previous issuance when two grants overlap until month-end.
  const grants = [openedDate];
  if (first) {
    for (const y of [year - 1, year]) {
      const issue = anniversary(first, y);
      if (issue >= first && issue > openedDate) grants.push(issue);
    }
  }
  const windows: BiltWindow[] = [];
  for (const issue of grants) {
    if (issue > today) continue;
    if (openedDate < change && issue >= change && legacy == null) continue;
    const original = issue < change || (openedDate < change && legacy === true);
    if ((key === BILT_OLD_CASH) !== original) continue;
    const cycleEndDate = biltCashExpiry(issue);
    if (cycleEndDate >= now) windows.push({ cycleStartDate: new Date(issue), cycleEndDate, occurrenceIndex: 0 });
  }
  return windows;
}
