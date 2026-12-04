// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  CHASE_CATALOG_IDENTITY_REGISTRY,
  type ChaseCatalogCardName,
  type ChasePeriodKey,
} from "@/lib/chase-catalog/catalog-registry";
import {
  evaluateChaseProductScores,
  GENERIC_FORBIDDEN_CHASE_CREDIT_TOKEN_GROUPS,
  hasHardChaseProductConflict,
  normalizeChaseSelectionText,
  selectMatchingChasePolicy,
  weightedChaseProductTokenScore,
  type ChaseSourceCreditEvidence,
  type ChaseSourceCreditPolicy,
} from "@/lib/chase-catalog/source-credit-policy";

export interface ChaseProductMatch {
  productKey: string;
  catalogKey: string;
  confidence: "exact" | "fuzzy";
  score: number;
}

export type ChaseProductResolution =
  | { disposition: "matched"; match: ChaseProductMatch }
  | { disposition: "low_confidence" | "ambiguous" | "hard_conflict"; match: null };

export function resolveChaseBrowserProduct(productName: string): ChaseProductResolution {
  const normalized = normalizeChaseSelectionText(productName);
  const products = Object.entries(CHASE_CATALOG_IDENTITY_REGISTRY);
  for (const [, descriptor] of products) {
    if (descriptor.exactAliases.some((alias) => normalizeChaseSelectionText(alias) === normalized)) {
      return {
        disposition: "matched",
        match: {
          productKey: descriptor.productKey,
          catalogKey: descriptor.catalogKey,
          confidence: "exact",
          score: 1,
        },
      };
    }
  }

  const candidates = products.flatMap(([name, descriptor]) => {
    const hardConflict = hasHardChaseProductConflict(productName, name);
    return hardConflict
      ? []
      : [{
        productKey: descriptor.productKey,
        catalogKey: descriptor.catalogKey,
        score: weightedChaseProductTokenScore(productName, name),
      }];
  }).sort((left, right) => right.score - left.score || left.productKey.localeCompare(right.productKey));

  if (!candidates.length) return { disposition: "hard_conflict", match: null };
  const best = candidates[0];
  const runnerUp = candidates[1]?.score ?? 0;
  const scoreDisposition = evaluateChaseProductScores(best.score, runnerUp);
  if (scoreDisposition !== "accepted") return { disposition: scoreDisposition, match: null };
  return { disposition: "matched", match: { ...best, confidence: "fuzzy" } };
}

export interface ChaseBrowserSyncMatch {
  productKey: string;
  creditFamilyKey: string;
  sourceCreditKey: string;
}

