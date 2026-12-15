// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import {
  getCardEarnProfile,
  getEffectiveCpp,
  type CardEarnProfile,
  type CardNetwork,
  type EarnCap,
  type EarnChannelConstraint,
  type EarnRateRule,
  type RewardCurrency,
  type SpendCategory,
  type ValuationMode,
} from '../catalog/earn-rates.js';
import {
  parseSpendQuery,
  type ParsedSpendQuery,
} from '../catalog/merchant-category-map.js';
import {
  getActiveRotatingRules,
  getQuarterKey,
} from '../catalog/rotating-calendar.js';
import { matchesPlayerFilter } from '../cycles/household-players.js';
import type { LedgerRepository } from '../repository/types.js';
import { CardLifecycleStatus } from '../types/index.js';
import { enrichCardsWithDisplayNames } from './selectors.js';
import {
  getWalletSummary,
  type WalletSummaryBenefitStatus,
} from './wallet-summary-service.js';

export interface RecommendBestCardInput {
  query: string;
  category?: SpendCategory;
  isForeignTransaction?: boolean;
  valuationMode?: ValuationMode;
  cppOverrides?: Readonly<Record<string, number>>;
  playerLabel?: string;
  includeCatalogGaps?: boolean;
  limit?: number;
  now?: Date;
}

export interface RecommendedCardCandidate {
  cardId: string;
  cardCatalogKey: string;
  cardName: string;
  cardDisplayName: string;
  issuer: string;
  nickname: string | null;
  playerLabel: string | null;
  lastFourDigits: string | null;
  network: CardNetwork;
  rewardCurrency: RewardCurrency;
  rateType: 'cashback' | 'points';
  matchedRate: number;
  boostMultiplier: number;
  cpp: number;
  grossReturnPct: number;
  appliedFtfPct: number;
  effectiveReturnPct: number;
  matchedCategory: SpendCategory | 'base';
  isRotating: boolean;
  isSelectable: boolean;
  requiresSelection: boolean;
  rotatingUnactivated: boolean;
  cap?: EarnCap;
  notes: string[];
}

export interface ExcludedCardCandidate {
  cardId: string;
  cardCatalogKey: string;
  cardName: string;
  cardDisplayName: string;
  network: CardNetwork;
  reason: string;
}

export interface ActivePerkSynergyAlert {
  benefitStatusId: string;
  creditCardId: string | null;
  cardDisplayName: string | null;
  description: string;
  category: string;
  remainingAmount: number;
  maxAmount: number;
  daysUntilCycleEnd: number;
  safeByDate: string;
  matchedOn: string;
}

export interface UnprofiledWalletCard {
  cardId: string;
  cardCatalogKey: string;
  cardDisplayName: string;
  issuer: string;
}

export interface CatalogGapRecommendation {
  cardCatalogKey: string;
  cardName: string;
  issuer: string;
  annualFee: number;
  network: CardNetwork;
  rewardCurrency: RewardCurrency;
  rateType: 'cashback' | 'points';
  matchedRate: number;
  effectiveReturnPct: number;
  appliedFtfPct: number;
  note?: string;
}

export interface RecommendBestCardResult {
  resolved: ParsedSpendQuery & {
    valuationMode: ValuationMode;
    quarter: string;
  };
  bestCard: RecommendedCardCandidate | null;
  runnerUps: RecommendedCardCandidate[];
  excludedCards: ExcludedCardCandidate[];
  activePerkAlerts: ActivePerkSynergyAlert[];
  unprofiledWalletCards: UnprofiledWalletCard[];
  catalogGaps?: CatalogGapRecommendation[];
  warnings: string[];
}

