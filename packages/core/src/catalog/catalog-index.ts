// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  expandCardQueryTokens,
  normalizeBulkCardToken,
  resolveCardAliasName,
} from '../cycles/bulk-card-parser.js';
import { inferBenefitUsageWaySlug } from './benefit-usage-matching.js';
import { getCardEarnProfile } from './earn-rates.js';
import { catalogDay, type CatalogIsoDate } from './lifecycle.js';
import {
  accountBenefitsForCard,
  getPublicStaticCards,
  resolveCatalogForDate,
  type CatalogTransitionEntry,
  type PublicStaticCard,
  type RetiredCatalogBenefit,
  type StaticBenefitUsageWay,
  type StaticPredefinedBenefit,
  type StaticPredefinedCard,
} from './static-catalog.js';

export interface CatalogBenefitLookup {
  card: StaticPredefinedCard;
  benefit: StaticPredefinedBenefit;
}

export interface CatalogCardQuery {
  query?: string;
  issuer?: string;
  cardCatalogKey?: string;
}

export interface CatalogUsageGuideMatch {
  usageWay: StaticBenefitUsageWay;
  matchedBenefits: Array<{
    cardCatalogKey: string;
    cardName: string;
    benefitCatalogKey: string;
    description: string;
    category: string;
    maxAmount: number;
  }>;
}

export interface CatalogSnapshotJson {
  schemaVersion: '1.0';
  catalogVersion: string;
  generatedAt: string;
  counts: {
    cards: number;
    benefits: number;
    usageWays: number;
  };
  cards: PublicStaticCard[];
  usageWays: StaticBenefitUsageWay[];
  retiredBenefits?: RetiredCatalogBenefit[];
  transitions?: CatalogTransitionEntry[];
}

const ISSUER_ALIAS_MAP: Record<string, string> = {
  amex: 'american express',
  boa: 'bank of america',
  bofa: 'bank of america',
  c1: 'capital one',
  cap1: 'capital one',
  usb: 'us bank',
  usbank: 'us bank',
  'us bank': 'us bank',
  wf: 'wells fargo',
};

const CARD_PRODUCT_TIER_TOKENS = new Set([
  'gold',
  'platinum',
  'silver',
  'green',
  'blue',
  'black',
  'white',
  'red',
  'card',
  'cards',
  'credit',
  'visa',
  'mastercard',
  'signature',
  'infinite',
  'world',
  'legend',
  'reserve',
  'preferred',
  'premier',
  'premium',
  'elite',
  'select',
  'plus',
  'pro',
  'business',
  'personal',
  'unlimited',
  'cash',
  'rewards',
  'everyday',
  'classic',
  'sapphire',
  'freedom',
  'venture',
  'strata',
  'altitude',
  'ink',
  'custom',
  'double',
  'active',
  'autograph',
  'quicksilver',
  'savor',
  'centurion',
]);

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+$]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function searchTokens(text: string): Set<string> {
  return new Set(normalizeBulkCardToken(text).split(' ').filter(Boolean));
}

function matchesWordBoundaryToken(token: string, tokens: ReadonlySet<string>): boolean {
  if (tokens.has(token)) return true;
  if (token.length >= 4) {
    for (const candidate of tokens) if (candidate.startsWith(token)) return true;
  }
  return false;
}

function compareCards(a: StaticPredefinedCard, b: StaticPredefinedCard): number {
  return a.issuer.localeCompare(b.issuer) || a.name.localeCompare(b.name);
}

interface CardTokens {
  identity: Set<string>;
  full?: Set<string>;
}

export class CatalogIndex {
  public readonly version: string;
  public readonly cards: readonly StaticPredefinedCard[];
  public readonly usageWays: readonly StaticBenefitUsageWay[];
  public readonly retiredBenefits: readonly RetiredCatalogBenefit[];
  public readonly transitions: readonly CatalogTransitionEntry[];

  private readonly cardByKey: Map<string, StaticPredefinedCard>;
  private readonly cardByLowerName: Map<string, StaticPredefinedCard>;
  private readonly benefitByKey: Map<string, CatalogBenefitLookup>;
  private readonly retiredBenefitByKey: Map<string, RetiredCatalogBenefit>;
  private readonly usageWayBySlug: Map<string, StaticBenefitUsageWay>;

