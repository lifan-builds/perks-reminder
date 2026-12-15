// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  AMEX_CATALOG_IDENTITY_REGISTRY,
  AMEX_PERIOD_KEYS,
  AMEX_WRITABLE_DESTINATIONS,
  type AmexSourceSemantics,
} from "./amex-catalog/catalog-registry.js";
import type {
  CatalogTransitionEntry,
  RetiredCatalogBenefit,
  StaticPredefinedBenefit,
  StaticPredefinedCard,
} from "./static-catalog.js";
import { assertCatalogLifecycle, isCatalogIsoDate } from "./lifecycle.js";

const CATALOG_KEY_PATTERN = /^(?:card|benefit):[a-z0-9]+(?:[a-z0-9-]*)(?::[a-z0-9]+(?:[a-z0-9-]*))*$/;
const POSITIONAL_KEY_SEGMENT_PATTERN = /^(?:benefit|card|item|row)?-?\d+$/;

interface AmexStaticBenefit extends StaticPredefinedBenefit {
  sourceSemantics?: AmexSourceSemantics;
  sourceCreditKey?: string | null;
}

function assertCatalogKey(key: unknown, kind: "card" | "benefit"): asserts key is string {
  if (typeof key !== "string" || !CATALOG_KEY_PATTERN.test(key) || !key.startsWith(`${kind}:`)) {
    throw new Error(`Invalid ${kind} catalog key: ${String(key)}.`);
  }
  const finalSegment = key.split(":").at(-1) ?? "";
  if (POSITIONAL_KEY_SEGMENT_PATTERN.test(finalSegment)) {
    throw new Error(`Catalog keys cannot use positional identity: ${key}.`);
  }
}

function tuple(productKey: string, creditFamilyKey: string, periodKey: string): string {
  return `${productKey}|${creditFamilyKey}|${periodKey}`;
}

export interface StaticCatalogValidationSummary {
  cards: number;
  benefits: number;
  amexCards: number;
  amexBenefits: number;
  amexWritableBenefits: number;
}