const CANONICAL_CHASE_BENEFIT_TITLES: Readonly<Record<string, readonly string[]>> = {
  "chase-sapphire-preferred:hotel": [
    "$100 Annual Hotel Credit (Booked through Chase Travel)",
    "$100 Annual Chase Travel Hotel Credit",
    "$100 Annual Hotel Credit",
    "Annual Chase Travel Hotel Credit",
  ],
  "chase-sapphire-preferred:doordash": [
    "$10 Monthly DoorDash Credit",
    "Monthly DoorDash Promo Credit",
    "DoorDash Non-Restaurant Credit",
  ],
  "chase-sapphire-preferred:global-entry": [
    "$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)",
    "Global Entry, TSA PreCheck, or NEXUS Fee Credit",
  ],
  "chase-sapphire-reserve:travel": [
    "$300 Annual Travel Credit",
    "Annual Travel Credit",
    "$300 Travel Credit",
  ],
  "chase-sapphire-reserve:fine-dining": [
    "$150 Semi-Annual Fine Dining Credit (Select Restaurants — Jan-Jun)",
    "$150 Semi-Annual Fine Dining Credit (Select Restaurants - Jul-Dec)",
    "$300 Annual Dining Credit",
    "$150 Semi-Annual Dining Credit",
    "Sapphire Reserve Exclusive Tables Dining Credit",
    "Fine Dining Credit",
  ],
  "chase-sapphire-reserve:the-edit": [
    "$250 The Edit Credit (up to 2 prepaid bookings annually)",
    "$500 The Edit by Chase Travel Credit",
    "$250 The Edit Credit",
    "The Edit Hotel Credit",
  ],
  "chase-sapphire-reserve:chase-travel-hotel": [
    "$250 Select Chase Travel Hotel Credit (through 12/31/2026)",
    "$250 Select Chase Travel Hotel Credit",
    "Select Chase Travel Hotel Credit",
  ],
  "chase-sapphire-reserve:stubhub": [
    "$150 Semi-Annual StubHub Credit (Event Tickets - Jan-Jun)",
    "$150 Semi-Annual StubHub Credit (Event Tickets - Jul-Dec)",
    "$300 StubHub Credit",
    "$150 StubHub Credit",
    "StubHub & viagogo Event Ticket Credit",
  ],
  "chase-sapphire-reserve:doordash": [
    "$35 Monthly DoorDash Promos ($15 general + two $10 non-restaurant; DashPass required)",
    "$25 Monthly DoorDash Promos",
    "$35 Monthly DoorDash Credit",
    "Monthly DoorDash Promo Credits",
  ],
  "chase-sapphire-reserve:lyft": [
    "$10 Monthly Lyft Credit",
    "Monthly Lyft In-App Credit",
    "Lyft Credit",
  ],
  "chase-sapphire-reserve:apple-subscriptions": [
    "$20.83 Monthly Apple Subscriptions (TV+ and Music)",
    "Apple TV+ and Apple Music Credit",
    "Monthly Apple Subscriptions Credit",
  ],
  "chase-sapphire-reserve:peloton": [
    "$10 Monthly Peloton Credit",
    "Peloton Membership Credit",
  ],
  "chase-sapphire-reserve:global-entry": [
    "$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)",
    "Global Entry, TSA PreCheck, or NEXUS Fee Credit",
  ],
  "sapphire-reserve-for-business:travel": [
    "$300 Annual Travel Credit",
    "Annual Travel Credit",
  ],
  "sapphire-reserve-for-business:chase-travel-hotel": [
    "$250 Select Chase Travel Hotel Credit (prepaid 2+ nights; through 12/31/2026)",
    "$250 Select Chase Travel Hotel Credit",
  ],
  "sapphire-reserve-for-business:the-edit": [
    "$500 Annual The Edit Credit (prepaid 2+ nights; up to $250 per transaction)",
    "$500 The Edit Credit",
    "The Edit by Chase Travel Credit",
  ],
  "sapphire-reserve-for-business:global-entry": [
    "$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)",
    "Global Entry, TSA PreCheck, or NEXUS Fee Credit",
  ],
  "sapphire-reserve-for-business:google-workspace": [
    "$200 Annual Google Workspace Credit (direct purchases; through 12/31/2027)",
    "$200 Google Workspace Credit",
    "Google Workspace Credit",
  ],
  "sapphire-reserve-for-business:ziprecruiter": [
    "$200 ZipRecruiter Credit (Jan-Jun; through 12/31/2027)",
    "$200 ZipRecruiter Credit (Jul-Dec; through 12/31/2027)",
    "$200 ZipRecruiter Credit",
    "$400 ZipRecruiter Credit",
  ],
  "sapphire-reserve-for-business:lyft": [
    "$10 Monthly Lyft Credit (through 9/30/2027)",
    "$10 Monthly Lyft Credit",
  ],
  "sapphire-reserve-for-business:doordash": [
    "$25 Monthly DoorDash Promos ($5 restaurant + two $10 non-restaurant; DashPass required; through 12/31/2027)",
    "$25 Monthly DoorDash Promos",
    "Monthly DoorDash Credit",
  ],
  "sapphire-reserve-for-business:curated-gift-card": [
    "$50 Curated Gift Card Credit (direct purchases at giftcards.com/reservebusiness; Jan-Jun; through 10/31/2028)",
    "$50 Curated Gift Card Credit (direct purchases at giftcards.com/reservebusiness; Jul-Dec; through 10/31/2028)",
    "$50 Curated Gift Card Credit",
    "Curated Gift Card Credit",
  ],
  "the-ritz-carlton-credit-card:travel": [
    "$300 Annual Travel Credit",
    "Annual Airline Travel Credit",
    "$300 Airline Incidental Credit",
  ],
  "the-ritz-carlton-credit-card:hotel": [
    "$100 Hotel Credit (The Ritz-Carlton and St. Regis hotels)",
    "$100 Ritz-Carlton & St. Regis Hotel Credit",
    "$100 Property Credit",
  ],
  "the-ritz-carlton-credit-card:global-entry": [
    "Global Entry/TSA PreCheck Credit (every 4 years)",
    "$120 Global Entry or TSA PreCheck Credit",
  ],
  "chase-freedom-flex:quarterly-5-percent": [
    "Activate 5% Quarterly Categories (up to $1,500 spend)",
    "5% Quarterly Bonus Categories",
    "5% Cash Back Quarterly Categories",
    "Quarterly 5% Bonus Tracker",
  ],
  "chase-united-explorer-card:united-hotels": ["$50 United Hotels credit", "$100 United Hotels Credit"],
  "chase-united-explorer-card:rideshare": ["$5 Monthly rideshare credit", "Monthly Rideshare Credit"],
  "chase-united-explorer-card:avis-budget": ["$50 Avis/Budget car rental credit", "Avis or Budget Car Rental Credit"],
  "chase-united-explorer-card:jsx": ["$100 JSX credit", "JSX Flight Credit"],
  "chase-united-explorer-card:instacart": ["$10 Monthly Instacart credit", "Monthly Instacart Credit"],
  "chase-united-quest-card:united-purchase": ["$125 annual United purchase credit", "$125 United Purchase Credit"],
  "chase-united-quest-card:renowned-hotels": ["$150 Renowned Hotels credit", "Renowned Hotels and Resorts Credit"],
  "chase-united-quest-card:rideshare": ["$8 Monthly rideshare credit", "Monthly Rideshare Credit"],
  "chase-united-quest-card:avis-budget": ["$50 Avis/Budget car rental credit", "Avis or Budget Car Rental Credit"],
  "chase-united-quest-card:jsx": ["$100 JSX credit", "JSX Flight Credit"],
  "chase-united-quest-card:instacart": ["$15 Monthly Instacart credit", "Monthly Instacart Credit"],
  "chase-united-business-card:united-travel": ["$100 United travel credit", "$100 United Travel Credit"],
  "chase-united-business-card:united-hotels": ["$50 United Hotels credit", "$100 United Hotels Credit"],
  "chase-united-business-card:rideshare": ["$5 Monthly rideshare credit", "Monthly Rideshare Credit"],
  "chase-united-business-card:avis-budget": ["$50 Avis/Budget car rental credit", "Avis or Budget Car Rental Credit"],
  "chase-united-business-card:jsx": ["$100 JSX credit", "JSX Flight Credit"],
  "chase-united-business-card:instacart": ["$10 Monthly Instacart credit", "Monthly Instacart Credit"],
  "chase-united-business-card:farelock": ["$25 FareLock credit", "United FareLock Credit"],
  "chase-southwest-rapid-rewards-plus-card:earlybird-check-in": ["Two EarlyBird Check-In credits per year", "2 EarlyBird Check-In Credits"],
  "southwest-rapid-rewards-priority-credit-card:southwest-travel": ["$75 Southwest annual travel credit", "$75 Southwest Travel Credit"],
  "southwest-rapid-rewards-priority-credit-card:upgraded-boardings": ["4 Upgraded Boardings per year", "Upgraded Boardings Credit"],
  "southwest-rapid-rewards-premier-credit-card:earlybird-check-in": ["2 EarlyBird Check-In credits per year", "Two EarlyBird Check-In Credits"],
  "southwest-rapid-rewards-performance-business-card:global-entry": [
    "$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)",
    "Global Entry or TSA PreCheck Credit",
  ],
};