  constructor(
    cards: readonly StaticPredefinedCard[],
    usageWays: readonly StaticBenefitUsageWay[],
    version: string = resolveCatalogForDate().version,
    retiredBenefits: readonly RetiredCatalogBenefit[] = resolveCatalogForDate().retiredBenefits,
    transitions: readonly CatalogTransitionEntry[] = resolveCatalogForDate().transitions
  ) {
    const enrichedCards = cards.map((card) => {
      const earnProfile = card.earnProfile ?? getCardEarnProfile(card.catalogKey);
      return earnProfile && !card.earnProfile ? { ...card, earnProfile } : card;
    });
    this.version = version;
    this.cards = enrichedCards;
    this.usageWays = usageWays;
    this.retiredBenefits = retiredBenefits;
    this.transitions = transitions;
    this.cardByKey = new Map();
    this.cardByLowerName = new Map();
    this.benefitByKey = new Map();
    this.retiredBenefitByKey = new Map();
    this.usageWayBySlug = new Map();

    for (const way of usageWays) {
      this.usageWayBySlug.set(way.slug, way);
    }

    for (const card of enrichedCards) {
      this.cardByKey.set(card.catalogKey, card);
      this.cardByLowerName.set(card.name.toLowerCase(), card);
      for (const benefit of accountBenefitsForCard(card)) {
        this.benefitByKey.set(benefit.catalogKey, { card, benefit });
      }
    }

    for (const retired of retiredBenefits) {
      this.retiredBenefitByKey.set(retired.catalogKey, retired);
    }
  }

  getCardByKey(cardCatalogKey: string): StaticPredefinedCard | undefined {
    return this.cardByKey.get(cardCatalogKey);
  }

  getCardByName(name: string): StaticPredefinedCard | undefined {
    return this.cardByLowerName.get(name.trim().toLowerCase());
  }

  getRetiredBenefitByKey(benefitCatalogKey: string): RetiredCatalogBenefit | undefined {
    return this.retiredBenefitByKey.get(benefitCatalogKey);
  }

  getBenefitByKey(
    benefitCatalogKey: string,
    options?: { includeRetired?: boolean }
  ): CatalogBenefitLookup | undefined {
    const active = this.benefitByKey.get(benefitCatalogKey);
    if (active) return active;

    if (options?.includeRetired) {
      const retired = this.retiredBenefitByKey.get(benefitCatalogKey);
      if (retired) {
        const card = this.cardByKey.get(retired.cardCatalogKey);
        if (card) {
          return { card, benefit: retired };
        }
      }
    }

    return undefined;
  }

  getUsageWayBySlug(slug: string): StaticBenefitUsageWay | undefined {
    return this.usageWayBySlug.get(slug);
  }

  getUsageWayForBenefit(
    benefitCatalogKey: string,
    options?: { includeRetired?: boolean }
  ): (CatalogBenefitLookup & { usageWay: StaticBenefitUsageWay | null; usageWaySlug: string }) | undefined {
    const found = this.getBenefitByKey(benefitCatalogKey, options);
    if (!found) return undefined;
    const slug = inferBenefitUsageWaySlug({
      category: found.benefit.category,
      description: found.benefit.description,
      cardName: found.card.name,
    });
    const usageWay = this.usageWayBySlug.get(slug) ?? null;
    const tips = found.benefit.usageTips;
    return {
      ...found,
      usageWaySlug: slug,
      usageWay: usageWay && tips ? { ...usageWay, tips } : usageWay,
    };
  }

  // Build tokens only for searches. Exact keys, aliases and wallet calls need no text index.
  private readonly searchIndex = new Map<StaticPredefinedCard, CardTokens>();

  private tokensFor(card: StaticPredefinedCard): CardTokens {
    let tokens = this.searchIndex.get(card);
    if (!tokens) {
      tokens = { identity: searchTokens(`${card.catalogKey} ${card.name} ${card.issuer}`) };
      this.searchIndex.set(card, tokens);
    }
    return tokens;
  }

