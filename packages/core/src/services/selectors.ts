// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import type { StaticPredefinedCard } from '../catalog/static-catalog.js';
import { parseBulkCardInput } from '../cycles/bulk-card-parser.js';
import { generateCardDisplayNames } from '../cycles/cardDisplayUtils.js';
import {
  matchesPlayerFilter,
  resolveCardPlayerLabel,
} from '../cycles/household-players.js';
import type {
  BenefitStatusRecord,
  CardRecord,
  CustomBenefitRecord,
} from '../repository/ledger-schema.js';
import type { LedgerRepository, TrackingTarget, WalletState } from '../repository/types.js';
import {
  CardLifecycleStatus,
  PerksCoreError,
  PerksErrorCode,
  type AmbiguousBenefitCandidate,
  type AmbiguousCardCandidate,
} from '../types/index.js';

export async function loadMaterializedWalletState(
  repo: LedgerRepository,
  now: Date,
  catalog: CatalogIndex
): Promise<WalletState> {
  if (repo.loadMaterializedWalletState) return repo.loadMaterializedWalletState(now, catalog);
  await repo.ensureCyclesMaterialized(now, catalog);
  return repo.loadWalletState(now);
}

export type EnrichedCardRecord = CardRecord & {
  displayName: string;
  resolvedPlayerLabel: string | null;
};

export interface CardSelectorInput {
  cardId?: string;
  cardQuery?: string;
  playerLabel?: string;
  lastFourDigits?: string;
  includeInactiveCards?: boolean;
}

export interface BenefitSelectorInput extends CardSelectorInput {
  benefitStatusId?: string;
  benefitCatalogKey?: string;
  benefitQuery?: string;
  customBenefitId?: string;
  occurrenceIndex?: number;
  preferClaimed?: boolean;
}

export function normalizeQuery(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9+$]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCatalogToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function digitsMatch(cardDigits: string | null | undefined, filterDigits: string): boolean {
  const cleanCard = (cardDigits ?? '').replace(/\D/g, '');
  const cleanFilter = filterDigits.replace(/\D/g, '');
  if (!cleanFilter) return true;
  if (!cleanCard) return false;
  return (
    cleanCard === cleanFilter ||
    (cleanCard.length === 5 && cleanFilter.length === 4 && cleanCard.endsWith(cleanFilter)) ||
    (cleanFilter.length === 5 && cleanCard.length === 4 && cleanFilter.endsWith(cleanCard))
  );
}

export type SharedCatalogCardResolution =
  | { kind: 'matched'; card: StaticPredefinedCard }
  | { kind: 'ambiguous'; candidates: StaticPredefinedCard[]; input: string }
  | { kind: 'unresolved'; suggestions: StaticPredefinedCard[]; input: string; error?: string };

/**
 * Shared deterministic catalog card resolver used by both `addCards` and `ingestBenefitStatus`.
 */
