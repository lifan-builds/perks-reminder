// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
export interface BulkCardCatalogItem {
  id: string;
  name: string;
  issuer: string;
}

export interface ParsedBulkCardItem {
  input: string;
  copyIndex: number;
  totalCopies: number;
  matchedCard: BulkCardCatalogItem | null;
  candidates: BulkCardCatalogItem[];
  error?: string;
}

export const CARD_ALIASES: Record<string, string> = {
  plat: 'American Express Platinum Card',
  platinum: 'American Express Platinum Card',
  'amex plat': 'American Express Platinum Card',
  'amex platinum': 'American Express Platinum Card',
  bizplat: 'American Express Business Platinum Card',
  'biz plat': 'American Express Business Platinum Card',
  'business plat': 'American Express Business Platinum Card',
  'business platinum': 'American Express Business Platinum Card',
  'amex biz plat': 'American Express Business Platinum Card',
  'amex business plat': 'American Express Business Platinum Card',
  'amex business platinum': 'American Express Business Platinum Card',
  gold: 'American Express Gold Card',
  'amex gold': 'American Express Gold Card',
  bizgold: 'American Express Business Gold Card',
  'biz gold': 'American Express Business Gold Card',
  'business gold': 'American Express Business Gold Card',
  'amex biz gold': 'American Express Business Gold Card',
  'amex business gold': 'American Express Business Gold Card',
  aspire: 'Hilton Honors American Express Aspire Card',
  'hilton aspire': 'Hilton Honors American Express Aspire Card',
  surpass: 'Hilton Honors American Express Surpass Card',
  'hilton surpass': 'Hilton Honors American Express Surpass Card',
  'hilton biz': 'Hilton Honors American Express Business Card',
  'hilton business': 'Hilton Honors American Express Business Card',
  'hilton white': 'Hilton Honors American Express Card',
  'hilton honors': 'Hilton Honors American Express Card',
  'hilton no af': 'Hilton Honors American Express Card',
  bbp: 'The Blue Business Plus Credit Card from American Express',
  'amex bbp': 'The Blue Business Plus Credit Card from American Express',
  'blue business plus': 'The Blue Business Plus Credit Card from American Express',
  bbc: 'The American Express Blue Business Cash Card',
  'amex bbc': 'The American Express Blue Business Cash Card',
  'blue business cash': 'The American Express Blue Business Cash Card',
  'delta blue': 'Delta SkyMiles Blue American Express Card',
  brilliant: 'Marriott Bonvoy Brilliant American Express Card',
  'bonvoy brilliant': 'Marriott Bonvoy Brilliant American Express Card',
  'marriott brilliant': 'Marriott Bonvoy Brilliant American Express Card',
  'marriott biz': 'Marriott Bonvoy Business American Express Card',
  'marriott business': 'Marriott Bonvoy Business American Express Card',
  'bonvoy biz': 'Marriott Bonvoy Business American Express Card',
  'bonvoy business': 'Marriott Bonvoy Business American Express Card',
  'marriott bevy': 'Marriott Bonvoy Bevy American Express Card',
  'bonvoy bevy': 'Marriott Bonvoy Bevy American Express Card',
  bevy: 'Marriott Bonvoy Bevy American Express Card',
  green: 'American Express Green Card',
  'amex green': 'American Express Green Card',
  'schwab plat': 'American Express Platinum Card for Charles Schwab',
  'schwab platinum': 'American Express Platinum Card for Charles Schwab',
  'amex schwab': 'American Express Platinum Card for Charles Schwab',
  'cs plat': 'American Express Platinum Card for Charles Schwab',
  bcp: 'Blue Cash Preferred Card from American Express',
  'blue cash preferred': 'Blue Cash Preferred Card from American Express',
  bce: 'Blue Cash Everyday Card from American Express',
  'blue cash everyday': 'Blue Cash Everyday Card from American Express',
  graphite: 'American Express Graphite Business Cash Unlimited Card',
  'amex graphite': 'American Express Graphite Business Cash Unlimited Card',
  'delta gold': 'Delta SkyMiles Gold American Express Card',
  'delta gold biz': 'Delta SkyMiles Gold Business American Express Card',
  'delta gold business': 'Delta SkyMiles Gold Business American Express Card',
  'delta plat': 'Delta SkyMiles Platinum American Express Card',
  'delta platinum': 'Delta SkyMiles Platinum American Express Card',
  'delta plat biz': 'Delta SkyMiles Platinum Business American Express Card',
  'delta platinum biz': 'Delta SkyMiles Platinum Business American Express Card',
  'delta platinum business': 'Delta SkyMiles Platinum Business American Express Card',
  'delta reserve': 'Delta SkyMiles Reserve American Express Card',
  'delta reserve biz': 'Delta SkyMiles Reserve Business American Express Card',
  'delta reserve business': 'Delta SkyMiles Reserve Business American Express Card',

  csr: 'Chase Sapphire Reserve',
  'sapphire reserve': 'Chase Sapphire Reserve',
  csrb: 'Sapphire Reserve for Business',
  'csr biz': 'Sapphire Reserve for Business',
  'sapphire reserve biz': 'Sapphire Reserve for Business',
  'sapphire reserve business': 'Sapphire Reserve for Business',
  'sapphire reserve for business': 'Sapphire Reserve for Business',
  csp: 'Chase Sapphire Preferred',
  'sapphire preferred': 'Chase Sapphire Preferred',
  cip: 'Chase Ink Business Preferred',
  'ink preferred': 'Chase Ink Business Preferred',
  'ink biz preferred': 'Chase Ink Business Preferred',
  'ink business preferred': 'Chase Ink Business Preferred',
  cff: 'Chase Freedom Flex',
  'freedom flex': 'Chase Freedom Flex',
  cfu: 'Chase Freedom Unlimited',
  'freedom unlimited': 'Chase Freedom Unlimited',
  'og freedom': 'Chase Freedom (Original Visa)',
  'chase freedom og': 'Chase Freedom (Original Visa)',
  'freedom og': 'Chase Freedom (Original Visa)',
  'freedom visa': 'Chase Freedom (Original Visa)',
  cic: 'Chase Ink Business Cash',
  'ink cash': 'Chase Ink Business Cash',
  'ink biz cash': 'Chase Ink Business Cash',
  ciu: 'Chase Ink Business Unlimited',
  'ink unlimited': 'Chase Ink Business Unlimited',
  'ink biz unlimited': 'Chase Ink Business Unlimited',
  'prime visa': 'Prime Visa',
  'amazon prime': 'Prime Visa',
  'amazon prime visa': 'Prime Visa',
  'amazon visa': 'Prime Visa',
  'united gateway': 'Chase United Gateway Card',
  'marriott bold': 'Marriott Bonvoy Bold Credit Card',
  'bonvoy bold': 'Marriott Bonvoy Bold Credit Card',
  'ihg traveler': 'IHG One Rewards Traveler Credit Card',
  boundless: 'Marriott Bonvoy Boundless Credit Card',
  'marriott boundless': 'Marriott Bonvoy Boundless Credit Card',
  'bonvoy boundless': 'Marriott Bonvoy Boundless Credit Card',
  bountiful: 'Marriott Bonvoy Bountiful Credit Card',
  'bonvoy bountiful': 'Marriott Bonvoy Bountiful Credit Card',
  ritz: 'The Ritz-Carlton Credit Card',
  'ritz carlton': 'The Ritz-Carlton Credit Card',
  'ihg premier': 'IHG One Rewards Premier Credit Card',
  'ihg select': 'IHG One Rewards Premier Select Credit Card',
  'ihg premier select': 'IHG One Rewards Premier Select Credit Card',
  'ihg biz': 'IHG One Rewards Business Credit Card',
  'ihg business': 'IHG One Rewards Business Credit Card',
  'ihg premier biz': 'IHG One Rewards Business Credit Card',
  hyatt: 'World of Hyatt Credit Card',
  woh: 'World of Hyatt Credit Card',
  'world of hyatt': 'World of Hyatt Credit Card',
  'hyatt biz': 'World of Hyatt Business Credit Card',
  'hyatt business': 'World of Hyatt Business Credit Card',
  'woh biz': 'World of Hyatt Business Credit Card',
  'united explorer': 'Chase United Explorer Card',
  'united quest': 'Chase United Quest Card',
  'united club': 'United Club Card',
  'united club biz': 'United Club Business Card',
  'united club business': 'United Club Business Card',
  'united biz': 'Chase United Business Card',
  'united business': 'Chase United Business Card',
  aeroplan: 'Air Canada Aeroplan Card',
  'british airways': 'British Airways Visa Signature Card',
  'aer lingus': 'Aer Lingus Visa Signature Card',
  iberia: 'Iberia Visa Signature Card',
  'sw plus': 'Chase Southwest Rapid Rewards Plus Card',
  'southwest plus': 'Chase Southwest Rapid Rewards Plus Card',
  'sw premier': 'Southwest Rapid Rewards Premier Credit Card',
  'southwest premier': 'Southwest Rapid Rewards Premier Credit Card',
  'sw premier biz': 'Southwest Rapid Rewards Premier Business Credit Card',
  'southwest premier biz': 'Southwest Rapid Rewards Premier Business Credit Card',
  'sw priority': 'Southwest Rapid Rewards Priority Credit Card',
  'southwest priority': 'Southwest Rapid Rewards Priority Credit Card',
  'sw biz': 'Southwest Rapid Rewards Performance Business Card',
  'southwest performance biz': 'Southwest Rapid Rewards Performance Business Card',
  'southwest performance business': 'Southwest Rapid Rewards Performance Business Card',

  vx: 'Capital One Venture X',
  venturex: 'Capital One Venture X',
  'venture x': 'Capital One Venture X',
  'c1 vx': 'Capital One Venture X',
  'cap1 vx': 'Capital One Venture X',
  'cap one vx': 'Capital One Venture X',
  'capital one vx': 'Capital One Venture X',
  'c1 venture x': 'Capital One Venture X',
  'cap1 venture x': 'Capital One Venture X',
  'vx biz': 'Capital One Venture X Business',
  'c1 vx biz': 'Capital One Venture X Business',
  'cap1 vx biz': 'Capital One Venture X Business',
  'venture x biz': 'Capital One Venture X Business',
  'venture x business': 'Capital One Venture X Business',
  'venture biz': 'Capital One Venture Business',
  'venture business': 'Capital One Venture Business',
  'venture rewards': 'Capital One Venture Rewards',
  'spark cash': 'Capital One Spark Cash Plus',
  'spark cash plus': 'Capital One Spark Cash Plus',
  'c1 savor': 'Capital One Savor Cash Rewards Credit Card',
  'cap1 savor': 'Capital One Savor Cash Rewards Credit Card',
  savor: 'Capital One Savor Cash Rewards Credit Card',
  savorone: 'Capital One Savor Cash Rewards Credit Card',
  'savor one': 'Capital One Savor Cash Rewards Credit Card',
  'c1 quicksilver': 'Capital One Quicksilver Cash Rewards Credit Card',
  quicksilver: 'Capital One Quicksilver Cash Rewards Credit Card',
  'c1 ventureone': 'Capital One VentureOne Rewards',
  ventureone: 'Capital One VentureOne Rewards',
  'venture one': 'Capital One VentureOne Rewards',

  // Bank of America / Alaska / Atmos
  atmos: 'Atmos Rewards Summit Visa Infinite Card',
  'atmos summit': 'Atmos Rewards Summit Visa Infinite Card',
  'atmos rewards summit': 'Atmos Rewards Summit Visa Infinite Card',
  'atmos ascent': 'Atmos Rewards Ascent Visa Signature Card',
  'atmos biz': 'Atmos Rewards Visa Business Card',
  'atmos business': 'Atmos Rewards Visa Business Card',
  alaska: 'Alaska Airlines Visa Signature® credit card',
  'alaska visa': 'Alaska Airlines Visa Signature® credit card',
  'boa alaska': 'Alaska Airlines Visa Signature® credit card',
  'bofa alaska': 'Alaska Airlines Visa Signature® credit card',
  'boa pr': 'Bank of America® Premium Rewards® Credit Card',
  'bofa pr': 'Bank of America® Premium Rewards® Credit Card',
  'boa premium rewards': 'Bank of America® Premium Rewards® Credit Card',
  'bofa premium rewards': 'Bank of America® Premium Rewards® Credit Card',
  'premium rewards': 'Bank of America® Premium Rewards® Credit Card',
  'boa pre': 'Bank of America® Premium Rewards® Elite Credit Card',
  'bofa pre': 'Bank of America® Premium Rewards® Elite Credit Card',
  'boa premium rewards elite': 'Bank of America® Premium Rewards® Elite Credit Card',
  'bofa premium rewards elite': 'Bank of America® Premium Rewards® Elite Credit Card',
  'premium rewards elite': 'Bank of America® Premium Rewards® Elite Credit Card',
  'air france': 'Air France KLM Visa Signature® Credit Card',
  'air france klm': 'Air France KLM Visa Signature® Credit Card',
  'boa air france': 'Air France KLM Visa Signature® Credit Card',
  'bofa air france': 'Air France KLM Visa Signature® Credit Card',
  'boa 123': 'Bank of America Customized Cash Rewards Credit Card',
  'bofa 123': 'Bank of America Customized Cash Rewards Credit Card',
  'boa ccr': 'Bank of America Customized Cash Rewards Credit Card',
  'bofa ccr': 'Bank of America Customized Cash Rewards Credit Card',
  ccr: 'Bank of America Customized Cash Rewards Credit Card',
  'customized cash': 'Bank of America Customized Cash Rewards Credit Card',
  'boa ucr': 'Bank of America Unlimited Cash Rewards Credit Card',
  'bofa ucr': 'Bank of America Unlimited Cash Rewards Credit Card',
  ucr: 'Bank of America Unlimited Cash Rewards Credit Card',
  'unlimited cash': 'Bank of America Unlimited Cash Rewards Credit Card',
  'boa travel': 'Bank of America Travel Rewards Credit Card',
  'bofa travel': 'Bank of America Travel Rewards Credit Card',
  'bofa travel rewards': 'Bank of America Travel Rewards Credit Card',
  'boa travel rewards': 'Bank of America Travel Rewards Credit Card',

  'strata premier': 'Citi Strata Premier',
  'citi strata premier': 'Citi Strata Premier',
  'strata elite': 'Citi Strata Elite',
  'citi strata elite': 'Citi Strata Elite',
  'citi strata': 'Citi Strata Card',
  'custom cash': 'Citi Custom Cash Card',
  'citi custom cash': 'Citi Custom Cash Card',
  cdc: 'Citi Double Cash Card',
  'double cash': 'Citi Double Cash Card',
  'citi double cash': 'Citi Double Cash Card',
  'costco visa': 'Costco Anywhere Visa Card by Citi',
  'citi costco': 'Costco Anywhere Visa Card by Citi',
  'aa mileup': 'American Airlines AAdvantage MileUp Card',
  'aa plat': 'Citi / AAdvantage Platinum Select World Elite Mastercard',
  'aa platinum select': 'Citi / AAdvantage Platinum Select World Elite Mastercard',
  'aa exec': 'Citi / AAdvantage Executive World Legend Mastercard',
  'aa executive': 'Citi / AAdvantage Executive World Legend Mastercard',
  'aa biz': 'Citi / AAdvantage Business World Elite Mastercard',
  'aa business': 'Citi / AAdvantage Business World Elite Mastercard',
  'aa globe': 'Citi / AAdvantage Globe Mastercard',

  // Bilt, HSBC, Discover & Other Issuers
  'bilt blue': 'Bilt Blue Card',
  'bilt obsidian': 'Bilt Obsidian Card',
  'bilt palladium': 'Bilt Palladium Card',
  'hsbc elite': 'HSBC Elite Credit Card',
  'discover it': 'Discover it Cash Back',
  uar: 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  'usb ar': 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  'usbank ar': 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  'us bank ar': 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  'usb altitude reserve': 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  'usbank altitude reserve': 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  'altitude reserve': 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
  uac: 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'usb ac': 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'usbank ac': 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'us bank ac': 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'usb altitude connect': 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'usbank altitude connect': 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'altitude connect': 'U.S. Bank Altitude® Connect Visa Signature® Card',
  'shopper cash': 'U.S. Bank Shopper Cash Rewards® Visa Signature® Card',
  'usb cash': 'U.S. Bank Cash+ Visa Signature Card',
  'usbank cash': 'U.S. Bank Cash+ Visa Signature Card',
  'usb cash plus': 'U.S. Bank Cash+ Visa Signature Card',
  'usbank cash plus': 'U.S. Bank Cash+ Visa Signature Card',
  'cash plus': 'U.S. Bank Cash+ Visa Signature Card',
  'altitude go': 'U.S. Bank Altitude Go Visa Signature Card',
  'usb altitude go': 'U.S. Bank Altitude Go Visa Signature Card',
  'usbank altitude go': 'U.S. Bank Altitude Go Visa Signature Card',
  smartly: 'U.S. Bank Smartly Visa Signature Card',
  'usb smartly': 'U.S. Bank Smartly Visa Signature Card',
  'usbank smartly': 'U.S. Bank Smartly Visa Signature Card',
  'autograph journey': 'Wells Fargo Autograph Journey℠ Card',
  'wf autograph': 'Wells Fargo Autograph Card',
  autograph: 'Wells Fargo Autograph Card',
  'wf autograph premier': 'Wells Fargo Premier Autograph',
  'wf premier autograph': 'Wells Fargo Premier Autograph',
  'autograph premier': 'Wells Fargo Premier Autograph',
  'premier autograph': 'Wells Fargo Premier Autograph',
  'wf active cash': 'Wells Fargo Active Cash Card',
  'active cash': 'Wells Fargo Active Cash Card',
  'wf attune': 'Wells Fargo Attune Card',
  attune: 'Wells Fargo Attune Card',
  'one key': 'One Key+™ Card',
  onekey: 'One Key+™ Card',
  'one key plus': 'One Key+™ Card',
  'choice select': 'Choice Privileges® Select Mastercard®',
  'wyndham biz': 'Wyndham Rewards Earner® Business Card',
  'wyndham business': 'Wyndham Rewards Earner® Business Card',
  'wyndham plus': 'Wyndham Rewards Earner® Plus Card',
  'wyndham premier': 'Wyndham Rewards Earner® Premier Card',
  'jetblue plus': 'JetBlue Plus Card',
  'jetblue premier': 'JetBlue Premier Card',
  'robinhood plat': 'Robinhood Platinum Card',
  'robinhood platinum': 'Robinhood Platinum Card',
  'rh gold': 'Robinhood Gold Card',
  'robinhood gold': 'Robinhood Gold Card',
  'robinhood gold card': 'Robinhood Gold Card',
  'fidelity visa': 'Fidelity Rewards Visa Signature Credit Card',
  'fidelity rewards': 'Fidelity Rewards Visa Signature Credit Card',
  'apple card': 'Apple Card',
  'aaa daily': 'AAA Daily Advantage Visa Signature Credit Card',
  'aaa daily advantage': 'AAA Daily Advantage Visa Signature Credit Card',
  'paypal mc': 'PayPal Cashback Mastercard',
  'paypal cashback': 'PayPal Cashback Mastercard',
  'sofi 2': 'SoFi Unlimited 2% Credit Card',
  'sofi unlimited': 'SoFi Unlimited 2% Credit Card',
  pathfinder: 'PenFed Pathfinder® Rewards Visa Signature® Card',
  'penfed pathfinder': 'PenFed Pathfinder® Rewards Visa Signature® Card',
};