export function validateStaticCatalog(
  cards: readonly StaticPredefinedCard[],
): StaticCatalogValidationSummary {
  const allKeys = new Set<string>();
  const cardNames = new Set<string>();
  const productKeys = new Set<string>();
  const destinationTuples = new Set<string>();
  const registryProducts = new Map<string, {
    name: string;
    product: (typeof AMEX_CATALOG_IDENTITY_REGISTRY)[keyof typeof AMEX_CATALOG_IDENTITY_REGISTRY];
  }>(Object.entries(AMEX_CATALOG_IDENTITY_REGISTRY).map(([name, product]) => [product.catalogKey, { name, product }]));
  const seenRegistryProducts = new Set<string>();
  let benefitCount = 0;
  let amexCards = 0;
  let amexBenefits = 0;
  let amexWritableBenefits = 0;

  for (const card of cards) {
    assertCatalogKey(card.catalogKey, "card");
    if (allKeys.has(card.catalogKey)) throw new Error(`Duplicate catalog key: ${card.catalogKey}.`);
    allKeys.add(card.catalogKey);
    assertCatalogLifecycle(card.catalogKey, card);
    if (cardNames.has(card.name)) throw new Error(`Duplicate catalog card name: ${card.name}.`);
    cardNames.add(card.name);

    const registryEntry = registryProducts.get(card.catalogKey);
    const isAmex = card.issuer === "American Express";
    if (isAmex !== Boolean(registryEntry)) {
      throw new Error(`AMEX source/registry product mismatch for ${card.catalogKey}.`);
    }
    if (card.productKey !== undefined) {
      if (productKeys.has(card.productKey)) throw new Error(`Duplicate product key: ${card.productKey}.`);
      productKeys.add(card.productKey);
    }

    const registryBenefits = new Map(
      registryEntry?.product.benefits.map((benefit) => [benefit.catalogKey, benefit] as const) ?? [],
    );
    if (registryEntry) {
      amexCards += 1;
      seenRegistryProducts.add(card.catalogKey);
      if (registryEntry.name !== card.name || registryEntry.product.productKey !== card.productKey) {
        throw new Error(`AMEX source/registry product identity mismatch for ${card.catalogKey}.`);
      }
      if (registryBenefits.size !== registryEntry.product.benefits.length) {
        throw new Error(`Duplicate AMEX registry benefit key for ${card.catalogKey}.`);
      }
    }

    for (const rawBenefit of card.benefits) {
      const benefit = rawBenefit as AmexStaticBenefit;
      benefitCount += 1;
      assertCatalogKey(benefit.catalogKey, "benefit");
      if (allKeys.has(benefit.catalogKey)) throw new Error(`Duplicate catalog key: ${benefit.catalogKey}.`);
      allKeys.add(benefit.catalogKey);
      if (benefit.replacesCatalogKey !== undefined) {
        assertCatalogKey(benefit.replacesCatalogKey, "benefit");
      }
      assertCatalogLifecycle(benefit.catalogKey, benefit);
      if (benefit.parentCatalogKey !== card.catalogKey) {
        throw new Error(`Catalog parent mismatch for ${benefit.catalogKey}.`);
      }
      if (benefit.fixedCycleStartMonth !== undefined
        && (!Number.isInteger(benefit.fixedCycleStartMonth) || benefit.fixedCycleStartMonth < 1 || benefit.fixedCycleStartMonth > 12)) {
        throw new Error(`Invalid fixedCycleStartMonth for ${benefit.catalogKey}; expected 1-12.`);
      }
      if (benefit.cycleAlignment === "CALENDAR_FIXED" && (benefit.fixedCycleDurationMonths ?? 0) > 12) {
        throw new Error(`CALENDAR_FIXED windows longer than 12 months have no calendar anchor: ${benefit.catalogKey}. Use CARD_ANNIVERSARY.`);
      }

      const amexIdentityFields = [benefit.productKey, benefit.creditFamilyKey, benefit.periodKey];
      const populatedIdentityFields = amexIdentityFields.filter((value) => value !== undefined).length;
      if (populatedIdentityFields !== 0 && populatedIdentityFields !== amexIdentityFields.length) {
        throw new Error(`Partial AMEX identity for ${benefit.catalogKey}.`);
      }

      const registryBenefit = registryBenefits.get(benefit.catalogKey);
      if (isAmex) {
        amexBenefits += 1;
        if (!registryBenefit || populatedIdentityFields !== 3) {
          throw new Error(`AMEX source/registry benefit mismatch for ${benefit.catalogKey}.`);
        }
        registryBenefits.delete(benefit.catalogKey);
        if (
          registryBenefit.parentCatalogKey !== benefit.parentCatalogKey
          || registryBenefit.creditFamilyKey !== benefit.creditFamilyKey
          || registryBenefit.periodKey !== benefit.periodKey
          || registryBenefit.sourceSemantics !== benefit.sourceSemantics
          || registryBenefit.sourceCreditKey !== benefit.sourceCreditKey
          || card.productKey !== benefit.productKey
        ) {
          throw new Error(`AMEX source/registry tuple mismatch for ${benefit.catalogKey}.`);
        }
        if (!AMEX_PERIOD_KEYS.includes(benefit.periodKey as typeof AMEX_PERIOD_KEYS[number])) {
          throw new Error(`Unsupported AMEX period key for ${benefit.catalogKey}.`);
        }
        const destination = tuple(benefit.productKey!, benefit.creditFamilyKey!, benefit.periodKey!);
        if (destinationTuples.has(destination)) throw new Error(`Duplicate AMEX destination tuple: ${destination}.`);
        destinationTuples.add(destination);
        if (benefit.sourceSemantics === "usage") {
          if (!benefit.sourceCreditKey) throw new Error(`Writable AMEX benefit lacks a source key: ${benefit.catalogKey}.`);
          amexWritableBenefits += 1;
        } else if (benefit.sourceCreditKey !== null) {
          throw new Error(`Non-usage AMEX benefit has source authority: ${benefit.catalogKey}.`);
        }
      } else if (registryBenefit || populatedIdentityFields !== 0 || benefit.sourceSemantics !== undefined || benefit.sourceCreditKey !== undefined) {
        throw new Error(`Non-AMEX benefit has provider identity: ${benefit.catalogKey}.`);
      }
    }

    if (registryBenefits.size !== 0) {
      throw new Error(`AMEX registry contains benefits missing from ${card.catalogKey}.`);
    }
  }

  if (seenRegistryProducts.size !== registryProducts.size) {
    throw new Error("AMEX registry contains products missing from the static catalog.");
  }
  const expectedAmexCards = registryProducts.size;
  const expectedAmexBenefits = Array.from(registryProducts.values()).reduce(
    (sum, entry) => sum + entry.product.benefits.length,
    0,
  );
  const expectedAmexWritableBenefits = AMEX_WRITABLE_DESTINATIONS.length;
  if (
    amexCards !== expectedAmexCards
    || amexBenefits !== expectedAmexBenefits
    || amexWritableBenefits !== expectedAmexWritableBenefits
  ) {
    throw new Error(
      `AMEX catalog invariant failed: got ${amexCards} products, ${amexBenefits} benefits, ${amexWritableBenefits} writable; `
      + `expected ${expectedAmexCards} products, ${expectedAmexBenefits} benefits, ${expectedAmexWritableBenefits} writable.`,
    );
  }

  return {
    cards: cards.length,
    benefits: benefitCount,
    amexCards,
    amexBenefits,
    amexWritableBenefits,
  };
}

