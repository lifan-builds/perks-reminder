// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { z } from 'zod';
import { SPEND_CATEGORIES } from '../catalog/earn-rates.js';
import { STATIC_CATALOG_UPDATED_AT } from '../catalog/static-catalog.js';
import { isValidIsoCalendarDate } from '../cycles/dateUtils.js';

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date.')
  .refine((val) => isValidIsoCalendarDate(val), 'Expected a valid calendar date (YYYY-MM-DD).');

export const IsoDateTimeSchema = z
  .string()
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Expected a valid ISO-8601 timestamp.');

export const BenefitFrequencySchema = z.enum([
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
  'ONE_TIME',
]);

export const BenefitCycleAlignmentSchema = z.enum(['CARD_ANNIVERSARY', 'CALENDAR_FIXED']);

export const BenefitTrackingModeSchema = z.enum(['TRACK', 'AUTO_CLAIM', 'IGNORE']);

export const BenefitClaimSourceSchema = z.enum(['AUTO', 'USER']);

export const CardLifecycleStatusSchema = z.enum(['ACTIVE', 'CLOSED', 'PRODUCT_CHANGED']);

export const CardEventTypeSchema = z.enum([
  'OPENED',
  'ANNUAL_FEE',
  'RETENTION',
  'PRODUCT_CHANGE',
  'CLOSED',
  'SIGNUP_BONUS',
  'SPEND_DEADLINE',
  'NOTE',
]);

export const CardEventRecordSchema = z.object({
  id: z.string().min(1),
  eventType: CardEventTypeSchema,
  eventDate: IsoDateSchema,
  description: z.string().min(1),
  metadata: z.unknown().optional(),
});
export type CardEventRecord = z.infer<typeof CardEventRecordSchema>;

export const SpendCategorySchema = z.enum(SPEND_CATEGORIES);

export const CardRecordSchema = z.object({
  id: z.string().min(1),
  syncKey: z.string().min(1).optional(),
  cardCatalogKey: z.string().min(1),
  name: z.string().min(1),
  issuer: z.string().min(1),
  nickname: z.string().nullable(),
  playerLabel: z.string().nullable(),
  lastFourDigits: z.string().nullable(),
  openedDate: IsoDateSchema.nullable(),
  biltFirstAnniversary: IsoDateSchema.nullable().optional(),
  biltLegacyElection: z.boolean().nullable().optional(),
  lifecycleStatus: CardLifecycleStatusSchema,
  closedDate: IsoDateSchema.nullable(),
  annualFeeAmount: z.number().finite().nonnegative().nullable(),
  annualFeeDueDate: IsoDateSchema.nullable(),
  signupBonusDeadline: IsoDateSchema.nullable(),
  spendDeadline: IsoDateSchema.nullable(),
  productChangedFrom: z.string().nullable(),
  productChangedTo: z.string().nullable(),
  lifecycleNotes: z.string().nullable(),
  selectedEarnCategories: z.array(SpendCategorySchema).optional(),
  relationshipBoostMultiplier: z.number().finite().min(1).max(3).optional(),
  createdAt: IsoDateTimeSchema.optional(),
  updatedAt: IsoDateTimeSchema.optional(),
  events: z.array(CardEventRecordSchema),
});
export type CardRecord = z.infer<typeof CardRecordSchema>;

export const CustomBenefitRecordSchema = z
  .object({
    id: z.string().min(1),
    syncKey: z.string().min(1).optional(),
    creditCardId: z.string().min(1).nullable(),
    description: z.string().min(1),
    category: z.string().min(1),
    maxAmount: z.number().finite().nonnegative().nullable(),
    frequency: BenefitFrequencySchema,
    startDate: IsoDateSchema,
    endDate: IsoDateSchema.nullable(),
    cycleAlignment: BenefitCycleAlignmentSchema,
    fixedCycleStartMonth: z.number().int().min(1).max(12).nullable(),
    fixedCycleDurationMonths: z.number().int().min(1).nullable(),
    occurrencesInCycle: z.number().int().min(1).max(12),
    updatedAt: IsoDateTimeSchema.optional(),
  })
  .superRefine((benefit, ctx) => {
    if (benefit.endDate !== null && benefit.endDate < benefit.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Custom benefit endDate cannot be earlier than startDate.',
      });
    }
    if (
      benefit.fixedCycleDurationMonths !== null &&
      benefit.cycleAlignment === 'CALENDAR_FIXED' &&
      benefit.fixedCycleDurationMonths > 12
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fixedCycleDurationMonths'],
        message: 'CALENDAR_FIXED custom benefits cannot have fixedCycleDurationMonths > 12.',
      });
    }
    if (
      benefit.fixedCycleDurationMonths !== null &&
      benefit.fixedCycleDurationMonths > 12 &&
      benefit.frequency !== 'YEARLY'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fixedCycleDurationMonths'],
        message: 'Multi-year fixedCycleDurationMonths > 12 is only supported for YEARLY benefits.',
      });
    }
  });
