// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { formatRescueMoney, formatShortUtcDay } from '../cycles/format-currency-date.js';
import {
  creditPostingBufferDays,
  DEFAULT_POSTING_BUFFER_DAYS,
  isSlowPostingCredit,
} from './year-end-rescue.js';
import {
  escapeIcsText,
  foldIcsLine,
  formatIcsDate,
  formatIcsUtcTimestamp,
  nextIsoDay,
  sanitizeIcsUidToken,
  sanitizeIcsUri,
  shortenCardName,
} from './year-end-rescue-ics.js';

const DEFAULT_SITE_URL = 'https://www.perks-reminder.com';

export interface ExpiringCreditIcsItem {
  instanceKey: string;
  cardName: string;
  cardDisplayName?: string;
  issuer: string;
  playerLabel: string | null;
  lastFourDigits?: string | null;
  description: string;
  category: string;
  remainingAmount: number;
  maxAmount: number;
  cycleStartDate?: string; // optional ISO string or YYYY-MM-DD lower clamp
  cycleEndDate: string;
  issuerToday?: string; // ISO string or YYYY-MM-DD
  usageGuide: { slug: string; title: string } | null;
  triggerInstructions?: string | null;
  sunsetAfter?: string | null;
  upcomingChangeNote?: string | null;
}

export interface BuildExpiringCreditsIcsOptions {
  items: readonly ExpiringCreditIcsItem[];
  baseBufferDays?: number;
  calendarName?: string;
  shareUrl?: string;
  now?: Date;
}

/**
 * Computes the safe-by UTC day (`YYYY-MM-DD`) to charge a credit before a
 * cycle's closing day (`cycleEndIso`, e.g. `2026-12-31T23:59:59.999Z`),
 * clamped against `today` and `cycleStartIso` so `.ics` reminders never emit
 * past `DTSTART` events when a buffer has already elapsed or on short weekly cycles.
 */
