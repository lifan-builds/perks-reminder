// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { BILT_OLD_CASH, isBiltCard, biltDay, biltEligibility, biltWindows, isBiltCredit } from '../cycles/bilt.js';
import { inferBenefitUsageWaySlug } from '../catalog/benefit-usage-matching.js';
import type { CatalogIndex } from '../catalog/catalog-index.js';
import {
  catalogDay,
  catalogLifecycleState,
  type CatalogScheduledChange,
} from '../catalog/lifecycle.js';
import {
  buildBenefitTrackingModeMap,
  resolveBenefitTrackingMode,
  type BenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import { fromCents, toCents } from '../cycles/benefit-status-transitions.js';
import { endOfUtcDay } from '../cycles/dateUtils.js';
import {
  matchesPlayerFilter,
  summarizeHouseholdPlayers,
  type HouseholdPlayerSummary,
} from '../cycles/household-players.js';
import { computeSafeByDateForCycleEnd } from '../ics/expiring-ics.js';
import { daysUntil, DEFAULT_POSTING_BUFFER_DAYS } from '../ics/year-end-rescue.js';
import type { LedgerRepository } from '../repository/types.js';
import type { BenefitStatusRecord, StatementClaimRecord } from '../repository/ledger-schema.js';
import {
  BenefitCycleAlignment,
  BenefitFrequency,
  CardLifecycleStatus,
  PerksCoreError,
  PerksErrorCode,
} from '../types/index.js';
import { loadMaterializedWalletState, enrichCardsWithDisplayNames, type EnrichedCardRecord } from './selectors.js';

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
  bilt?: ReturnType<typeof biltEligibility> & {
    biltFirstAnniversary?: string | null;
    biltLegacyElection?: boolean | null;
    unconfirmedCash?: { issuedUsd: number; usedUsd: number };
  };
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
  issuerEndDay?: string;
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

/**
 * Computes single-year YTD claimed USD for one status record (C7):
 * - Single-calendar-year cycles count in that year.
 * - Multi-year (48/54m), ONE_TIME, and cross-year CARD_ANNIVERSARY cycles
 *   attribute value to `completedAt`'s year, `statementClaims` posted year,
 *   or fallback to `cycleStartDate`'s year — never counting once per overlapping year.
 */
function computeYtdClaimedForStatus(
  status: BenefitStatusRecord,
  effectiveClaimed: number,
  effectiveEndMs: number,
  currentYear: number,
  claimsByStatusId: ReadonlyMap<string, readonly StatementClaimRecord[]>
): number {
  const startMs = Date.parse(status.cycleStartDate);
  const startYear = new Date(startMs).getUTCFullYear();
  const endYear = new Date(effectiveEndMs).getUTCFullYear();

  if (startYear === endYear) {
    return startYear === currentYear ? effectiveClaimed : 0;
  }

  if (status.completedAt) {
    const completedMs = Date.parse(status.completedAt);
    if (!Number.isNaN(completedMs)) {
      return new Date(completedMs).getUTCFullYear() === currentYear ? effectiveClaimed : 0;
    }
  }

  const claims = claimsByStatusId.get(status.id);
  if (claims && claims.length > 0) {
    let claimCentsInYear = 0;
    for (const claim of claims) {
      const claimYear = claim.postedDate
        ? Number.parseInt(claim.postedDate.slice(0, 4), 10)
        : new Date(Date.parse(claim.createdAt)).getUTCFullYear();
      if (claimYear === currentYear) {
        claimCentsInYear += toCents(claim.amount);
      }
    }
    return fromCents(Math.min(toCents(effectiveClaimed), claimCentsInYear));
  }

  return startYear === currentYear ? effectiveClaimed : 0;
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

  const state = await loadMaterializedWalletState(repo, now, catalog);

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
  const claimsByStatusId = new Map<string, StatementClaimRecord[]>();
  for (const claim of state.statementClaims) {
    const arr = claimsByStatusId.get(claim.benefitStatusId) ?? [];
    arr.push(claim);
    claimsByStatusId.set(claim.benefitStatusId, arr);
  }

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

  const today = catalogDay(now);
  const currentYear = now.getUTCFullYear();
  const nowMs = now.getTime();
  const yearStartMs = Date.UTC(currentYear, 0, 1, 0, 0, 0, 0);
  const yearEndMs = Date.UTC(currentYear, 11, 31, 23, 59, 59, 999);
  const activeItems: WalletSummaryBenefitStatus[] = [];
  const ytdClaimedByKey = new Map<string, number>();

  for (const status of state.benefitStatuses) {
    const startMs = Date.parse(status.cycleStartDate);
    const endMs = Date.parse(status.cycleEndDate);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      continue;
    }

    const card = status.creditCardId ? (cardById.get(status.creditCardId) ?? null) : null;
    if (input.cardId && status.creditCardId !== input.cardId) continue;
    if (input.playerLabel) {
      if (!card || !scopedCardIds.has(card.id)) continue;
    }

    const cardIsActive = !card || card.lifecycleStatus === CardLifecycleStatus.ACTIVE;

    let description = '';
    let category = '';
    let frequency: BenefitFrequency = BenefitFrequency.YEARLY;
    let maxAmount = 0;
    let sunsetAfter: string | undefined;
    let effectiveFrom: string | undefined;
    let upcomingChanges: readonly CatalogScheduledChange[] | undefined;
    let usageWaySlug: string | null = null;
    let usageGuide: { slug: string; title: string } | null = null;
    let upperBoundDay: string | null = null;
    let lifecycleBlockedOnRead = false;

    if (status.benefitCatalogKey) {
      const lookup = catalog.getUsageWayForBenefit(status.benefitCatalogKey);
      if (lookup) {
        description = lookup.benefit.description;
        category = lookup.benefit.category;
        frequency = lookup.benefit.frequency;
        maxAmount = Math.max(0, lookup.benefit.maxAmount ?? 0);
        sunsetAfter = lookup.benefit.sunsetScope === 'NEW_ACCOUNTS' ? undefined : lookup.benefit.sunsetAfter;
        effectiveFrom = lookup.benefit.effectiveFrom;
        upcomingChanges = lookup.benefit.upcomingChanges;
        usageWaySlug = lookup.usageWay?.slug ?? lookup.usageWaySlug;
        usageGuide = lookup.usageWay
          ? { slug: lookup.usageWay.slug, title: lookup.usageWay.title }
          : null;

        const catalogCard = catalog.getCardByKey(lookup.card.catalogKey);
        const cardState = catalogCard ? catalogLifecycleState(catalogCard, today) : 'active';
        const benState = catalogLifecycleState(lookup.benefit, today);
        if (cardState !== 'active' || benState !== 'active') {
          lifecycleBlockedOnRead = true;
        }
        const bounds = [lookup.benefit.sunsetAfter, catalogCard?.sunsetAfter].filter(
          (x): x is string => Boolean(x)
        );
        if (bounds.length > 0) {
          upperBoundDay = bounds.sort()[0];
        }
      } else {
        const retiredLookup = catalog.getUsageWayForBenefit(status.benefitCatalogKey, {
          includeRetired: true,
        });
        const retiredBenefit = retiredLookup?.benefit ?? catalog.getRetiredBenefitByKey(status.benefitCatalogKey);
        if (retiredBenefit) {
          description = retiredBenefit.description;
          category = retiredBenefit.category;
          frequency = retiredBenefit.frequency;
          maxAmount = Math.max(0, retiredBenefit.maxAmount ?? 0);
          sunsetAfter = retiredBenefit.sunsetAfter;
          upcomingChanges = retiredBenefit.upcomingChanges;
          usageWaySlug = retiredLookup?.usageWay?.slug ?? retiredLookup?.usageWaySlug ?? null;
          usageGuide = retiredLookup?.usageWay
            ? { slug: retiredLookup.usageWay.slug, title: retiredLookup.usageWay.title }
            : null;
        } else if (status.isCompleted || status.usedAmount > 0) {
          description = status.benefitCatalogKey;
          category = 'Retired';
          frequency = BenefitFrequency.YEARLY;
          maxAmount = Math.max(0, status.usedAmount);
        } else {
          continue;
        }
        lifecycleBlockedOnRead = true;
      }
    } else if (status.customBenefitId) {
      const custom = customById.get(status.customBenefitId);
      if (!custom) continue;
      description = custom.description;
      category = custom.category;
      frequency = custom.frequency;
      maxAmount = Math.max(0, custom.maxAmount ?? 0);
      sunsetAfter = custom.endDate ?? undefined;
      effectiveFrom = custom.startDate;
      if (today < custom.startDate || (custom.endDate && today > custom.endDate)) {
        lifecycleBlockedOnRead = true;
      }
      if (custom.endDate) {
        upperBoundDay = custom.endDate;
      }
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

    // Clamp cycleEndDate on read to sunsetAfter / custom.endDate (H1)
    let effectiveEndMs = endMs;
    let effectiveCycleEndIso = status.cycleEndDate;
    if (upperBoundDay) {
      const upperEndMs = endOfUtcDay(upperBoundDay).getTime();
      if (upperEndMs < effectiveEndMs) {
        effectiveEndMs = upperEndMs;
        effectiveCycleEndIso = new Date(upperEndMs).toISOString();
      }
    }
    const cycleStartDay = status.cycleStartDate.slice(0, 10);
    if (upperBoundDay && cycleStartDay > upperBoundDay) {
      lifecycleBlockedOnRead = true;
    }

    const isBilt = isBiltCredit(status.benefitCatalogKey);
    const issuerNow = isBilt ? new Date(biltDay(now)) : now;
    if (isBilt && card) {
      const windows = biltWindows(status.benefitCatalogKey, card, now);
      if (!windows?.some(w => w.cycleStartDate.toISOString().slice(0, 10) === cycleStartDay)) lifecycleBlockedOnRead = true;
      // Keep the issuer's civil day in calendar exports and compute activity with the true instant.
      effectiveCycleEndIso = endOfUtcDay(biltDay(new Date(effectiveEndMs))).toISOString();
    }
    const overlapsCurrentYear = startMs <= yearEndMs && effectiveEndMs >= yearStartMs;
    const isActiveNow =
      !lifecycleBlockedOnRead &&
      nowMs >= startMs &&
      nowMs <= effectiveEndMs &&
      effectiveEndMs > startMs;

    if (!isActiveNow && !overlapsCurrentYear) {
      continue;
    }

    const trackingMode = resolveBenefitTrackingMode(trackingModeMap, {
      creditCardId: status.creditCardId,
      benefitCatalogKey: status.benefitCatalogKey,
      customBenefitId: status.customBenefitId,
    });

    const usedAmount = roundUsd(Math.max(0, status.usedAmount));

    // C7 + M2: Count YTD claimed ROI (preserving partial usedAmount > 0 on markNotUsable,
    // closed cards, retired benefits, and attributing multi-year cycles to ONE year only).
    if (overlapsCurrentYear && trackingMode !== 'IGNORE') {
      const effectiveClaimed =
        !status.isNotUsable && status.isCompleted && usedAmount === 0
          ? maxAmount
          : usedAmount;
      if (effectiveClaimed > 0) {
        const ytdValue = computeYtdClaimedForStatus(
          status,
          effectiveClaimed,
          effectiveEndMs,
          currentYear,
          claimsByStatusId
        );
        if (ytdValue > 0) {
          const ytdKey = `${status.creditCardId ?? 'standalone'}|${status.benefitCatalogKey ?? status.customBenefitId}|${status.cycleStartDate.slice(0, 10)}|${status.occurrenceIndex}`;
          const prev = ytdClaimedByKey.get(ytdKey) ?? 0;
          if (ytdValue > prev) {
            ytdClaimedByKey.set(ytdKey, ytdValue);
          }
        }
      }
    }

    // For CLOSED / PRODUCT_CHANGED cards or expired offers, suppress uncompleted open items while keeping claimed items visible in completed/all.
    const hasClaimOrArchive = status.isCompleted || usedAmount > 0 || status.isNotUsable;
    if (!isActiveNow && !(hasClaimOrArchive && statusFilter !== 'open' && overlapsCurrentYear)) {
      continue;
    }
    if (!cardIsActive && !hasClaimOrArchive) {
      continue;
    }

    const remainingAmount =
      !cardIsActive || status.isCompleted || status.isNotUsable || lifecycleBlockedOnRead
        ? 0
        : roundUsd(Math.max(0, maxAmount - usedAmount));

    const { safeByDate, bufferDays, slowPosting, cycleEndDay } = computeSafeByDateForCycleEnd(
      effectiveCycleEndIso,
      { description, usageGuide },
      DEFAULT_POSTING_BUFFER_DAYS,
      { now: issuerNow, cycleStartIso: status.cycleStartDate }
    );
    const daysUntilCycleEnd = daysUntil(issuerNow, cycleEndDay);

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
      cycleEndDate: isBilt ? status.cycleEndDate : effectiveCycleEndIso,
      ...(isBilt ? { issuerEndDay: cycleEndDay } : {}),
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

  let claimedUsd = 0;
  for (const claimed of ytdClaimedByKey.values()) {
    claimedUsd += claimed;
  }
  let remainingUsd = 0;
  for (const item of activeItems) {
    const ownerCard = item.creditCardId ? cardById.get(item.creditCardId) : null;
    if (ownerCard && ownerCard.lifecycleStatus !== CardLifecycleStatus.ACTIVE) continue;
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
    const pendingCash = card.cardCatalogKey === 'card:bilt-palladium' && !card.openedDate
      ? state.benefitStatuses.find(s => s.creditCardId === card.id && s.benefitCatalogKey === BILT_OLD_CASH) : undefined;
    const needsOpenedDate =
      card.lifecycleStatus === CardLifecycleStatus.ACTIVE &&
      card.openedDate === null &&
      Boolean(
        catalogCard?.benefits.some(
          (b) =>
            catalogLifecycleState(b, today) === 'active' &&
            ((b.frequency === BenefitFrequency.YEARLY &&
              b.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED) ||
              (b.frequency === BenefitFrequency.QUARTERLY &&
                b.cycleAlignment === BenefitCycleAlignment.CARD_ANNIVERSARY))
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
      ...(isBiltCard(card.cardCatalogKey) ? { bilt: {
        ...biltEligibility(card, now),
        biltFirstAnniversary: card.biltFirstAnniversary ?? null,
        biltLegacyElection: card.biltLegacyElection ?? null,
        ...(pendingCash ? { unconfirmedCash: { issuedUsd: 200, usedUsd: pendingCash.usedAmount } } : {}),
      } } : {}),
      ...(catalogCard?.lastVerifiedAt ? { lastVerifiedAt: catalogCard.lastVerifiedAt } : {}),
      ...(catalogCard?.sunsetAfter ? { sunsetAfter: catalogCard.sunsetAfter } : {}),
      ...(catalogCard?.upcomingChanges && catalogCard.upcomingChanges.length > 0
        ? { upcomingChanges: catalogCard.upcomingChanges }
        : {}),
    };
  });

  const expiringHorizon = input.expiringWithinDays ?? 30;
  const expiringQueue: WalletSummaryExpiringItem[] = activeItems
    .filter((item) => {
      const ownerCard = item.creditCardId ? cardById.get(item.creditCardId) : null;
      if (ownerCard && ownerCard.lifecycleStatus !== CardLifecycleStatus.ACTIVE) return false;
      return (
        item.trackingMode !== 'IGNORE' &&
        !item.isCompleted &&
        !item.isNotUsable &&
        item.remainingAmount > 0 &&
        item.daysUntilCycleEnd >= 0 &&
        item.daysUntilCycleEnd <= expiringHorizon
      );
    })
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
      const ownerCard = item.creditCardId ? cardById.get(item.creditCardId) : null;
      const ownerActive = !ownerCard || ownerCard.lifecycleStatus === CardLifecycleStatus.ACTIVE;
      switch (statusFilter) {
        case 'open':
          if (!ownerActive) return false;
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
          return item.trackingMode !== 'IGNORE' && (item.isCompleted || item.usedAmount > 0);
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
    players: summarizeHouseholdPlayers(
      enrichedCards.filter((c) => c.lifecycleStatus === CardLifecycleStatus.ACTIVE)
    ),
    cards: summaryCards,
    benefitStatuses: filteredStatuses,
    expiringQueue,
  };
}
