// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
export const CHASE_PERIOD_KEYS = [
  "calendar-month",
  "calendar-quarter",
  "calendar-half-h1",
  "calendar-half-h2",
  "calendar-year",
  "card-anniversary-year",
  "card-anniversary-quadrennial",
] as const;

export type ChasePeriodKey = typeof CHASE_PERIOD_KEYS[number];
export type ChaseSourceSemantics = "usage" | "spend" | "certificate" | "status_or_access";

export interface ChaseCatalogBenefitIdentity {
  catalogKey: string;
  parentCatalogKey: string;
  creditFamilyKey: string;
  periodKey: ChasePeriodKey;
  sourceSemantics: ChaseSourceSemantics;
  sourceCreditKey: string | null;
  occurrencesInCycle?: number;
  unitMaxMinor?: number;
}

export interface ChaseCatalogProductIdentity {
  catalogKey: string;
  productKey: string;
  exactAliases: readonly string[];
  benefits: readonly ChaseCatalogBenefitIdentity[];
}

const usage = (
  catalogKey: string,
  parentCatalogKey: string,
  family: string,
  periodKey: ChasePeriodKey,
  options?: {
    sourceCreditKey?: string;
    occurrencesInCycle?: number;
    unitMaxMinor?: number;
  },
): ChaseCatalogBenefitIdentity => ({
  catalogKey,
  parentCatalogKey,
  creditFamilyKey: family,
  periodKey,
  sourceSemantics: "usage",
  sourceCreditKey: options?.sourceCreditKey ?? family,
  ...(options?.occurrencesInCycle ? { occurrencesInCycle: options.occurrencesInCycle } : {}),
  ...(options?.unitMaxMinor ? { unitMaxMinor: options.unitMaxMinor } : {}),
});

const excluded = (
  catalogKey: string,
  parentCatalogKey: string,
  family: string,
  periodKey: ChasePeriodKey,
  sourceSemantics: Exclude<ChaseSourceSemantics, "usage">,
): ChaseCatalogBenefitIdentity => ({
  catalogKey,
  parentCatalogKey,
  creditFamilyKey: family,
  periodKey,
  sourceSemantics,
  sourceCreditKey: null,
});

