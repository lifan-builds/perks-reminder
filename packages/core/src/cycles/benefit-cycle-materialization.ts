// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { BenefitCycleAlignment, BenefitFrequency } from '../types/index.js';
import { addClampedUtcMonths } from './dateUtils.js';
import { resolveActiveCycleWindow, resolveAnchorCycleWindow } from './cycle-engine.js';
import { validateBenefitCycle } from './benefit-validation.js';

export { addClampedUtcMonths };

export interface BenefitCycleMaterializationInput {
  id: string;
  userId: string;
  creditCardId?: string | null;
  frequency: BenefitFrequency;
  startDate?: Date | null;
  endDate?: Date | null;
  effectiveFrom?: Date | string | null;
  sunsetAfter?: Date | string | null;
  description?: string;
  cycleAlignment?: BenefitCycleAlignment | null;
  fixedCycleStartMonth?: number | null;
  fixedCycleDurationMonths?: number | null;
  occurrencesInCycle?: number | null;
  isCustom?: boolean;
}

export interface BenefitStatusMaterializationOptions {
  referenceDate?: Date;
  cardOpenedDate?: Date | null;
  fallbackAnchorDate?: Date | null;
  cardEffectiveFrom?: Date | string | null;
  cardSunsetAfter?: Date | string | null;
  validateCycles?: boolean;
}

export interface BenefitCycleCoordinates {
  cycleStartDate: Date;
  cycleEndDate: Date;
  occurrenceIndex: number;
}

export interface MaterializedBenefitStatusRow extends BenefitCycleCoordinates {
  benefitId: string;
  userId: string;
}

export interface MaterializedStandardBenefitStatusRow extends BenefitCycleCoordinates {
  creditCardId: string;
  predefinedBenefitId: string;
  userId: string;
}

export interface BenefitStatusMaterializationResult {
  rows: MaterializedBenefitStatusRow[];
  warnings: string[];
}

export interface StandardBenefitStatusMaterializationResult {
  rows: MaterializedStandardBenefitStatusRow[];
  warnings: string[];
}

const MAX_OCCURRENCES_IN_CYCLE = 12;

function deriveBenefitCycleCoordinates(
  benefit: Omit<BenefitCycleMaterializationInput, 'userId'>,
  options: BenefitStatusMaterializationOptions = {}
): { rows: BenefitCycleCoordinates[]; warnings: string[] } {
  const referenceDate = options.referenceDate ?? new Date();
  const occurrences = benefit.occurrencesInCycle ?? 1;
  const warnings: string[] = [];

  if (
    !Number.isInteger(occurrences) ||
    occurrences < 1 ||
    occurrences > MAX_OCCURRENCES_IN_CYCLE
  ) {
    throw new Error(
      `Benefit ${benefit.id} has invalid occurrencesInCycle; expected an integer from 1 to ${MAX_OCCURRENCES_IN_CYCLE}.`
    );
  }

  if (
    benefit.frequency === BenefitFrequency.ONE_TIME &&
    !benefit.startDate &&
    !options.cardOpenedDate &&
    !options.fallbackAnchorDate
  ) {
    warnings.push(`Skipping one-time benefit ${benefit.id}: no start date or card opened date.`);
    return { rows: [], warnings };
  }

  if (
    benefit.frequency === BenefitFrequency.YEARLY &&
    benefit.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED &&
    !options.cardOpenedDate &&
    !benefit.startDate &&
    !options.fallbackAnchorDate
  ) {
    warnings.push(
      `Skipping yearly anniversary benefit ${benefit.id}: no card opened date or start date.`
    );
    return { rows: [], warnings };
  }

  const cycleInfo = resolveActiveCycleWindow(
    {
      id: benefit.id,
      description: benefit.description,
      frequency: benefit.frequency,
      cycleAlignment: benefit.cycleAlignment,
      fixedCycleStartMonth: benefit.fixedCycleStartMonth,
      fixedCycleDurationMonths: benefit.fixedCycleDurationMonths,
      occurrencesInCycle: benefit.occurrencesInCycle,
      startDate: benefit.startDate,
      endDate: benefit.endDate,
      effectiveFrom: benefit.effectiveFrom,
      sunsetAfter: benefit.sunsetAfter,
      creditCardId: benefit.creditCardId,
      isCustom: benefit.isCustom,
    },
    referenceDate,
    {
      cardOpenedDate: options.cardOpenedDate ?? null,
      fallbackAnchorDate: options.fallbackAnchorDate ?? null,
      cardEffectiveFrom: options.cardEffectiveFrom ?? null,
      cardSunsetAfter: options.cardSunsetAfter ?? null,
    }
  );

  if (!cycleInfo) {
    return { rows: [], warnings };
  }

  if (options.validateCycles && benefit.frequency !== BenefitFrequency.ONE_TIME) {
    const validation = validateBenefitCycle(
      {
        description: benefit.description ?? `Benefit ${benefit.id}`,
        fixedCycleStartMonth: benefit.fixedCycleStartMonth,
        fixedCycleDurationMonths: benefit.fixedCycleDurationMonths,
      },
      cycleInfo
    );

    if (!validation.isValid) {
      warnings.push(validation.error ?? `Benefit ${benefit.id} failed cycle validation.`);
    }
  }

  return {
    rows: Array.from({ length: occurrences }, (_, occurrenceIndex) => ({
      cycleStartDate: cycleInfo.cycleStartDate,
      cycleEndDate: cycleInfo.cycleEndDate,
      occurrenceIndex,
    })),
    warnings,
  };
}

export function materializeBenefitStatusRows(
  benefit: BenefitCycleMaterializationInput,
  options: BenefitStatusMaterializationOptions = {}
): BenefitStatusMaterializationResult {
  const materialized = deriveBenefitCycleCoordinates(
    { ...benefit, isCustom: benefit.isCustom ?? true },
    options
  );
  return {
    rows: materialized.rows.map((row) => ({
      ...row,
      benefitId: benefit.id,
      userId: benefit.userId,
    })),
    warnings: materialized.warnings,
  };
}

export function materializeStandardBenefitStatusRows(
  benefit: Omit<BenefitCycleMaterializationInput, 'userId'>,
  owner: { userId: string; creditCardId: string },
  options: BenefitStatusMaterializationOptions = {}
): StandardBenefitStatusMaterializationResult {
  const materialized = deriveBenefitCycleCoordinates(
    { ...benefit, creditCardId: owner.creditCardId, isCustom: false },
    options
  );
  return {
    rows: materialized.rows.map((row) => ({
      ...row,
      predefinedBenefitId: benefit.id,
      creditCardId: owner.creditCardId,
      userId: owner.userId,
    })),
    warnings: materialized.warnings,
  };
}

export function calculateStandaloneBenefitCycle(
  frequency: BenefitFrequency,
  referenceDate: Date,
  startDate: Date,
  durationMonths?: number | null
): { cycleStartDate: Date; cycleEndDate: Date } {
  return resolveAnchorCycleWindow(frequency, referenceDate, startDate, durationMonths);
}