export const QUERY_TOKEN_EXPANSIONS: Record<string, readonly string[]> = {
  amex: ['american', 'express'],
  biz: ['business'],
  plat: ['platinum'],
  sw: ['southwest'],
  aa: ['aadvantage'],
  boa: ['bank', 'of', 'america'],
  bofa: ['bank', 'of', 'america'],
  c1: ['capital', 'one'],
  cap1: ['capital', 'one'],
  usb: ['us', 'bank'],
  usbank: ['us', 'bank'],
  wf: ['wells', 'fargo'],
};

const COMPACT_CARD_ALIASES: ReadonlyMap<string, string> = new Map(
  Object.entries(CARD_ALIASES).map(([key, value]) => [key.replace(/\s+/g, ''), value])
);

export function normalizeBulkCardToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bu\s*\.\s*s\.(?=\s|$|[^a-z0-9])/g, 'us')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveCardAliasName(query: string): string | undefined {
  const normalizedQuery = normalizeBulkCardToken(query);
  if (!normalizedQuery) return undefined;
  return CARD_ALIASES[normalizedQuery] ?? COMPACT_CARD_ALIASES.get(normalizedQuery.replace(/\s+/g, ''));
}

export function expandCardQueryTokens(words: readonly string[]): string[] {
  return words.flatMap((word) => QUERY_TOKEN_EXPANSIONS[word] ?? [word]);
}

