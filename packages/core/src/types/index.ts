// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

/**
 * Canonical runtime-agnostic domain enums and structured error types.
 * Uses dual const-object + string-union exports so both enum-style access
 * (`BenefitFrequency.YEARLY`) and string-literal typing (`'YEARLY'`) work
 * cleanly without any dependency on `@prisma/client`.
 */

export const BenefitFrequency = {
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
  QUARTERLY: 'QUARTERLY',
  YEARLY: 'YEARLY',
  ONE_TIME: 'ONE_TIME',
} as const;
export type BenefitFrequency = (typeof BenefitFrequency)[keyof typeof BenefitFrequency];
export const BENEFIT_FREQUENCIES: readonly BenefitFrequency[] = [
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
  'ONE_TIME',
] as const;

export const BenefitCycleAlignment = {
  CARD_ANNIVERSARY: 'CARD_ANNIVERSARY',
  CALENDAR_FIXED: 'CALENDAR_FIXED',
} as const;
export type BenefitCycleAlignment =
  (typeof BenefitCycleAlignment)[keyof typeof BenefitCycleAlignment];
export const BENEFIT_CYCLE_ALIGNMENTS: readonly BenefitCycleAlignment[] = [
  'CARD_ANNIVERSARY',
  'CALENDAR_FIXED',
] as const;

export const BenefitTrackingMode = {
  TRACK: 'TRACK',
  AUTO_CLAIM: 'AUTO_CLAIM',
  IGNORE: 'IGNORE',
} as const;
export type BenefitTrackingMode =
  (typeof BenefitTrackingMode)[keyof typeof BenefitTrackingMode];
export const BENEFIT_TRACKING_MODES: readonly BenefitTrackingMode[] = [
  'TRACK',
  'AUTO_CLAIM',
  'IGNORE',
] as const;

export const BenefitStatusClaimSource = {
  AUTO: 'AUTO',
  USER: 'USER',
} as const;
export type BenefitStatusClaimSource =
  (typeof BenefitStatusClaimSource)[keyof typeof BenefitStatusClaimSource];

export const CardLifecycleStatus = {
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
  PRODUCT_CHANGED: 'PRODUCT_CHANGED',
} as const;
export type CardLifecycleStatus =
  (typeof CardLifecycleStatus)[keyof typeof CardLifecycleStatus];
export const CARD_LIFECYCLE_STATUSES: readonly CardLifecycleStatus[] = [
  'ACTIVE',
  'CLOSED',
  'PRODUCT_CHANGED',
] as const;

export const CardEventType = {
  OPENED: 'OPENED',
  ANNUAL_FEE: 'ANNUAL_FEE',
  RETENTION: 'RETENTION',
  PRODUCT_CHANGE: 'PRODUCT_CHANGE',
  CLOSED: 'CLOSED',
  SIGNUP_BONUS: 'SIGNUP_BONUS',
  SPEND_DEADLINE: 'SPEND_DEADLINE',
  NOTE: 'NOTE',
} as const;
export type CardEventType = (typeof CardEventType)[keyof typeof CardEventType];
export const CARD_EVENT_TYPES: readonly CardEventType[] = [
  'OPENED',
  'ANNUAL_FEE',
  'RETENTION',
  'PRODUCT_CHANGE',
  'CLOSED',
  'SIGNUP_BONUS',
  'SPEND_DEADLINE',
  'NOTE',
] as const;

export const PerksErrorCode = {
  AMBIGUOUS_CARD: 'AMBIGUOUS_CARD',
  AMBIGUOUS_BENEFIT: 'AMBIGUOUS_BENEFIT',
  CONFLICT_REVISION: 'CONFLICT_REVISION',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
} as const;
export type PerksErrorCode = (typeof PerksErrorCode)[keyof typeof PerksErrorCode];

export interface AmbiguousCardCandidate {
  id: string;
  displayName: string;
  nickname: string | null;
  lastFourDigits: string | null;
  playerLabel: string | null;
  cardCatalogKey?: string;
}

export interface AmbiguousBenefitCandidate {
  benefitStatusId?: string;
  benefitCatalogKey: string | null;
  customBenefitId: string | null;
  description: string;
  category: string;
  cardId: string | null;
  cardDisplayName: string | null;
  playerLabel: string | null;
  lastFourDigits: string | null;
  cycleStartDate?: string;
  cycleEndDate?: string;
  usedAmount?: number;
  maxAmount?: number | null;
}

export interface PerksErrorPayload {
  code: PerksErrorCode;
  message: string;
  candidates?: AmbiguousCardCandidate[] | AmbiguousBenefitCandidate[];
  expectedRevision?: number;
  actualRevision?: number;
  details?: Record<string, unknown>;
}

export class PerksCoreError extends Error {
  public readonly code: PerksErrorCode;
  public readonly candidates?: AmbiguousCardCandidate[] | AmbiguousBenefitCandidate[];
  public readonly expectedRevision?: number;
  public readonly actualRevision?: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: PerksErrorCode,
    message: string,
    extra?: {
      candidates?: AmbiguousCardCandidate[] | AmbiguousBenefitCandidate[];
      expectedRevision?: number;
      actualRevision?: number;
      details?: Record<string, unknown>;
    }
  ) {
    super(message);
    this.name = 'PerksCoreError';
    this.code = code;
    this.candidates = extra?.candidates;
    this.expectedRevision = extra?.expectedRevision;
    this.actualRevision = extra?.actualRevision;
    this.details = extra?.details;
  }

  toPayload(): PerksErrorPayload {
    return {
      code: this.code,
      message: this.message,
      ...(this.candidates !== undefined ? { candidates: this.candidates } : {}),
      ...(this.expectedRevision !== undefined ? { expectedRevision: this.expectedRevision } : {}),
      ...(this.actualRevision !== undefined ? { actualRevision: this.actualRevision } : {}),
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export function isPerksCoreError(error: unknown): error is PerksCoreError {
  return error instanceof PerksCoreError;
}
