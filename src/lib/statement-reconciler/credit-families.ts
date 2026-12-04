// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

export interface CreditFamilyRule {
  id: string;
  label: string;
  statementPattern: RegExp;
  benefitPattern: RegExp;
  issuerHint?: string;
  /** Allows small sales-tax overage on membership statement credits (e.g. Walmart+ $12.95 + tax). */
  allowSalesTaxOverage?: boolean;
}

export const CREDIT_FAMILY_RULES: readonly CreditFamilyRule[] = [
  {
    id: 'saks',
    label: 'Saks Fifth Avenue credit',
    statementPattern: /\bsaks\b/i,
    benefitPattern: /\bsaks\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'lululemon',
    label: 'Lululemon credit',
    statementPattern: /\blululemon\b/i,
    benefitPattern: /\blululemon\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'dunkin',
    label: 'Dunkin credit',
    statementPattern: /\bdunkin\b/i,
    benefitPattern: /\bdunkin\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'resy',
    label: 'Resy dining credit',
    statementPattern: /\bresy\b/i,
    benefitPattern: /\bresy\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'digital-entertainment',
    label: 'Digital Entertainment credit',
    statementPattern:
      /\b(?:digital\s+entertainment|(?:disney\s*\+?|hulu|espn\s*\+?|peacock|nytimes|new\s+york\s+times|wsj|wall\s+street\s+journal|youtube)\s*(?:credit|rebate)?)\b/i,
    benefitPattern: /\bdigital\s+entertainment\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'walmart-plus',
    label: 'Walmart+ membership credit',
    statementPattern: /\bwalmart(?:\s*\+|\s+plus\b)/i,
    benefitPattern: /\bwalmart(?:\s*\+|\s+plus\b)/i,
    issuerHint: 'American Express',
    allowSalesTaxOverage: true,
  },
  {
    id: 'uber-one',
    label: 'Uber One membership credit',
    statementPattern: /\buber\s+one\b/i,
    benefitPattern: /\buber\s+one\b/i,
    allowSalesTaxOverage: true,
  },
  {
    id: 'clear',
    label: 'CLEAR+ membership credit',
    statementPattern: /\bclear(?:\s*\+|\s+plus\b|me\.com\b|\s+membership\b|\s+credit\b)/i,
    benefitPattern: /\bclear(?:\s*\+|\s+plus\b|\b)/i,
    issuerHint: 'American Express',
  },
  {
    id: 'equinox',
    label: 'Equinox credit',
    statementPattern: /\bequinox\b/i,
    benefitPattern: /\bequinox\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'oura',
    label: 'Oura Ring credit',
    statementPattern: /\boura\b/i,
    benefitPattern: /\boura\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'dell',
    label: 'Dell Technologies credit',
    statementPattern: /\bdell\b/i,
    benefitPattern: /\bdell\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'adobe',
    label: 'Adobe credit',
    statementPattern: /\badobe\b/i,
    benefitPattern: /\badobe\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'indeed',
    label: 'Indeed credit',
    statementPattern: /\bindeed\b/i,
    benefitPattern: /\bindeed\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'wireless',
    label: 'Wireless bill credit',
    statementPattern: /\bwireless\b/i,
    benefitPattern: /\bwireless\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT / OpenAI credit',
    statementPattern: /\b(?:chatgpt|openai)\b/i,
    benefitPattern: /\b(?:chatgpt|openai)\b/i,
  },
  {
    id: 'flexible-business',
    label: 'Flexible Business credit',
    statementPattern: /\b(?:flexible\s+business|fedex.*credit|office\s+supply.*credit)\b/i,
    benefitPattern: /\bflexible\s+business\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'one-ap',
    label: 'One AP statement credit',
    statementPattern: /\bone\s+ap\b/i,
    benefitPattern: /\bone\s+ap\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'fhr-hotel',
    label: 'Amex FHR / THC hotel credit',
    statementPattern:
      /\b(?:platinum\s+hotel|fine\s+hotels|fhr|hotel\s+collection|amex\s+hotel\s+credit)\b/i,
    benefitPattern: /\b(?:fhr|thc|semi-annual\s+hotel\s+credit)\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'the-edit',
    label: 'Chase The Edit hotel credit',
    statementPattern: /\bthe\s+edit\b/i,
    benefitPattern: /\bthe\s+edit\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'hilton',
    label: 'Hilton credit',
    statementPattern: /\bhilton\b/i,
    benefitPattern: /\bhilton\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'delta-stays',
    label: 'Delta Stays credit',
    statementPattern: /\bdelta\s+stays\b/i,
    benefitPattern: /\bdelta\s+stays\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'stubhub',
    label: 'StubHub credit',
    statementPattern: /\bstubhub\b/i,
    benefitPattern: /\bstubhub\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'doordash',
    label: 'DoorDash credit',
    statementPattern: /\bdoordash\b/i,
    benefitPattern: /\bdoordash\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'instacart',
    label: 'Instacart credit',
    statementPattern: /\binstacart\b/i,
    benefitPattern: /\binstacart\b/i,
  },
  {
    id: 'lyft',
    label: 'Lyft / rideshare credit',
    statementPattern: /\blyft\b/i,
    benefitPattern: /\b(?:lyft|rideshare)\b/i,
  },
  {
    id: 'rideshare',
    label: 'Rideshare credit',
    statementPattern: /\brideshare\b/i,
    benefitPattern: /\brideshare\b/i,
  },
  {
    id: 'blacklane',
    label: 'Blacklane credit',
    statementPattern: /\bblacklane\b/i,
    benefitPattern: /\bblacklane\b/i,
    issuerHint: 'Citi',
  },
  {
    id: 'splurge',
    label: 'Splurge credit',
    statementPattern: /\bsplurge\b/i,
    benefitPattern: /\bsplurge\b/i,
    issuerHint: 'Citi',
  },
  {
    id: 'citi-hotel',
    label: 'Citi Travel hotel benefit',
    statementPattern: /\b(?:citi\s+travel|annual\s+hotel\s+benefit|hotel\s+benefit)\b/i,
    benefitPattern: /\b(?:citi\s+travel|annual\s+hotel\s+benefit)\b/i,
    issuerHint: 'Citi',
  },
  {
    id: 'apple-subscriptions',
    label: 'Apple Subscriptions credit',
    statementPattern: /\bapple\s+(?:subscriptions?|tv|music)\b/i,
    benefitPattern: /\bapple\s+subscriptions?\b/i,
    allowSalesTaxOverage: true,
  },
  {
    id: 'peloton',
    label: 'Peloton credit',
    statementPattern: /\bpeloton\b/i,
    benefitPattern: /\bpeloton\b/i,
  },
  {
    id: 'security-screening',
    label: 'Global Entry / TSA PreCheck credit',
    statementPattern: /\b(?:global\s+entry|tsa\s+precheck|nexus|cbp\s+global)\b/i,
    benefitPattern: /\b(?:global\s+entry|tsa\s+precheck|security\s+screening)\b/i,
  },
  {
    id: 'airline-flight',
    label: 'Airline / flight credit',
    statementPattern:
      /\b(?:airline\s+fee|flight\s+credit|farelock|(?:united|delta|american|southwest|jetblue|alaska)\s+(?:airlines?|air\s+lines)?\s*(?:fee|incidental|inflight|purchase|travel)?\s*(?:credit|reimbursement))\b/i,
    benefitPattern:
      /\b(?:airline\s+fee|flight\s+credit|farelock|southwest\s+annual\s+travel|united\s+(?:travel|purchase)\s+credit|inflight)\b/i,
  },
  {
    id: 'dining',
    label: 'Dining credit',
    statementPattern:
      /\b(?:amex\s+dining|dining\s+(?:statement\s+)?credit|fine\s+dining|sapphire\s+reserve\s+dining|(?:grubhub|cheesecake\s+factory|five\s+guys|goldbelly|wine\.com).*credit|marriott.*dining)\b/i,
    benefitPattern: /\b(?:monthly\s+dining\s+credit|fine\s+dining\s+credit)\b/i,
  },
  {
    id: 'bilt-hotel',
    label: 'Bilt hotel / cash credit',
    statementPattern: /\bbilt\s+(?:travel|hotel|cash)\b/i,
    benefitPattern: /\bbilt\s+(?:travel|hotel|cash)\b/i,
    issuerHint: 'Bilt',
  },
  {
    id: 'united-hotels',
    label: 'United / Renowned Hotels credit',
    statementPattern: /\b(?:united\s+hotels?|renowned\s+hotels?)\b/i,
    benefitPattern: /\b(?:united\s+hotels?|renowned\s+hotels?)\b/i,
  },
  {
    id: 'avis-budget',
    label: 'Avis / Budget rental credit',
    statementPattern: /\b(?:avis|budget)\b/i,
    benefitPattern: /\b(?:avis|budget)\b/i,
  },
  {
    id: 'turo',
    label: 'Turo credit',
    statementPattern: /\bturo\b/i,
    benefitPattern: /\bturo\b/i,
  },
  {
    id: 'jsx',
    label: 'JSX credit',
    statementPattern: /\bjsx\b/i,
    benefitPattern: /\bjsx\b/i,
  },
  {
    id: 'google-workspace',
    label: 'Google Workspace credit',
    statementPattern: /\bgoogle\s+workspace\b/i,
    benefitPattern: /\bgoogle\s+workspace\b/i,
  },
  {
    id: 'ziprecruiter',
    label: 'ZipRecruiter credit',
    statementPattern: /\bziprecruiter\b/i,
    benefitPattern: /\bziprecruiter\b/i,
  },
  {
    id: 'giftcards',
    label: 'Curated Gift Card credit',
    statementPattern: /\b(?:giftcards\.com|curated\s+gift\s+card)\b/i,
    benefitPattern: /\b(?:giftcards\.com|curated\s+gift\s+card)\b/i,
  },
  {
    id: 'aa-vacations',
    label: 'American Airlines Vacations credit',
    statementPattern: /\b(?:aa|american\s+airlines)\s+vacations\b/i,
    benefitPattern: /\bamerican\s+airlines\s+vacations\b/i,
  },
  {
    id: 'travel-portal',
    label: 'Travel credit',
    statementPattern:
      /\b(?:annual\s+travel\s+credit|travel\s+credit|chase\s+travel.*credit|capital\s+one\s+travel.*credit|hsbc\s+travel.*credit|hotel\s+credit.*chase\s+travel)\b/i,
    benefitPattern:
      /\b(?:annual\s+travel\s+credit|chase\s+travel\s+hotel\s+credit|annual\s+hotel\s+credit.*chase\s+travel)\b/i,
  },
];

const STOP_TOKENS = new Set([
  'the', 'and', 'for', 'via', 'with', 'select', 'annual', 'monthly', 'quarterly',
  'semi', 'credit', 'credits', 'statement', 'stmt', 'benefit', 'card', 'amex',
  'american', 'express', 'chase', 'citi', 'capital', 'one', 'up', 'to', 'per',
  'year', 'month', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug',
  'sep', 'oct', 'nov', 'dec', 'through', 'after', 'spend', 'booked', 'direct',
]);

export function significantTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !/^\d+$/.test(tok) && !STOP_TOKENS.has(tok));
}

export function isStatementReimbursedBenefit(benefit: {
  maxAmount: number | null;
  description: string;
}): boolean {
  const maxAmount = benefit.maxAmount ?? 0;
  if (maxAmount <= 0) return false;
  // Uber Cash loads directly in the Uber app wallet rather than posting on a statement
  if (/\buber\s+cash\b/i.test(benefit.description)) return false;
  return true;
}
