// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { formatRescueMoney, formatShortUtcDay } from '../cycles/format-currency-date.js';
import {
  creditPostingBufferDays,
  creditSafeByDate,
  DEFAULT_POSTING_BUFFER_DAYS,
  isSlowPostingCredit,
  RESCUE_WINDOW_LABEL,
  type RescueCredit,
} from './year-end-rescue.js';

const DEFAULT_SITE_URL = 'https://www.perks-reminder.com';

export type RescueWalletSlot = 'P1' | 'P2';

export interface ScopedRescueCredit extends RescueCredit {
  instanceKey: string;
  playerLabel: RescueWalletSlot | null;
}

export function shortenCardName(cardName: string): string {
  return cardName
    .replace(/^American Express /, 'Amex ')
    .replace(/ World Elite Mastercard$/, '')
    .replace(/ American Express Card$/, ' Amex');
}

const ICS_MAX_OCTETS = 75;
const ICS_UID_TOKEN_MAX_LENGTH = 80;
const UTF8_ENCODER = new TextEncoder();

/** RFC 5545 §3.3.11 TEXT escaping. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Strips CR/LF control characters from URI property values (`URL:`). */
export function sanitizeIcsUri(url: string): string {
  return url.replace(/[\r\n]+/g, '').trim();
}

/** RFC 5545 §3.1 line folding at 75 UTF-8 octets with CRLF + single space continuation. */
export function foldIcsLine(line: string): string {
  if (UTF8_ENCODER.encode(line).length <= ICS_MAX_OCTETS) {
    return line;
  }

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = ICS_MAX_OCTETS;

  for (const char of line) {
    const charBytes = UTF8_ENCODER.encode(char).length;
    if (currentBytes + charBytes > limit && current.length > 0) {
      chunks.push(current);
      current = char;
      currentBytes = charBytes;
      limit = ICS_MAX_OCTETS - 1; // Reserve 1 octet for the leading space on continuation lines.
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join('\r\n ');
}

export function formatIcsDate(isoDay: string): string {
  return isoDay.replace(/-/g, '');
}

export function nextIsoDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function formatIcsUtcTimestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function deterministicShortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((code << 3) | (code >>> 5)), 0x85ebca6b) >>> 0;
  }
  return ((h1 ^ (h2 >>> 1)) >>> 0).toString(16).padStart(8, '0');
}

export function sanitizeIcsUidToken(raw: string): string {
  const sanitized = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!sanitized) {
    return `credit-${deterministicShortHash(raw)}`;
  }
  if (sanitized.length <= ICS_UID_TOKEN_MAX_LENGTH) {
    return sanitized;
  }

  const hashSuffix = deterministicShortHash(raw);
  const maxPrefixLen = ICS_UID_TOKEN_MAX_LENGTH - hashSuffix.length - 1;
  const prefix = sanitized.slice(0, maxPrefixLen).replace(/-+$/g, '');
  return `${prefix}-${hashSuffix}`;
}

export interface BuildRescueIcsOptions {
  credits: readonly ScopedRescueCredit[];
  year: number;
  baseBufferDays?: number;
  shareUrl?: string;
  now?: Date;
}

/**
 * Generates an RFC 5545 compliant .ics calendar containing actionable safe-post
 * deadline events and 9 AM VALARM reminders for each expiring Dec 31 credit.
 */
export function buildRescueIcsCalendar({
  credits,
  year,
  baseBufferDays = DEFAULT_POSTING_BUFFER_DAYS,
  shareUrl = `${DEFAULT_SITE_URL}/benefits`,
  now = new Date(),
}: BuildRescueIcsOptions): string {
  const dtstamp = formatIcsUtcTimestamp(now);
  const cleanShareUrl = sanitizeIcsUri(shareUrl);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Perks Reminder//Year-End Rescue//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Dec 31 Credit Rescue (${year})`)}`,
    `X-WR-CALDESC:${escapeIcsText(`Safe-post deadlines for Dec 31 expiring credit card perks from ${DEFAULT_SITE_URL}`)}`,
  ];

  for (const credit of credits) {
    const slowPosting = isSlowPostingCredit(credit);
    const effectiveBuffer = creditPostingBufferDays(credit, baseBufferDays);
    const safeDay = creditSafeByDate(credit, year, baseBufferDays);
    const safeDayEnd = nextIsoDay(safeDay);
    const safeDayShort = formatShortUtcDay(safeDay);
    const amountLabel = credit.amount > 0 ? formatRescueMoney(credit.amount) : 'Certificate';
    const shortCard = shortenCardName(credit.cardName);
    const playerPrefix = credit.playerLabel ? `[${credit.playerLabel}] ` : '';

    const summary = `${playerPrefix}Use ${amountLabel} — ${shortCard}: ${credit.description}`;
    const eventUrl = cleanShareUrl;

    const descriptionParts: string[] = [
      `Card: ${credit.cardName}${credit.playerLabel ? ` (${credit.playerLabel})` : ''}`,
      `Value: ${amountLabel} (${RESCUE_WINDOW_LABEL[credit.window]} — expires Dec 31, ${year})`,
      slowPosting
        ? `Safe-by charge date: ${safeDayShort}, ${year} (${effectiveBuffer}-day slow-posting buffer so the charge posts before Jan 1).`
        : `Safe-by charge date: ${safeDayShort}, ${year} (${effectiveBuffer}-day posting buffer so the charge posts before Jan 1).`,
      credit.triggerInstructions
        ? `How to trigger: ${credit.triggerInstructions}`
        : 'How to trigger: Enroll if required, pay directly with the eligible card, and keep your receipt until the credit posts.',
    ];

    if (credit.endsForGood) {
      descriptionParts.push(`Warning: Last chance — this credit is not renewed in ${year + 1}.`);
    }
    if (credit.changeNote) {
      descriptionParts.push(`From Jan 1: ${credit.changeNote}`);
    }
    descriptionParts.push(`Perks ledger: ${cleanShareUrl}`);

    const uid = `rescue-${year}-${sanitizeIcsUidToken(credit.instanceKey)}@perks-reminder.com`;
    const categories = ['Credit Card Perks', 'Year-End Rescue', credit.category]
      .filter(Boolean)
      .map(escapeIcsText)
      .join(',');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(safeDay)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(safeDayEnd)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
      `URL:${eventUrl}`,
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
      `DESCRIPTION:${escapeIcsText(`${summary} — last safe day to charge so it posts before Dec 31`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
