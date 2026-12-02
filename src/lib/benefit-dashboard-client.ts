// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { CreditCard as PrismaCreditCard } from '@/generated/prisma';
import type {
  EffectiveBenefitStatus,
  EffectiveCreditCard,
} from '@/lib/effective-benefit';
import type { BenefitTrackingMode } from '@/lib/benefit-tracking-modes';
import { matchesPlayerFilter } from '@/lib/household-players';

/**
 * Types and pure helpers shared by the server dashboard projection and the
 * interactive dashboard components. Keep this module free of database and
 * server-only imports so it remains safe to load from a Client Component.
 */

export type BenefitDashboardFrequency =
  | 'ALL'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'YEARLY'
  | 'ONE_TIME';

export const CUSTOM_BENEFITS_CARD_NAME = '⭐ Custom Benefits';

export type DashboardCreditCard = Pick<
  PrismaCreditCard,
  'id' | 'name' | 'issuer' | 'lastFourDigits' | 'nickname'
> & Partial<PrismaCreditCard>;

export type CreditCardWithDisplayName = Omit<EffectiveCreditCard, 'predefinedCardId'> & {
  predefinedCardId?: string | null;
  displayName: string;
};

export interface DisplayBenefitStatus extends Omit<
  EffectiveBenefitStatus,
  | 'benefit'
  | 'creditCardId'
  | 'predefinedBenefitId'
  | 'source'
  | 'usageWaySlug'
  | 'isCustomBenefit'
  | 'canMutateDefinition'
> {
  benefit: Omit<EffectiveBenefitStatus['benefit'], 'creditCard'> & {
    creditCard: CreditCardWithDisplayName | null;
  };
  creditCardId?: string | null;
  predefinedBenefitId?: string | null;
  source?: EffectiveBenefitStatus['source'];
  usageWaySlug?: string | null;
  isCustomBenefit?: boolean;
  canMutateDefinition?: boolean;
  /** Cycle-independent tracking choice; absent means the TRACK default. */
  trackingMode?: BenefitTrackingMode;
}

export interface CardLevelRoi {
  cardId: string | null;
  cardDisplayName: string;
  cardName: string;
  annualFee: number;
  claimedValue: number;
  netRoi: number;
  playerLabel?: string | null;
  nickname?: string | null;
}

export interface DashboardCardSummary {
  id: string;
  name: string;
  displayName: string;
  issuer: string;
  lastFourDigits: string | null;
  nickname: string | null;
  playerLabel: string | null;
  annualFee: number;
}

export interface BenefitDashboardFilters {
  frequency: BenefitDashboardFrequency;
  freeNightOnly: boolean;
  playerFilter?: string;
}

export interface BenefitDashboardStatus {
  id: string;
  cycleEndDate: Date | string;
  isCompleted: boolean;
  isNotUsable?: boolean;
  usedAmount: number | null;
  benefit: {
    description: string;
    category: string;
    frequency: string;
    maxAmount: number | null;
    creditCard?: {
      playerLabel?: string | null;
      nickname?: string | null;
    } | null;
  };
}

export interface BenefitGroupSummary {
  remainingValue: number;
  claimedValue: number;
  partialCount: number;
  soonestDueDate: Date | null;
}

const FREE_NIGHT_TERMS = [
  'free night',
  'award night',
  'certificate',
  'cert',
  'companion',
];

export function isFreeNightOrCertificateBenefit(status: BenefitDashboardStatus): boolean {
  const description = status.benefit.description.toLowerCase();
  return FREE_NIGHT_TERMS.some((term) => description.includes(term));
}

export function applyBenefitDashboardFilters<T extends BenefitDashboardStatus>(
  benefits: T[],
  filters: BenefitDashboardFilters
): T[] {
  return benefits.filter((status) => {
    const matchesFrequency =
      filters.frequency === 'ALL' || status.benefit.frequency === filters.frequency;
    const matchesFreeNight =
      !filters.freeNightOnly || isFreeNightOrCertificateBenefit(status);
    const matchesPlayer = matchesPlayerFilter(
      status.benefit.creditCard,
      filters.playerFilter
    );

    return matchesFrequency && matchesFreeNight && matchesPlayer;
  });
}

export function resolveBenefitClaimedValue(status: BenefitDashboardStatus): number {
  const usedAmount = Math.max(0, status.usedAmount ?? 0);
  if (status.isCompleted && usedAmount === 0) {
    return Math.max(0, status.benefit.maxAmount ?? 0);
  }
  return usedAmount;
}

export function calculateCompletionPercentage(
  usedAmount: number | null | undefined,
  maxAmount: number | null | undefined
): number {
  const used = usedAmount ?? 0;
  const max = maxAmount ?? 0;
  if (max <= 0) {
    return used > 0 ? 100 : 0;
  }
  return Math.min(100, Math.max(0, (used / max) * 100));
}

export function calculateBenefitGroupSummary(
  benefits: BenefitDashboardStatus[]
): BenefitGroupSummary {
  return benefits.reduce<BenefitGroupSummary>(
    (summary, status) => {
      const maxAmount = Math.max(0, status.benefit.maxAmount ?? 0);
      const claimedValue = resolveBenefitClaimedValue(status);
      const remainingValue = status.isCompleted || status.isNotUsable
        ? 0
        : Math.max(0, maxAmount - claimedValue);
      const cycleEndDate = new Date(status.cycleEndDate);

      return {
        remainingValue: summary.remainingValue + remainingValue,
        claimedValue: summary.claimedValue + claimedValue,
        partialCount:
          summary.partialCount +
          (claimedValue > 0 && !status.isCompleted && !status.isNotUsable ? 1 : 0),
        soonestDueDate:
          summary.soonestDueDate === null || cycleEndDate < summary.soonestDueDate
            ? cycleEndDate
            : summary.soonestDueDate,
      };
    },
    {
      remainingValue: 0,
      claimedValue: 0,
      partialCount: 0,
      soonestDueDate: null,
    }
  );
}
