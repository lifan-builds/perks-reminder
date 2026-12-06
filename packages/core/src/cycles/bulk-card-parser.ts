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

const CARD_ALIASES: Record<string, string> = {
  // American Express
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
  brilliant: 'Marriott Bonvoy Brilliant American Express Card',
  'bonvoy brilliant': 'Marriott Bonvoy Brilliant American Express Card',
  'marriott brilliant': 'Marriott Bonvoy Brilliant American Express Card',
  'marriott biz': 'Marriott Bonvoy Business American Express Card',
  'marriott business': 'Marriott Bonvoy Business American Express Card',
  'bonvoy biz': 'Marriott Bonvoy Business American Express Card',
  'bonvoy business': 'Marriott Bonvoy Business American Express Card',
  'delta gold': 'Delta SkyMiles Gold American Express Card',
  'delta plat': 'Delta SkyMiles Platinum American Express Card',
  'delta platinum': 'Delta SkyMiles Platinum American Express Card',
  'delta reserve': 'Delta SkyMiles Reserve American Express Card',

  // Chase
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
  boundless: 'Marriott Bonvoy Boundless Credit Card',
  'marriott boundless': 'Marriott Bonvoy Boundless Credit Card',
  'bonvoy boundless': 'Marriott Bonvoy Boundless Credit Card',
  ritz: 'The Ritz-Carlton Credit Card',
  'ritz carlton': 'The Ritz-Carlton Credit Card',
  'ihg premier': 'IHG One Rewards Premier Credit Card',
  'ihg biz': 'IHG One Rewards Premier Business Credit Card',
  'ihg business': 'IHG One Rewards Premier Business Credit Card',
  'ihg premier biz': 'IHG One Rewards Premier Business Credit Card',
  'united explorer': 'Chase United Explorer Card',
  'united quest': 'Chase United Quest Card',
  'united biz': 'Chase United Business Card',
  'united business': 'Chase United Business Card',
  'sw plus': 'Chase Southwest Rapid Rewards Plus Card',
  'southwest plus': 'Chase Southwest Rapid Rewards Plus Card',
  'sw premier': 'Southwest Rapid Rewards Premier Credit Card',
  'southwest premier': 'Southwest Rapid Rewards Premier Credit Card',
  'sw priority': 'Southwest Rapid Rewards Priority Credit Card',
  'southwest priority': 'Southwest Rapid Rewards Priority Credit Card',
  'sw biz': 'Southwest Rapid Rewards Performance Business Card',
  'southwest performance biz': 'Southwest Rapid Rewards Performance Business Card',
  'southwest performance business': 'Southwest Rapid Rewards Performance Business Card',

  // Capital One
  vx: 'Capital One Venture X',
  venturex: 'Capital One Venture X',
  'venture x': 'Capital One Venture X',

  // Bank of America / Alaska / Atmos
  atmos: 'Atmos Rewards Summit Visa Infinite Card',
  'atmos summit': 'Atmos Rewards Summit Visa Infinite Card',
  'atmos rewards summit': 'Atmos Rewards Summit Visa Infinite Card',
  'atmos ascent': 'Atmos Rewards Ascent Visa Signature Card',
  'atmos biz': 'Atmos Rewards Visa Business Card',
  'atmos business': 'Atmos Rewards Visa Business Card',
  alaska: 'Alaska Airlines Visa Signature® credit card',
  'alaska visa': 'Alaska Airlines Visa Signature® credit card',

  // Citi
  'strata premier': 'Citi Strata Premier',
  'citi strata premier': 'Citi Strata Premier',
  'strata elite': 'Citi Strata Elite',
  'citi strata elite': 'Citi Strata Elite',
  'aa mileup': 'American Airlines AAdvantage MileUp Card',
  'aa plat': 'Citi / AAdvantage Platinum Select World Elite Mastercard',
  'aa platinum select': 'Citi / AAdvantage Platinum Select World Elite Mastercard',
  'aa exec': 'Citi / AAdvantage Executive World Elite Mastercard',
  'aa executive': 'Citi / AAdvantage Executive World Elite Mastercard',
  'aa biz': 'Citi / AAdvantage Business World Elite Mastercard',
  'aa business': 'Citi / AAdvantage Business World Elite Mastercard',
  'aa globe': 'Citi / AAdvantage Globe Mastercard',

  // Bilt, HSBC, Discover
  'bilt blue': 'Bilt Blue Card',
  'bilt obsidian': 'Bilt Obsidian Card',
  'bilt palladium': 'Bilt Palladium Card',
  'hsbc elite': 'HSBC Elite Credit Card',
  'discover it': 'Discover it Cash Back',
};

const QUERY_TOKEN_EXPANSIONS: Record<string, string[]> = {
  amex: ['american', 'express'],
  biz: ['business'],
  plat: ['platinum'],
  sw: ['southwest'],
  aa: ['aadvantage'],
};

function normalizeBulkCardToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandQueryTokens(words: string[]): string[] {
  return words.flatMap((word) => QUERY_TOKEN_EXPANSIONS[word] ?? [word]);
}

function parseToken(rawToken: string): { query: string; count: number } {
  const trimmed = rawToken.trim();
  const match = trimmed.match(/^(.*?)\s*(?:x|\*)\s*(\d{1,2})$/i);
  if (!match) {
    return { query: trimmed, count: 1 };
  }

  return {
    query: match[1].trim(),
    count: Math.max(1, Math.min(50, Number.parseInt(match[2], 10))),
  };
}

function scoreCard(query: string, card: BulkCardCatalogItem): number {
  const normalizedQuery = normalizeBulkCardToken(query);
  const normalizedName = normalizeBulkCardToken(card.name);
  const normalizedIssuer = normalizeBulkCardToken(card.issuer);
  const rawWords = normalizedQuery.split(' ').filter(Boolean);
  const words = expandQueryTokens(rawWords);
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
    } else if (normalizedName.includes(word)) {
      score += 10;
    } else if (combinedWords.has(word) || normalizedIssuer.includes(word)) {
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
  const normalizedQuery = normalizeBulkCardToken(query);
  const aliasTarget = CARD_ALIASES[normalizedQuery.replace(/\s/g, '')] ?? CARD_ALIASES[normalizedQuery];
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