export function resolveCatalogCardToken(
  rawQuery: string,
  catalog: CatalogIndex
): SharedCatalogCardResolution {
  const trimmed = rawQuery.trim();
  const byKey = catalog.getCardByKey(trimmed);
  if (byKey) return { kind: 'matched', card: byKey };

  const byName = catalog.getCardByName(trimmed);
  if (byName) return { kind: 'matched', card: byName };

  const bulkCatalog = catalog.cards.map((c) => ({
    id: c.catalogKey,
    name: c.name,
    issuer: c.issuer,
  }));
  const parsed = parseBulkCardInput(trimmed, bulkCatalog);
  if (parsed.length !== 1) {
    return {
      kind: 'unresolved',
      suggestions: catalog.listCards({ query: trimmed }).slice(0, 5),
      input: trimmed,
    };
  }

  const item = parsed[0];
  if (item.error && !item.matchedCard && item.candidates.length === 0) {
    return {
      kind: 'unresolved',
      suggestions: catalog.listCards({ query: item.input }).slice(0, 5),
      input: item.input,
      error: item.error,
    };
  }

  const normInput = normalizeCatalogToken(item.input);
  const isExactName =
    item.matchedCard !== null && normalizeCatalogToken(item.matchedCard.name) === normInput;
  const tiedSubstringCandidates =
    !isExactName && item.candidates.length > 1
      ? item.candidates.filter((c) => normalizeCatalogToken(c.name).includes(normInput))
      : [];
  const isAmbiguous = !item.matchedCard || tiedSubstringCandidates.length > 1;

  if (!isAmbiguous && item.matchedCard) {
    const found = catalog.getCardByKey(item.matchedCard.id);
    if (found) return { kind: 'matched', card: found };
  }

  if (item.candidates.length > 0) {
    const list = tiedSubstringCandidates.length > 1 ? tiedSubstringCandidates : item.candidates;
    const cards = list
      .map((c) => catalog.getCardByKey(c.id))
      .filter((c): c is StaticPredefinedCard => Boolean(c));
    if (cards.length > 0) {
      return { kind: 'ambiguous', candidates: cards, input: item.input };
    }
  }

  return {
    kind: 'unresolved',
    suggestions: catalog.listCards({ query: item.input }).slice(0, 5),
    input: item.input,
    error: item.error,
  };
}

export function enrichCardsWithDisplayNames(cards: readonly CardRecord[]): EnrichedCardRecord[] {
  const withNames = generateCardDisplayNames([...cards]);
  return withNames.map((card) => ({
    ...card,
    resolvedPlayerLabel: resolveCardPlayerLabel(card),
  }));
}

export function toAmbiguousCardCandidate(card: EnrichedCardRecord): AmbiguousCardCandidate {
  return {
    id: card.id,
    displayName: card.displayName,
    nickname: card.nickname,
    lastFourDigits: card.lastFourDigits,
    playerLabel: card.resolvedPlayerLabel,
    cardCatalogKey: card.cardCatalogKey,
  };
}

function scoreCardQueryMatch(
  card: EnrichedCardRecord,
  query: string,
  catalog: CatalogIndex
): number {
  const trimmed = query.trim();
  const normQuery = normalizeQuery(trimmed);
  if (!normQuery) return 1;

  if (card.id === trimmed) {
    return 130;
  }

  const normName = normalizeQuery(card.name);
  const normDisplay = normalizeQuery(card.displayName);
  const normNick = card.nickname ? normalizeQuery(card.nickname) : '';
  const normIssuer = normalizeQuery(card.issuer);
  const cleanDigits = (card.lastFourDigits ?? '').replace(/\D/g, '');

  if (normNick && normNick === normQuery) {
    return 125;
  }
  if (normDisplay === normQuery && normDisplay !== normName) {
    return 125;
  }

  if (/^\d{4,5}$/.test(normQuery) && cleanDigits && digitsMatch(cleanDigits, normQuery)) {
    return 120;
  }

  if (card.cardCatalogKey.toLowerCase() === trimmed.toLowerCase()) {
    return 115;
  }

  const hasCopyDisambiguator = /#\d+\b/.test(trimmed) || /\b\d{4,5}\b/.test(trimmed);
  if (!hasCopyDisambiguator) {
    const bulkCatalog = catalog.cards.map((c) => ({
      id: c.catalogKey,
      name: c.name,
      issuer: c.issuer,
    }));
    const parsed = parseBulkCardInput(query, bulkCatalog);
    if (parsed.length === 1 && parsed[0].matchedCard?.id === card.cardCatalogKey) {
      return 110;
    }
  }

  if (normName === normQuery || normDisplay === normQuery) {
    return 100;
  }

  const tokens = normQuery.split(' ').filter(Boolean);
  const haystack = `${normName} ${normDisplay} ${normNick} ${normIssuer} ${cleanDigits} ${card.cardCatalogKey.toLowerCase()}`;
  let matchedDigitToken = false;
  const matchedTokens = tokens.filter((tok) => {
    if (/^\d{4,5}$/.test(tok)) {
      if (cleanDigits && digitsMatch(cleanDigits, tok)) {
        matchedDigitToken = true;
        return true;
      }
      return false;
    }
    if (tok === 'amex' && haystack.includes('american express')) return true;
    if (tok === 'plat' && haystack.includes('platinum')) return true;
    if (tok === 'biz' && haystack.includes('business')) return true;
    return haystack.includes(tok);
  });

  if (matchedTokens.length === tokens.length && tokens.length > 0 && matchedDigitToken) {
    return 95;
  }

  if (
    normDisplay.includes(normQuery) ||
    normName.includes(normQuery) ||
    (normNick && normNick.includes(normQuery))
  ) {
    return 85;
  }

  if (matchedTokens.length === tokens.length && tokens.length > 0) {
    return 70;
  }
  return 0;
}