const MAX_BULK_COPIES = 50;

function parseToken(rawToken: string): { query: string; count: number; error?: string } {
  const trimmed = rawToken.trim();
  const match =
    trimmed.match(/^(.*?)\s+x(\d+)$/i) ??
    trimmed.match(/^(.*?)\s*\*\s*(\d+)$/i);
  if (!match) {
    return { query: trimmed, count: 1 };
  }

  const query = match[1].trim();
  const rawCount = Number.parseInt(match[2], 10);
  if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > MAX_BULK_COPIES) {
    return {
      query,
      count: 1,
      error: `Invalid copy count "${match[2]}" for "${query}"; expected an integer from 1 to ${MAX_BULK_COPIES}.`,
    };
  }

  return {
    query,
    count: rawCount,
  };
}

function scoreCard(query: string, card: BulkCardCatalogItem): number {
  const normalizedQuery = normalizeBulkCardToken(query);
  const normalizedName = normalizeBulkCardToken(card.name);
  const normalizedIssuer = normalizeBulkCardToken(card.issuer);
  const rawWords = normalizedQuery.split(' ').filter(Boolean);
  const words = expandCardQueryTokens(rawWords);
  const nameWords = new Set(normalizedName.split(' ').filter(Boolean));
  const combinedWords = new Set([
    ...nameWords,
    ...normalizedIssuer.split(' ').filter(Boolean),
  ]);

  if (normalizedName === normalizedQuery) return 100;
  if (normalizedName.includes(normalizedQuery)) return 85;

  let score = 0;
  let matchedAllTokens = words.length > 0;
  for (const word of words) {
    if (nameWords.has(word)) {
      score += 18;
    } else if (word.length >= 4 && normalizedName.includes(word)) {
      score += 10;
    } else if (combinedWords.has(word) || (word.length >= 4 && normalizedIssuer.includes(word))) {
      score += 8;
    } else {
      matchedAllTokens = false;
    }
    if (normalizedIssuer.includes(word) && nameWords.has(word)) score += 4;
  }

  // Multi-word queries where every token matches this card deserve confident resolution
  // unless another card matches equally well (checked in resolveCard).
  if (matchedAllTokens && rawWords.length >= 2) {
    score = Math.max(score + 25, 65);
  }

  return score;
}

