// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { inferBenefitUsageWaySlug } from '../catalog/benefit-usage-matching.js';
import type { CatalogIndex } from '../catalog/catalog-index.js';
import type { CatalogScheduledChange } from '../catalog/lifecycle.js';
import {
  buildBenefitTrackingModeMap,
  resolveBenefitTrackingMode,
  type BenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import {
  matchesPlayerFilter,
  summarizeHouseholdPlayers,
  type HouseholdPlayerSummary,
} from '../cycles/household-players.js';
import { computeSafeByDateForCycleEnd } from '../ics/expiring-ics.js';
import { daysUntil, DEFAULT_POSTING_BUFFER_DAYS } from '../ics/year-end-rescue.js';
import type { LedgerRepository } from '../repository/types.js';
import {
  BenefitCycleAlignment,
  BenefitFrequency,
  CardLifecycleStatus,
  PerksCoreError,
  PerksErrorCode,
} from '../types/index.js';
import { enrichCardsWithDisplayNames, type EnrichedCardRecord } from './selectors.js';

export type WalletStatusFilter = 'open' | 'completed' | 'ignored' | 'all';

export interface GetWalletSummaryInput {
  playerLabel?: string;
  cardId?: string;
  status?: WalletStatusFilter;
  expiringWithinDays?: number;
  now?: Date;
}

export interface WalletSummaryCard {
  id: string;
  cardCatalogKey: string;
  name: string;
  displayName: string;
  issuer: string;
  nickname: string | null;
  playerLabel: string | null;
  lastFourDigits: string | null;
  openedDate: string | null;
  lifecycleStatus: CardLifecycleStatus;
  annualFeeAmount: number;
  annualFeeDueDate: string | null;
  needsOpenedDate: boolean;
  lastVerifiedAt?: string;
  sunsetAfter?: string;
  upcomingChanges?: readonly CatalogScheduledChange[];
}

export interface WalletSummaryBenefitStatus {
  id: string;
  creditCardId: string | null;
  cardName: string | null;
  cardDisplayName: string | null;
  issuer: string | null;
  playerLabel: string | null;
  lastFourDigits: string | null;
  benefitCatalogKey: string | null;
  customBenefitId: string | null;
  description: string;
  category: string;
  frequency: BenefitFrequency;
  maxAmount: number;
  usedAmount: number;
  remainingAmount: number;
  isCompleted: boolean;
  completedAt: string | null;
  isNotUsable: boolean;
  claimSource: 'AUTO' | 'USER' | null;
  trackingMode: BenefitTrackingMode;
  cycleStartDate: string;
  cycleEndDate: string;
  occurrenceIndex: number;
  daysUntilCycleEnd: number;
  safeByDate: string;
  postingBufferDays: number;
  slowPosting: boolean;
  usageWaySlug: string | null;
  sunsetAfter?: string;
  upcomingChanges?: readonly CatalogScheduledChange[];
}

export interface WalletSummaryExpiringItem {
  id: string;
  creditCardId: string | null;
  cardDisplayName: string | null;
  description: string;
  remainingAmount: number;
  daysUntilCycleEnd: number;
  safeByDate: string;
  slowPosting: boolean;
  sunsetAfter?: string;
}

export interface EmptyWalletOnboardingPayload {
  message: string;
  recommendedTool: 'add_cards';
  shorthandExamples: string[];
  tip: string;
}

export interface WalletSummaryResult {
  revision: number;
  generatedAt: string;
  isEmpty: boolean;
  onboarding?: EmptyWalletOnboardingPayload;
  totals: {
    claimedUsd: number;
    remainingUsd: number;
    annualFeesUsd: number;
    netRoiUsd: number;
  };
  players: HouseholdPlayerSummary;
  cards: WalletSummaryCard[];
  benefitStatuses: WalletSummaryBenefitStatus[];
  expiringQueue: WalletSummaryExpiringItem[];
}

function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function getWalletSummary(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: GetWalletSummaryInput = {}
): Promise<WalletSummaryResult> {
  const now = input.now ?? new Date();
  const statusFilter: WalletStatusFilter = input.status ?? 'open';

  if (
    input.expiringWithinDays !== undefined &&
    (!Number.isInteger(input.expiringWithinDays) || input.expiringWithinDays < 0)
  ) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'expiringWithinDays must be a non-negative integer.'
    );
  }

  await repo.ensureCyclesMaterialized(now, catalog);
  const state = await repo.loadWalletState(now);

  if (state.cards.length === 0 && state.customBenefits.length === 0) {
    return {
      revision: state.revision,
      generatedAt: now.toISOString(),
      isEmpty: true,
      onboarding: {
        message:
          'Your Perks Reminder wallet is empty. Add your credit cards in one call to immediately materialize active benefit cycles, expiring alerts, and annual-fee ROI.',
        recommendedTool: 'add_cards',
        shorthandExamples: [
          'plat, gold, csr',
          'plat x2, csr, aspire',
          'venturex, csp, brilliant',
        ],
        tip: 'For exact card-anniversary cycles (like 4-year Global Entry or anniversary hotel credits) and P1/P2 household tracking, pass openedDate, lastFourDigits, and playerLabel via add_cards({ cards: [...] }) or update_card.',
      },
      totals: {
        claimedUsd: 0,
        remainingUsd: 0,
        annualFeesUsd: 0,
        netRoiUsd: 0,
      },
      players: summarizeHouseholdPlayers([]),
      cards: [],
      benefitStatuses: [],
      expiringQueue: [],
    };
  }

  const enrichedCards = enrichCardsWithDisplayNames(state.cards);
  const cardById = new Map<string, EnrichedCardRecord>(enrichedCards.map((c) => [c.id, c]));
  const customById = new Map(state.customBenefits.map((b) => [b.id, b]));
  const trackingModeMap = buildBenefitTrackingModeMap(
    state.trackingPreferences.map((pref) => ({
      creditCardId: pref.creditCardId,
      benefitCatalogKey: pref.benefitCatalogKey,
      customBenefitId: pref.customBenefitId,
      mode: pref.mode,
    }))
  );

  if (input.cardId && !cardById.has(input.cardId)) {
    throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Card not found: ${input.cardId}`);
  }

  const scopedCards = enrichedCards.filter((card) => {
    if (input.cardId && card.id !== input.cardId) return false;
    if (input.playerLabel && !matchesPlayerFilter(card, input.playerLabel)) return false;
    return true;
  });
  const scopedCardIds = new Set(scopedCards.map((c) => c.id));

  const nowMs = now.getTime();
  const yearStartMs = Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0);
  const yearEndMs = Date.UTC(now.getUTCFullYear(), 11, 31, 23, 59, 59, 999);
  const activeItems: WalletSummaryBenefitStatus[] = [];
  const ytdClaimedByKey = new Map<string, number>();

  for (const status of state.benefitStatuses) {
    const startMs = Date.parse(status.cycleStartDate);
    const endMs = Date.parse(status.cycleEndDate);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      continue;
    }

    const isActiveNow = nowMs >= startMs && nowMs <= endMs;
    const overlapsCurrentYear = startMs <= yearEndMs && endMs >= yearStartMs;
    if (!isActiveNow && !overlapsCurrentYear) {
      continue;
    }

    const card = status.creditCardId ? (cardById.get(status.creditCardId) ?? null) : null;
    if (input.cardId && status.creditCardId !== input.cardId) continue;
    if (input.playerLabel) {
      if (!card || !scopedCardIds.has(card.id)) continue;
    }

    let description = '';
    let category = '';
    let frequency: BenefitFrequency = BenefitFrequency.YEARLY;
    let maxAmount = 0;
    let sunsetAfter: string | undefined;
    let upcomingChanges: readonly CatalogScheduledChange[] | undefined;
    let usageWaySlug: string | null = null;
    let usageGuide: { slug: string; title: string } | null = null;

    if (status.benefitCatalogKey) {
      const lookup = catalog.getUsageWayForBenefit(status.benefitCatalogKey);
      if (!lookup) continue;
      description = lookup.benefit.description;
      category = lookup.benefit.category;
      frequency = lookup.benefit.frequency;
      maxAmount = Math.max(0, lookup.benefit.maxAmount ?? 0);
      sunsetAfter = lookup.benefit.sunsetAfter;
      upcomingChanges = lookup.benefit.upcomingChanges;
      usageWaySlug = lookup.usageWay?.slug ?? lookup.usageWaySlug;
      usageGuide = lookup.usageWay
        ? { slug: lookup.usageWay.slug, title: lookup.usageWay.title }
        : null;
    } else if (status.customBenefitId) {
      const custom = customById.get(status.customBenefitId);
      if (!custom) continue;
      description = custom.description;
      category = custom.category;
      frequency = custom.frequency;
      maxAmount = Math.max(0, custom.maxAmount ?? 0);
      const slug = inferBenefitUsageWaySlug({
        category: custom.category,
        description: custom.description,
        cardName: card?.name ?? null,
      });
      const way = catalog.getUsageWayBySlug(slug);
      usageWaySlug = way?.slug ?? null;
      usageGuide = way ? { slug: way.slug, title: way.title } : null;
    } else {
      continue;
    }

    const trackingMode = resolveBenefitTrackingMode(trackingModeMap, {
      creditCardId: status.creditCardId,
      benefitCatalogKey: status.benefitCatalogKey,
      customBenefitId: status.customBenefitId,
    });

    const usedAmount = roundUsd(Math.max(0, status.usedAmount));

    // Accumulate year-to-date claimed value across all cycles overlapping the
    // current calendar year (matching Web Dashboard "Claimed this year" / Net ROI),
    // excluding IGNORE benefits and not-usable rows.
    if (overlapsCurrentYear && trackingMode !== 'IGNORE' && !status.isNotUsable) {
      const effectiveClaimed =
        status.isCompleted && usedAmount === 0 ? maxAmount : usedAmount;
      if (effectiveClaimed > 0) {
        const ytdKey = `${status.creditCardId ?? 'standalone'}|${status.benefitCatalogKey ?? status.customBenefitId}|${status.cycleStartDate.slice(0, 10)}|${status.occurrenceIndex}`;
        const prev = ytdClaimedByKey.get(ytdKey) ?? 0;
        if (effectiveClaimed > prev) {
          ytdClaimedByKey.set(ytdKey, effectiveClaimed);
        }
      }
    }

    if (!isActiveNow) {
      continue;
    }

    const remainingAmount =
      status.isCompleted || status.isNotUsable
        ? 0
        : roundUsd(Math.max(0, maxAmount - usedAmount));

    const { safeByDate, bufferDays, slowPosting, cycleEndDay } = computeSafeByDateForCycleEnd(
      status.cycleEndDate,
      { description, usageGuide },
      DEFAULT_POSTING_BUFFER_DAYS
    );
    const daysUntilCycleEnd = daysUntil(now, cycleEndDay);

    activeItems.push({
      id: status.id,
      creditCardId: status.creditCardId,
      cardName: card?.name ?? null,
      cardDisplayName: card?.displayName ?? null,
      issuer: card?.issuer ?? null,
      playerLabel: card?.resolvedPlayerLabel ?? null,
      lastFourDigits: card?.lastFourDigits ?? null,
      benefitCatalogKey: status.benefitCatalogKey,
      customBenefitId: status.customBenefitId,
      description,
      category,
      frequency,
      maxAmount,
      usedAmount,
      remainingAmount,
      isCompleted: status.isCompleted,
      completedAt: status.completedAt,
      isNotUsable: status.isNotUsable,
      claimSource: status.claimSource,
      trackingMode,
      cycleStartDate: status.cycleStartDate,
      cycleEndDate: status.cycleEndDate,
      occurrenceIndex: status.occurrenceIndex,
      daysUntilCycleEnd,
      safeByDate,
      postingBufferDays: bufferDays,
      slowPosting,
      usageWaySlug,
      ...(sunsetAfter ? { sunsetAfter } : {}),
      ...(upcomingChanges && upcomingChanges.length > 0 ? { upcomingChanges } : {}),
    });
  }

  // Totals: claimedUsd sums all non-ignored cycles overlapping the current year;
  // remainingUsd sums open active cycles; annualFeesUsd excludes closed cards.
  let claimedUsd = 0;
  for (const claimed of ytdClaimedByKey.values()) {
    claimedUsd += claimed;
  }
  let remainingUsd = 0;
  for (const item of activeItems) {
    if (item.trackingMode === 'IGNORE') continue;
    if (!item.isCompleted && !item.isNotUsable) {
      remainingUsd += item.remainingAmount;
    }
  }

  let annualFeesUsd = 0;
  const summaryCards: WalletSummaryCard[] = scopedCards.map((card) => {
    const catalogCard = catalog.getCardByKey(card.cardCatalogKey);
    const annualFeeAmount = card.annualFeeAmount ?? catalogCard?.annualFee ?? 0;
    if (card.lifecycleStatus === CardLifecycleStatus.ACTIVE) {
      annualFeesUsd += annualFeeAmount;
    }
    const needsOpenedDate =
      card.openedDate === null &&
      Boolean(
        catalogCard?.benefits.some(
          (b) =>
            b.frequency === BenefitFrequency.YEARLY &&
            b.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED
        )
      );
    return {
      id: card.id,
      cardCatalogKey: card.cardCatalogKey,
      name: card.name,
      displayName: card.displayName,
      issuer: card.issuer,
      nickname: card.nickname,
      playerLabel: card.resolvedPlayerLabel,
      lastFourDigits: card.lastFourDigits,
      openedDate: card.openedDate,
      lifecycleStatus: card.lifecycleStatus,
      annualFeeAmount,
      annualFeeDueDate: card.annualFeeDueDate,
      needsOpenedDate,
      ...(catalogCard?.lastVerifiedAt ? { lastVerifiedAt: catalogCard.lastVerifiedAt } : {}),
      ...(catalogCard?.sunsetAfter ? { sunsetAfter: catalogCard.sunsetAfter } : {}),
      ...(catalogCard?.upcomingChanges && catalogCard.upcomingChanges.length > 0
        ? { upcomingChanges: catalogCard.upcomingChanges }
        : {}),
    };
  });

  const expiringHorizon = input.expiringWithinDays ?? 30;
  const expiringQueue: WalletSummaryExpiringItem[] = activeItems
    .filter(
      (item) =>
        item.trackingMode !== 'IGNORE' &&
        !item.isCompleted &&
        !item.isNotUsable &&
        item.daysUntilCycleEnd >= 0 &&
        item.daysUntilCycleEnd <= expiringHorizon
    )
    .sort(
      (a, b) =>
        a.daysUntilCycleEnd - b.daysUntilCycleEnd ||
        b.remainingAmount - a.remainingAmount ||
        a.description.localeCompare(b.description)
    )
    .map((item) => ({
      id: item.id,
      creditCardId: item.creditCardId,
      cardDisplayName: item.cardDisplayName,
      description: item.description,
      remainingAmount: item.remainingAmount,
      daysUntilCycleEnd: item.daysUntilCycleEnd,
      safeByDate: item.safeByDate,
      slowPosting: item.slowPosting,
      ...(item.sunsetAfter ? { sunsetAfter: item.sunsetAfter } : {}),
    }));

  const filteredStatuses = activeItems
    .filter((item) => {
      switch (statusFilter) {
        case 'open':
          if (item.trackingMode === 'IGNORE' || item.isCompleted || item.isNotUsable) {
            return false;
          }
          if (input.expiringWithinDays !== undefined) {
            return (
              item.daysUntilCycleEnd >= 0 && item.daysUntilCycleEnd <= input.expiringWithinDays
            );
          }
          return true;
        case 'completed':
          return item.trackingMode !== 'IGNORE' && item.isCompleted;
        case 'ignored':
          return item.trackingMode === 'IGNORE' || item.isNotUsable;
        case 'all':
        default:
          return true;
      }
    })
    .sort(
      (a, b) =>
        a.daysUntilCycleEnd - b.daysUntilCycleEnd ||
        b.remainingAmount - a.remainingAmount ||
        a.description.localeCompare(b.description)
    );

  claimedUsd = roundUsd(claimedUsd);
  remainingUsd = roundUsd(remainingUsd);
  annualFeesUsd = roundUsd(annualFeesUsd);

  return {
    revision: state.revision,
    generatedAt: now.toISOString(),
    isEmpty: false,
    totals: {
      claimedUsd,
      remainingUsd,
      annualFeesUsd,
      netRoiUsd: roundUsd(claimedUsd - annualFeesUsd),
    },
    players: summarizeHouseholdPlayers(enrichedCards),
    cards: summaryCards,
    benefitStatuses: filteredStatuses,
    expiringQueue,
  };
}
