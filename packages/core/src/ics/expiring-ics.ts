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

  for (const item of items) {
    const {
      safeByDate,
      idealSafeByDate,
      bufferPassed,
      bufferDays,
      slowPosting,
      cycleEndDay,
    } = computeSafeByDateForCycleEnd(
      item.cycleEndDate,
      { description: item.description, usageGuide: item.usageGuide },
      baseBufferDays,
      { now: item.issuerToday ? new Date(item.issuerToday) : now, cycleStartIso: item.cycleStartDate }
    );
    const safeDayEnd = nextIsoDay(safeByDate);
    const safeDayShort = formatShortUtcDay(safeByDate);
    const endDayShort = formatShortUtcDay(cycleEndDay);
    const endYear = cycleEndDay.slice(0, 4);
    const amountLabel = item.remainingAmount > 0 ? formatRescueMoney(item.remainingAmount) : 'Perk';
    const shortCard = shortenCardName(item.cardDisplayName ?? item.cardName);
    const playerPrefix = item.playerLabel ? `[${item.playerLabel}] ` : '';
    const digitsSuffix = item.lastFourDigits ? ` ••${item.lastFourDigits}` : '';

    const summary = `${playerPrefix}Use ${amountLabel} — ${shortCard}${digitsSuffix}: ${item.description}`;

    const postingLine = bufferPassed
      ? `Charge immediately (ideal ${bufferDays}-day posting buffer passed on ${formatShortUtcDay(idealSafeByDate)}); cycle closes ${endDayShort}, ${endYear}.`
      : slowPosting
        ? `Safe-by charge date: ${safeDayShort}, ${safeByDate.slice(0, 4)} (${bufferDays}-day slow-posting buffer so the charge posts before cycle close).`
        : `Safe-by charge date: ${safeDayShort}, ${safeByDate.slice(0, 4)} (${bufferDays}-day posting buffer so the charge posts before cycle close).`;

    const descriptionParts: string[] = [
      `Card: ${item.cardDisplayName ?? item.cardName}${item.playerLabel ? ` (${item.playerLabel})` : ''}${digitsSuffix}`,
      `Remaining: ${amountLabel} of ${item.maxAmount > 0 ? formatRescueMoney(item.maxAmount) : 'Perk'} — cycle closes ${endDayShort}, ${endYear}`,
      postingLine,
      item.triggerInstructions
        ? `How to trigger: ${item.triggerInstructions}`
        : 'How to trigger: Enroll if required, pay directly with the eligible card, and keep your receipt until the credit posts.',
    ];

    if (item.sunsetAfter && item.sunsetAfter <= cycleEndDay) {
      descriptionParts.push(`Warning: Last chance — this credit sunsets on ${item.sunsetAfter}.`);
    }
    if (item.upcomingChangeNote) {
      descriptionParts.push(`Upcoming change: ${item.upcomingChangeNote}`);
    }
    descriptionParts.push(`Perks ledger: ${cleanShareUrl}`);

    const uid = `expiring-${cycleEndDay}-${sanitizeIcsUidToken(item.instanceKey)}@perks-reminder.com`;
    const categories = ['Credit Card Perks', 'Expiring Credits', item.category]
      .filter(Boolean)
      .map(escapeIcsText)
      .join(',');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(safeByDate)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(safeDayEnd)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
      `URL:${cleanShareUrl}`,
      `CATEGORIES:${categories}`,
      'STATUS:CONFIRMED',
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P1DT15H',
      `DESCRIPTION:${escapeIcsText(`${summary} — 2 days until safe-post deadline (${safeDayShort})`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:PT9H',
      `DESCRIPTION:${escapeIcsText(`${summary} — last safe day to charge so it posts before ${endDayShort}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
