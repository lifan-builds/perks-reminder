// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
export const AMEX_PERIOD_KEYS = [
  "calendar-month",
  "calendar-month-december",
  "calendar-quarter",
  "calendar-quarter-q1",
  "calendar-quarter-q2",
  "calendar-quarter-q3",
  "calendar-quarter-q4",
  "calendar-half-h1",
  "calendar-half-h2",
  "calendar-year",
  "card-anniversary-quarter",
  "card-anniversary-year",
  "card-anniversary-48-months",
] as const;

export type AmexPeriodKey = typeof AMEX_PERIOD_KEYS[number];
export type AmexSourceSemantics = "usage" | "spend" | "certificate" | "status_or_access";

export interface AmexCatalogBenefitIdentity {
  catalogKey: string;
  parentCatalogKey: string;
  creditFamilyKey: string;
  periodKey: AmexPeriodKey;
  sourceSemantics: AmexSourceSemantics;
  sourceCreditKey: string | null;
}

export interface AmexCatalogProductIdentity {
  catalogKey: string;
  productKey: string;
  exactAliases: readonly string[];
  affiliationAliases?: readonly string[];
  benefits: readonly AmexCatalogBenefitIdentity[];
}

const usage = (
  catalogKey: string,
  parentCatalogKey: string,
  family: string,
  periodKey: AmexPeriodKey,
  sourceCreditKey = family,
): AmexCatalogBenefitIdentity => ({
  catalogKey,
  parentCatalogKey,
  creditFamilyKey: family,
  periodKey,
  sourceSemantics: "usage",
  sourceCreditKey,
});
const excluded = (
  catalogKey: string,
  parentCatalogKey: string,
  family: string,
  periodKey: AmexPeriodKey,
  sourceSemantics: Exclude<AmexSourceSemantics, "usage">,
): AmexCatalogBenefitIdentity => ({
  catalogKey,
  parentCatalogKey,
  creditFamilyKey: family,
  periodKey,
  sourceSemantics,
  sourceCreditKey: null,
});

