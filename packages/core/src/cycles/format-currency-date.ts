// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

/**
 * Shared, database-free USD currency and UTC short-date formatters used across
 * public Year-End Rescue surfaces, dashboard banners, and statement reconciliation.
 */

const usdFormatters: Intl.NumberFormat[] = [];
let shortUtcDate: Intl.DateTimeFormat | undefined;

export function formatUsd(
  amount: number,
  options?: { fixedCents?: boolean }
): string {
  const hasFractionalCents = Math.abs(amount % 1) > 1e-6;
  const decimals = options?.fixedCents || hasFractionalCents ? 2 : 0;
  const formatter = usdFormatters[decimals] ??= new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return formatter.format(amount);
}

export function formatUsdFixed(amount: number): string {
  return formatUsd(amount, { fixedCents: true });
}

export function formatShortUtcDate(
  isoOrDay: string | null | undefined,
  fallback = ''
): string {
  if (!isoOrDay) return fallback;
  const datePart = isoOrDay.slice(0, 10);
  const parsed = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return datePart;
  shortUtcDate ??= new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return shortUtcDate.format(parsed);
}

export function formatRescueMoney(amount: number): string {
  return formatUsd(amount);
}

export function formatShortUtcDay(isoDay: string): string {
  return formatShortUtcDate(isoDay);
}
