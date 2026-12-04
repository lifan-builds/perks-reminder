// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { ChasePeriodKey } from "@/lib/chase-catalog/catalog-registry";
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

interface ServerChaseProductDescriptor {
  productKey: string;
  aliases: readonly string[];
}

// Deliberately enumerated separately from the browser projection registry so
// browser claims never expand server authority.
export const SERVER_CHASE_PRODUCTS: readonly ServerChaseProductDescriptor[] = [
  {
    productKey: "chase-sapphire-preferred",
    aliases: ["Chase Sapphire Preferred", "Chase Sapphire Preferred®", "Chase Sapphire Preferred Card", "Sapphire Preferred", "Sapphire Preferred®"],
  },
  {
    productKey: "chase-sapphire-reserve",
    aliases: ["Chase Sapphire Reserve", "Chase Sapphire Reserve®", "Chase Sapphire Reserve Card", "Sapphire Reserve", "Sapphire Reserve®"],
  },
  {
    productKey: "sapphire-reserve-for-business",
    aliases: ["Sapphire Reserve for Business", "Sapphire Reserve for Business℠", "Chase Sapphire Reserve for Business", "Ink Sapphire Reserve"],
  },
  {
    productKey: "the-ritz-carlton-credit-card",
    aliases: ["The Ritz-Carlton Credit Card", "The Ritz-Carlton™ Credit Card", "Ritz-Carlton Credit Card", "Chase Ritz-Carlton Credit Card"],
  },
  {
    productKey: "chase-freedom-flex",
    aliases: ["Chase Freedom Flex", "Chase Freedom Flex℠", "Chase Freedom Flex®", "Freedom Flex", "Chase Freedom", "Chase Freedom®"],
  },
  {
    productKey: "chase-ink-business-preferred",
    aliases: ["Chase Ink Business Preferred", "Chase Ink Business Preferred®", "Ink Business Preferred", "Ink Business Preferred®", "Ink Business Preferred Credit Card"],
  },
  {
    productKey: "chase-united-explorer-card",
    aliases: ["Chase United Explorer Card", "United Explorer Card", "United℠ Explorer Card", "United Explorer"],
  },
  {
    productKey: "chase-united-quest-card",
    aliases: ["Chase United Quest Card", "United Quest Card", "United Quest℠ Card", "United Quest"],
  },
  {
    productKey: "chase-united-business-card",
    aliases: ["Chase United Business Card", "United Business Card", "United℠ Business Card"],
  },
  {
    productKey: "chase-southwest-rapid-rewards-plus-card",
    aliases: ["Chase Southwest Rapid Rewards Plus Card", "Southwest Rapid Rewards Plus Credit Card", "Southwest Rapid Rewards® Plus Credit Card", "Southwest Plus Card"],
  },
  {
    productKey: "southwest-rapid-rewards-priority-credit-card",
    aliases: ["Southwest Rapid Rewards Priority Credit Card", "Southwest Rapid Rewards® Priority Credit Card", "Chase Southwest Rapid Rewards Priority Card", "Southwest Priority Card"],
  },
  {
    productKey: "southwest-rapid-rewards-premier-credit-card",
    aliases: ["Southwest Rapid Rewards Premier Credit Card", "Southwest Rapid Rewards® Premier Credit Card", "Chase Southwest Rapid Rewards Premier Card", "Southwest Premier Card"],
  },
  {
    productKey: "southwest-rapid-rewards-performance-business-card",
    aliases: ["Southwest Rapid Rewards Performance Business Card", "Southwest Rapid Rewards® Performance Business Credit Card", "Chase Southwest Performance Business Card"],
  },
];