export type CustomBenefitRecord = z.infer<typeof CustomBenefitRecordSchema>;

export const BenefitStatusRecordSchema = z
  .object({
    id: z.string().min(1),
    syncKey: z.string().min(1).optional(),
    creditCardId: z.string().min(1).nullable(),
    benefitCatalogKey: z.string().min(1).nullable(),
    customBenefitId: z.string().min(1).nullable(),
    cycleStartDate: IsoDateTimeSchema,
    cycleEndDate: IsoDateTimeSchema,
    occurrenceIndex: z.number().int().min(0).max(11),
    usedAmount: z.number().finite().min(0),
    isCompleted: z.boolean(),
    completedAt: IsoDateTimeSchema.nullable(),
    isNotUsable: z.boolean(),
    claimSource: BenefitClaimSourceSchema.nullable(),
    updatedAt: IsoDateTimeSchema.optional(),
  })
  .refine(
    (row) => Boolean(row.benefitCatalogKey) !== Boolean(row.customBenefitId),
    'BenefitStatus must reference either benefitCatalogKey or customBenefitId (mutually exclusive).'
  );
export type BenefitStatusRecord = z.infer<typeof BenefitStatusRecordSchema>;

export const TrackingPreferenceRecordSchema = z
  .object({
    id: z.string().min(1),
    syncKey: z.string().min(1).optional(),
    creditCardId: z.string().min(1).nullable(),
    benefitCatalogKey: z.string().min(1).nullable(),
    customBenefitId: z.string().min(1).nullable(),
    mode: BenefitTrackingModeSchema,
    updatedAt: IsoDateTimeSchema.optional(),
  })
  .refine(
    (row) => Boolean(row.benefitCatalogKey) !== Boolean(row.customBenefitId),
    'TrackingPreference must reference either benefitCatalogKey or customBenefitId.'
  );
export type TrackingPreferenceRecord = z.infer<typeof TrackingPreferenceRecordSchema>;

export const StatementClaimRecordSchema = z.object({
  id: z.string().min(1),
  benefitStatusId: z.string().min(1),
  creditCardId: z.string().min(1).nullable(),
  lineFingerprint: z.string().min(1),
  postedDate: IsoDateSchema.nullable(),
  description: z.string().min(1),
  amount: z.number().finite().positive(),
  createdAt: IsoDateTimeSchema,
});
export type StatementClaimRecord = z.infer<typeof StatementClaimRecordSchema>;

export const AuditActorSchema = z.enum(['human', 'agent', 'cron']);
export type AuditActor = z.infer<typeof AuditActorSchema>;

export const AuditTargetTypeSchema = z.enum([
  'card',
  'benefit_status',
  'tracking_mode',
  'custom_benefit',
  'batch',
]);
export type AuditTargetType = z.infer<typeof AuditTargetTypeSchema>;

export const AuditLogEntrySchema = z.object({
  id: z.string().min(1),
  createdAt: IsoDateTimeSchema,
  actor: AuditActorSchema,
  clientName: z.string().optional(),
  toolName: z.string().min(1),
  idempotencyKey: z.string().optional(),
  requestHash: z.string().optional(),
  summary: z.string().min(1),
  targetType: AuditTargetTypeSchema,
  targetIds: z.array(z.string()),
  before: z.unknown(),
  after: z.unknown(),
  undoneByAuditId: z.string().nullable(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const LedgerDocumentV2Schema = z.object({
  schemaVersion: z.literal('2.0'),
  revision: z.number().int().min(0),
  updatedAt: IsoDateTimeSchema,
  catalogVersion: z.string().min(1),
  cards: z.array(CardRecordSchema),
  customBenefits: z.array(CustomBenefitRecordSchema),
  benefitStatuses: z.array(BenefitStatusRecordSchema),
  trackingPreferences: z.array(TrackingPreferenceRecordSchema),
  statementClaims: z.array(StatementClaimRecordSchema),
  auditLog: z.array(AuditLogEntrySchema),
});
export type LedgerDocumentV2 = z.infer<typeof LedgerDocumentV2Schema>;

export function createEmptyLedgerDocumentV2(options?: {
  now?: Date;
  catalogVersion?: string;
}): LedgerDocumentV2 {
  const now = options?.now ?? new Date();
  return {
    schemaVersion: '2.0',
    revision: 0,
    updatedAt: now.toISOString(),
    catalogVersion: options?.catalogVersion ?? STATIC_CATALOG_UPDATED_AT,
    cards: [],
    customBenefits: [],
    benefitStatuses: [],
    trackingPreferences: [],
    statementClaims: [],
    auditLog: [],
  };
}

export function parseLedgerDocumentV2(input: unknown): LedgerDocumentV2 {
  return LedgerDocumentV2Schema.parse(input);
}