const SOURCE_REQUIRED_TOKEN_OVERRIDES: Readonly<Record<string, readonly (readonly string[])[]>> = {
  "chase-sapphire-preferred:hotel": [["hotel"]],
  "chase-sapphire-preferred:global-entry": [["global", "precheck", "nexus"]],
  "chase-sapphire-reserve:travel": [["travel"], ["credit"]],
  "chase-sapphire-reserve:fine-dining": [["dining", "restaurants", "tables"]],
  "chase-sapphire-reserve:the-edit": [["edit"]],
  "chase-sapphire-reserve:chase-travel-hotel": [["select", "chase"], ["hotel"]],
  "chase-sapphire-reserve:stubhub": [["stubhub", "viagogo"]],
  "chase-sapphire-reserve:apple-subscriptions": [["apple"], ["subscriptions", "tv", "music"]],
  "chase-sapphire-reserve:global-entry": [["global", "precheck", "nexus"]],
  "sapphire-reserve-for-business:travel": [["travel"], ["credit"]],
  "sapphire-reserve-for-business:chase-travel-hotel": [["select", "chase"], ["hotel"]],
  "sapphire-reserve-for-business:the-edit": [["edit"]],
  "sapphire-reserve-for-business:global-entry": [["global", "precheck", "nexus"]],
  "sapphire-reserve-for-business:google-workspace": [["google"], ["workspace"]],
  "sapphire-reserve-for-business:curated-gift-card": [["gift", "giftcards"]],
  "the-ritz-carlton-credit-card:travel": [["travel", "airline"], ["credit"]],
  "the-ritz-carlton-credit-card:hotel": [["hotel", "property"], ["credit", "ritz", "regis"]],
  "the-ritz-carlton-credit-card:global-entry": [["global", "precheck", "nexus"]],
  "chase-freedom-flex:quarterly-5-percent": [["5"], ["quarterly", "categories", "bonus"]],
  "chase-united-explorer-card:avis-budget": [["avis", "budget"]],
  "chase-united-quest-card:united-purchase": [["united"], ["purchase"]],
  "chase-united-quest-card:renowned-hotels": [["renowned"], ["hotels", "hotel"]],
  "chase-united-quest-card:avis-budget": [["avis", "budget"]],
  "chase-united-business-card:united-travel": [["united"], ["travel"]],
  "chase-united-business-card:avis-budget": [["avis", "budget"]],
  "chase-southwest-rapid-rewards-plus-card:earlybird-check-in": [["earlybird"]],
  "southwest-rapid-rewards-priority-credit-card:southwest-travel": [["southwest"], ["travel"]],
  "southwest-rapid-rewards-priority-credit-card:upgraded-boardings": [["upgraded"], ["boardings", "boarding"]],
  "southwest-rapid-rewards-premier-credit-card:earlybird-check-in": [["earlybird"]],
  "southwest-rapid-rewards-performance-business-card:global-entry": [["global", "precheck", "nexus"]],
};