function roundPct(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatRateLabel(rate: number, rateType: 'cashback' | 'points'): string {
  return rateType === 'cashback' ? `${rate}%` : `${rate}x`;
}

function resolveAppliedFtf(
  profile: CardEarnProfile,
  openedDate: string | null,
  isForeign: boolean,
): { appliedFtfPct: number; notes: string[] } {
  if (!isForeign) {
    return { appliedFtfPct: 0, notes: [] };
  }

  const notes: string[] = [];
  if (profile.ftfOpenedDateCutoff) {
    const { cutoffDate, ftfBeforePct, ftfOnOrAfterPct } = profile.ftfOpenedDateCutoff;
    if (openedDate) {
      if (openedDate < cutoffDate) {
        notes.push(
          `Grandfathered ${ftfBeforePct}% FTF (opened ${openedDate}, before ${cutoffDate} cutoff).`,
        );
        return { appliedFtfPct: ftfBeforePct, notes };
      }
      notes.push(
        `${ftfOnOrAfterPct}% FTF applies to accounts opened on or after ${cutoffDate} (opened ${openedDate}).`,
      );
      return { appliedFtfPct: ftfOnOrAfterPct, notes };
    }
    notes.push(
      `openedDate not set — conservatively assuming ${ftfOnOrAfterPct}% FTF (accounts opened before ${cutoffDate} keep ${ftfBeforePct}% FTF; set openedDate to personalize).`,
    );
    return { appliedFtfPct: ftfOnOrAfterPct, notes };
  }

  if (profile.foreignTransactionFeePct > 0) {
    notes.push(`${profile.foreignTransactionFeePct}% foreign transaction fee deducted.`);
  }
  return { appliedFtfPct: profile.foreignTransactionFeePct, notes };
}

interface RuleEvaluation {
  matchedRate: number;
  matchedCategory: SpendCategory | 'base';
  isRotating: boolean;
  isSelectable: boolean;
  requiresSelection: boolean;
  cap?: EarnCap;
  notes: string[];
}

function channelMatches(
  constraint: EarnChannelConstraint | undefined,
  resolved: ParsedSpendQuery,
): { ok: boolean; usOnlyDropped?: boolean } {
  if (!constraint) return { ok: true };
  if (constraint === 'us_only') {
    if (resolved.isForeignTransaction) {
      return { ok: false, usOnlyDropped: true };
    }
    return { ok: true };
  }
  if (constraint === 'apple_pay') {
    return {
      ok: resolved.channel === 'apple_pay' || resolved.category === 'apple_pay_mobile',
    };
  }
  if (constraint === 'paypal') {
    return { ok: resolved.channel === 'paypal' || resolved.merchant === 'paypal' };
  }
  if (constraint === 'portal') {
    return { ok: resolved.channel === 'portal' || resolved.category === 'travel_portal' };
  }
  if (constraint === 'direct') {
    return { ok: resolved.channel !== 'portal' };
  }
  return { ok: true };
}

function evaluateCardRules(
  cardCatalogKey: string,
  profile: CardEarnProfile,
  resolved: ParsedSpendQuery,
  now: Date,
  selectedEarnCategories?: readonly SpendCategory[],
): RuleEvaluation {
  const notes: string[] = [];

  // Special case: cards that explicitly exclude tax payments (e.g. U.S. Bank Smartly)
  if (resolved.isTaxPayment && profile.excludesTaxPayments) {
    notes.push(
      'Excludes tax payments from rewards under current card terms; avoid using for IRS/property tax.',
    );
    return {
      matchedRate: 0,
      matchedCategory: 'base',
      isRotating: false,
      isSelectable: false,
      requiresSelection: false,
      notes,
    };
  }

  const rotatingRules = getActiveRotatingRules(cardCatalogKey, now);
  const allRules: EarnRateRule[] = [...rotatingRules, ...profile.rules];

  interface ScoredRule {
    rule: EarnRateRule;
    specificity: number; // 3 = merchantWhitelist match, 2 = exact category match, 1 = apple_pay_mobile fallback
    requiresSelection: boolean;
  }

  const candidates: ScoredRule[] = [];
  const droppedUsOnlyNotes: string[] = [];

  for (const rule of allRules) {
    // Merchant whitelist check
    const hasMerchantWhitelist = Boolean(rule.merchantWhitelist && rule.merchantWhitelist.length > 0);
    const merchantMatched = hasMerchantWhitelist
      ? Boolean(
          (resolved.merchant && rule.merchantWhitelist!.includes(resolved.merchant)) ||
            (resolved.channel === 'paypal' && rule.merchantWhitelist!.includes('paypal')),
        )
      : false;

    if (hasMerchantWhitelist && !merchantMatched) {
      continue;
    }

    // Category match check
    const exactCategoryMatch = rule.category === resolved.category;
    const applePayChannelMatch =
      rule.category === 'apple_pay_mobile' &&
      (resolved.channel === 'apple_pay' || resolved.category === 'apple_pay_mobile');

    if (!exactCategoryMatch && !applePayChannelMatch && !merchantMatched) {
      continue;
    }

    // Channel constraint check (us_only, apple_pay, paypal, portal, direct)
    const chCheck = channelMatches(rule.channelConstraint, resolved);
    if (!chCheck.ok) {
      if (chCheck.usOnlyDropped) {
        droppedUsOnlyNotes.push(
          `${formatRateLabel(rule.rate, profile.rateType)} ${rule.category} is U.S.-only and does not apply on foreign transactions; falling back to ${formatRateLabel(profile.baseRate, profile.rateType)} base rate.`,
        );
      }
      continue;
    }

    // Selectable category check
    let requiresSelection = false;
    if (rule.isSelectable) {
      if (selectedEarnCategories && selectedEarnCategories.length > 0) {
        if (!selectedEarnCategories.includes(rule.category)) {
          continue;
        }
      } else {
        requiresSelection = true;
      }
    }

    const specificity = merchantMatched ? 3 : exactCategoryMatch ? 2 : 1;
    candidates.push({ rule, specificity, requiresSelection });
  }

  // Pick best candidate rule by highest effective rate, then active (non-requiresSelection), then specificity
  candidates.sort((a, b) => {
    if (b.rule.rate !== a.rule.rate) return b.rule.rate - a.rule.rate;
    if (a.requiresSelection !== b.requiresSelection) return a.requiresSelection ? 1 : -1;
    return b.specificity - a.specificity;
  });

  const best = candidates[0];
  if (best && best.rule.rate >= profile.baseRate) {
    if (best.rule.note) notes.push(best.rule.note);
    if (best.requiresSelection) {
      notes.push(`Requires selecting "${best.rule.category.replace(/_/g, ' ')}" as your choice category.`);
    }
    return {
      matchedRate: best.rule.rate,
      matchedCategory: best.rule.category,
      isRotating: Boolean(best.rule.isRotating),
      isSelectable: Boolean(best.rule.isSelectable),
      requiresSelection: best.requiresSelection,
      ...(best.rule.cap ? { cap: best.rule.cap } : {}),
      notes,
    };
  }

  // Fallback to baseRate
  for (const dropped of droppedUsOnlyNotes) {
    notes.push(dropped);
  }
  if (profile.baseNote) {
    notes.push(profile.baseNote);
  }
  return {
    matchedRate: profile.baseRate,
    matchedCategory: 'base',
    isRotating: false,
    isSelectable: false,
    requiresSelection: false,
    ...(profile.baseCap ? { cap: profile.baseCap } : {}),
    notes,
  };
}

function isRotatingUnactivatedForCard(
  cardId: string,
  cardCatalogKey: string,
  openBenefits: readonly WalletSummaryBenefitStatus[],
): boolean {
  const cardBenefits = openBenefits.filter((b) => b.creditCardId === cardId);
  const rotatingBenefit = cardBenefits.find(
    (b) =>
      b.category.toLowerCase() === 'rewards' &&
      /activate\s*5%|quarterly/i.test(b.description),
  );
  if (rotatingBenefit) {
    return !rotatingBenefit.isCompleted && !rotatingBenefit.isNotUsable;
  }
  // Chase Freedom OG has 0 catalog benefits — still requires quarterly activation
  if (cardCatalogKey === 'card:chase-freedom-og') {
    return true;
  }
  return false;
}

const GENERIC_CATEGORY_BENEFIT_MAP: Readonly<Record<SpendCategory, readonly string[]>> = {
  dining: ['dining', 'resy', 'tock', 'dunkin', 'doordash', 'grubhub', 'uber cash', 'restaurant'],
  groceries: ['instacart', 'walmart+', 'walmart plus', 'grocer'],
  gas_ev: ['gas'],
  transit: ['uber', 'lyft', 'transit'],
  flights: ['airline', 'flight', 'travelbank', 'clear', 'global entry', 'tsa precheck'],
  hotels: ['hotel', 'resort', 'fhr', 'fine hotels', 'the edit', 'stays', 'hilton', 'marriott', 'hyatt', 'ihg'],
  travel_portal: ['chase travel', 'amex travel', 'capital one travel', 'citi travel', 'hotel', 'fhr', 'the edit'],
  travel_general: ['annual travel', 'travel credit', 'airline', 'hotel'],
  streaming: ['streaming', 'disney', 'digital entertainment', 'peacock', 'walmart+'],
  drugstores: ['pharmacy', 'drugstore', 'walgreens', 'cvs'],
  online_retail: ['saks', 'lululemon', 'walmart+', 'dell'],
  wholesale_clubs: ['costco', 'wholesale'],
  rent_mortgage: ['rent', 'bilt'],
  office_telecom: ['wireless', 'cell phone', 'dell', 'indeed', 'adobe', 'squarespace'],
  utilities: ['utilities', 'wireless'],
  entertainment: ['stubhub', 'entertainment', 'equinox', 'oura'],
  apple_pay_mobile: [],
  other: [],
};

function findActivePerkSynergy(
  openBenefits: readonly WalletSummaryBenefitStatus[],
  resolved: ParsedSpendQuery,
): ActivePerkSynergyAlert[] {
  const alerts: ActivePerkSynergyAlert[] = [];
  const seen = new Set<string>();

  // Priority keywords: merchant-specific first, then category keywords
  const merchantTerm = resolved.merchant ? resolved.merchant.replace(/_/g, ' ') : null;
  const queryKeywords = resolved.perkKeywords.map((k) => k.toLowerCase());
  const categoryKeywords = GENERIC_CATEGORY_BENEFIT_MAP[resolved.category] ?? [];

  // When a specific merchant is present (e.g. "Hilton", "Uber", "Resy", "DoorDash", "Saks", "Lululemon"),
  // prefer tight matching so unrelated hotel/dining credits do not drown out the exact merchant perk.
  const searchTerms = merchantTerm
    ? Array.from(new Set([merchantTerm, ...queryKeywords]))
    : Array.from(new Set([...queryKeywords, ...categoryKeywords]));

  if (searchTerms.length === 0) return [];

  for (const benefit of openBenefits) {
    if (
      benefit.isCompleted ||
      benefit.isNotUsable ||
      benefit.trackingMode === 'IGNORE' ||
      benefit.remainingAmount <= 0
    ) {
      continue;
    }
    // Skip quarterly 5% activation reminders from perk-synergy monetary alerts
    if (benefit.category.toLowerCase() === 'rewards' && /activate\s*5%/i.test(benefit.description)) {
      continue;
    }

    const haystack = `${benefit.description} ${benefit.category} ${benefit.cardName ?? ''}`.toLowerCase();
    const matchedTerm = searchTerms.find((term) => {
      if (term.length <= 2) return false;
      // Avoid matching generic "hotel" when user specifically searched a different brand like "Hyatt" vs "Hilton"
      if (merchantTerm && ['hilton', 'hyatt', 'marriott', 'ihg'].includes(merchantTerm)) {
        if (term === 'hotel' || term === 'resort') {
          // Only match generic hotel/resort credits if the benefit is brand-agnostic or mentions the searched brand
          const otherBrands = ['hilton', 'hyatt', 'marriott', 'ihg'].filter((b) => b !== merchantTerm);
          if (otherBrands.some((other) => haystack.includes(other))) {
            return false;
          }
        }
      }
      return haystack.includes(term);
    });

    if (matchedTerm && !seen.has(benefit.id)) {
      seen.add(benefit.id);
      alerts.push({
        benefitStatusId: benefit.id,
        creditCardId: benefit.creditCardId,
        cardDisplayName: benefit.cardDisplayName,
        description: benefit.description,
        category: benefit.category,
        remainingAmount: benefit.remainingAmount,
        maxAmount: benefit.maxAmount,
        daysUntilCycleEnd: benefit.daysUntilCycleEnd,
        safeByDate: benefit.safeByDate,
        matchedOn: matchedTerm,
      });
    }
  }

  return alerts.sort(
    (a, b) =>
      a.daysUntilCycleEnd - b.daysUntilCycleEnd ||
      b.remainingAmount - a.remainingAmount ||
      a.description.localeCompare(b.description),
  );
}

export async function recommendBestCard(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: RecommendBestCardInput,
): Promise<RecommendBestCardResult> {
  const now = input.now ?? new Date();
  const valuationMode: ValuationMode = input.valuationMode ?? 'points';
  const limit = Math.max(1, Math.min(20, input.limit ?? 3));
  const quarter = getQuarterKey(now);

  const resolved = parseSpendQuery(input.query, {
    category: input.category,
    isForeignTransaction: input.isForeignTransaction,
  });

  const walletSummary = await getWalletSummary(repo, catalog, {
    playerLabel: input.playerLabel,
    status: 'open',
    now,
  });
  const state = await repo.loadWalletState(now);
  const enrichedCards = enrichCardsWithDisplayNames(state.cards);

  const activeWalletCards = enrichedCards.filter((card) => {
    if (card.lifecycleStatus !== CardLifecycleStatus.ACTIVE) return false;
    if (input.playerLabel && !matchesPlayerFilter(card, input.playerLabel)) return false;
    return true;
  });

  const warnings: string[] = [];
  const ranked: RecommendedCardCandidate[] = [];
  const excludedCards: ExcludedCardCandidate[] = [];
  const unprofiledWalletCards: UnprofiledWalletCard[] = [];

  if (activeWalletCards.length === 0) {
    warnings.push(
      'No active cards found in wallet. Add cards via add_cards to receive personalized recommendations.',
    );
  }

  for (const card of activeWalletCards) {
    const catalogCard = catalog.getCardByKey(card.cardCatalogKey);
    const profile = catalogCard?.earnProfile ?? getCardEarnProfile(card.cardCatalogKey);

    if (!profile) {
      unprofiledWalletCards.push({
        cardId: card.id,
        cardCatalogKey: card.cardCatalogKey,
        cardDisplayName: card.displayName,
        issuer: card.issuer,
      });
      continue;
    }

    if (resolved.requiredNetwork && profile.network !== resolved.requiredNetwork) {
      const merchantDisplay =
        resolved.merchant === 'costco' ? 'Costco' : resolved.merchant ?? 'This merchant';
      excludedCards.push({
        cardId: card.id,
        cardCatalogKey: card.cardCatalogKey,
        cardName: card.name,
        cardDisplayName: card.displayName,
        network: profile.network,
        reason: `${merchantDisplay} only accepts ${resolved.requiredNetwork.toUpperCase()} credit cards (${card.displayName} is ${profile.network.toUpperCase()}).`,
      });
      continue;
    }

    const evaluation = evaluateCardRules(
      card.cardCatalogKey,
      profile,
      resolved,
      now,
      card.selectedEarnCategories,
    );

    const boostMultiplier =
      card.relationshipBoostMultiplier && profile.relationshipBoostMax
        ? Math.min(card.relationshipBoostMultiplier, profile.relationshipBoostMax)
        : 1;

    const cpp = getEffectiveCpp(profile.rewardCurrency, valuationMode, input.cppOverrides);
    const grossReturnPct = roundPct(evaluation.matchedRate * boostMultiplier * cpp);
    const ftfResult = resolveAppliedFtf(profile, card.openedDate, resolved.isForeignTransaction);
    const effectiveReturnPct = roundPct(grossReturnPct - ftfResult.appliedFtfPct);

    const rotatingUnactivated =
      evaluation.isRotating &&
      isRotatingUnactivatedForCard(card.id, card.cardCatalogKey, walletSummary.benefitStatuses);

    const notes = [...evaluation.notes, ...ftfResult.notes];
    if (rotatingUnactivated) {
      notes.unshift(`Activate ${quarter} 5% rotating category before spending!`);
    }
    if (resolved.isForeignTransaction && effectiveReturnPct < 0) {
      notes.push(`Negative net return (${effectiveReturnPct}%) due to ${ftfResult.appliedFtfPct}% FTF.`);
    }

    if (resolved.isTaxPayment && profile.excludesTaxPayments) {
      warnings.push(
        `${card.displayName}: U.S. Bank Smartly Visa excludes tax payments from earning rewards under 2025–2026 terms.`,
      );
    }

    ranked.push({
      cardId: card.id,
      cardCatalogKey: card.cardCatalogKey,
      cardName: card.name,
      cardDisplayName: card.displayName,
      issuer: card.issuer,
      nickname: card.nickname,
      playerLabel: card.resolvedPlayerLabel,
      lastFourDigits: card.lastFourDigits,
      network: profile.network,
      rewardCurrency: profile.rewardCurrency,
      rateType: profile.rateType,
      matchedRate: evaluation.matchedRate,
      boostMultiplier,
      cpp,
      grossReturnPct,
      appliedFtfPct: ftfResult.appliedFtfPct,
      effectiveReturnPct,
      matchedCategory: evaluation.matchedCategory,
      isRotating: evaluation.isRotating,
      isSelectable: evaluation.isSelectable,
      requiresSelection: evaluation.requiresSelection,
      rotatingUnactivated,
      ...(evaluation.cap ? { cap: evaluation.cap } : {}),
      notes,
    });
  }

  // Deterministic ranking:
  // 1. Highest effectiveReturnPct
  // 2. Ready-to-swipe (requiresSelection === false) beats unselected choice rules on ties
  // 3. Lower FTF on ties
  // 4. Higher matchedRate on ties
  // 5. Alphabetical cardDisplayName
  ranked.sort((a, b) => {
    if (b.effectiveReturnPct !== a.effectiveReturnPct) {
      return b.effectiveReturnPct - a.effectiveReturnPct;
    }
    if (a.requiresSelection !== b.requiresSelection) {
      return a.requiresSelection ? 1 : -1;
    }
    if (a.appliedFtfPct !== b.appliedFtfPct) {
      return a.appliedFtfPct - b.appliedFtfPct;
    }
    if (b.matchedRate !== a.matchedRate) {
      return b.matchedRate - a.matchedRate;
    }
    return a.cardDisplayName.localeCompare(b.cardDisplayName);
  });

  const bestCard = ranked[0] ?? null;
  const runnerUps = ranked.slice(1, limit);

  if (bestCard?.rotatingUnactivated) {
    warnings.push(
      `Activate ${quarter} 5% rotating category on ${bestCard.cardDisplayName} before spending.`,
    );
  }
  if (bestCard && resolved.isForeignTransaction && bestCard.effectiveReturnPct <= 0) {
    warnings.push(
      `Best matching card (${bestCard.cardDisplayName}) incurs a ${bestCard.appliedFtfPct}% foreign transaction fee; consider a 0% FTF card.`,
    );
  }

  const activePerkAlerts = findActivePerkSynergy(walletSummary.benefitStatuses, resolved);

  let catalogGaps: CatalogGapRecommendation[] | undefined;
  if (input.includeCatalogGaps) {
    const ownedKeys = new Set(activeWalletCards.map((c) => c.cardCatalogKey));
    const bestWalletReturn = bestCard?.effectiveReturnPct ?? -Infinity;
    const gapCandidates: CatalogGapRecommendation[] = [];

    for (const catCard of catalog.cards) {
      if (ownedKeys.has(catCard.catalogKey)) continue;
      if (catCard.closedToNewApplicants) continue;
      const profile = catCard.earnProfile ?? getCardEarnProfile(catCard.catalogKey);
      if (!profile) continue;
      if (resolved.requiredNetwork && profile.network !== resolved.requiredNetwork) continue;

      const evaluation = evaluateCardRules(catCard.catalogKey, profile, resolved, now);
      const cpp = getEffectiveCpp(profile.rewardCurrency, valuationMode, input.cppOverrides);
      const gross = roundPct(evaluation.matchedRate * cpp);
      const ftf = resolved.isForeignTransaction ? profile.foreignTransactionFeePct : 0;
      const effective = roundPct(gross - ftf);

      if (effective > bestWalletReturn) {
        gapCandidates.push({
          cardCatalogKey: catCard.catalogKey,
          cardName: catCard.name,
          issuer: catCard.issuer,
          annualFee: catCard.annualFee,
          network: profile.network,
          rewardCurrency: profile.rewardCurrency,
          rateType: profile.rateType,
          matchedRate: evaluation.matchedRate,
          effectiveReturnPct: effective,
          appliedFtfPct: ftf,
          ...(evaluation.notes[0] ? { note: evaluation.notes[0] } : {}),
        });
      }
    }

    gapCandidates.sort(
      (a, b) =>
        b.effectiveReturnPct - a.effectiveReturnPct ||
        a.annualFee - b.annualFee ||
        a.cardName.localeCompare(b.cardName),
    );
    catalogGaps = gapCandidates.slice(0, 3);
  }

  return {
    resolved: {
      ...resolved,
      valuationMode,
      quarter,
    },
    bestCard,
    runnerUps,
    excludedCards,
    activePerkAlerts,
    unprofiledWalletCards,
    ...(catalogGaps !== undefined ? { catalogGaps } : {}),
    warnings,
  };
}