export const AMEX_CATALOG_IDENTITY_REGISTRY = {
  "American Express Gold Card": {
    catalogKey: "card:american-express-gold-card",
    productKey: "american-express-gold-card",
    exactAliases: ["American Express Gold Card", "American Express Gold Card®", "Amex Gold Card"],
    benefits: [
      usage("benefit:american-express-gold-card:uber-cash:calendar-month", "card:american-express-gold-card", "american-express-gold-card:uber-cash", "calendar-month"),
      usage("benefit:american-express-gold-card:dining:calendar-month", "card:american-express-gold-card", "american-express-gold-card:dining", "calendar-month"),
      usage("benefit:american-express-gold-card:dunkin:calendar-month", "card:american-express-gold-card", "american-express-gold-card:dunkin", "calendar-month"),
      usage("benefit:american-express-gold-card:resy:calendar-half-h1", "card:american-express-gold-card", "american-express-gold-card:resy", "calendar-half-h1"),
      usage("benefit:american-express-gold-card:resy:calendar-half-h2", "card:american-express-gold-card", "american-express-gold-card:resy", "calendar-half-h2"),
    ],
  },
  "American Express Platinum Card": {
    catalogKey: "card:american-express-platinum-card",
    productKey: "american-express-platinum-card",
    exactAliases: ["American Express Platinum Card", "The Platinum Card from American Express", "Platinum Card®"],
    affiliationAliases: ["Morgan Stanley Platinum", "Morgan Stanley Platinum Card®", "The Platinum Card from American Express Exclusively for Morgan Stanley"],
    benefits: [
      usage("benefit:american-express-platinum-card:airline-fee:calendar-year", "card:american-express-platinum-card", "american-express-platinum-card:airline-fee", "calendar-year"),
      usage("benefit:american-express-platinum-card:uber-cash:calendar-month", "card:american-express-platinum-card", "american-express-platinum-card:uber-cash", "calendar-month"),
      usage("benefit:american-express-platinum-card:uber-cash-december-bonus:calendar-month-december", "card:american-express-platinum-card", "american-express-platinum-card:uber-cash-december-bonus", "calendar-month-december", "american-express-platinum-card:uber-cash"),
      usage("benefit:american-express-platinum-card:resy:calendar-quarter-q1", "card:american-express-platinum-card", "american-express-platinum-card:resy", "calendar-quarter-q1"),
      usage("benefit:american-express-platinum-card:resy:calendar-quarter-q2", "card:american-express-platinum-card", "american-express-platinum-card:resy", "calendar-quarter-q2"),
      usage("benefit:american-express-platinum-card:resy:calendar-quarter-q3", "card:american-express-platinum-card", "american-express-platinum-card:resy", "calendar-quarter-q3"),
      usage("benefit:american-express-platinum-card:resy:calendar-quarter-q4", "card:american-express-platinum-card", "american-express-platinum-card:resy", "calendar-quarter-q4"),
      usage("benefit:american-express-platinum-card:lululemon:calendar-quarter-q1", "card:american-express-platinum-card", "american-express-platinum-card:lululemon", "calendar-quarter-q1"),
      usage("benefit:american-express-platinum-card:lululemon:calendar-quarter-q2", "card:american-express-platinum-card", "american-express-platinum-card:lululemon", "calendar-quarter-q2"),
      usage("benefit:american-express-platinum-card:lululemon:calendar-quarter-q3", "card:american-express-platinum-card", "american-express-platinum-card:lululemon", "calendar-quarter-q3"),
      usage("benefit:american-express-platinum-card:lululemon:calendar-quarter-q4", "card:american-express-platinum-card", "american-express-platinum-card:lululemon", "calendar-quarter-q4"),
      usage("benefit:american-express-platinum-card:hotel:calendar-half-h1", "card:american-express-platinum-card", "american-express-platinum-card:hotel", "calendar-half-h1"),
      usage("benefit:american-express-platinum-card:hotel:calendar-half-h2", "card:american-express-platinum-card", "american-express-platinum-card:hotel", "calendar-half-h2"),
      usage("benefit:american-express-platinum-card:digital-entertainment:calendar-month", "card:american-express-platinum-card", "american-express-platinum-card:digital-entertainment", "calendar-month"),
      usage("benefit:american-express-platinum-card:uber-one:calendar-year", "card:american-express-platinum-card", "american-express-platinum-card:uber-one", "calendar-year"),
      usage("benefit:american-express-platinum-card:oura:calendar-year", "card:american-express-platinum-card", "american-express-platinum-card:oura", "calendar-year"),
      usage("benefit:american-express-platinum-card:walmart-plus:calendar-month", "card:american-express-platinum-card", "american-express-platinum-card:walmart-plus", "calendar-month"),
      usage("benefit:american-express-platinum-card:clear-plus:calendar-year", "card:american-express-platinum-card", "american-express-platinum-card:clear-plus", "calendar-year"),
      usage("benefit:american-express-platinum-card:equinox:calendar-year", "card:american-express-platinum-card", "american-express-platinum-card:equinox", "calendar-year"),
      usage("benefit:american-express-platinum-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:american-express-platinum-card", "american-express-platinum-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
    ],
  },
  "American Express Business Platinum Card": {
    catalogKey: "card:american-express-business-platinum-card",
    productKey: "american-express-business-platinum-card",
    exactAliases: ["American Express Business Platinum Card", "Business Platinum Card from American Express", "Business Platinum Card®"],
    benefits: [
      usage("benefit:american-express-business-platinum-card:airline-fee:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:airline-fee", "calendar-year"),
      usage("benefit:american-express-business-platinum-card:hotel:calendar-half-h1", "card:american-express-business-platinum-card", "american-express-business-platinum-card:hotel", "calendar-half-h1"),
      usage("benefit:american-express-business-platinum-card:hotel:calendar-half-h2", "card:american-express-business-platinum-card", "american-express-business-platinum-card:hotel", "calendar-half-h2"),
      usage("benefit:american-express-business-platinum-card:dell:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:dell", "calendar-year"),
      excluded("benefit:american-express-business-platinum-card:adobe:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:adobe", "calendar-year", "spend"),
      excluded("benefit:american-express-business-platinum-card:amex-travel-flight:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:amex-travel-flight", "calendar-year", "spend"),
      excluded("benefit:american-express-business-platinum-card:one-ap:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:one-ap", "calendar-year", "spend"),
      usage("benefit:american-express-business-platinum-card:hilton:calendar-quarter", "card:american-express-business-platinum-card", "american-express-business-platinum-card:hilton", "calendar-quarter"),
      usage("benefit:american-express-business-platinum-card:indeed:calendar-quarter", "card:american-express-business-platinum-card", "american-express-business-platinum-card:indeed", "calendar-quarter"),
      usage("benefit:american-express-business-platinum-card:wireless:calendar-month", "card:american-express-business-platinum-card", "american-express-business-platinum-card:wireless", "calendar-month"),
      usage("benefit:american-express-business-platinum-card:chatgpt-business:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:chatgpt-business", "calendar-year"),
      usage("benefit:american-express-business-platinum-card:clear-plus:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:clear-plus", "calendar-year"),
      usage("benefit:american-express-business-platinum-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:american-express-business-platinum-card", "american-express-business-platinum-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
      usage("benefit:american-express-business-platinum-card:zo-tishman-speyer:calendar-year", "card:american-express-business-platinum-card", "american-express-business-platinum-card:zo-tishman-speyer", "calendar-year"),
    ],
  },
  "American Express Business Gold Card": {
    catalogKey: "card:american-express-business-gold-card",
    productKey: "american-express-business-gold-card",
    exactAliases: ["American Express Business Gold Card", "Business Gold Card from American Express", "Amex Business Gold Card"],
    benefits: [
      usage("benefit:american-express-business-gold-card:flexible-business:calendar-month", "card:american-express-business-gold-card", "american-express-business-gold-card:flexible-business", "calendar-month"),
      usage("benefit:american-express-business-gold-card:walmart-plus:calendar-month", "card:american-express-business-gold-card", "american-express-business-gold-card:walmart-plus", "calendar-month"),
      usage("benefit:american-express-business-gold-card:squarespace:calendar-year", "card:american-express-business-gold-card", "american-express-business-gold-card:squarespace", "calendar-year"),
      usage("benefit:american-express-business-gold-card:chatgpt-business:calendar-year", "card:american-express-business-gold-card", "american-express-business-gold-card:chatgpt-business", "calendar-year"),
    ],
  },
  "Hilton Honors American Express Aspire Card": {
    catalogKey: "card:hilton-honors-american-express-aspire-card",
    productKey: "hilton-honors-american-express-aspire-card",
    exactAliases: ["Hilton Honors American Express Aspire Card", "Hilton Honors Aspire Card"],
    benefits: [
      excluded("benefit:hilton-honors-american-express-aspire-card:free-night:card-anniversary-year", "card:hilton-honors-american-express-aspire-card", "hilton-honors-american-express-aspire-card:free-night", "card-anniversary-year", "certificate"),
      usage("benefit:hilton-honors-american-express-aspire-card:flight:calendar-quarter", "card:hilton-honors-american-express-aspire-card", "hilton-honors-american-express-aspire-card:flight", "calendar-quarter"),
      usage("benefit:hilton-honors-american-express-aspire-card:hilton-resort:calendar-half-h1", "card:hilton-honors-american-express-aspire-card", "hilton-honors-american-express-aspire-card:hilton-resort", "calendar-half-h1"),
      usage("benefit:hilton-honors-american-express-aspire-card:hilton-resort:calendar-half-h2", "card:hilton-honors-american-express-aspire-card", "hilton-honors-american-express-aspire-card:hilton-resort", "calendar-half-h2"),
      usage("benefit:hilton-honors-american-express-aspire-card:clear-plus:calendar-year", "card:hilton-honors-american-express-aspire-card", "hilton-honors-american-express-aspire-card:clear-plus", "calendar-year"),
      excluded("benefit:hilton-honors-american-express-aspire-card:hilton-property-credit:card-anniversary-year", "card:hilton-honors-american-express-aspire-card", "hilton-honors-american-express-aspire-card:hilton-property-credit", "card-anniversary-year", "status_or_access"),
    ],
  },
  "Hilton Honors American Express Surpass Card": {
    catalogKey: "card:hilton-honors-american-express-surpass-card",
    productKey: "hilton-honors-american-express-surpass-card",
    exactAliases: ["Hilton Honors American Express Surpass Card", "Hilton Honors Surpass Card"],
    benefits: [
      usage("benefit:hilton-honors-american-express-surpass-card:hilton:calendar-quarter", "card:hilton-honors-american-express-surpass-card", "hilton-honors-american-express-surpass-card:hilton", "calendar-quarter"),
      excluded("benefit:hilton-honors-american-express-surpass-card:free-night-15k-spend:calendar-year", "card:hilton-honors-american-express-surpass-card", "hilton-honors-american-express-surpass-card:free-night-15k-spend", "calendar-year", "certificate"),
    ],
  },
  "Hilton Honors American Express Business Card": {
    catalogKey: "card:hilton-honors-american-express-business-card",
    productKey: "hilton-honors-american-express-business-card",
    exactAliases: ["Hilton Honors American Express Business Card", "Hilton Honors Business Card"],
    benefits: [
      usage("benefit:hilton-honors-american-express-business-card:hilton:calendar-quarter", "card:hilton-honors-american-express-business-card", "hilton-honors-american-express-business-card:hilton", "calendar-quarter"),
    ],
  },
  "Delta SkyMiles Gold American Express Card": {
    catalogKey: "card:delta-skymiles-gold-american-express-card",
    productKey: "delta-skymiles-gold-american-express-card",
    exactAliases: ["Delta SkyMiles Gold American Express Card", "Delta SkyMiles Gold Amex Card"],
    benefits: [
      excluded("benefit:delta-skymiles-gold-american-express-card:delta-flight:calendar-year", "card:delta-skymiles-gold-american-express-card", "delta-skymiles-gold-american-express-card:delta-flight", "calendar-year", "spend"),
      usage("benefit:delta-skymiles-gold-american-express-card:delta-stays:calendar-year", "card:delta-skymiles-gold-american-express-card", "delta-skymiles-gold-american-express-card:delta-stays", "calendar-year"),
      usage("benefit:delta-skymiles-gold-american-express-card:rideshare:calendar-month", "card:delta-skymiles-gold-american-express-card", "delta-skymiles-gold-american-express-card:rideshare", "calendar-month"),
    ],
  },
  "Delta SkyMiles Platinum American Express Card": {
    catalogKey: "card:delta-skymiles-platinum-american-express-card",
    productKey: "delta-skymiles-platinum-american-express-card",
    exactAliases: ["Delta SkyMiles Platinum American Express Card", "Delta SkyMiles Platinum Amex Card"],
    benefits: [
      usage("benefit:delta-skymiles-platinum-american-express-card:delta-stays:calendar-year", "card:delta-skymiles-platinum-american-express-card", "delta-skymiles-platinum-american-express-card:delta-stays", "calendar-year"),
      usage("benefit:delta-skymiles-platinum-american-express-card:resy:calendar-month", "card:delta-skymiles-platinum-american-express-card", "delta-skymiles-platinum-american-express-card:resy", "calendar-month"),
      usage("benefit:delta-skymiles-platinum-american-express-card:rideshare:calendar-month", "card:delta-skymiles-platinum-american-express-card", "delta-skymiles-platinum-american-express-card:rideshare", "calendar-month"),
      excluded("benefit:delta-skymiles-platinum-american-express-card:companion-certificate:card-anniversary-year", "card:delta-skymiles-platinum-american-express-card", "delta-skymiles-platinum-american-express-card:companion-certificate", "card-anniversary-year", "certificate"),
      usage("benefit:delta-skymiles-platinum-american-express-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:delta-skymiles-platinum-american-express-card", "delta-skymiles-platinum-american-express-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
      excluded("benefit:delta-skymiles-platinum-american-express-card:mqd-headstart:calendar-year", "card:delta-skymiles-platinum-american-express-card", "delta-skymiles-platinum-american-express-card:mqd-headstart", "calendar-year", "status_or_access"),
    ],
  },
  "Delta SkyMiles Reserve American Express Card": {
    catalogKey: "card:delta-skymiles-reserve-american-express-card",
    productKey: "delta-skymiles-reserve-american-express-card",
    exactAliases: ["Delta SkyMiles Reserve American Express Card", "Delta SkyMiles Reserve Amex Card"],
    benefits: [
      usage("benefit:delta-skymiles-reserve-american-express-card:delta-stays:calendar-year", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:delta-stays", "calendar-year"),
      usage("benefit:delta-skymiles-reserve-american-express-card:resy:calendar-month", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:resy", "calendar-month"),
      usage("benefit:delta-skymiles-reserve-american-express-card:rideshare:calendar-month", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:rideshare", "calendar-month"),
      excluded("benefit:delta-skymiles-reserve-american-express-card:companion-certificate:card-anniversary-year", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:companion-certificate", "card-anniversary-year", "certificate"),
      usage("benefit:delta-skymiles-reserve-american-express-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
      excluded("benefit:delta-skymiles-reserve-american-express-card:sky-club-guest-passes:card-anniversary-year", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:sky-club-guest-passes", "card-anniversary-year", "status_or_access"),
      excluded("benefit:delta-skymiles-reserve-american-express-card:mqd-headstart:calendar-year", "card:delta-skymiles-reserve-american-express-card", "delta-skymiles-reserve-american-express-card:mqd-headstart", "calendar-year", "status_or_access"),
    ],
  },
  "Marriott Bonvoy Brilliant American Express Card": {
    catalogKey: "card:marriott-bonvoy-brilliant-american-express-card",
    productKey: "marriott-bonvoy-brilliant-american-express-card",
    exactAliases: ["Marriott Bonvoy Brilliant American Express Card", "Marriott Bonvoy Brilliant Card"],
    benefits: [
      excluded("benefit:marriott-bonvoy-brilliant-american-express-card:free-night:card-anniversary-year", "card:marriott-bonvoy-brilliant-american-express-card", "marriott-bonvoy-brilliant-american-express-card:free-night", "card-anniversary-year", "certificate"),
      usage("benefit:marriott-bonvoy-brilliant-american-express-card:dining:calendar-month", "card:marriott-bonvoy-brilliant-american-express-card", "marriott-bonvoy-brilliant-american-express-card:dining", "calendar-month"),
      usage("benefit:marriott-bonvoy-brilliant-american-express-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:marriott-bonvoy-brilliant-american-express-card", "marriott-bonvoy-brilliant-american-express-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
      excluded("benefit:marriott-bonvoy-brilliant-american-express-card:elite-night-credits:calendar-year", "card:marriott-bonvoy-brilliant-american-express-card", "marriott-bonvoy-brilliant-american-express-card:elite-night-credits", "calendar-year", "status_or_access"),
      excluded("benefit:marriott-bonvoy-brilliant-american-express-card:earned-choice-award:calendar-year", "card:marriott-bonvoy-brilliant-american-express-card", "marriott-bonvoy-brilliant-american-express-card:earned-choice-award", "calendar-year", "certificate"),
    ],
  },
  "Marriott Bonvoy Business American Express Card": {
    catalogKey: "card:marriott-bonvoy-business-american-express-card",
    productKey: "marriott-bonvoy-business-american-express-card",
    exactAliases: ["Marriott Bonvoy Business American Express Card", "Marriott Bonvoy Business Card"],
    benefits: [
      excluded("benefit:marriott-bonvoy-business-american-express-card:free-night:card-anniversary-year", "card:marriott-bonvoy-business-american-express-card", "marriott-bonvoy-business-american-express-card:free-night", "card-anniversary-year", "certificate"),
      excluded("benefit:marriott-bonvoy-business-american-express-card:elite-night-credits:calendar-year", "card:marriott-bonvoy-business-american-express-card", "marriott-bonvoy-business-american-express-card:elite-night-credits", "calendar-year", "status_or_access"),
      excluded("benefit:marriott-bonvoy-business-american-express-card:gold-elite-status:card-anniversary-year", "card:marriott-bonvoy-business-american-express-card", "marriott-bonvoy-business-american-express-card:gold-elite-status", "card-anniversary-year", "status_or_access"),
      excluded("benefit:marriott-bonvoy-business-american-express-card:room-rate-discount:calendar-year", "card:marriott-bonvoy-business-american-express-card", "marriott-bonvoy-business-american-express-card:room-rate-discount", "calendar-year", "status_or_access"),
      excluded("benefit:marriott-bonvoy-business-american-express-card:free-night-60k-spend:calendar-year", "card:marriott-bonvoy-business-american-express-card", "marriott-bonvoy-business-american-express-card:free-night-60k-spend", "calendar-year", "certificate"),
    ],
  },
  "American Express Green Card": {
    catalogKey: "card:american-express-green-card",
    productKey: "american-express-green-card",
    exactAliases: ["American Express Green Card", "American Express Green Card®", "Classic Green Card", "Amex Green Card"],
    benefits: [
      usage("benefit:american-express-green-card:clear-plus:calendar-year", "card:american-express-green-card", "american-express-green-card:clear-plus", "calendar-year"),
    ],
  },
  "Delta SkyMiles Gold Business American Express Card": {
    catalogKey: "card:delta-skymiles-gold-business-american-express-card",
    productKey: "delta-skymiles-gold-business-american-express-card",
    exactAliases: ["Delta SkyMiles Gold Business American Express Card", "Delta SkyMiles® Gold Business American Express Card", "Delta SkyMiles Gold Business Card"],
    benefits: [
      usage("benefit:delta-skymiles-gold-business-american-express-card:delta-stays:calendar-year", "card:delta-skymiles-gold-business-american-express-card", "delta-skymiles-gold-business-american-express-card:delta-stays", "calendar-year"),
      usage("benefit:delta-skymiles-gold-business-american-express-card:rideshare:calendar-month", "card:delta-skymiles-gold-business-american-express-card", "delta-skymiles-gold-business-american-express-card:rideshare", "calendar-month"),
      excluded("benefit:delta-skymiles-gold-business-american-express-card:delta-flight:calendar-year", "card:delta-skymiles-gold-business-american-express-card", "delta-skymiles-gold-business-american-express-card:delta-flight", "calendar-year", "spend"),
    ],
  },
  "Delta SkyMiles Platinum Business American Express Card": {
    catalogKey: "card:delta-skymiles-platinum-business-american-express-card",
    productKey: "delta-skymiles-platinum-business-american-express-card",
    exactAliases: ["Delta SkyMiles Platinum Business American Express Card", "Delta SkyMiles® Platinum Business American Express Card", "Delta SkyMiles Platinum Business Card"],
    benefits: [
      usage("benefit:delta-skymiles-platinum-business-american-express-card:delta-stays:calendar-year", "card:delta-skymiles-platinum-business-american-express-card", "delta-skymiles-platinum-business-american-express-card:delta-stays", "calendar-year"),
      usage("benefit:delta-skymiles-platinum-business-american-express-card:resy:calendar-month", "card:delta-skymiles-platinum-business-american-express-card", "delta-skymiles-platinum-business-american-express-card:resy", "calendar-month"),
      usage("benefit:delta-skymiles-platinum-business-american-express-card:rideshare:calendar-month", "card:delta-skymiles-platinum-business-american-express-card", "delta-skymiles-platinum-business-american-express-card:rideshare", "calendar-month"),
      excluded("benefit:delta-skymiles-platinum-business-american-express-card:companion-certificate:card-anniversary-year", "card:delta-skymiles-platinum-business-american-express-card", "delta-skymiles-platinum-business-american-express-card:companion-certificate", "card-anniversary-year", "certificate"),
      usage("benefit:delta-skymiles-platinum-business-american-express-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:delta-skymiles-platinum-business-american-express-card", "delta-skymiles-platinum-business-american-express-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
      excluded("benefit:delta-skymiles-platinum-business-american-express-card:mqd-headstart:calendar-year", "card:delta-skymiles-platinum-business-american-express-card", "delta-skymiles-platinum-business-american-express-card:mqd-headstart", "calendar-year", "status_or_access"),
    ],
  },
  "Delta SkyMiles Reserve Business American Express Card": {
    catalogKey: "card:delta-skymiles-reserve-business-american-express-card",
    productKey: "delta-skymiles-reserve-business-american-express-card",
    exactAliases: ["Delta SkyMiles Reserve Business American Express Card", "Delta SkyMiles® Reserve Business American Express Card", "Delta SkyMiles Reserve Business Card"],
    benefits: [
      usage("benefit:delta-skymiles-reserve-business-american-express-card:delta-stays:calendar-year", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:delta-stays", "calendar-year"),
      usage("benefit:delta-skymiles-reserve-business-american-express-card:resy:calendar-month", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:resy", "calendar-month"),
      usage("benefit:delta-skymiles-reserve-business-american-express-card:rideshare:calendar-month", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:rideshare", "calendar-month"),
      excluded("benefit:delta-skymiles-reserve-business-american-express-card:companion-certificate:card-anniversary-year", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:companion-certificate", "card-anniversary-year", "certificate"),
      usage("benefit:delta-skymiles-reserve-business-american-express-card:global-entry-tsa-precheck:card-anniversary-48-months", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:global-entry-tsa-precheck", "card-anniversary-48-months"),
      excluded("benefit:delta-skymiles-reserve-business-american-express-card:sky-club-guest-passes:card-anniversary-year", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:sky-club-guest-passes", "card-anniversary-year", "status_or_access"),
      excluded("benefit:delta-skymiles-reserve-business-american-express-card:mqd-headstart:calendar-year", "card:delta-skymiles-reserve-business-american-express-card", "delta-skymiles-reserve-business-american-express-card:mqd-headstart", "calendar-year", "status_or_access"),
    ],
  },
  "Marriott Bonvoy Bevy American Express Card": {
    catalogKey: "card:marriott-bonvoy-bevy-american-express-card",
    productKey: "marriott-bonvoy-bevy-american-express-card",
    exactAliases: ["Marriott Bonvoy Bevy American Express Card", "Marriott Bonvoy Bevy® American Express® Card", "Marriott Bonvoy Bevy Card"],
    benefits: [
      excluded("benefit:marriott-bonvoy-bevy-american-express-card:free-night-15k-spend:calendar-year", "card:marriott-bonvoy-bevy-american-express-card", "marriott-bonvoy-bevy-american-express-card:free-night-15k-spend", "calendar-year", "certificate"),
      excluded("benefit:marriott-bonvoy-bevy-american-express-card:elite-night-credits:calendar-year", "card:marriott-bonvoy-bevy-american-express-card", "marriott-bonvoy-bevy-american-express-card:elite-night-credits", "calendar-year", "status_or_access"),
      excluded("benefit:marriott-bonvoy-bevy-american-express-card:gold-elite-status:card-anniversary-year", "card:marriott-bonvoy-bevy-american-express-card", "marriott-bonvoy-bevy-american-express-card:gold-elite-status", "card-anniversary-year", "status_or_access"),
    ],
  },
  "Blue Cash Preferred Card from American Express": {
    catalogKey: "card:blue-cash-preferred-card",
    productKey: "blue-cash-preferred-card",
    exactAliases: ["Blue Cash Preferred Card from American Express", "Blue Cash Preferred® Card", "Amex Blue Cash Preferred"],
    benefits: [
      usage("benefit:blue-cash-preferred-card:disney-streaming:calendar-month", "card:blue-cash-preferred-card", "blue-cash-preferred-card:disney-streaming", "calendar-month"),
    ],
  },
  "Blue Cash Everyday Card from American Express": {
    catalogKey: "card:blue-cash-everyday-card",
    productKey: "blue-cash-everyday-card",
    exactAliases: ["Blue Cash Everyday Card from American Express", "Blue Cash Everyday® Card", "Amex Blue Cash Everyday"],
    benefits: [
      usage("benefit:blue-cash-everyday-card:disney-streaming:calendar-month", "card:blue-cash-everyday-card", "blue-cash-everyday-card:disney-streaming", "calendar-month"),
      usage("benefit:blue-cash-everyday-card:home-chef:calendar-month", "card:blue-cash-everyday-card", "blue-cash-everyday-card:home-chef", "calendar-month"),
    ],
  },
  "American Express Platinum Card for Charles Schwab": {
    catalogKey: "card:american-express-platinum-card-charles-schwab",
    productKey: "american-express-platinum-card-charles-schwab",
    exactAliases: ["American Express Platinum Card for Charles Schwab", "The Platinum Card from American Express Exclusively for Charles Schwab", "Charles Schwab Platinum Card"],
    benefits: [
      excluded("benefit:american-express-platinum-card-charles-schwab:schwab-appreciation-bonus:card-anniversary-year", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:schwab-appreciation-bonus", "card-anniversary-year", "status_or_access"),
      usage("benefit:american-express-platinum-card-charles-schwab:airline-fee:calendar-year", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:airline-fee", "calendar-year"),
      usage("benefit:american-express-platinum-card-charles-schwab:uber-cash:calendar-month", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:uber-cash", "calendar-month"),
      usage("benefit:american-express-platinum-card-charles-schwab:uber-cash-december-bonus:calendar-month-december", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:uber-cash-december-bonus", "calendar-month-december", "american-express-platinum-card-charles-schwab:uber-cash"),
      usage("benefit:american-express-platinum-card-charles-schwab:resy:calendar-quarter-q1", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:resy", "calendar-quarter-q1"),
      usage("benefit:american-express-platinum-card-charles-schwab:resy:calendar-quarter-q2", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:resy", "calendar-quarter-q2"),
      usage("benefit:american-express-platinum-card-charles-schwab:resy:calendar-quarter-q3", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:resy", "calendar-quarter-q3"),
      usage("benefit:american-express-platinum-card-charles-schwab:resy:calendar-quarter-q4", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:resy", "calendar-quarter-q4"),
      usage("benefit:american-express-platinum-card-charles-schwab:lululemon:calendar-quarter-q1", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:lululemon", "calendar-quarter-q1"),
      usage("benefit:american-express-platinum-card-charles-schwab:lululemon:calendar-quarter-q2", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:lululemon", "calendar-quarter-q2"),
      usage("benefit:american-express-platinum-card-charles-schwab:lululemon:calendar-quarter-q3", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:lululemon", "calendar-quarter-q3"),
      usage("benefit:american-express-platinum-card-charles-schwab:lululemon:calendar-quarter-q4", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:lululemon", "calendar-quarter-q4"),
      usage("benefit:american-express-platinum-card-charles-schwab:hotel:calendar-half-h1", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:hotel", "calendar-half-h1"),
      usage("benefit:american-express-platinum-card-charles-schwab:hotel:calendar-half-h2", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:hotel", "calendar-half-h2"),
      usage("benefit:american-express-platinum-card-charles-schwab:digital-entertainment:calendar-month", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:digital-entertainment", "calendar-month"),
      usage("benefit:american-express-platinum-card-charles-schwab:uber-one:calendar-year", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:uber-one", "calendar-year"),
      usage("benefit:american-express-platinum-card-charles-schwab:oura:calendar-year", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:oura", "calendar-year"),
      usage("benefit:american-express-platinum-card-charles-schwab:walmart-plus:calendar-month", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:walmart-plus", "calendar-month"),
      usage("benefit:american-express-platinum-card-charles-schwab:clear-plus:calendar-year", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:clear-plus", "calendar-year"),
      usage("benefit:american-express-platinum-card-charles-schwab:equinox:calendar-year", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:equinox", "calendar-year"),
      usage("benefit:american-express-platinum-card-charles-schwab:global-entry-tsa-precheck:card-anniversary-48-months", "card:american-express-platinum-card-charles-schwab", "american-express-platinum-card-charles-schwab:global-entry-tsa-precheck", "card-anniversary-48-months"),
    ],
  },
  "American Express Graphite Business Cash Unlimited Card": {
    catalogKey: "card:american-express-graphite-business-cash-unlimited-card",
    productKey: "american-express-graphite-business-cash-unlimited-card",
    exactAliases: ["American Express Graphite Business Cash Unlimited Card", "American Express Graphite™ Business Cash Unlimited Card", "Amex Graphite Business Card"],
    benefits: [
      excluded("benefit:american-express-graphite-business-cash-unlimited-card:one-ap:calendar-year", "card:american-express-graphite-business-cash-unlimited-card", "american-express-graphite-business-cash-unlimited-card:one-ap", "calendar-year", "spend"),
    ],
  },
  "Hilton Honors American Express Card": {
    catalogKey: "card:hilton-honors-american-express-card",
    productKey: "hilton-honors-american-express-card",
    exactAliases: ["Hilton Honors American Express Card", "Hilton Honors American Express® Card", "Hilton Honors Card"],
    benefits: [],
  },
  "The Blue Business Plus Credit Card from American Express": {
    catalogKey: "card:american-express-blue-business-plus-card",
    productKey: "american-express-blue-business-plus-card",
    exactAliases: ["The Blue Business Plus Credit Card from American Express", "The Blue Business® Plus Credit Card from American Express", "American Express Blue Business Plus Card"],
    benefits: [],
  },
  "Delta SkyMiles Blue American Express Card": {
    catalogKey: "card:delta-skymiles-blue-american-express-card",
    productKey: "delta-skymiles-blue-american-express-card",
    exactAliases: ["Delta SkyMiles Blue American Express Card", "Delta SkyMiles® Blue American Express Card", "Delta Blue Card"],
    benefits: [],
  },
  "The American Express Blue Business Cash Card": {
    catalogKey: "card:american-express-blue-business-cash-card",
    productKey: "american-express-blue-business-cash-card",
    exactAliases: ["The American Express Blue Business Cash Card", "The American Express Blue Business Cash™ Card", "American Express Blue Business Cash Card"],
    benefits: [],
  },
} as const satisfies Record<string, AmexCatalogProductIdentity>;

export type AmexCatalogCardName = keyof typeof AMEX_CATALOG_IDENTITY_REGISTRY;

export const AMEX_WRITABLE_DESTINATIONS = Object.values(AMEX_CATALOG_IDENTITY_REGISTRY).flatMap((product) =>
  product.benefits.flatMap((benefit) => benefit.sourceSemantics === "usage" && benefit.sourceCreditKey
    ? [{
      productKey: product.productKey,
      creditFamilyKey: benefit.creditFamilyKey,
      periodKey: benefit.periodKey,
      sourceCreditKey: benefit.sourceCreditKey,
    }]
    : []));