const SOURCE_FORBIDDEN_TOKEN_OVERRIDES: Readonly<Record<string, readonly (readonly string[])[]>> = {
  "chase-sapphire-reserve:travel": [["hotel"], ["edit"], ["global", "entry"], ["precheck"]],
  "chase-sapphire-reserve:chase-travel-hotel": [["edit"]],
  "chase-sapphire-reserve:the-edit": [["select", "hotel"]],
  "sapphire-reserve-for-business:travel": [["hotel"], ["edit"], ["global", "entry"], ["precheck"]],
  "sapphire-reserve-for-business:chase-travel-hotel": [["edit"]],
  "sapphire-reserve-for-business:the-edit": [["select", "hotel"]],
  "the-ritz-carlton-credit-card:travel": [["hotel"], ["regis"], ["global", "entry"], ["precheck"]],
  "the-ritz-carlton-credit-card:hotel": [["airline"], ["incidental"]],
  "chase-united-business-card:united-travel": [["hotels", "hotel"]],
};

function defaultRequiredTokenGroups(sourceCreditKey: string): readonly (readonly string[])[] {
  const family = sourceCreditKey.slice(sourceCreditKey.lastIndexOf(":") + 1);
  return family.split("-").map((token) => [token]);
}

export const BROWSER_CHASE_SOURCE_CREDIT_DESCRIPTORS: readonly ChaseSourceCreditPolicy[] = (() => {
  const grouped = new Map<string, {
    productKey: string;
    sourceCreditKey: string;
    creditFamilyKey: string;
    aliases: Set<string>;
    periods: Set<ChasePeriodKey>;
  }>();
  for (const [cardName, product] of Object.entries(CHASE_CATALOG_IDENTITY_REGISTRY)) {
    void (cardName as ChaseCatalogCardName);
    for (const identity of product.benefits) {
      if (identity.sourceSemantics !== "usage" || !identity.sourceCreditKey) continue;
      const existing = grouped.get(identity.sourceCreditKey) ?? {
        productKey: product.productKey,
        sourceCreditKey: identity.sourceCreditKey,
        creditFamilyKey: identity.creditFamilyKey,
        aliases: new Set<string>(),
        periods: new Set<ChasePeriodKey>(),
      };
      (CANONICAL_CHASE_BENEFIT_TITLES[identity.sourceCreditKey] ?? []).forEach((alias) => existing.aliases.add(alias));
      existing.periods.add(identity.periodKey);
      grouped.set(identity.sourceCreditKey, existing);
    }
  }
  return Array.from(grouped.values()).map((descriptor) => ({
    productKey: descriptor.productKey,
    sourceCreditKey: descriptor.sourceCreditKey,
    creditFamilyKey: descriptor.creditFamilyKey,
    exactAliases: Array.from(descriptor.aliases),
    requiredTokenGroups: SOURCE_REQUIRED_TOKEN_OVERRIDES[descriptor.sourceCreditKey]
      ?? defaultRequiredTokenGroups(descriptor.sourceCreditKey),
    forbiddenTokenGroups: [
      ...GENERIC_FORBIDDEN_CHASE_CREDIT_TOKEN_GROUPS,
      ...(SOURCE_FORBIDDEN_TOKEN_OVERRIDES[descriptor.sourceCreditKey] ?? []),
    ],
    compatiblePeriodKeys: Array.from(descriptor.periods),
    amountConstraint: { currency: "USD", minimumUsd: 0 },
  }));
})();

export function matchChaseBrowserSyncCredit(
  productName: string,
  trackerTitle: string,
  evidence: ChaseSourceCreditEvidence = {},
): ChaseBrowserSyncMatch | null {
  return createChaseBrowserCreditMatcher(productName)(trackerTitle, evidence);
}

export function createChaseBrowserCreditMatcher(productName: string) {
  const product = resolveChaseBrowserProduct(productName);
  const descriptors = product.disposition === "matched"
    ? BROWSER_CHASE_SOURCE_CREDIT_DESCRIPTORS.filter((descriptor) => descriptor.productKey === product.match.productKey)
    : [];
  return (trackerTitle: string, evidence: ChaseSourceCreditEvidence = {}): ChaseBrowserSyncMatch | null => {
    if (product.disposition !== "matched") return null;
    const resolved = selectMatchingChasePolicy(descriptors, trackerTitle, evidence);
    if (!resolved) return null;
    return {
      productKey: product.match.productKey,
      creditFamilyKey: resolved.creditFamilyKey,
      sourceCreditKey: resolved.sourceCreditKey,
    };
  };
}