  listCards(filter: CatalogCardQuery = {}): StaticPredefinedCard[] {
    if (filter.cardCatalogKey) {
      const exact = this.cardByKey.get(filter.cardCatalogKey.trim());
      return exact ? [exact] : [];
    }

    const issuerNeedle = filter.issuer ? normalizeBulkCardToken(filter.issuer) : '';
    const resolvedIssuerNeedle = issuerNeedle
      ? (ISSUER_ALIAS_MAP[issuerNeedle] ?? issuerNeedle)
      : '';

    const needleTokens = expandCardQueryTokens(resolvedIssuerNeedle.split(' ').filter(Boolean));
    const issuerPool = resolvedIssuerNeedle
      ? this.cards.filter((card) => {
          const cardIssuer = normalizeBulkCardToken(card.issuer);
          if (cardIssuer === resolvedIssuerNeedle) return true;
          const issuerTokens = new Set(cardIssuer.split(' ').filter(Boolean));
          return (
            needleTokens.length > 0 &&
            needleTokens.every((t) => matchesWordBoundaryToken(t, issuerTokens))
          );
        })
      : this.cards;

    const queryNormalized = filter.query ? normalizeBulkCardToken(filter.query) : '';
    if (!queryNormalized) {
      return [...issuerPool].sort(compareCards);
    }

    // 1. Canonical alias lookup shared with bulk-card-parser (e.g. VX, BoA PRE, CIP, USB AR, SW Priority)
    const aliasTargetName = resolveCardAliasName(queryNormalized);
    if (aliasTargetName) {
      const aliasMatch = issuerPool.find((card) => card.name === aliasTargetName);
      if (aliasMatch) {
        return [aliasMatch];
      }
    }

    const expandedTokens = expandCardQueryTokens(queryNormalized.split(' ').filter(Boolean));

    // 2. Word-boundary matching against card identity (catalogKey, name, issuer)
    const identityMatches = issuerPool.filter((card) => {
      const { identity } = this.tokensFor(card);
      return expandedTokens.every((token) =>
        matchesWordBoundaryToken(token, identity)
      );
    });

    if (identityMatches.length > 0) {
      const exact = identityMatches.find((card) => normalizeBulkCardToken(card.name) === queryNormalized);
      return identityMatches.sort((a, b) =>
        Number(b === exact) - Number(a === exact) || compareCards(a, b)
      );
    }

    // 3. Benefit-text fallback for perk/merchant searches (e.g. "Resy", "Uber Cash", "Amex Resy").
    // Skip cards when every query token is only card-identity or generic card-tier words
    // so non-existent card queries (e.g. "Robinhood Gold") never falsely match another tier
    // whose benefit description happens to mention that phrase.
    const benefitMatches = issuerPool.filter((card) => {
      const tokens = this.tokensFor(card);
      const { identity } = tokens;

      const hasPerkSpecificToken = expandedTokens.some(
        (token) =>
          !matchesWordBoundaryToken(token, identity) &&
          !CARD_PRODUCT_TIER_TOKENS.has(token)
      );
      if (!hasPerkSpecificToken) return false;

      const full = tokens.full ??= searchTokens(
        [
          card.catalogKey,
          card.name,
          card.issuer,
          ...card.benefits.flatMap((b) => [b.catalogKey, b.description, b.category]),
        ].join(' ')
      );
      return expandedTokens.every((token) => matchesWordBoundaryToken(token, full));
    });

    return benefitMatches.sort(compareCards);
  }

  findUsageGuides(input: {
    benefitCatalogKey?: string;
    query?: string;
  }): CatalogUsageGuideMatch[] {
    if (input.benefitCatalogKey) {
      const resolved = this.getUsageWayForBenefit(input.benefitCatalogKey.trim(), { includeRetired: true });
      if (!resolved || !resolved.usageWay) return [];
      return [
        {
          usageWay: resolved.usageWay,
          matchedBenefits: [
            {
              cardCatalogKey: resolved.card.catalogKey,
              cardName: resolved.card.name,
              benefitCatalogKey: resolved.benefit.catalogKey,
              description: resolved.benefit.description,
              category: resolved.benefit.category,
              maxAmount: resolved.benefit.maxAmount,
            },
          ],
        },
      ];
    }

    const queryNeedle = input.query ? normalizeSearchText(input.query) : '';
    if (!queryNeedle) {
      return this.usageWays.map((usageWay) => ({
        usageWay,
        matchedBenefits: [],
      }));
    }

    const queryTokens = queryNeedle.split(' ').filter(Boolean);
    const matchesBySlug = new Map<
      string,
      { score: number; usageWay: StaticBenefitUsageWay; matchedBenefits: CatalogUsageGuideMatch['matchedBenefits'] }
    >();

    // Match directly against usage guides
    for (const way of this.usageWays) {
      const slugNorm = normalizeSearchText(way.slug);
      const titleNorm = normalizeSearchText(way.title);
      const bodyNorm = normalizeSearchText(
        `${way.title} ${way.slug} ${way.category} ${way.description} ${way.content} ${way.tips.join(' ')}`
      );
      let score = 0;
      if (slugNorm === queryNeedle || titleNorm === queryNeedle) {
        score = 100;
      } else if (titleNorm.includes(queryNeedle) || slugNorm.includes(queryNeedle)) {
        score = 75;
      } else if (queryTokens.every((t) => bodyNorm.includes(t))) {
        score = 45;
      }
      if (score > 0) {
        matchesBySlug.set(way.slug, { score, usageWay: way, matchedBenefits: [] });
      }
    }

    // Match against catalog benefits and project onto their inferred guide
    for (const card of this.cards) {
      for (const benefit of card.benefits) {
        const benefitText = normalizeSearchText(
          `${card.name} ${card.issuer} ${benefit.description} ${benefit.category} ${benefit.catalogKey}`
        );
        if (!queryTokens.every((t) => benefitText.includes(t))) continue;

        const slug = inferBenefitUsageWaySlug({
          category: benefit.category,
          description: benefit.description,
          cardName: card.name,
        });
        const way = this.usageWayBySlug.get(slug);
        if (!way) continue;

        const benefitScore =
          slug === 'benefit-checklist' ? 50 : benefit.maxAmount > 0 ? 68 : 55;
        const existing = matchesBySlug.get(slug) ?? {
          score: benefitScore,
          usageWay: way,
          matchedBenefits: [],
        };
        existing.score = Math.max(existing.score, benefitScore);
        existing.matchedBenefits.push({
          cardCatalogKey: card.catalogKey,
          cardName: card.name,
          benefitCatalogKey: benefit.catalogKey,
          description: benefit.description,
          category: benefit.category,
          maxAmount: benefit.maxAmount,
        });
        matchesBySlug.set(slug, existing);
      }
    }

    return Array.from(matchesBySlug.values())
      .sort((a, b) => b.score - a.score || a.usageWay.title.localeCompare(b.usageWay.title))
      .map(({ usageWay, matchedBenefits }) => ({ usageWay, matchedBenefits }));
  }
}