export function filterMatchingCards(
  cards: readonly EnrichedCardRecord[],
  selector: CardSelectorInput,
  catalog: CatalogIndex
): EnrichedCardRecord[] {
  if (selector.cardId) {
    return cards.filter((c) => c.id === selector.cardId &&
      (!selector.playerLabel || matchesPlayerFilter(c, selector.playerLabel)) &&
      (!selector.lastFourDigits || digitsMatch(c.lastFourDigits, selector.lastFourDigits)));
  }

  // C3: Default queries exclude CLOSED / PRODUCT_CHANGED cards unless caller opts in.
  let scoped = selector.includeInactiveCards
    ? [...cards]
    : cards.filter((c) => c.lifecycleStatus === CardLifecycleStatus.ACTIVE);

  if (selector.playerLabel) {
    scoped = scoped.filter((c) => matchesPlayerFilter(c, selector.playerLabel));
  }
  if (selector.lastFourDigits) {
    scoped = scoped.filter((c) => digitsMatch(c.lastFourDigits, selector.lastFourDigits!));
  }
  if (!selector.cardQuery || !selector.cardQuery.trim()) {
    return scoped;
  }

  const scored = scoped
    .map((card) => ({ card, score: scoreCardQueryMatch(card, selector.cardQuery!, catalog) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.card.displayName.localeCompare(b.card.displayName));

  if (scored.length === 0) return [];
  const topScore = scored[0].score;
  return scored.filter((entry) => topScore - entry.score <= 15).map((entry) => entry.card);
}

export function resolveCardSelector(
  cards: readonly CardRecord[],
  selector: CardSelectorInput,
  catalog: CatalogIndex
): EnrichedCardRecord {
  const enriched = enrichCardsWithDisplayNames(cards);
  const matches = filterMatchingCards(enriched, selector, catalog);

  if (matches.length === 0) {
    throw new PerksCoreError(
      PerksErrorCode.NOT_FOUND,
      selector.cardId
        ? `Card not found: ${selector.cardId}`
        : `No active card in wallet matched selector (${[
            selector.cardQuery && `cardQuery="${selector.cardQuery}"`,
            selector.playerLabel && `playerLabel="${selector.playerLabel}"`,
            selector.lastFourDigits && `lastFourDigits="${selector.lastFourDigits}"`,
          ]
            .filter(Boolean)
            .join(', ')}).`
    );
  }

  if (matches.length > 1) {
    throw new PerksCoreError(
      PerksErrorCode.AMBIGUOUS_CARD,
      `Multiple cards match "${selector.cardQuery ?? 'selector'}". Specify cardId, playerLabel, or lastFourDigits.`,
      {
        candidates: matches.map(toAmbiguousCardCandidate),
      }
    );
  }

  return matches[0];
}

export interface ResolvedStatusDescriptor {
  status: BenefitStatusRecord;
  description: string;
  category: string;
  maxAmount: number | null;
  card: EnrichedCardRecord | null;
  customBenefit: CustomBenefitRecord | null;
}

function describeStatus(
  status: BenefitStatusRecord,
  cardById: Map<string, EnrichedCardRecord>,
  customById: Map<string, CustomBenefitRecord>,
  catalog: CatalogIndex
): ResolvedStatusDescriptor | null {
  const card = status.creditCardId ? (cardById.get(status.creditCardId) ?? null) : null;
  if (status.benefitCatalogKey) {
    const found = catalog.getBenefitByKey(status.benefitCatalogKey);
    if (!found) return null;
    return {
      status,
      description: found.benefit.description,
      category: found.benefit.category,
      maxAmount: found.benefit.maxAmount,
      card,
      customBenefit: null,
    };
  }
  if (status.customBenefitId) {
    const custom = customById.get(status.customBenefitId);
    if (!custom) return null;
    return {
      status,
      description: custom.description,
      category: custom.category,
      maxAmount: custom.maxAmount,
      card,
      customBenefit: custom,
    };
  }
  return null;
}

function scoreBenefitTextMatch(
  query: string,
  description: string,
  category: string,
  catalogKey: string | null
): number {
  const normQuery = normalizeQuery(query);
  if (!normQuery) return 1;
  if (catalogKey && catalogKey.toLowerCase() === query.trim().toLowerCase()) return 120;

  const normDesc = normalizeQuery(description);
  const normCat = normalizeQuery(category);
  const combined = `${normDesc} ${normCat} ${(catalogKey ?? '').toLowerCase()}`;

  if (normDesc === normQuery) return 100;
  if (normDesc.includes(normQuery)) return 85;
  if (catalogKey && catalogKey.toLowerCase().includes(normQuery.replace(/\s+/g, '-'))) return 80;

  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length > 0 && tokens.every((tok) => combined.includes(tok))) {
    return 70;
  }
  return 0;
}

function isStatusCurrentAt(status: BenefitStatusRecord, now: Date): boolean {
  const nowMs = now.getTime();
  return Date.parse(status.cycleStartDate) <= nowMs && Date.parse(status.cycleEndDate) >= nowMs;
}

function toAmbiguousBenefitCandidate(item: ResolvedStatusDescriptor): AmbiguousBenefitCandidate {
  return {
    benefitStatusId: item.status.id,
    benefitCatalogKey: item.status.benefitCatalogKey,
    customBenefitId: item.status.customBenefitId,
    description: item.description,
    category: item.category,
    cardId: item.card?.id ?? null,
    cardDisplayName: item.card?.displayName ?? null,
    playerLabel: item.card?.resolvedPlayerLabel ?? null,
    lastFourDigits: item.card?.lastFourDigits ?? null,
    cycleStartDate: item.status.cycleStartDate,
    cycleEndDate: item.status.cycleEndDate,
    usedAmount: item.status.usedAmount,
    maxAmount: item.maxAmount,
  };
}

export function resolveBenefitStatusSelector(
  state: WalletState,
  catalog: CatalogIndex,
  now: Date,
  selector: BenefitSelectorInput
): ResolvedStatusDescriptor {
  const enrichedCards = enrichCardsWithDisplayNames(state.cards);
  const cardById = new Map(enrichedCards.map((c) => [c.id, c]));
  const customById = new Map(state.customBenefits.map((b) => [b.id, b]));

  const hasCardSelector = Boolean(
    selector.cardId || selector.cardQuery || selector.playerLabel || selector.lastFourDigits
  );
  let allowedCardIds: Set<string> | null = null;
  if (hasCardSelector) {
    const matchingCards = filterMatchingCards(enrichedCards, selector, catalog);
    if (matchingCards.length === 0) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `No card in wallet matched card selector (${selector.cardId ?? selector.cardQuery ?? selector.playerLabel ?? selector.lastFourDigits}).`
      );
    }
    // An exact cycle ID resolves a broad card query. Still enforce membership below.
    if (matchingCards.length > 1 && !selector.benefitStatusId) {
      throw new PerksCoreError(
        PerksErrorCode.AMBIGUOUS_CARD,
        `Multiple cards match "${selector.cardQuery ?? 'your selector'}". Specify cardId, playerLabel, or lastFourDigits.`,
        {
          candidates: matchingCards.map(toAmbiguousCardCandidate),
        }
      );
    }
    allowedCardIds = new Set(matchingCards.map((c) => c.id));
  }

  if (selector.benefitStatusId) {
    const found = state.benefitStatuses.find((s) => s.id === selector.benefitStatusId);
    if (!found) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `Benefit status not found: ${selector.benefitStatusId}`
      );
    }
    // M8: Enforce explicit card constraint even when benefitStatusId is also passed.
    if (allowedCardIds && (!found.creditCardId || !allowedCardIds.has(found.creditCardId))) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `Benefit status ${selector.benefitStatusId} does not belong to the selected card.`
      );
    }
    if ((selector.benefitCatalogKey && selector.benefitCatalogKey !== found.benefitCatalogKey) ||
        (selector.customBenefitId && selector.customBenefitId !== found.customBenefitId)) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, 'Benefit ID does not match this cycle.');
    }
    const described = describeStatus(found, cardById, customById, catalog);
    if (!described) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `Benefit definition not found for status: ${selector.benefitStatusId}`
      );
    }
    return described;
  }

  // M8 & C3: Restrict natural-query resolution strictly to currently active cycles (never
  // falling back to historical/future cycles) and to ACTIVE cards unless explicit cardId.
  const activeStatuses = state.benefitStatuses.filter((s) => isStatusCurrentAt(s, now));

  const describedPool = activeStatuses
    .map((s) => describeStatus(s, cardById, customById, catalog))
    .filter((item): item is ResolvedStatusDescriptor => item !== null)
    .filter((item) => {
      if (allowedCardIds) {
        if (!item.card || !allowedCardIds.has(item.card.id)) return false;
      } else if (
        item.card &&
        !selector.includeInactiveCards &&
        item.card.lifecycleStatus !== CardLifecycleStatus.ACTIVE
      ) {
        return false;
      }
      if (selector.benefitCatalogKey) {
        return item.status.benefitCatalogKey === selector.benefitCatalogKey;
      }
      if (selector.customBenefitId) {
        return item.status.customBenefitId === selector.customBenefitId;
      }
      return true;
    });

  let candidates: ResolvedStatusDescriptor[];
  if (selector.benefitQuery && selector.benefitQuery.trim()) {
    const scored = describedPool
      .map((item) => ({
        item,
        score: scoreBenefitTextMatch(
          selector.benefitQuery!,
          item.description,
          item.category,
          item.status.benefitCatalogKey
        ),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.description.localeCompare(b.item.description));

    if (scored.length === 0) {
      candidates = [];
    } else {
      const topScore = scored[0].score;
      candidates = scored
        .filter((entry) => topScore - entry.score <= 10)
        .map((entry) => entry.item);
    }
  } else {
    candidates = describedPool;
  }

  if (selector.occurrenceIndex !== undefined) {
    candidates = candidates.filter((c) => c.status.occurrenceIndex === selector.occurrenceIndex);
  }

  if (candidates.length === 0) {
    throw new PerksCoreError(
      PerksErrorCode.NOT_FOUND,
      `No active benefit cycle matched "${selector.benefitQuery ?? selector.benefitCatalogKey ?? selector.customBenefitId ?? 'selector'}".`
    );
  }

  // Group multi-occurrence rows for the same (card, benefit) and pick occurrence based on mutation intent (H4).
  const groupedByBenefit = new Map<string, ResolvedStatusDescriptor[]>();
  for (const cand of candidates) {
    const groupKey = `${cand.status.creditCardId ?? 'standalone'}|${cand.status.benefitCatalogKey ?? cand.status.customBenefitId}`;
    const list = groupedByBenefit.get(groupKey) ?? [];
    list.push(cand);
    groupedByBenefit.set(groupKey, list);
  }

  const distinctBenefits = Array.from(groupedByBenefit.values()).map((group) => {
    const sorted = [...group].sort((a, b) => a.status.occurrenceIndex - b.status.occurrenceIndex);
    if (selector.preferClaimed) {
      return (
        [...sorted]
          .reverse()
          .find((g) => g.status.isCompleted || g.status.usedAmount > 0 || g.status.isNotUsable) ??
        sorted[sorted.length - 1]
      );
    }
    return sorted.find((g) => !g.status.isCompleted && !g.status.isNotUsable) ?? sorted[0];
  });

  if (distinctBenefits.length === 1) {
    return distinctBenefits[0];
  }

  const distinctCardMap = new Map<string, EnrichedCardRecord>();
  for (const item of distinctBenefits) {
    if (item.card) distinctCardMap.set(item.card.id, item.card);
  }
  const distinctBenefitKeys = new Set(
    distinctBenefits.map((b) => b.status.benefitCatalogKey ?? b.status.customBenefitId)
  );
  if (distinctCardMap.size > 1 && distinctBenefitKeys.size === 1) {
    throw new PerksCoreError(
      PerksErrorCode.AMBIGUOUS_CARD,
      `Benefit "${selector.benefitQuery ?? distinctBenefits[0].description}" exists on multiple cards. Specify cardId, playerLabel, or lastFourDigits.`,
      {
        candidates: Array.from(distinctCardMap.values()).map(toAmbiguousCardCandidate),
      }
    );
  }

  throw new PerksCoreError(
    PerksErrorCode.AMBIGUOUS_BENEFIT,
    `Multiple benefits matched "${selector.benefitQuery ?? 'selector'}". Specify benefitStatusId to disambiguate.`,
    {
      candidates: distinctBenefits.map(toAmbiguousBenefitCandidate),
    }
  );
}

export function resolveTrackingTargetSelector(
  state: WalletState,
  catalog: CatalogIndex,
  now: Date,
  selector: BenefitSelectorInput
): TrackingTarget {
  if (selector.benefitStatusId) {
    const found = state.benefitStatuses.find((s) => s.id === selector.benefitStatusId);
    if (!found) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `Benefit status not found: ${selector.benefitStatusId}`
      );
    }
    return {
      creditCardId: found.creditCardId,
      benefitCatalogKey: found.benefitCatalogKey,
      customBenefitId: found.customBenefitId,
    };
  }

  if (selector.customBenefitId) {
    const custom = state.customBenefits.find((b) => b.id === selector.customBenefitId);
    if (!custom) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `Custom benefit not found: ${selector.customBenefitId}`
      );
    }
    return {
      creditCardId: custom.creditCardId,
      benefitCatalogKey: null,
      customBenefitId: custom.id,
    };
  }

  if (selector.benefitCatalogKey) {
    const lookup = catalog.getBenefitByKey(selector.benefitCatalogKey);
    if (!lookup) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `Unknown catalog benefit key: ${selector.benefitCatalogKey}`
      );
    }
    const matchingCards = filterMatchingCards(
      enrichCardsWithDisplayNames(
        state.cards.filter((c) => c.cardCatalogKey === lookup.card.catalogKey)
      ),
      selector,
      catalog
    );
    if (matchingCards.length === 0) {
      throw new PerksCoreError(
        PerksErrorCode.NOT_FOUND,
        `No active card in wallet holds ${selector.benefitCatalogKey}.`
      );
    }
    if (matchingCards.length > 1) {
      throw new PerksCoreError(
        PerksErrorCode.AMBIGUOUS_CARD,
        `Multiple cards in your wallet hold ${lookup.benefit.description}. Specify cardId, playerLabel, or lastFourDigits.`,
        { candidates: matchingCards.map(toAmbiguousCardCandidate) }
      );
    }
    return {
      creditCardId: matchingCards[0].id,
      benefitCatalogKey: selector.benefitCatalogKey,
      customBenefitId: null,
    };
  }

  const resolved = resolveBenefitStatusSelector(state, catalog, now, selector);
  return {
    creditCardId: resolved.status.creditCardId,
    benefitCatalogKey: resolved.status.benefitCatalogKey,
    customBenefitId: resolved.status.customBenefitId,
  };
}