export const CHASE_CATALOG_IDENTITY_REGISTRY = {
  "Chase Sapphire Preferred": {
    catalogKey: "card:csp",
    productKey: "chase-sapphire-preferred",
    exactAliases: [
      "Chase Sapphire Preferred",
      "Chase Sapphire Preferred®",
      "Chase Sapphire Preferred Card",
      "Sapphire Preferred",
      "Sapphire Preferred®",
    ],
    benefits: [
      usage("benefit:csp:100-annual-hotel-credit-booked-through-chase-travel", "card:csp", "chase-sapphire-preferred:hotel", "card-anniversary-year"),
      usage("benefit:csp:10-monthly-doordash-credit", "card:csp", "chase-sapphire-preferred:doordash", "calendar-month"),
      usage("benefit:csp:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years", "card:csp", "chase-sapphire-preferred:global-entry", "card-anniversary-quadrennial"),
    ],
  },
  "Chase Sapphire Reserve": {
    catalogKey: "card:csr",
    productKey: "chase-sapphire-reserve",
    exactAliases: [
      "Chase Sapphire Reserve",
      "Chase Sapphire Reserve®",
      "Chase Sapphire Reserve Card",
      "Sapphire Reserve",
      "Sapphire Reserve®",
    ],
    benefits: [
      usage("benefit:csr:300-annual-travel-credit", "card:csr", "chase-sapphire-reserve:travel", "card-anniversary-year"),
      usage("benefit:csr:150-semi-annual-fine-dining-credit-select-restaurants-jan-jun", "card:csr", "chase-sapphire-reserve:fine-dining", "calendar-half-h1"),
      usage("benefit:csr:150-semi-annual-fine-dining-credit-select-restaurants-jul-dec", "card:csr", "chase-sapphire-reserve:fine-dining", "calendar-half-h2"),
      usage("benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings-annually", "card:csr", "chase-sapphire-reserve:the-edit", "card-anniversary-year", {
        occurrencesInCycle: 2,
        unitMaxMinor: 25_000,
      }),
      usage("benefit:csr:250-select-chase-travel-hotel-credit-through-12-31-2026", "card:csr", "chase-sapphire-reserve:chase-travel-hotel", "calendar-year"),
      usage("benefit:csr:150-semi-annual-stubhub-credit-event-tickets-jan-jun", "card:csr", "chase-sapphire-reserve:stubhub", "calendar-half-h1"),
      usage("benefit:csr:150-semi-annual-stubhub-credit-event-tickets-jul-dec", "card:csr", "chase-sapphire-reserve:stubhub", "calendar-half-h2"),
      usage("benefit:csr:25-monthly-doordash-promo-credits", "card:csr", "chase-sapphire-reserve:doordash", "calendar-month"),
      usage("benefit:csr:10-monthly-lyft-credit", "card:csr", "chase-sapphire-reserve:lyft", "calendar-month"),
      usage("benefit:csr:20-83-monthly-apple-subscriptions-tv-and-music", "card:csr", "chase-sapphire-reserve:apple-subscriptions", "calendar-month"),
      usage("benefit:csr:10-monthly-peloton-credit", "card:csr", "chase-sapphire-reserve:peloton", "calendar-month"),
      usage("benefit:csr:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years", "card:csr", "chase-sapphire-reserve:global-entry", "card-anniversary-quadrennial"),
      excluded("benefit:csr:points-boost-up-to-2c-per-point-on-select-chase-travel-bookings", "card:csr", "chase-sapphire-reserve:points-boost", "card-anniversary-year", "status_or_access"),
    ],
  },
  "Sapphire Reserve for Business": {
    catalogKey: "card:sapphire-reserve-business",
    productKey: "sapphire-reserve-for-business",
    exactAliases: [
      "Sapphire Reserve for Business",
      "Sapphire Reserve for Business℠",
      "Chase Sapphire Reserve for Business",
      "Ink Sapphire Reserve",
    ],
    benefits: [
      usage("benefit:sapphire-reserve-business:300-annual-travel-credit", "card:sapphire-reserve-business", "sapphire-reserve-for-business:travel", "card-anniversary-year"),
      usage("benefit:sapphire-reserve-business:250-select-chase-travel-hotel-credit-through-2026-12-31", "card:sapphire-reserve-business", "sapphire-reserve-for-business:chase-travel-hotel", "calendar-year"),
      usage("benefit:sapphire-reserve-business:500-the-edit-credit", "card:sapphire-reserve-business", "sapphire-reserve-for-business:the-edit", "calendar-year"),
      usage("benefit:sapphire-reserve-business:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years", "card:sapphire-reserve-business", "sapphire-reserve-for-business:global-entry", "card-anniversary-quadrennial"),
      usage("benefit:sapphire-reserve-business:200-annual-google-workspace-credit", "card:sapphire-reserve-business", "sapphire-reserve-for-business:google-workspace", "calendar-year"),
      usage("benefit:sapphire-reserve-business:200-ziprecruiter-credit-jan-jun", "card:sapphire-reserve-business", "sapphire-reserve-for-business:ziprecruiter", "calendar-half-h1"),
      usage("benefit:sapphire-reserve-business:200-ziprecruiter-credit-jul-dec", "card:sapphire-reserve-business", "sapphire-reserve-for-business:ziprecruiter", "calendar-half-h2"),
      usage("benefit:sapphire-reserve-business:10-monthly-lyft-credit", "card:sapphire-reserve-business", "sapphire-reserve-for-business:lyft", "calendar-month"),
      usage("benefit:sapphire-reserve-business:25-monthly-doordash-promos", "card:sapphire-reserve-business", "sapphire-reserve-for-business:doordash", "calendar-month"),
      usage("benefit:sapphire-reserve-business:50-curated-gift-card-credit-jan-jun", "card:sapphire-reserve-business", "sapphire-reserve-for-business:curated-gift-card", "calendar-half-h1"),
      usage("benefit:sapphire-reserve-business:50-curated-gift-card-credit-jul-dec", "card:sapphire-reserve-business", "sapphire-reserve-for-business:curated-gift-card", "calendar-half-h2"),
    ],
  },
  "The Ritz-Carlton Credit Card": {
    catalogKey: "card:ritz-carlton",
    productKey: "the-ritz-carlton-credit-card",
    exactAliases: [
      "The Ritz-Carlton Credit Card",
      "The Ritz-Carlton™ Credit Card",
      "Ritz-Carlton Credit Card",
      "Chase Ritz-Carlton Credit Card",
    ],
    benefits: [
      usage("benefit:ritz-carlton:300-annual-travel-credit", "card:ritz-carlton", "the-ritz-carlton-credit-card:travel", "card-anniversary-year"),
      excluded("benefit:ritz-carlton:annual-free-night-award-up-to-85-000-points", "card:ritz-carlton", "the-ritz-carlton-credit-card:free-night", "card-anniversary-year", "certificate"),
      usage("benefit:ritz-carlton:100-hotel-credit-the-ritz-carlton-and-st-regis-hotels", "card:ritz-carlton", "the-ritz-carlton-credit-card:hotel", "card-anniversary-year"),
      excluded("benefit:ritz-carlton:priority-pass-select-membership", "card:ritz-carlton", "the-ritz-carlton-credit-card:priority-pass", "card-anniversary-year", "status_or_access"),
      usage("benefit:ritz-carlton:global-entry-tsa-precheck-credit-every-4-years", "card:ritz-carlton", "the-ritz-carlton-credit-card:global-entry", "card-anniversary-quadrennial"),
    ],
  },
  "Chase Freedom Flex": {
    catalogKey: "card:freedom-flex",
    productKey: "chase-freedom-flex",
    exactAliases: [
      "Chase Freedom Flex",
      "Chase Freedom Flex℠",
      "Chase Freedom Flex®",
      "Freedom Flex",
      "Chase Freedom",
      "Chase Freedom®",
    ],
    benefits: [
      usage("benefit:freedom-flex:activate-5-quarterly-categories-up-to-1-500-spend", "card:freedom-flex", "chase-freedom-flex:quarterly-5-percent", "calendar-quarter"),
    ],
  },
  "Chase Ink Business Preferred": {
    catalogKey: "card:ink-business-preferred",
    productKey: "chase-ink-business-preferred",
    exactAliases: [
      "Chase Ink Business Preferred",
      "Chase Ink Business Preferred®",
      "Ink Business Preferred",
      "Ink Business Preferred®",
      "Ink Business Preferred Credit Card",
    ],
    benefits: [],
  },
  "Chase United Explorer Card": {
    catalogKey: "card:united-explorer",
    productKey: "chase-united-explorer-card",
    exactAliases: [
      "Chase United Explorer Card",
      "United Explorer Card",
      "United℠ Explorer Card",
      "United Explorer",
    ],
    benefits: [
      excluded("benefit:united-explorer:2-united-club-one-time-passes", "card:united-explorer", "chase-united-explorer-card:united-club-passes", "card-anniversary-year", "certificate"),
      usage("benefit:united-explorer:50-united-hotels-credit", "card:united-explorer", "chase-united-explorer-card:united-hotels", "card-anniversary-year", {
        occurrencesInCycle: 2,
        unitMaxMinor: 5_000,
      }),
      usage("benefit:united-explorer:5-monthly-rideshare-credit", "card:united-explorer", "chase-united-explorer-card:rideshare", "calendar-month"),
      usage("benefit:united-explorer:50-avis-budget-car-rental-credit", "card:united-explorer", "chase-united-explorer-card:avis-budget", "card-anniversary-year"),
      usage("benefit:united-explorer:100-jsx-credit", "card:united-explorer", "chase-united-explorer-card:jsx", "card-anniversary-year"),
      usage("benefit:united-explorer:10-monthly-instacart-credit", "card:united-explorer", "chase-united-explorer-card:instacart", "calendar-month"),
    ],
  },
  "Chase United Quest Card": {
    catalogKey: "card:united-quest",
    productKey: "chase-united-quest-card",
    exactAliases: [
      "Chase United Quest Card",
      "United Quest Card",
      "United Quest℠ Card",
      "United Quest",
    ],
    benefits: [
      usage("benefit:united-quest:125-annual-united-purchase-credit", "card:united-quest", "chase-united-quest-card:united-purchase", "card-anniversary-year"),
      excluded("benefit:united-quest:5-000-mile-anniversary-award-flight-credit", "card:united-quest", "chase-united-quest-card:award-flight-miles", "card-anniversary-year", "certificate"),
      usage("benefit:united-quest:150-renowned-hotels-credit", "card:united-quest", "chase-united-quest-card:renowned-hotels", "card-anniversary-year"),
      usage("benefit:united-quest:8-monthly-rideshare-credit", "card:united-quest", "chase-united-quest-card:rideshare", "calendar-month"),
      usage("benefit:united-quest:50-avis-budget-car-rental-credit", "card:united-quest", "chase-united-quest-card:avis-budget", "card-anniversary-year"),
      usage("benefit:united-quest:100-jsx-credit", "card:united-quest", "chase-united-quest-card:jsx", "card-anniversary-year"),
      usage("benefit:united-quest:15-monthly-instacart-credit", "card:united-quest", "chase-united-quest-card:instacart", "calendar-month"),
    ],
  },
  "Chase United Business Card": {
    catalogKey: "card:united-business",
    productKey: "chase-united-business-card",
    exactAliases: [
      "Chase United Business Card",
      "United Business Card",
      "United℠ Business Card",
    ],
    benefits: [
      excluded("benefit:united-business:2-united-club-one-time-passes", "card:united-business", "chase-united-business-card:united-club-passes", "card-anniversary-year", "certificate"),
      usage("benefit:united-business:100-united-travel-credit", "card:united-business", "chase-united-business-card:united-travel", "card-anniversary-year"),
      usage("benefit:united-business:50-united-hotels-credit", "card:united-business", "chase-united-business-card:united-hotels", "card-anniversary-year", {
        occurrencesInCycle: 2,
        unitMaxMinor: 5_000,
      }),
      usage("benefit:united-business:5-monthly-rideshare-credit", "card:united-business", "chase-united-business-card:rideshare", "calendar-month"),
      usage("benefit:united-business:50-avis-budget-car-rental-credit", "card:united-business", "chase-united-business-card:avis-budget", "card-anniversary-year"),
      usage("benefit:united-business:100-jsx-credit", "card:united-business", "chase-united-business-card:jsx", "card-anniversary-year"),
      usage("benefit:united-business:10-monthly-instacart-credit", "card:united-business", "chase-united-business-card:instacart", "calendar-month"),
      usage("benefit:united-business:25-farelock-credit", "card:united-business", "chase-united-business-card:farelock", "card-anniversary-year"),
    ],
  },
  "Chase Southwest Rapid Rewards Plus Card": {
    catalogKey: "card:southwest-plus",
    productKey: "chase-southwest-rapid-rewards-plus-card",
    exactAliases: [
      "Chase Southwest Rapid Rewards Plus Card",
      "Southwest Rapid Rewards Plus Credit Card",
      "Southwest Rapid Rewards® Plus Credit Card",
      "Southwest Plus Card",
    ],
    benefits: [
      excluded("benefit:southwest-plus:3-000-anniversary-bonus-points", "card:southwest-plus", "chase-southwest-rapid-rewards-plus-card:anniversary-points", "card-anniversary-year", "certificate"),
      usage("benefit:southwest-plus:two-earlybird-check-in-credits-per-year", "card:southwest-plus", "chase-southwest-rapid-rewards-plus-card:earlybird-check-in", "card-anniversary-year"),
    ],
  },
  "Southwest Rapid Rewards Priority Credit Card": {
    catalogKey: "card:southwest-priority",
    productKey: "southwest-rapid-rewards-priority-credit-card",
    exactAliases: [
      "Southwest Rapid Rewards Priority Credit Card",
      "Southwest Rapid Rewards® Priority Credit Card",
      "Chase Southwest Rapid Rewards Priority Card",
      "Southwest Priority Card",
    ],
    benefits: [
      usage("benefit:southwest-priority:75-southwest-annual-travel-credit", "card:southwest-priority", "southwest-rapid-rewards-priority-credit-card:southwest-travel", "card-anniversary-year"),
      usage("benefit:southwest-priority:4-upgraded-boardings-per-year", "card:southwest-priority", "southwest-rapid-rewards-priority-credit-card:upgraded-boardings", "card-anniversary-year"),
    ],
  },
  "Southwest Rapid Rewards Premier Credit Card": {
    catalogKey: "card:southwest-premier",
    productKey: "southwest-rapid-rewards-premier-credit-card",
    exactAliases: [
      "Southwest Rapid Rewards Premier Credit Card",
      "Southwest Rapid Rewards® Premier Credit Card",
      "Chase Southwest Rapid Rewards Premier Card",
      "Southwest Premier Card",
    ],
    benefits: [
      excluded("benefit:southwest-premier:6-000-anniversary-points", "card:southwest-premier", "southwest-rapid-rewards-premier-credit-card:anniversary-points", "card-anniversary-year", "certificate"),
      usage("benefit:southwest-premier:2-earlybird-check-in-credits-per-year", "card:southwest-premier", "southwest-rapid-rewards-premier-credit-card:earlybird-check-in", "card-anniversary-year"),
    ],
  },
  "Southwest Rapid Rewards Performance Business Card": {
    catalogKey: "card:southwest-performance-business",
    productKey: "southwest-rapid-rewards-performance-business-card",
    exactAliases: [
      "Southwest Rapid Rewards Performance Business Card",
      "Southwest Rapid Rewards® Performance Business Credit Card",
      "Chase Southwest Performance Business Card",
    ],
    benefits: [
      excluded("benefit:southwest-performance-business:9000-anniversary-points", "card:southwest-performance-business", "southwest-rapid-rewards-performance-business-card:anniversary-points", "card-anniversary-year", "certificate"),
      usage("benefit:southwest-performance-business:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years", "card:southwest-performance-business", "southwest-rapid-rewards-performance-business-card:global-entry", "card-anniversary-quadrennial"),
      excluded("benefit:southwest-performance-business:10000-companion-pass-qualifying-points", "card:southwest-performance-business", "southwest-rapid-rewards-performance-business-card:companion-pass-points", "calendar-year", "certificate"),
    ],
  },
  "IHG One Rewards Premier Credit Card": {
    catalogKey: "card:ihg-premier",
    productKey: "ihg-one-rewards-premier-credit-card",
    exactAliases: [
      "IHG One Rewards Premier Credit Card",
      "IHG One Rewards Premier Card",
      "Chase IHG One Rewards Premier Credit Card",
    ],
    benefits: [
      excluded("benefit:ihg-premier:annual-anniversary-free-night-up-to-40k-points", "card:ihg-premier", "ihg-one-rewards-premier-credit-card:free-night", "card-anniversary-year", "certificate"),
    ],
  },
  "IHG One Rewards Premier Business Credit Card": {
    catalogKey: "card:ihg-premier-business",
    productKey: "ihg-one-rewards-premier-business-credit-card",
    exactAliases: [
      "IHG One Rewards Premier Business Credit Card",
      "IHG One Rewards Premier Business Card",
      "Chase IHG One Rewards Premier Business Credit Card",
    ],
    benefits: [
      excluded("benefit:ihg-premier-business:annual-anniversary-free-night-up-to-40k-points", "card:ihg-premier-business", "ihg-one-rewards-premier-business-credit-card:free-night", "card-anniversary-year", "certificate"),
    ],
  },
  "Marriott Bonvoy Boundless Credit Card": {
    catalogKey: "card:marriott-boundless",
    productKey: "marriott-bonvoy-boundless-credit-card",
    exactAliases: [
      "Marriott Bonvoy Boundless Credit Card",
      "Marriott Bonvoy Boundless® Credit Card",
      "Chase Marriott Bonvoy Boundless Credit Card",
    ],
    benefits: [
      excluded("benefit:marriott-boundless:annual-free-night-award-up-to-35k-points", "card:marriott-boundless", "marriott-bonvoy-boundless-credit-card:free-night", "card-anniversary-year", "certificate"),
    ],
  },
} as const satisfies Record<string, ChaseCatalogProductIdentity>;

