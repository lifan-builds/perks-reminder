// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { BenefitFrequency, BenefitCycleAlignment } from '../types/index.js';
import {
  calculateOneTimeLifetimeWindow,
  resolveActiveCycleWindow,
  type CycleWindow,
} from './cycle-engine.js';

/**
 * Calculates the active cycle start and end dates for a recurring benefit.
 * Uses UTC for all calculations and returns `null` when `referenceDate` is outside
 * a single-window fixed calendar period or precedes `cardOpenedDate`.
 */
export function calculateBenefitCycle(
  frequency: BenefitFrequency,
  referenceDate: Date,
  cardOpenedDate: Date | null,
  cycleAlignment?: BenefitCycleAlignment | null,
  fixedCycleStartMonth?: number | null,
  fixedCycleDurationMonths?: number | null
): CycleWindow | null {
  if (frequency === BenefitFrequency.ONE_TIME) {
    throw new Error(
      `Unsupported frequency for recurring benefit cycle calculation: ${frequency}`
    );
  }

  if (
    Number.isNaN(referenceDate.getTime()) ||
    (cardOpenedDate !== null && Number.isNaN(cardOpenedDate.getTime()))
  ) {
    throw new Error('Could not calculate valid benefit cycle dates.');
  }

  // Direct calls without cardOpenedDate fall back to Jan 1 of referenceDate's year for YEARLY.
  const fallbackAnchorDate =
    !cardOpenedDate &&
    frequency === BenefitFrequency.YEARLY &&
    cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED
      ? new Date(Date.UTC(referenceDate.getUTCFullYear(), 0, 1, 0, 0, 0, 0))
      : null;

  return resolveActiveCycleWindow(
    {
      frequency,
      cycleAlignment,
      fixedCycleStartMonth,
      fixedCycleDurationMonths,
    },
    referenceDate,
    {
      cardOpenedDate,
      fallbackAnchorDate,
    }
  );
}

/**
 * Calculates the start and end dates for the initial 10-year lifetime window
 * of a ONE_TIME benefit, normalized to UTC midnight start.
 */
export function calculateOneTimeBenefitLifetime(
  benefitStartDate: Date
): { cycleStartDate: Date; cycleEndDate: Date } {
  return calculateOneTimeLifetimeWindow(benefitStartDate);
}