function resolveCard(query: string, catalog: BulkCardCatalogItem[]): { matchedCard: BulkCardCatalogItem | null; candidates: BulkCardCatalogItem[] } {
  const aliasTarget = resolveCardAliasName(query);
  if (aliasTarget) {
    const aliasMatch = catalog.find((card) => card.name === aliasTarget) ?? null;
    if (aliasMatch) return { matchedCard: aliasMatch, candidates: [aliasMatch] };
  }

  const scored = catalog
    .map((card) => ({ card, score: scoreCard(query, card) }))
    .filter((result) => result.score >= 18)
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name));

  const top = scored[0];
  const second = scored[1];
  const isClearWinner =
    top !== undefined &&
    top.score >= 55 &&
    (second === undefined || top.score - second.score >= 10);

  return {
    matchedCard: isClearWinner ? top.card : null,
    candidates: scored.slice(0, 5).map((result) => result.card),
  };
}

export function parseBulkCardInput(input: string, catalog: BulkCardCatalogItem[]): ParsedBulkCardItem[] {
  const tokens = input
    .split(/[\n,]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  return tokens.flatMap((token) => {
    const parsed = parseToken(token);
    if (parsed.error) {
      return [
        {
          input: parsed.query,
          copyIndex: 1,
          totalCopies: 1,
          matchedCard: null,
          candidates: [],
          error: parsed.error,
        },
      ];
    }
    const resolved = resolveCard(parsed.query, catalog);

    return Array.from({ length: parsed.count }, (_, index) => ({
      input: parsed.query,
      copyIndex: index + 1,
      totalCopies: parsed.count,
      matchedCard: resolved.matchedCard,
      candidates: resolved.candidates,
      error: resolved.matchedCard ? undefined : `Could not confidently match "${parsed.query}"`,
    }));
  });
}