const SERVER_COMPATIBLE_PERIODS: Readonly<Record<string, readonly ChasePeriodKey[]>> = {
  "chase-sapphire-preferred:hotel": ["card-anniversary-year"],
  "chase-sapphire-preferred:doordash": ["calendar-month"],
  "chase-sapphire-preferred:global-entry": ["card-anniversary-quadrennial"],
  "chase-sapphire-reserve:travel": ["card-anniversary-year"],
  "chase-sapphire-reserve:fine-dining": ["calendar-half-h1", "calendar-half-h2"],
  "chase-sapphire-reserve:the-edit": ["card-anniversary-year"],
  "chase-sapphire-reserve:chase-travel-hotel": ["calendar-year"],
  "chase-sapphire-reserve:stubhub": ["calendar-half-h1", "calendar-half-h2"],
  "chase-sapphire-reserve:doordash": ["calendar-month"],
  "chase-sapphire-reserve:lyft": ["calendar-month"],
  "chase-sapphire-reserve:apple-subscriptions": ["calendar-month"],
  "chase-sapphire-reserve:peloton": ["calendar-month"],
  "chase-sapphire-reserve:global-entry": ["card-anniversary-quadrennial"],
  "sapphire-reserve-for-business:travel": ["card-anniversary-year"],
  "sapphire-reserve-for-business:chase-travel-hotel": ["calendar-year"],
  "sapphire-reserve-for-business:the-edit": ["calendar-year"],
  "sapphire-reserve-for-business:global-entry": ["card-anniversary-quadrennial"],
  "sapphire-reserve-for-business:google-workspace": ["calendar-year"],
  "sapphire-reserve-for-business:ziprecruiter": ["calendar-half-h1", "calendar-half-h2"],
  "sapphire-reserve-for-business:lyft": ["calendar-month"],
  "sapphire-reserve-for-business:doordash": ["calendar-month"],
  "sapphire-reserve-for-business:curated-gift-card": ["calendar-half-h1", "calendar-half-h2"],
  "the-ritz-carlton-credit-card:travel": ["card-anniversary-year"],
  "the-ritz-carlton-credit-card:hotel": ["card-anniversary-year"],
  "the-ritz-carlton-credit-card:global-entry": ["card-anniversary-quadrennial"],
  "chase-freedom-flex:quarterly-5-percent": ["calendar-quarter"],
  "chase-united-explorer-card:united-hotels": ["card-anniversary-year"],
  "chase-united-explorer-card:rideshare": ["calendar-month"],
  "chase-united-explorer-card:avis-budget": ["card-anniversary-year"],
  "chase-united-explorer-card:jsx": ["card-anniversary-year"],
  "chase-united-explorer-card:instacart": ["calendar-month"],
  "chase-united-quest-card:united-purchase": ["card-anniversary-year"],
  "chase-united-quest-card:renowned-hotels": ["card-anniversary-year"],
  "chase-united-quest-card:rideshare": ["calendar-month"],
  "chase-united-quest-card:avis-budget": ["card-anniversary-year"],
  "chase-united-quest-card:jsx": ["card-anniversary-year"],
  "chase-united-quest-card:instacart": ["calendar-month"],
  "chase-united-business-card:united-travel": ["card-anniversary-year"],
  "chase-united-business-card:united-hotels": ["card-anniversary-year"],
  "chase-united-business-card:rideshare": ["calendar-month"],
  "chase-united-business-card:avis-budget": ["card-anniversary-year"],
  "chase-united-business-card:jsx": ["card-anniversary-year"],
  "chase-united-business-card:instacart": ["calendar-month"],
  "chase-united-business-card:farelock": ["card-anniversary-year"],
  "chase-southwest-rapid-rewards-plus-card:earlybird-check-in": ["card-anniversary-year"],
  "southwest-rapid-rewards-priority-credit-card:southwest-travel": ["card-anniversary-year"],
  "southwest-rapid-rewards-priority-credit-card:upgraded-boardings": ["card-anniversary-year"],
  "southwest-rapid-rewards-premier-credit-card:earlybird-check-in": ["card-anniversary-year"],
  "southwest-rapid-rewards-performance-business-card:global-entry": ["card-anniversary-quadrennial"],
};