export function computeSafeByDateForCycleEnd(
  cycleEndIso: string,
  credit: { description: string; usageGuide: { slug: string; title: string } | null },
  baseBufferDays: number = DEFAULT_POSTING_BUFFER_DAYS,
  options?: { now?: Date; cycleStartIso?: string | null }
): {
  safeByDate: string;
  idealSafeByDate: string;
  bufferPassed: boolean;
  bufferDays: number;
  slowPosting: boolean;
  cycleEndDay: string;
} {
  const cycleEndDay = cycleEndIso.slice(0, 10);
  const slowPosting = isSlowPostingCredit(credit);
  const bufferDays = creditPostingBufferDays(credit, baseBufferDays);
  const endDate = new Date(`${cycleEndDay}T00:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() - bufferDays);
  const idealSafeByDate = endDate.toISOString().slice(0, 10);

  let safeByDate = idealSafeByDate;
  if (options?.cycleStartIso) {
    const startDay = options.cycleStartIso.slice(0, 10);
    if (startDay > safeByDate && startDay <= cycleEndDay) {
      safeByDate = startDay;
    }
  }
  if (options?.now) {
    const todayDay = options.now.toISOString().slice(0, 10);
    if (todayDay > safeByDate && todayDay <= cycleEndDay) {
      safeByDate = todayDay;
    }
  }
  if (safeByDate > cycleEndDay) {
    safeByDate = cycleEndDay;
  }

  return {
    safeByDate,
    idealSafeByDate,
    bufferPassed: safeByDate > idealSafeByDate,
    bufferDays,
    slowPosting,
    cycleEndDay,
  };
}

/**
 * Generates an RFC 5545 compliant `.ics` calendar for any set of expiring open
 * wallet credits with safe-by posting-buffer deadlines and 9 AM `VALARM` alerts.
 */
export function buildExpiringCreditsIcs({
  items,
  baseBufferDays = DEFAULT_POSTING_BUFFER_DAYS,
  calendarName = 'Perks Reminder — Expiring Credits',
  shareUrl = `${DEFAULT_SITE_URL}/benefits`,
  now = new Date(),
}: BuildExpiringCreditsIcsOptions): string {
  const dtstamp = formatIcsUtcTimestamp(now);
  const cleanShareUrl = sanitizeIcsUri(shareUrl);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Perks Reminder//Expiring Credits//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    `X-WR-CALDESC:${escapeIcsText(`Safe-post deadlines for expiring credit card perks from ${DEFAULT_SITE_URL}`)}`,
  ];

  type DigestItem = {
    item: ExpiringCreditIcsItem;
    safeByDate: string;
    idealSafeByDate: string;
    bufferPassed: boolean;
    bufferDays: number;
    slowPosting: boolean;
    cycleEndDay: string;
    summary: string;
    amountLabel: string;
    shortCard: string;
    safeDayShort: string;
    endDayShort: string;
  };

  const digestByDate = new Map<string, DigestItem[]>();
  for (const item of items) {
    const safe = computeSafeByDateForCycleEnd(
      item.cycleEndDate,
      { description: item.description, usageGuide: item.usageGuide },
      baseBufferDays,
      { now: item.issuerToday ? new Date(item.issuerToday) : now, cycleStartIso: item.cycleStartDate },
    );
    const safeDayShort = formatShortUtcDay(safe.safeByDate);
    const cycleEndDay = safe.cycleEndDay;
    const amountLabel = item.remainingAmount > 0 ? formatRescueMoney(item.remainingAmount) : 'Perk';
    const shortCard = shortenCardName(item.cardDisplayName ?? item.cardName);
    const playerPrefix = item.playerLabel ? `[${item.playerLabel}] ` : '';
    const digitsSuffix = item.lastFourDigits ? ` ••${item.lastFourDigits}` : '';
    const entry: DigestItem = {
      item,
      ...safe,
      cycleEndDay,
      summary: `${playerPrefix}${shortCard}${digitsSuffix} — ${item.description}`,
      amountLabel,
      shortCard,
      safeDayShort,
      endDayShort: formatShortUtcDay(cycleEndDay),
    };
    const group = digestByDate.get(safe.safeByDate) ?? [];
    group.push(entry);
    digestByDate.set(safe.safeByDate, group);
  }

  for (const [safeByDate, group] of [...digestByDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const safeDayEnd = nextIsoDay(safeByDate);
    const totalAmount = group.reduce((sum, entry) => sum + Math.max(0, entry.item.remainingAmount), 0);
    const totalLabel = totalAmount > 0 ? formatRescueMoney(totalAmount) : `${group.length} perks`;
    const summary = `Use ${totalLabel} — ${group.length} perk${group.length === 1 ? '' : 's'} due ${formatShortUtcDay(safeByDate)}`;
    const checklist = group.map((entry) => {
      const item = entry.item;
      const card = `${item.cardDisplayName ?? item.cardName}${item.playerLabel ? ` (${item.playerLabel})` : ''}${item.lastFourDigits ? ` ••${item.lastFourDigits}` : ''}`;
      const trigger = item.triggerInstructions || 'Enroll if required, pay directly with the eligible card, and keep your receipt until the credit posts.';
      return `- ${card} — ${item.description} (${entry.amountLabel}). How to trigger: ${trigger}`;
    });
    const descriptionParts = [
      `Monthly perk digest: ${group.length} item${group.length === 1 ? '' : 's'}, ${totalLabel} total.`,
      ...checklist,
      `Perks checkup: ${cleanShareUrl}`,
    ];
    const uidToken = group.map((entry) => sanitizeIcsUidToken(entry.item.instanceKey)).sort().join('-').slice(0, 120);
    const uid = `digest-${safeByDate}-${uidToken || 'perks'}@perks-reminder.com`;
    const categories = ['Credit Card Perks', 'Reminder Digest'];

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(safeByDate)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(safeDayEnd)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
      `URL:${cleanShareUrl}`,
      `CATEGORIES:${categories.map(escapeIcsText).join(',')}`,
      'STATUS:CONFIRMED',
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:PT9H',
      `DESCRIPTION:${escapeIcsText(`${summary} — gentle reminder`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
