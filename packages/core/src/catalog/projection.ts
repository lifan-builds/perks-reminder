// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Date-effective Catalog projection.
 *
 * The checked-in Catalog is authored once with its future: definitions carry
 * `effectiveFrom` / `sunsetAfter` windows and `upcomingChanges` patches.
 * `projectCatalog(source, asOf)` derives the Catalog in effect on a UTC day:
 *
 * - a benefit past its `sunsetAfter` leaves its card and becomes a retirement
 *   record (`retiredAt` = the next day, lapsed notices dropped), linked to its
 *   replacement if any;
 * - due `upcomingChanges` patch their definition in place (same catalogKey);
 * - a scheduled benefit that starts the day after a sibling ends is a handover
 *   successor and is withheld until it starts, so a card never lists two
 *   generations at once; other scheduled benefits are published ahead;
 * - a transition stays pending while its replacement is withheld.
 */
import type {
  CatalogTransitionEntry,
  RetiredCatalogBenefit,
  StaticBenefitUsageWay,
  StaticPredefinedBenefit,
  StaticPredefinedCard,
} from './static-catalog.js';
import {
  applyScheduledChanges,
  assertScheduledChanges,
  isCatalogIsoDate,
  nextCatalogDay,
  type CatalogIsoDate,
} from './lifecycle.js';
import { validateRetiredBenefitsAndTransitions, validateStaticCatalog } from './validation.js';

export interface CatalogSource {
  /** Day the source was last authored; projections never report an older version. */
  updatedAt: CatalogIsoDate;
  cards: readonly StaticPredefinedCard[];
  retiredBenefits: readonly RetiredCatalogBenefit[];
  transitions: readonly CatalogTransitionEntry[];
  usageWays: readonly StaticBenefitUsageWay[];
}

export interface ResolvedCatalog {
  asOf: CatalogIsoDate;
  /** Last day on or before `asOf` the projection changed. */
  version: CatalogIsoDate;
  cards: readonly StaticPredefinedCard[];
  retiredBenefits: readonly RetiredCatalogBenefit[];
  transitions: readonly CatalogTransitionEntry[];
  usageWays: readonly StaticBenefitUsageWay[];
}

/** Every day on which some projection of `source` can change, ascending. */
export function catalogProjectionDates(source: CatalogSource): CatalogIsoDate[] {
  const dates = new Set<CatalogIsoDate>();
  const collect = (definition: Pick<StaticPredefinedBenefit, 'effectiveFrom' | 'sunsetAfter'> & {
    upcomingChanges?: readonly { effectiveOn: CatalogIsoDate }[];
  }) => {
    if (definition.effectiveFrom) dates.add(definition.effectiveFrom);
    if (definition.sunsetAfter) dates.add(nextCatalogDay(definition.sunsetAfter));
    for (const change of definition.upcomingChanges ?? []) dates.add(change.effectiveOn);
  };
  for (const card of source.cards) {
    collect({ effectiveFrom: card.effectiveFrom, upcomingChanges: card.upcomingChanges });
    card.benefits.forEach(collect);
  }
  source.usageWays.forEach(collect);
  return [...dates].sort();
}

function isHandoverSuccessor(card: StaticPredefinedCard, benefit: StaticPredefinedBenefit, asOf: CatalogIsoDate): boolean {
  return Boolean(benefit.effectiveFrom && benefit.effectiveFrom > asOf
    && card.benefits.some((sibling) => sibling.sunsetAfter && nextCatalogDay(sibling.sunsetAfter) === benefit.effectiveFrom));
}

export function projectCatalog(source: CatalogSource, asOf: CatalogIsoDate): ResolvedCatalog {
  if (!isCatalogIsoDate(asOf)) throw new Error(`Invalid catalog date ${asOf}; expected YYYY-MM-DD.`);
  const pending = new Set<string>();
  const ended: RetiredCatalogBenefit[] = [];
  const cards = source.cards.map((card) => {
    const benefits: StaticPredefinedBenefit[] = [];
    for (const benefit of card.benefits) {
      if (benefit.sunsetAfter && benefit.sunsetAfter < asOf) {
        const { upcomingChanges: _lapsedNotices, ...definition } = benefit;
        ended.push({
          ...definition,
          cardCatalogKey: card.catalogKey,
          retiredAt: nextCatalogDay(benefit.sunsetAfter),
          retirementReason: `Ended after ${benefit.sunsetAfter}.`,
        });
      } else if (isHandoverSuccessor(card, benefit, asOf)) {
        pending.add(benefit.catalogKey);
      } else {
        benefits.push(applyScheduledChanges(benefit, asOf));
      }
    }
    return { ...applyScheduledChanges(card, asOf), benefits };
  });
  const replacementOf = new Map(cards.flatMap((card) => card.benefits.flatMap((benefit) =>
    benefit.replacesCatalogKey ? [[benefit.replacesCatalogKey, benefit.catalogKey] as const] : [])));
  const changedOn = catalogProjectionDates(source).filter((date) => date <= asOf).at(-1);

  return {
    asOf,
    version: changedOn && changedOn > source.updatedAt ? changedOn : source.updatedAt,
    cards,
    retiredBenefits: [
      ...source.retiredBenefits,
      ...ended.map((retired) => {
        const replacedByCatalogKey = replacementOf.get(retired.catalogKey);
        return replacedByCatalogKey ? { ...retired, replacedByCatalogKey } : retired;
      }),
    ],
    transitions: source.transitions.filter((transition) => !pending.has(transition.newCatalogKey)),
    usageWays: source.usageWays.map((way) => applyScheduledChanges(way, asOf)),
  };
}

/**
 * Validates the authored source and every projection it can produce from its
 * authoring day on, so a scheduled change can never surface an invalid Catalog.
 */
export function validateCatalogSource(source: CatalogSource): void {
  validateStaticCatalog(source.cards);
  for (const way of source.usageWays) assertScheduledChanges(way.slug, way.upcomingChanges ?? []);
  const dates = [source.updatedAt, ...catalogProjectionDates(source).filter((date) => date > source.updatedAt)];
  for (const asOf of dates) {
    const catalog = projectCatalog(source, asOf);
    validateStaticCatalog(catalog.cards);
    validateRetiredBenefitsAndTransitions(catalog.cards, catalog.retiredBenefits, catalog.transitions);
  }
}
