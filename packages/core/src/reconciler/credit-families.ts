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
    label: 'Resy & Tock dining credit',
    statementPattern: /\b(?:resy|tock)\b/i,
    benefitPattern: /\b(?:resy|tock)\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'digital-entertainment',
    label: 'Digital Entertainment / Streaming credit',
    statementPattern:
      /\b(?:digital\s+entertainment|disney\s+streaming|peacock|(?:disney\s*\+?|hulu|espn\s*\+?|nytimes|new\s+york\s+times|wsj|wall\s+street\s+journal|youtube)\s*(?:credit|rebate)?)\b/i,
    benefitPattern: /\b(?:digital\s+entertainment|disney\s+streaming|peacock|streaming\s+services)\b/i,
  },
  {
    id: 'home-chef',
    label: 'Home Chef credit',
    statementPattern: /\bhome\s+chef\b/i,
    benefitPattern: /\bhome\s+chef\b/i,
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
    id: 'squarespace',
    label: 'Squarespace credit',
    statementPattern: /\b(?:squarespace|acuity)\b/i,
    benefitPattern: /\bsquarespace\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'zo-membership',
    label: 'ZO Membership credit',
    statementPattern: /\b(?:zo\s+(?:membership|credit)|tishman\s+speyer)\b/i,
    benefitPattern: /\bzo\s+membership\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'flexible-business',
    label: 'Flexible Business / UPS credit',
    statementPattern: /\b(?:flexible\s+business|ups\.com|\bups\b.*credit|fedex.*credit|office\s+supply.*credit)\b/i,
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
    label: 'Amex FHR / THC Lodging credit',
    statementPattern:
      /\b(?:platinum\s+hotel|fine\s+hotels|fhr|hotel\s+collection|airbnb\s+luxe|lodging\s+credit|amex\s+hotel\s+credit)\b/i,
    benefitPattern: /\b(?:fhr|thc|lodging\s+credit|semi-annual\s+hotel\s+credit)\b/i,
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
    id: 'ritz-hotel',
    label: 'Ritz-Carlton / St. Regis hotel credit',
    statementPattern: /\b(?:ritz[- ]carlton|st\.?\s*regis).*(?:hotel|stay|credit)|hotel\s+credit.*(?:ritz|st\.?\s*regis)\b/i,
    benefitPattern: /\britz[- ]carlton\b.*\bhotel\s+credit\b|\$100\s+hotel\s+credit\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'hilton',
    label: 'Hilton credit',
    statementPattern: /\b(?:hilton|waldorf\s+astoria|conrad)\b/i,
    benefitPattern: /\b(?:hilton|waldorf\s+astoria)\b/i,
    issuerHint: 'American Express',
  },
  {
    id: 'hyatt',
    label: 'World of Hyatt credit',
    statementPattern: /\bhyatt\b/i,
    benefitPattern: /\bhyatt\s+statement\s+credit\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'ihg-fb',
    label: 'IHG Food & Beverage voucher / credit',
    statementPattern: /\bihg\b.*\b(?:f&b|food|beverage|dining|voucher|credit)\b/i,
    benefitPattern: /\bihg\s+food\s*&\s*beverage\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'expensify',
    label: 'Expensify credit',
    statementPattern: /\bexpensify\b/i,
    benefitPattern: /\bexpensify\b/i,
    issuerHint: 'Chase',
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
    statementPattern: /\b(?:stubhub|viagogo)\b/i,
    benefitPattern: /\bstubhub\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'doordash',
    label: 'DoorDash credit',
    statementPattern: /\bdoordash\b/i,
    benefitPattern: /\bdoordash\b/i,
  },
  {
    id: 'instacart',
    label: 'Instacart credit',
    statementPattern: /\binstacart\b/i,
    benefitPattern: /\binstacart\b/i,
  },
  {
    id: 'lyft',
    label: 'Lyft credit',
    statementPattern: /\blyft\b/i,
    benefitPattern: /\blyft\b/i,
  },
  {
    id: 'rideshare',
    label: 'Rideshare credit',
    statementPattern: /\b(?:rideshare|waymo)\b/i,
    benefitPattern: /\b(?:rideshare|waymo)\b/i,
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
    id: 'inkind',
    label: 'inKind dining credit',
    statementPattern: /\binkind\b/i,
    benefitPattern: /\binkind\b/i,
    issuerHint: 'Citi',
  },
  {
    id: 'citi-hotel',
    label: 'Citi Travel hotel benefit',
    statementPattern: /\b(?:citi\s+travel|annual\s+hotel\s+benefit|citi.*hotel\s+benefit)\b/i,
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
    id: 'robinhood-health',
    label: 'Function Health / WHOOP credit',
    statementPattern: /\b(?:function\s+health|whoop)\b/i,
    benefitPattern: /\b(?:function\s+health|whoop)\b/i,
    issuerHint: 'Robinhood',
  },
  {
    id: 'security-screening',
    label: 'Global Entry / TSA PreCheck credit',
    statementPattern: /\b(?:global\s+entry|tsa\s+precheck|nexus|cbp\s+global)\b/i,
    benefitPattern: /\b(?:global\s+entry|tsa\s+precheck|security\s+screening)\b/i,
  },
  {
    id: 'southwest-boarding',
    label: 'Southwest EarlyBird / Upgraded Boardings',
    statementPattern: /\b(?:early\s*bird|upgraded\s+boardings?)\b/i,
    benefitPattern: /\b(?:earlybird|upgraded\s+boardings?)\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'trueblue-travel',
    label: 'TrueBlue / JetBlue Travel credit',
    statementPattern: /\b(?:trueblue\s+travel|jetblue\s+vacations|paisly)\b/i,
    benefitPattern: /\b(?:trueblue\s+travel|jetblue\s+vacations)\b/i,
    issuerHint: 'Barclays',
  },
  {
    id: 'united-hotels',
    label: 'United / Renowned Hotels credit',
    statementPattern: /\b(?:united\s+hotels?|renowned\s+hotels?)\b/i,
    benefitPattern: /\b(?:united\s+hotels?|renowned\s+hotels?)\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'united-travelbank',
    label: 'United TravelBank credit',
    statementPattern: /\bunited\s+travelbank\b/i,
    benefitPattern: /\bunited\s+travelbank\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'united-farelock',
    label: 'United FareLock credit',
    statementPattern: /\bfarelock\b/i,
    benefitPattern: /\bfarelock\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'avis-budget',
    label: 'Avis / Budget rental credit',
    // H9: Never match bare "budget" (which hits "BUDGET BLINDS"); require Avis or car-rental/credit context.
    statementPattern: /\b(?:avis(?:\s+(?:car|rent|credit|travelbank))?|budget\s+(?:rent|car|credit|travelbank))\b/i,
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
    issuerHint: 'Citi',
  },
  {
    id: 'wyndham',
    label: 'Wyndham Earner credit',
    statementPattern: /\bwyndham\b/i,
    benefitPattern: /\bwyndham\b/i,
    issuerHint: 'Barclays',
  },
  {
    id: 'bofa-lifestyle',
    label: 'Bank of America Lifestyle credit',
    statementPattern: /\blifestyle\s+(?:credit|benefit)\b/i,
    benefitPattern: /\blifestyle\s+credit\b/i,
    issuerHint: 'Bank of America',
  },
  // H9: Split Bilt Travel Hotel vs Bilt Cash strictly
  {
    id: 'bilt-travel-hotel',
    label: 'Bilt Travel Hotel credit',
    statementPattern: /\bbilt\s+(?:travel\s+)?hotel\b|\bbilt\s+travel\b(?!.*\bcash\b)/i,
    benefitPattern: /\bbilt\s+(?:travel\s+)?hotel\b/i,
    issuerHint: 'Bilt',
  },
  {
    id: 'bilt-cash',
    label: 'Bilt Cash credit',
    statementPattern: /\bbilt\s+cash\b/i,
    benefitPattern: /\bbilt\s+cash\b/i,
    issuerHint: 'Bilt',
  },
  // H9: Split Chase Travel Hotel Credit BEFORE general Annual Travel Credit
  {
    id: 'chase-travel-hotel',
    label: 'Chase Travel Hotel credit',
    statementPattern:
      /\b(?:select\s+chase\s+travel\s+hotel|chase\s+travel\s+hotel|hotel\s+credit.*chase\s+travel)\b/i,
    benefitPattern:
      /\b(?:select\s+chase\s+travel\s+hotel\s+credit|chase\s+travel\s+hotel\s+credit|hotel\s+credit\s*\(booked\s+through\s+chase\s+travel\))\b/i,
    issuerHint: 'Chase',
  },
  {
    id: 'airline-flight',
    label: 'Airline / flight credit',
    statementPattern:
      /\b(?:airline\s+(?:fee|incidental|statement)|flight\s+credit|air\s+canada|aeroplan|british\s+airways.*reward\s+flight|amex\s+travel\s+flight|atmos|alaska\s+lounge|\b(?:united|delta|american|southwest|jetblue|alaska)\s+(?:airlines?|air\s+lines)?\s*(?:fee|incidental|inflight|purchase|travel)?\s*(?:credit|reimbursement))\b/i,
    benefitPattern:
      /\b(?:airline\s+(?:fee|incidental|statement)\s+credit|flight\s+credit|flights\s+credit|southwest\s+annual\s+travel|united\s+travel\s+credit|inflight|air\s+canada\s+statement\s+credit|reward\s+flight\s+statement\s+credit|domestic\s+air\s+ancillary)\b/i,
  },
  {
    id: 'dining',
    label: 'Dining credit',
    statementPattern:
      /\b(?:amex\s+dining|dining\s+(?:statement\s+)?credit|exclusive\s+tables|opentable|fine\s+dining|sapphire\s+reserve\s+dining|(?:grubhub|cheesecake\s+factory|five\s+guys|goldbelly|wine\.com|buffalo\s+wild\s+wings|wonder).*credit|marriott.*dining)\b/i,
    benefitPattern:
      /\b(?:monthly\s+dining\s+credit|fine\s+dining\s+credit|exclusive\s+tables\s+dining\s+credit)\b/i,
  },
  {
    id: 'travel-portal',
    label: 'Travel / Travel Portal credit',
    statementPattern:
      /\b(?:annual\s+travel\s+credit|sapphire\s+travel\s+credit|capital\s+one\s+(?:business\s+)?travel|hsbc\s+travel|u\.?s\.?\s*bank\s+travel\s+center|travel\s+credit)\b/i,
    benefitPattern:
      /\b(?:annual\s+travel\s+credit|annual\s+u\.?s\.?\s*bank\s+travel\s+center\s+credit|travel\s+credit)\b/i,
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

const NON_STATEMENT_PERK_PATTERNS: readonly RegExp[] = [
  /\buber\s+cash\b/i,
  /\bone[- ]time\b.*\bpass(?:es)?\b/i,
  /\b(?:united\s+club|admirals\s+club|delta\s+sky\s+club|alaska\s+lounge|wi-?fi)\s+(?:one-time\s+|guest\s+|globe\s+|strata\s+elite\s+)?pass(?:es)?\b/i,
  /\banniversary\s+bonus\s+(?:points?|miles?|avios)\b/i,
  /\bcompanion\s+pass\s+qualifying\s+points\b/i,
  /\belite\s+night\s+credits\b/i,
  /\bmqd\s+headstart\b/i,
  /\bactivate\s+5%\s+quarterly\s+categories\b/i,
  /\bselect\s+quarterly\s+6%\s+retailers\b/i,
  /\binstant\s+travel\s+delay\b.*\bvouchers?\b/i,
  /\bflight\s+discount\s+promo\s+code\b/i,
  /\bdoordash\b.*\bpromos?\b/i,
  /\binstacart\b.*\b(?:month|order|credit)\b/i,
  /\bpriority\s+pass\b/i,
  /\bfree\s+night\s+(?:award|reward)\b/i,
  /\bcompanion\s+(?:fare|certificate|ticket|award)\b/i,
  /\bpoints\s+boost\b/i,
];

/**
 * M4: Distinguishes true bank statement reimbursements from wallet loads (Uber Cash),
 * app promos (DoorDash/Instacart), lounge passes, points bonuses, and category activations.
 */
export function isStatementReimbursedBenefit(benefit: {
  maxAmount: number | null;
  description: string;
  reimbursementMechanism?: string | null;
}): boolean {
  if (benefit.reimbursementMechanism) {
    return benefit.reimbursementMechanism === 'STATEMENT_CREDIT';
  }
  const maxAmount = benefit.maxAmount ?? 0;
  if (maxAmount <= 0) return false;
  return !NON_STATEMENT_PERK_PATTERNS.some((pattern) => pattern.test(benefit.description));
}