const SERVER_FORBIDDEN_TOKEN_OVERRIDES: Readonly<Record<string, readonly (readonly string[])[]>> = {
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

export interface ServerChaseCreditDescriptor extends ChaseSourceCreditPolicy {
  aliases: readonly string[];
}

function credit(
  productKey: string,
  family: string,
  requiredTokenGroups: readonly (readonly string[])[],
  aliases: readonly string[] = [],
): ServerChaseCreditDescriptor {
  const sourceCreditKey = `${productKey}:${family}`;
  const compatiblePeriodKeys = SERVER_COMPATIBLE_PERIODS[sourceCreditKey];
  if (!compatiblePeriodKeys) throw new Error(`Missing server Chase period policy for ${sourceCreditKey}.`);
  const exactAliases = aliases.length ? aliases : [`${family.replace(/-/g, " ")} credit`];
  return {
    productKey,
    sourceCreditKey,
    creditFamilyKey: sourceCreditKey,
    aliases: exactAliases,
    exactAliases,
    requiredTokenGroups,
    forbiddenTokenGroups: [
      ...GENERIC_FORBIDDEN_CHASE_CREDIT_TOKEN_GROUPS,
      ...(SERVER_FORBIDDEN_TOKEN_OVERRIDES[sourceCreditKey] ?? []),
    ],
    compatiblePeriodKeys,
  };
}

export const SERVER_CHASE_SOURCE_CREDITS: readonly ServerChaseCreditDescriptor[] = [
  credit("chase-sapphire-preferred", "hotel", [["hotel"]], ["$100 Annual Hotel Credit (Booked through Chase Travel)", "$100 Annual Chase Travel Hotel Credit", "$100 Annual Hotel Credit"]),
  credit("chase-sapphire-preferred", "doordash", [["doordash"]], ["$10 Monthly DoorDash Credit", "Monthly DoorDash Promo Credit"]),
  credit("chase-sapphire-preferred", "global-entry", [["global", "precheck", "nexus"]], ["$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)"]),
  credit("chase-sapphire-reserve", "travel", [["travel"], ["credit"]], ["$300 Annual Travel Credit", "Annual Travel Credit"]),
  credit("chase-sapphire-reserve", "fine-dining", [["dining", "restaurants", "tables"]], ["$150 Semi-Annual Fine Dining Credit", "Fine Dining Credit", "Sapphire Reserve Exclusive Tables Dining Credit"]),
  credit("chase-sapphire-reserve", "the-edit", [["edit"]], ["$250 The Edit Credit (up to 2 prepaid bookings annually)", "$250 The Edit Credit", "$500 The Edit by Chase Travel Credit"]),
  credit("chase-sapphire-reserve", "chase-travel-hotel", [["select", "chase"], ["hotel"]], ["$250 Select Chase Travel Hotel Credit (through 12/31/2026)", "$250 Select Chase Travel Hotel Credit"]),
  credit("chase-sapphire-reserve", "stubhub", [["stubhub", "viagogo"]], ["$150 Semi-Annual StubHub Credit", "$150 StubHub Credit", "$300 StubHub Credit"]),
  credit("chase-sapphire-reserve", "doordash", [["doordash"]], ["$35 Monthly DoorDash Promos", "$25 Monthly DoorDash Promos"]),
  credit("chase-sapphire-reserve", "lyft", [["lyft"]], ["$10 Monthly Lyft Credit", "Lyft Credit"]),
  credit("chase-sapphire-reserve", "apple-subscriptions", [["apple"], ["subscriptions", "tv", "music"]], ["$20.83 Monthly Apple Subscriptions (TV+ and Music)", "Apple TV+ and Apple Music Credit"]),
  credit("chase-sapphire-reserve", "peloton", [["peloton"]], ["$10 Monthly Peloton Credit", "Peloton Membership Credit"]),
  credit("chase-sapphire-reserve", "global-entry", [["global", "precheck", "nexus"]], ["$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)"]),
  credit("sapphire-reserve-for-business", "travel", [["travel"], ["credit"]], ["$300 Annual Travel Credit", "Annual Travel Credit"]),
  credit("sapphire-reserve-for-business", "chase-travel-hotel", [["select", "chase"], ["hotel"]], ["$250 Select Chase Travel Hotel Credit"]),
  credit("sapphire-reserve-for-business", "the-edit", [["edit"]], ["$500 Annual The Edit Credit", "$500 The Edit Credit"]),
  credit("sapphire-reserve-for-business", "global-entry", [["global", "precheck", "nexus"]], ["$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)"]),
  credit("sapphire-reserve-for-business", "google-workspace", [["google"], ["workspace"]], ["$200 Google Workspace Credit"]),
  credit("sapphire-reserve-for-business", "ziprecruiter", [["ziprecruiter"]], ["$200 ZipRecruiter Credit"]),
  credit("sapphire-reserve-for-business", "lyft", [["lyft"]], ["$10 Monthly Lyft Credit"]),
  credit("sapphire-reserve-for-business", "doordash", [["doordash"]], ["$25 Monthly DoorDash Promos"]),
  credit("sapphire-reserve-for-business", "curated-gift-card", [["gift", "giftcards"]], ["$50 Curated Gift Card Credit"]),
  credit("the-ritz-carlton-credit-card", "travel", [["travel", "airline"], ["credit"]], ["$300 Annual Travel Credit", "Annual Airline Travel Credit"]),
  credit("the-ritz-carlton-credit-card", "hotel", [["hotel", "property"], ["credit", "ritz", "regis"]], ["$100 Hotel Credit (The Ritz-Carlton and St. Regis hotels)", "$100 Ritz-Carlton & St. Regis Hotel Credit"]),
  credit("the-ritz-carlton-credit-card", "global-entry", [["global", "precheck", "nexus"]], ["Global Entry/TSA PreCheck Credit (every 4 years)"]),
  credit("chase-freedom-flex", "quarterly-5-percent", [["5"], ["quarterly", "categories", "bonus"]], ["Activate 5% Quarterly Categories (up to $1,500 spend)", "5% Quarterly Bonus Categories"]),
  credit("chase-united-explorer-card", "united-hotels", [["united"], ["hotels", "hotel"]], ["$50 United Hotels credit"]),
  credit("chase-united-explorer-card", "rideshare", [["rideshare"]], ["$5 Monthly rideshare credit"]),
  credit("chase-united-explorer-card", "avis-budget", [["avis", "budget"]], ["$50 Avis/Budget car rental credit"]),
  credit("chase-united-explorer-card", "jsx", [["jsx"]], ["$100 JSX credit"]),
  credit("chase-united-explorer-card", "instacart", [["instacart"]], ["$10 Monthly Instacart credit"]),
  credit("chase-united-quest-card", "united-purchase", [["united"], ["purchase"]], ["$125 annual United purchase credit"]),
  credit("chase-united-quest-card", "renowned-hotels", [["renowned"], ["hotels", "hotel"]], ["$150 Renowned Hotels credit"]),
  credit("chase-united-quest-card", "rideshare", [["rideshare"]], ["$8 Monthly rideshare credit"]),
  credit("chase-united-quest-card", "avis-budget", [["avis", "budget"]], ["$50 Avis/Budget car rental credit"]),
  credit("chase-united-quest-card", "jsx", [["jsx"]], ["$100 JSX credit"]),
  credit("chase-united-quest-card", "instacart", [["instacart"]], ["$15 Monthly Instacart credit"]),
  credit("chase-united-business-card", "united-travel", [["united"], ["travel"]], ["$100 United travel credit"]),
  credit("chase-united-business-card", "united-hotels", [["united"], ["hotels", "hotel"]], ["$50 United Hotels credit"]),
  credit("chase-united-business-card", "rideshare", [["rideshare"]], ["$5 Monthly rideshare credit"]),
  credit("chase-united-business-card", "avis-budget", [["avis", "budget"]], ["$50 Avis/Budget car rental credit"]),
  credit("chase-united-business-card", "jsx", [["jsx"]], ["$100 JSX credit"]),
  credit("chase-united-business-card", "instacart", [["instacart"]], ["$10 Monthly Instacart credit"]),
  credit("chase-united-business-card", "farelock", [["farelock"]], ["$25 FareLock credit"]),
  credit("chase-southwest-rapid-rewards-plus-card", "earlybird-check-in", [["earlybird"]], ["Two EarlyBird Check-In credits per year"]),
  credit("southwest-rapid-rewards-priority-credit-card", "southwest-travel", [["southwest"], ["travel"]], ["$75 Southwest annual travel credit"]),
  credit("southwest-rapid-rewards-priority-credit-card", "upgraded-boardings", [["upgraded"], ["boardings", "boarding"]], ["4 Upgraded Boardings per year"]),
  credit("southwest-rapid-rewards-premier-credit-card", "earlybird-check-in", [["earlybird"]], ["2 EarlyBird Check-In credits per year"]),
  credit("southwest-rapid-rewards-performance-business-card", "global-entry", [["global", "precheck", "nexus"]], ["$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)"]),
];

export function resolveServerChaseProduct(productName: string): string | null {
  const normalized = normalizeChaseSelectionText(productName);
  const exact = SERVER_CHASE_PRODUCTS.find((product) =>
    product.aliases.some((alias) => normalizeChaseSelectionText(alias) === normalized),
  );
  if (exact) return exact.productKey;
  const candidates = SERVER_CHASE_PRODUCTS.flatMap((product) => {
    const canonical = product.aliases[0];
    return hasHardChaseProductConflict(productName, canonical)
      ? []
      : [{ productKey: product.productKey, score: weightedChaseProductTokenScore(productName, canonical) }];
  }).sort((left, right) => right.score - left.score || left.productKey.localeCompare(right.productKey));
  if (!candidates.length || evaluateChaseProductScores(candidates[0].score, candidates[1]?.score ?? 0) !== "accepted") {
    return null;
  }
  return candidates[0].productKey;
}

export function resolveServerChaseCredit(
  productKey: string,
  providerTitle: string,
  evidence: ChaseSourceCreditEvidence = {},
): ServerChaseCreditDescriptor | null {
  return selectMatchingChasePolicy(
    SERVER_CHASE_SOURCE_CREDITS.filter((descriptor) => descriptor.productKey === productKey),
    providerTitle,
    evidence,
  );
}