export function validateRetiredBenefitsAndTransitions(
  cards: readonly StaticPredefinedCard[],
  retiredBenefits: readonly RetiredCatalogBenefit[],
  transitions: readonly CatalogTransitionEntry[],
): void {
  const cardByKey = new Map(cards.map((card) => [card.catalogKey, card]));
  const activeBenefitByKey = new Map<string, { card: StaticPredefinedCard; benefit: StaticPredefinedBenefit }>();
  for (const card of cards) {
    for (const benefit of card.benefits) {
      activeBenefitByKey.set(benefit.catalogKey, { card, benefit });
    }
  }

  const retiredByKey = new Map<string, RetiredCatalogBenefit>();
  for (const retired of retiredBenefits) {
    assertCatalogKey(retired.catalogKey, "benefit");
    if (retiredByKey.has(retired.catalogKey)) {
      throw new Error(`Duplicate retired benefit catalog key: ${retired.catalogKey}.`);
    }
    if (activeBenefitByKey.has(retired.catalogKey)) {
      throw new Error(`Retired benefit key is still active in predefinedCardsData: ${retired.catalogKey}.`);
    }
    if (!isCatalogIsoDate(retired.retiredAt)) {
      throw new Error(`Invalid retiredAt date for ${retired.catalogKey}; expected YYYY-MM-DD.`);
    }
    if (retired.cardCatalogKey !== retired.parentCatalogKey || !cardByKey.has(retired.cardCatalogKey)) {
      throw new Error(`Invalid retired benefit parent card for ${retired.catalogKey}.`);
    }
    assertCatalogLifecycle(retired.catalogKey, retired);
    if (retired.replacedByCatalogKey !== undefined) {
      const active = activeBenefitByKey.get(retired.replacedByCatalogKey);
      if (!active || active.card.catalogKey !== retired.cardCatalogKey) {
        throw new Error(`Missing replacement benefit ${retired.replacedByCatalogKey} for ${retired.catalogKey}.`);
      }
      if (active.benefit.replacesCatalogKey !== retired.catalogKey) {
        throw new Error(`Replacement benefit ${retired.replacedByCatalogKey} lacks matching replacesCatalogKey.`);
      }
    }
    retiredByKey.set(retired.catalogKey, retired);
  }

  const transitionPairKeys = new Set<string>();
  for (const transition of transitions) {
    const retired = retiredByKey.get(transition.oldCatalogKey);
    const active = activeBenefitByKey.get(transition.newCatalogKey);
    if (!retired) {
      throw new Error(`Transition oldCatalogKey not found in retiredBenefitsData: ${transition.oldCatalogKey}.`);
    }
    if (!active || active.card.catalogKey !== transition.cardCatalogKey) {
      throw new Error(`Transition newCatalogKey not found on ${transition.cardCatalogKey}: ${transition.newCatalogKey}.`);
    }
    if (retired.replacedByCatalogKey !== transition.newCatalogKey) {
      throw new Error(`Transition mismatch for ${transition.oldCatalogKey} -> ${transition.newCatalogKey}.`);
    }
    if (active.benefit.replacesCatalogKey !== transition.oldCatalogKey) {
      throw new Error(`Active benefit ${transition.newCatalogKey} replacesCatalogKey mismatch.`);
    }
    if (!transition.reason.trim()) {
      throw new Error(`Transition missing reason for ${transition.oldCatalogKey}.`);
    }
    transitionPairKeys.add(`${transition.oldCatalogKey}->${transition.newCatalogKey}`);
  }

  for (const retired of retiredBenefits) {
    if (retired.replacedByCatalogKey && !transitionPairKeys.has(`${retired.catalogKey}->${retired.replacedByCatalogKey}`)) {
      throw new Error(`Retired benefit ${retired.catalogKey} replacement missing from CATALOG_TRANSITION_MAP.`);
    }
  }
  for (const { benefit } of activeBenefitByKey.values()) {
    if (benefit.replacesCatalogKey && !transitionPairKeys.has(`${benefit.replacesCatalogKey}->${benefit.catalogKey}`)) {
      throw new Error(`Active benefit ${benefit.catalogKey} replacesCatalogKey missing from CATALOG_TRANSITION_MAP.`);
    }
  }
}