export type ChaseCatalogCardName = keyof typeof CHASE_CATALOG_IDENTITY_REGISTRY;

export const CHASE_PRODUCT_KEYS = [
  "chase-sapphire-preferred",
  "chase-sapphire-reserve",
  "sapphire-reserve-for-business",
  "the-ritz-carlton-credit-card",
  "chase-freedom-flex",
  "chase-ink-business-preferred",
  "chase-united-explorer-card",
  "chase-united-quest-card",
  "chase-united-business-card",
  "chase-southwest-rapid-rewards-plus-card",
  "southwest-rapid-rewards-priority-credit-card",
  "southwest-rapid-rewards-premier-credit-card",
  "southwest-rapid-rewards-performance-business-card",
  "ihg-one-rewards-premier-credit-card",
  "ihg-one-rewards-premier-business-credit-card",
  "marriott-bonvoy-boundless-credit-card",
] as const;

export type ChaseProductKey = typeof CHASE_PRODUCT_KEYS[number];

export const CHASE_WRITABLE_DESTINATIONS = Object.values(CHASE_CATALOG_IDENTITY_REGISTRY).flatMap((product) =>
  product.benefits.flatMap((benefit) => benefit.sourceSemantics === "usage" && benefit.sourceCreditKey
    ? [{
      productKey: product.productKey,
      catalogKey: product.catalogKey,
      benefitCatalogKey: benefit.catalogKey,
      creditFamilyKey: benefit.creditFamilyKey,
      periodKey: benefit.periodKey,
      sourceCreditKey: benefit.sourceCreditKey,
      occurrencesInCycle: benefit.occurrencesInCycle ?? 1,
    }]
    : []));