let cachedDefaultCatalogIndex: { asOf: CatalogIsoDate; index: CatalogIndex } | null = null;

export function createCatalogIndex(
  cards: readonly StaticPredefinedCard[] = resolveCatalogForDate().cards,
  usageWays: readonly StaticBenefitUsageWay[] = resolveCatalogForDate().usageWays,
  version: string = resolveCatalogForDate().version,
  retiredBenefits: readonly RetiredCatalogBenefit[] = resolveCatalogForDate().retiredBenefits,
  transitions: readonly CatalogTransitionEntry[] = resolveCatalogForDate().transitions
): CatalogIndex {
  return new CatalogIndex(cards, usageWays, version, retiredBenefits, transitions);
}

export function createCatalogIndexFromSnapshot(snapshot: CatalogSnapshotJson): CatalogIndex {
  return new CatalogIndex(
    snapshot.cards,
    snapshot.usageWays,
    snapshot.catalogVersion,
    snapshot.retiredBenefits ?? [],
    snapshot.transitions ?? []
  );
}

/** The Catalog in effect on `asOf` (default: today, UTC), cached for that day. */
export function getDefaultCatalogIndex(asOf: CatalogIsoDate = catalogDay(new Date())): CatalogIndex {
  if (cachedDefaultCatalogIndex?.asOf !== asOf) {
    const catalog = resolveCatalogForDate(asOf);
    cachedDefaultCatalogIndex = {
      asOf,
      index: createCatalogIndex(
        catalog.cards,
        catalog.usageWays,
        catalog.version,
        catalog.retiredBenefits,
        catalog.transitions
      ),
    };
  }
  return cachedDefaultCatalogIndex.index;
}

export function buildCatalogSnapshotJson(options?: {
  generatedAt?: Date | string;
  asOf?: CatalogIsoDate;
}): CatalogSnapshotJson {
  const catalog = resolveCatalogForDate(options?.asOf);
  const cards = getPublicStaticCards(catalog.asOf);
  const benefitCount = cards.reduce((sum, card) => sum + card.benefits.length, 0);
  const generatedAt =
    options?.generatedAt instanceof Date
      ? options.generatedAt.toISOString()
      : typeof options?.generatedAt === 'string'
        ? options.generatedAt
        : `${catalog.version}T00:00:00.000Z`;

  return {
    schemaVersion: '1.0',
    catalogVersion: catalog.version,
    generatedAt,
    counts: {
      cards: cards.length,
      benefits: benefitCount,
      usageWays: catalog.usageWays.length,
    },
    cards,
    usageWays: catalog.usageWays.map((way) => ({
      ...way,
      tips: [...way.tips],
    })),
    retiredBenefits: catalog.retiredBenefits.map((benefit) => ({ ...benefit })),
    transitions: catalog.transitions.map((transition) => ({ ...transition })),
  };
}
