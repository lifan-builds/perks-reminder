// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

export const DEFAULT_MIN_CALENDAR_YEAR = 1950;
export const DEFAULT_MAX_CALENDAR_YEAR = 2100;

export const formatDate = (date: Date | null): string => {
  if (!date) return 'N/A';
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(dateObj.getTime())) return 'N/A';

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateObj);
};

/**
 * Normalize a date to midnight UTC (00:00:00.000Z).
 */
export function normalizeCycleDate(date: Date): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      0,
      0,
      0,
      0
    )
  );
}

/**
 * UTC calendar day string (`YYYY-MM-DD`) for an instant.
 */
export function formatUtcDay(date: Date): string {
  return normalizeCycleDate(date).toISOString().slice(0, 10);
}

/**
 * End of UTC calendar day (`23:59:59.999Z`) for a Date or `YYYY-MM-DD` string.
 */
export function endOfUtcDay(dateOrIso: Date | string): Date {
  const start =
    typeof dateOrIso === 'string'
      ? parseIsoDateOnly(dateOrIso) ?? toUtcDate(dateOrIso)
      : normalizeCycleDate(dateOrIso);
  if (!start || Number.isNaN(start.getTime())) {
    throw new Error(`Invalid date for endOfUtcDay: ${String(dateOrIso)}`);
  }
  return new Date(
    Date.UTC(
      start.getUTCFullYear(),
      start.getUTCMonth(),
      start.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );
}

/**
 * Parse a strict `YYYY-MM-DD` calendar date into UTC midnight, verifying no
 * calendar rollover (e.g. rejects `2026-02-29`, `2026-04-31`) and enforcing
 * optional year bounds (`1950..2100` by default).
 */
export function parseIsoDateOnly(
  value: string,
  bounds?: { minYear?: number; maxYear?: number }
): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const minYear = bounds?.minYear ?? DEFAULT_MIN_CALENDAR_YEAR;
  const maxYear = bounds?.maxYear ?? DEFAULT_MAX_CALENDAR_YEAR;
  if (year < minYear || year > maxYear || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

export function isValidIsoCalendarDate(
  value: string,
  bounds?: { minYear?: number; maxYear?: number }
): boolean {
  return parseIsoDateOnly(value, bounds) !== null;
}

/**
 * Construct a UTC midnight date clamping `day` to the target month's length
 * (e.g., Feb 29 -> Feb 28 in common years, 31 -> 30 in April).
 */
export function clampedUtcDate(year: number, monthIndex: number, day: number): Date {
  const normalizedYear = year + Math.floor(monthIndex / 12);
  const normalizedMonth = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(normalizedYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(normalizedYear, normalizedMonth, Math.min(day, lastDay), 0, 0, 0, 0));
}

/**
 * Advance a UTC date by `months` months preserving the anchor's day-of-month
 * via clamping rather than JS `setUTCMonth` spillover drift.
 */
export function addClampedUtcMonths(anchor: Date, months: number): Date {
  return clampedUtcDate(
    anchor.getUTCFullYear(),
    anchor.getUTCMonth() + months,
    anchor.getUTCDate()
  );
}

const HAS_EXPLICIT_TZ_RE = /(?:Z|[+-]\d{2}:?\d{2}|\bGMT\b|\bUTC\b)$/i;

/**
 * Convert a `Date`, ISO `YYYY-MM-DD`, ISO timestamp, or human calendar string
 * into UTC midnight without local-timezone off-by-one shifts on date strings.
 */
export function toUtcDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : normalizeCycleDate(value);
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoOnly = parseIsoDateOnly(trimmed, { minYear: 1900, maxYear: 2200 });
  if (isoOnly) return isoOnly;

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;

  if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(trimmed) || HAS_EXPLICIT_TZ_RE.test(trimmed)) {
    return normalizeCycleDate(date);
  }

  // Natural date strings like "May 1, 2026" parse at local midnight in JS;
  // read local Y/M/D so UTC+ timezones never shift backward by one day.
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0));
}
