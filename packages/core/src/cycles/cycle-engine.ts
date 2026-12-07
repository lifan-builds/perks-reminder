// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { BenefitCycleAlignment, BenefitFrequency } from '../types/index.js';
import {
  addClampedUtcMonths,
  endOfUtcDay,
  formatUtcDay,
  normalizeCycleDate,
  toUtcDate,
} from './dateUtils.js';

export interface CycleWindow {
  cycleStartDate: Date;
  cycleEndDate: Date;
}

export interface CycleWindowSpec {
  id?: string;
  description?: string;
  frequency: BenefitFrequency;
  cycleAlignment?: BenefitCycleAlignment | null;
  fixedCycleStartMonth?: number | null;
  fixedCycleDurationMonths?: number | null;
  occurrencesInCycle?: number | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  effectiveFrom?: Date | string | null;
  sunsetAfter?: Date | string | null;
  creditCardId?: string | null;
  isCustom?: boolean;
}

export interface CycleWindowContext {
  cardOpenedDate?: Date | string | null;
  fallbackAnchorDate?: Date | string | null;
  cardEffectiveFrom?: Date | string | null;
  cardSunsetAfter?: Date | string | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VALID_FREQUENCIES = new Set<string>(Object.values(BenefitFrequency));

function parseOptionalCycleBound(
  value: Date | string | null | undefined,
  label: string
): Date | null {
  if (value === undefined || value === null) return null;
  const parsed = toUtcDate(value);
  if (!parsed || Number.isNaN(parsed.getTime())) {
    throw new Error(`Could not calculate valid benefit cycle dates: invalid ${label}.`);
  }
  return parsed;
}

export function hasExplicitCalendarFixedWindow(
  spec: Pick<
    CycleWindowSpec,
    'frequency' | 'cycleAlignment' | 'fixedCycleStartMonth' | 'fixedCycleDurationMonths'
  >
): boolean {
  return (
    spec.cycleAlignment === BenefitCycleAlignment.CALENDAR_FIXED &&
    spec.fixedCycleStartMonth != null &&
    spec.fixedCycleDurationMonths != null &&
    Number.isInteger(spec.fixedCycleStartMonth) &&
    Number.isInteger(spec.fixedCycleDurationMonths) &&
    spec.fixedCycleStartMonth >= 1 &&
    spec.fixedCycleStartMonth <= 12 &&
    spec.fixedCycleDurationMonths > 0 &&
    spec.fixedCycleDurationMonths <= 12
  );
}

/**
 * Pure 10-year lifetime window for a ONE_TIME benefit, starting at UTC midnight
 * of `benefitStartDate` and clamping leap days (Feb 29 -> Feb 28).
 */
export function calculateOneTimeLifetimeWindow(benefitStartDate: Date): CycleWindow {
  if (!(benefitStartDate instanceof Date) || Number.isNaN(benefitStartDate.getTime())) {
    throw new Error('Could not calculate valid one-time benefit lifetime dates.');
  }

  const cycleStartDate = normalizeCycleDate(benefitStartDate);
  const nextDecadeStart = addClampedUtcMonths(cycleStartDate, 120);
  const cycleEndDate = endOfUtcDay(nextDecadeStart);
  return { cycleStartDate, cycleEndDate };
}

/**
 * Compute anchored recurring cycle containing `referenceDate` using drift-free
 * `addClampedUtcMonths` stepping for monthly, quarterly, yearly, or multi-year spans.
 */
function resolveMonthAnchoredCycle(
  anchorInput: Date,
  referenceDate: Date,
  monthsPerCycle: number
): CycleWindow {
  const anchor = normalizeCycleDate(anchorInput);
  const cycleStartAt = (index: number) => addClampedUtcMonths(anchor, index * monthsPerCycle);
  const monthDelta =
    (referenceDate.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    (referenceDate.getUTCMonth() - anchor.getUTCMonth());

  let index = Math.max(0, Math.floor(monthDelta / monthsPerCycle));
  while (index > 0 && cycleStartAt(index).getTime() > referenceDate.getTime()) {
    index -= 1;
  }
  while (cycleStartAt(index + 1).getTime() <= referenceDate.getTime()) {
    index += 1;
  }

  const cycleStartDate = cycleStartAt(index);
  const cycleEndDate = new Date(cycleStartAt(index + 1).getTime() - 1);
  return { cycleStartDate, cycleEndDate };
}

/**
 * Read-only helper returning the upcoming fixed window (`window.start > referenceDate`)
 * when callers wish to preview when a seasonal fixed benefit opens next without
 * persisting future `BenefitStatus` rows.
 */
export function projectNextFixedWindow(
  fixedCycleStartMonth: number,
  fixedCycleDurationMonths: number,
  referenceDate: Date
): CycleWindow | null {
  if (
    Number.isNaN(referenceDate.getTime()) ||
    fixedCycleStartMonth < 1 ||
    fixedCycleStartMonth > 12 ||
    fixedCycleDurationMonths <= 0 ||
    fixedCycleDurationMonths > 12
  ) {
    return null;
  }

  const refYear = referenceDate.getUTCFullYear();
  const candidates = [refYear - 1, refYear, refYear + 1].map((year) => {
    const start = new Date(Date.UTC(year, fixedCycleStartMonth - 1, 1, 0, 0, 0, 0));
    const end = new Date(addClampedUtcMonths(start, fixedCycleDurationMonths).getTime() - 1);
    return { cycleStartDate: start, cycleEndDate: end };
  });

  return (
    candidates.find(
      (window) =>
        referenceDate.getTime() >= window.cycleStartDate.getTime() &&
        referenceDate.getTime() <= window.cycleEndDate.getTime()
    ) ??
    candidates.find((window) => window.cycleStartDate.getTime() > referenceDate.getTime()) ??
    null
  );
}

function monthsForFrequency(frequency: BenefitFrequency): number {
  switch (frequency) {
    case BenefitFrequency.MONTHLY:
      return 1;
    case BenefitFrequency.QUARTERLY:
      return 3;
    case BenefitFrequency.YEARLY:
      return 12;
    default:
      throw new Error(`Unsupported frequency for cycle calculation: ${frequency}`);
  }
}

/**
 * Canonical unified cycle resolver.
 *
 * Returns `null` (and never persists/pre-materializes) when:
 * - `referenceDate` precedes `cardOpenedDate`, `startDate`, `effectiveFrom`, or `cardEffectiveFrom`
 * - `referenceDate` exceeds `endDate`, `sunsetAfter`, or `cardSunsetAfter`
 * - `spec` is a single-window `CALENDAR_FIXED` perk evaluated outside its open window
 * - `spec` requires a durable anchor (`cardOpenedDate` / `startDate`) and none was provided
 */
export function resolveActiveCycleWindow(
  spec: CycleWindowSpec,
  referenceDate: Date,
  context: CycleWindowContext = {}
): CycleWindow | null {
  if (!(referenceDate instanceof Date) || Number.isNaN(referenceDate.getTime())) {
    throw new Error('Could not calculate valid benefit cycle dates.');
  }
  if (!VALID_FREQUENCIES.has(spec.frequency)) {
    throw new Error(`Unsupported frequency for recurring benefit cycle calculation: ${spec.frequency}`);
  }

  const openedDate = parseOptionalCycleBound(context.cardOpenedDate, 'cardOpenedDate');
  const fallbackAnchor = parseOptionalCycleBound(context.fallbackAnchorDate, 'fallbackAnchorDate');
  const specStart = parseOptionalCycleBound(spec.startDate, 'startDate');
  const specEnd = parseOptionalCycleBound(spec.endDate, 'endDate');
  const effectiveFrom = parseOptionalCycleBound(spec.effectiveFrom, 'effectiveFrom');
  const sunsetAfter = parseOptionalCycleBound(spec.sunsetAfter, 'sunsetAfter');
  const cardEffectiveFrom = parseOptionalCycleBound(context.cardEffectiveFrom, 'cardEffectiveFrom');
  const cardSunsetAfter = parseOptionalCycleBound(context.cardSunsetAfter, 'cardSunsetAfter');

  const refDay = formatUtcDay(referenceDate);

  for (const lower of [openedDate, specStart, effectiveFrom, cardEffectiveFrom]) {
    if (lower && refDay < formatUtcDay(lower)) {
      return null;
    }
  }

  const upperBounds = [specEnd, sunsetAfter, cardSunsetAfter].filter((d): d is Date => d !== null);
  let minUpperBound: Date | null = null;
  for (const bound of upperBounds) {
    if (!minUpperBound || formatUtcDay(bound) < formatUtcDay(minUpperBound)) {
      minUpperBound = bound;
    }
  }
  const upperDay = minUpperBound ? formatUtcDay(minUpperBound) : null;
  if (upperDay && refDay > upperDay) {
    return null;
  }

  let raw: CycleWindow | null = null;

  if (spec.frequency === BenefitFrequency.ONE_TIME) {
    const anchor = specStart ?? openedDate ?? fallbackAnchor;
    if (!anchor) return null;
    raw = calculateOneTimeLifetimeWindow(anchor);
    if (referenceDate.getTime() > raw.cycleEndDate.getTime()) {
      return null;
    }
  } else {
    const multiYearMonths =
      spec.frequency === BenefitFrequency.YEARLY &&
      spec.fixedCycleDurationMonths != null &&
      Number.isInteger(spec.fixedCycleDurationMonths) &&
      spec.fixedCycleDurationMonths > 12
        ? spec.fixedCycleDurationMonths
        : null;

    if (multiYearMonths !== null) {
      const anchor = openedDate ?? (spec.isCustom ? specStart : (specStart ?? fallbackAnchor));
      if (!anchor) return null;
      raw = resolveMonthAnchoredCycle(anchor, referenceDate, multiYearMonths);
    } else if (hasExplicitCalendarFixedWindow(spec)) {
      const startMonth = spec.fixedCycleStartMonth!;
      const durationMonths = spec.fixedCycleDurationMonths!;
      const refYear = referenceDate.getUTCFullYear();
      const refMonth = referenceDate.getUTCMonth();

      if (spec.frequency === BenefitFrequency.QUARTERLY && durationMonths === 3) {
        const startMonthIndex = startMonth - 1;
        const referenceMonthIndex = refYear * 12 + refMonth;
        const anchorMonthIndex = refYear * 12 + startMonthIndex;
        const cyclesSinceAnchor = Math.floor(
          (referenceMonthIndex - anchorMonthIndex) / durationMonths
        );
        const cycleStartMonthIndex = anchorMonthIndex + cyclesSinceAnchor * durationMonths;
        const baseMonthAnchor = new Date(
          Date.UTC(Math.floor(cycleStartMonthIndex / 12), ((cycleStartMonthIndex % 12) + 12) % 12, 1, 0, 0, 0, 0)
        );
        const cycleStartDate = baseMonthAnchor;
        const cycleEndDate = new Date(
          addClampedUtcMonths(baseMonthAnchor, durationMonths).getTime() - 1
        );
        raw = { cycleStartDate, cycleEndDate };
      } else {
        const windows = [refYear - 1, refYear, refYear + 1].map((year) => {
          const cycleStartDate = new Date(Date.UTC(year, startMonth - 1, 1, 0, 0, 0, 0));
          const cycleEndDate = new Date(
            addClampedUtcMonths(cycleStartDate, durationMonths).getTime() - 1
          );
          return { cycleStartDate, cycleEndDate };
        });
        raw =
          windows.find(
            (window) =>
              referenceDate.getTime() >= window.cycleStartDate.getTime() &&
              referenceDate.getTime() <= window.cycleEndDate.getTime()
          ) ?? null;
      }
    } else if (spec.frequency === BenefitFrequency.WEEKLY) {
      if (spec.isCustom && spec.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED) {
        const anchor = specStart ?? openedDate ?? fallbackAnchor;
        if (!anchor) return null;
        const normalizedAnchor = normalizeCycleDate(anchor);
        const durationMs = 7 * MS_PER_DAY;
        const cyclesPassed = Math.max(
          0,
          Math.floor((referenceDate.getTime() - normalizedAnchor.getTime()) / durationMs)
        );
        const cycleStartDate = new Date(normalizedAnchor.getTime() + cyclesPassed * durationMs);
        const cycleEndDate = new Date(cycleStartDate.getTime() + durationMs - 1);
        raw = { cycleStartDate, cycleEndDate };
      } else {
        const refDayStart = normalizeCycleDate(referenceDate);
        const cycleStartDate = new Date(refDayStart.getTime() - referenceDate.getUTCDay() * MS_PER_DAY);
        const cycleEndDate = new Date(cycleStartDate.getTime() + 7 * MS_PER_DAY - 1);
        raw = { cycleStartDate, cycleEndDate };
      }
    } else if (spec.frequency === BenefitFrequency.MONTHLY) {
      if (spec.isCustom && spec.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED) {
        const anchor = specStart ?? openedDate ?? fallbackAnchor;
        if (!anchor) return null;
        raw = resolveMonthAnchoredCycle(anchor, referenceDate, 1);
      } else {
        const cycleStartDate = new Date(
          Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 1, 0, 0, 0, 0)
        );
        const cycleEndDate = new Date(addClampedUtcMonths(cycleStartDate, 1).getTime() - 1);
        raw = { cycleStartDate, cycleEndDate };
      }
    } else if (spec.frequency === BenefitFrequency.QUARTERLY) {
      if (spec.cycleAlignment === BenefitCycleAlignment.CARD_ANNIVERSARY) {
        const anchor = spec.isCustom
          ? openedDate ?? specStart ?? fallbackAnchor
          : openedDate ?? fallbackAnchor ?? new Date(Date.UTC(referenceDate.getUTCFullYear(), 0, 1));
        if (!anchor) return null;
        raw = resolveMonthAnchoredCycle(anchor, referenceDate, 3);
      } else {
        const quarterStartMonth = Math.floor(referenceDate.getUTCMonth() / 3) * 3;
        const cycleStartDate = new Date(
          Date.UTC(referenceDate.getUTCFullYear(), quarterStartMonth, 1, 0, 0, 0, 0)
        );
        const cycleEndDate = new Date(addClampedUtcMonths(cycleStartDate, 3).getTime() - 1);
        raw = { cycleStartDate, cycleEndDate };
      }
    } else if (spec.frequency === BenefitFrequency.YEARLY) {
      if (spec.cycleAlignment === BenefitCycleAlignment.CALENDAR_FIXED) {
        const cycleStartDate = new Date(Date.UTC(referenceDate.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
        const cycleEndDate = new Date(addClampedUtcMonths(cycleStartDate, 12).getTime() - 1);
        raw = { cycleStartDate, cycleEndDate };
      } else {
        const anchor = openedDate ?? (spec.isCustom ? specStart : (specStart ?? fallbackAnchor));
        if (!anchor) return null;
        raw = resolveMonthAnchoredCycle(anchor, referenceDate, 12);
      }
    }
  }

  if (!raw) return null;

  const cycleStartDate = normalizeCycleDate(raw.cycleStartDate);
  if (upperDay && formatUtcDay(cycleStartDate) > upperDay) {
    return null;
  }

  let cycleEndDate = raw.cycleEndDate;
  if (minUpperBound) {
    const upperEnd = endOfUtcDay(minUpperBound);
    if (upperEnd.getTime() < cycleEndDate.getTime()) {
      cycleEndDate = upperEnd;
    }
  }

  if (
    Number.isNaN(cycleStartDate.getTime()) ||
    Number.isNaN(cycleEndDate.getTime()) ||
    cycleEndDate.getTime() <= cycleStartDate.getTime()
  ) {
    throw new Error('Calculated cycle end date is not after cycle start date.');
  }

  if (referenceDate.getTime() > cycleEndDate.getTime()) {
    return null;
  }
  if (spec.frequency !== BenefitFrequency.ONE_TIME && cycleStartDate.getTime() > referenceDate.getTime()) {
    return null;
  }

  return { cycleStartDate, cycleEndDate };
}

/**
 * Pure standalone anchor cycle calculator (clamped UTC months from `startDate`),
 * returning the first cycle even if `referenceDate < startDate`.
 */
export function resolveAnchorCycleWindow(
  frequency: BenefitFrequency,
  referenceDate: Date,
  startDate: Date,
  durationMonths?: number | null
): CycleWindow {
  if (frequency === BenefitFrequency.ONE_TIME) {
    return calculateOneTimeLifetimeWindow(startDate);
  }
  if (Number.isNaN(referenceDate.getTime()) || Number.isNaN(startDate.getTime())) {
    throw new Error('Could not calculate valid benefit cycle dates.');
  }

  const anchor = normalizeCycleDate(startDate);
  if (frequency === BenefitFrequency.WEEKLY) {
    const durationMs = 7 * MS_PER_DAY;
    const cyclesPassed = Math.max(
      0,
      Math.floor((referenceDate.getTime() - anchor.getTime()) / durationMs)
    );
    const cycleStartDate = new Date(anchor.getTime() + cyclesPassed * durationMs);
    const cycleEndDate = new Date(cycleStartDate.getTime() + durationMs - 1);
    return { cycleStartDate, cycleEndDate };
  }

  const monthsPerCycle =
    frequency === BenefitFrequency.YEARLY &&
    durationMonths != null &&
    Number.isInteger(durationMonths) &&
    durationMonths > 12
      ? durationMonths
      : monthsForFrequency(frequency);

  return resolveMonthAnchoredCycle(anchor, referenceDate, monthsPerCycle);
}
