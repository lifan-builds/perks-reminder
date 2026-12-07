// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { inferBenefitUsageWaySlug } from './benefit-usage-matching.js';
import {
  benefitUsageWays,
  CATALOG_TRANSITION_MAP,
  getPublicStaticCards,
  predefinedCardsData,
  retiredBenefitsData,
  STATIC_CATALOG_UPDATED_AT,
  type CatalogTransitionEntry,
  type PublicStaticCard,
  type RetiredCatalogBenefit,
  type StaticBenefitUsageWay,
  type StaticPredefinedBenefit,
  type StaticPredefinedCard,
} from './static-catalog.js';
import { validateRetiredBenefitsAndTransitions, validateStaticCatalog } from './validation.js';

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

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+$]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    version: string = STATIC_CATALOG_UPDATED_AT,
    retiredBenefits: readonly RetiredCatalogBenefit[] = retiredBenefitsData,
    transitions: readonly CatalogTransitionEntry[] = CATALOG_TRANSITION_MAP
  ) {
    this.version = version;
    this.cards = cards;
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

    for (const card of cards) {
      this.cardByKey.set(card.catalogKey, card);
      this.cardByLowerName.set(card.name.toLowerCase(), card);
      for (const benefit of card.benefits) {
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
    return {
      ...found,
      usageWaySlug: slug,
      usageWay: this.usageWayBySlug.get(slug) ?? null,
    };
  }

  listCards(filter: CatalogCardQuery = {}): StaticPredefinedCard[] {
    if (filter.cardCatalogKey) {
      const exact = this.cardByKey.get(filter.cardCatalogKey.trim());
      return exact ? [exact] : [];
    }

    const issuerNeedle = filter.issuer ? normalizeSearchText(filter.issuer) : '';
    const queryNeedle = filter.query ? normalizeSearchText(filter.query) : '';
    const queryTokens = queryNeedle ? queryNeedle.split(' ').filter(Boolean) : [];

    const matches = this.cards.filter((card) => {
      if (issuerNeedle) {
        const cardIssuer = normalizeSearchText(card.issuer);
        const amexAlias =
          (issuerNeedle === 'amex' && cardIssuer === 'american express') ||
          (issuerNeedle === 'bofa' && cardIssuer === 'bank of america');
        if (!amexAlias && !cardIssuer.includes(issuerNeedle)) {
          return false;
        }
      }

      if (queryTokens.length > 0) {
        const haystack = normalizeSearchText(
          [
            card.catalogKey,
            card.name,
            card.issuer,
            ...card.benefits.flatMap((b) => [b.catalogKey, b.description, b.category]),
          ].join(' ')
        );
        const matchesAll = queryTokens.every((token) => {
          if (token === 'amex' && haystack.includes('american express')) return true;
          if (token === 'plat' && haystack.includes('platinum')) return true;
          if (token === 'csr' && card.catalogKey === 'card:csr') return true;
          if (token === 'csp' && card.catalogKey === 'card:csp') return true;
          return haystack.includes(token);
        });
        if (!matchesAll) return false;
      }

      return true;
    });

    return [...matches].sort(
      (a, b) => a.issuer.localeCompare(b.issuer) || a.name.localeCompare(b.name)
    );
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

let cachedDefaultCatalogIndex: CatalogIndex | null = null;

export function createCatalogIndex(
  cards: readonly StaticPredefinedCard[] = predefinedCardsData,
  usageWays: readonly StaticBenefitUsageWay[] = benefitUsageWays,
  version: string = STATIC_CATALOG_UPDATED_AT,
  retiredBenefits: readonly RetiredCatalogBenefit[] = retiredBenefitsData,
  transitions: readonly CatalogTransitionEntry[] = CATALOG_TRANSITION_MAP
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

export function getDefaultCatalogIndex(): CatalogIndex {
  if (!cachedDefaultCatalogIndex) {
    cachedDefaultCatalogIndex = createCatalogIndex(
      predefinedCardsData,
      benefitUsageWays,
      STATIC_CATALOG_UPDATED_AT,
      retiredBenefitsData,
      CATALOG_TRANSITION_MAP
    );
  }
  return cachedDefaultCatalogIndex;
}

export function buildCatalogSnapshotJson(options?: {
  generatedAt?: Date | string;
}): CatalogSnapshotJson {
  validateStaticCatalog(predefinedCardsData);
  validateRetiredBenefitsAndTransitions(
    predefinedCardsData,
    retiredBenefitsData,
    CATALOG_TRANSITION_MAP
  );
  const cards = getPublicStaticCards();
  const benefitCount = cards.reduce((sum, card) => sum + card.benefits.length, 0);
  const generatedAt =
    options?.generatedAt instanceof Date
      ? options.generatedAt.toISOString()
      : typeof options?.generatedAt === 'string'
        ? options.generatedAt
        : `${STATIC_CATALOG_UPDATED_AT}T00:00:00.000Z`;

  return {
    schemaVersion: '1.0',
    catalogVersion: STATIC_CATALOG_UPDATED_AT,
    generatedAt,
    counts: {
      cards: cards.length,
      benefits: benefitCount,
      usageWays: benefitUsageWays.length,
    },
    cards,
    usageWays: benefitUsageWays.map((way) => ({
      ...way,
      tips: [...way.tips],
    })),
    retiredBenefits: retiredBenefitsData.map((benefit) => ({ ...benefit })),
    transitions: CATALOG_TRANSITION_MAP.map((transition) => ({ ...transition })),
  };
}
