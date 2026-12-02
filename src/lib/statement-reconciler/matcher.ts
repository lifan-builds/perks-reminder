// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { closesAtYearEnd } from '@/lib/year-end-rescue';
import {
  ALL_PLAYERS_FILTER,
  matchesPlayerFilter,
  resolveCardPlayerLabel,
} from '@/lib/household-players';
import type {
  ParsedStatementCreditLine,
  ReconcilerAmbiguousCredit,
  ReconcilerCandidateBenefit,
  ReconcilerCardSummary,
  ReconcilerMatchedBenefit,
  ReconcilerMissingBenefit,
  StatementMetadata,
  StatementReconcilePreviewResult,
} from './types';

export interface ReconcilableBenefitStatusInput {
  id: string;
  cycleStartDate: Date | string;
  cycleEndDate: Date | string;
  isCompleted: boolean;
  isNotUsable?: boolean;
  usedAmount: number | null;
  usageWaySlug?: string | null;
  benefit: {
    id: string;
    category: string;
    description: string;
    frequency: string;
    maxAmount: number | null;
    creditCard: {
      id: string;
      name: string;
      displayName?: string;
      issuer: string;
      lastFourDigits: string | null;
      nickname: string | null;
      playerLabel?: string | null;
    } | null;
  };
}

interface CreditFamilyRule {
  id: string;
  label: string;
  statementPattern: RegExp;
  benefitPattern: RegExp;
  issuerHint?: string;
  /** Allows small sales-tax overage on membership statement credits (e.g. Walmart+ $12.95 + tax). */
  allowSalesTaxOverage?: boolean;
}

const CREDIT_FAMILY_RULES: readonly CreditFamilyRule[] = [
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

function significantTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !/^\d+$/.test(tok) && !STOP_TOKENS.has(tok));
}

function compareCardDigits(
  cardDigits: string | null | undefined,
  hintDigits: string | null | undefined
): 'exact' | 'suffix' | 'mismatch' | 'none' {
  const cleanCard = cardDigits?.replace(/\D/g, '') ?? '';
  const cleanHint = hintDigits?.replace(/\D/g, '') ?? '';
  if (!cleanCard || !cleanHint) return 'none';
  if (cleanCard === cleanHint) return 'exact';
  if (
    (cleanCard.length === 5 && cleanHint.length === 4 && cleanCard.endsWith(cleanHint)) ||
    (cleanHint.length === 5 && cleanCard.length === 4 && cleanHint.endsWith(cleanCard))
  ) {
    return 'suffix';
  }
  return 'mismatch';
}

function toCardSummary(
  card: NonNullable<ReconcilableBenefitStatusInput['benefit']['creditCard']> | null
): ReconcilerCardSummary | null {
  if (!card) return null;
  return {
    id: card.id,
    name: card.name,
    displayName: card.displayName ?? card.name,
    issuer: card.issuer,
    lastFourDigits: card.lastFourDigits ?? null,
    nickname: card.nickname ?? null,
    playerLabel: resolveCardPlayerLabel(card),
  };
}

function toCandidateBenefit(
  status: ReconcilableBenefitStatusInput,
  year: number
): ReconcilerCandidateBenefit {
  const startIso = new Date(status.cycleStartDate).toISOString();
  const endIso = new Date(status.cycleEndDate).toISOString();
  return {
    benefitStatusId: status.id,
    benefitDescription: status.benefit.description,
    category: status.benefit.category,
    frequency: status.benefit.frequency,
    maxAmount: Math.max(0, status.benefit.maxAmount ?? 0),
    currentUsedAmount: Math.max(0, status.usedAmount ?? 0),
    isCompleted: status.isCompleted,
    cycleStartDate: startIso,
    cycleEndDate: endIso,
    closesDec31: closesAtYearEnd(status.cycleEndDate, year),
    usageWaySlug: status.usageWaySlug ?? null,
    card: toCardSummary(status.benefit.creditCard),
  };
}

function isDateWithinCycle(
  postedDateIso: string | null,
  cycleStartDate: Date | string,
  cycleEndDate: Date | string,
  referenceDate: Date
): boolean {
  const startMs = new Date(cycleStartDate).setUTCHours(0, 0, 0, 0);
  const endMs = new Date(cycleEndDate).setUTCHours(23, 59, 59, 999);

  if (!postedDateIso) {
    const refMs = referenceDate.getTime();
    return refMs >= startMs && refMs <= endMs;
  }

  const postedMs = Date.parse(`${postedDateIso}T12:00:00.000Z`);
  if (Number.isNaN(postedMs)) return false;
  return postedMs >= startMs && postedMs <= endMs;
}

function isStatementReimbursedBenefit(status: ReconcilableBenefitStatusInput): boolean {
  const maxAmount = status.benefit.maxAmount ?? 0;
  if (maxAmount <= 0) return false;
  const desc = status.benefit.description.toLowerCase();
  // Uber Cash loads directly in the Uber app wallet rather than posting on a statement
  if (/\buber\s+cash\b/.test(desc)) return false;
  return true;
}

interface ScoredCandidate {
  status: ReconcilableBenefitStatusInput;
  score: number;
  confidence: 'high' | 'medium';
  reason: string;
}

function scoreLineAgainstStatus(
  line: ParsedStatementCreditLine,
  status: ReconcilableBenefitStatusInput,
  metadata: StatementMetadata,
  referenceDate: Date
): ScoredCandidate | null {
  const maxAmount = status.benefit.maxAmount ?? 0;
  if (maxAmount <= 0) return null;
  if (!isDateWithinCycle(line.postedDate, status.cycleStartDate, status.cycleEndDate, referenceDate)) {
    return null;
  }

  const card = status.benefit.creditCard;
  const effectiveDigitsHint = line.cardDigitsHint ?? metadata.detectedCardDigits;
  const digitsComparison = compareCardDigits(card?.lastFourDigits, effectiveDigitsHint);
  if (digitsComparison === 'mismatch') {
    return null;
  }

  // Semantic match via curated family rules or custom benefit token overlap
  let semanticScore = 0;
  let matchedFamily: CreditFamilyRule | null = null;

  for (const rule of CREDIT_FAMILY_RULES) {
    if (
      rule.statementPattern.test(line.description) &&
      rule.benefitPattern.test(status.benefit.description)
    ) {
      semanticScore = 60;
      matchedFamily = rule;
      break;
    }
  }

  // Prevent cross-family false positives (e.g. a Resy line matching a generic Dining credit)
  if (!matchedFamily) {
    const lineTriggeredSpecificFamily = CREDIT_FAMILY_RULES.some(
      (r) => r.id !== 'travel-portal' && r.id !== 'dining' && r.statementPattern.test(line.description)
    );
    if (lineTriggeredSpecificFamily) {
      return null;
    }

    const lineTokens = significantTokens(line.description);
    const benefitTokens = new Set(significantTokens(status.benefit.description));
    const shared = lineTokens.filter((t) => benefitTokens.has(t));
    if (shared.length === 0) return null;
    semanticScore = Math.min(50, shared.length * 22);
  }

  // Amount plausibility check
  const toleranceCap = matchedFamily?.allowSalesTaxOverage ? maxAmount * 1.2 : maxAmount + 0.01;
  if (line.amount > toleranceCap) {
    // Allow only if semantic match is very strong and within 2x? No: a $500 refund on Saks should not match a $50 credit unless capped, wait:
    // Actually on Saks/Hilton/Travel, statement credits never exceed the benefit cap! Rejecting > cap avoids matching a $280 merchandise return as a $50 Saks credit!
    return null;
  }

  let score = semanticScore;
  const reasons: string[] = [matchedFamily ? matchedFamily.label : 'Keyword match'];

  if (Math.abs(line.amount - maxAmount) <= 0.02) {
    score += 20;
    reasons.push(`exact $${maxAmount} amount`);
  } else if (
    matchedFamily?.allowSalesTaxOverage &&
    line.amount >= maxAmount &&
    line.amount <= maxAmount * 1.2
  ) {
    score += 18;
    reasons.push('membership + tax amount');
  } else if (line.amount < maxAmount) {
    score += 10;
    reasons.push(`partial $${line.amount.toFixed(2)} of $${maxAmount}`);
  }

  // Card / issuer / product / member disambiguation boosts
  if (digitsComparison === 'exact') {
    score += 45;
    reasons.push(`card ending ${card?.lastFourDigits}`);
  } else if (digitsComparison === 'suffix') {
    score += 38;
    reasons.push(`card ending ${card?.lastFourDigits}`);
  }

  const effectiveProductHint = line.cardProductHint ?? metadata.detectedCardProduct;
  if (effectiveProductHint && card) {
    if (card.name.toLowerCase() === effectiveProductHint.toLowerCase()) {
      score += 25;
      reasons.push(card.name);
    }
  }

  const effectiveIssuer = metadata.detectedIssuer ?? matchedFamily?.issuerHint ?? null;
  if (effectiveIssuer && card) {
    if (card.issuer.toLowerCase() === effectiveIssuer.toLowerCase()) {
      score += 12;
    } else {
      // Mismatched issuer (e.g. Amex credit line vs Chase card)
      return null;
    }
  }

  // Amex CSV "Platinum ..." vs Gold / Hilton / Delta card disambiguation
  if (/\bplatinum\b/i.test(line.description) && card && !/\bplatinum\b/i.test(card.name)) {
    score -= 18;
  }

  if (line.cardMemberHint && card) {
    const memberTokens = line.cardMemberHint.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    const cardOwnerText = `${resolveCardPlayerLabel(card) ?? ''} ${card.nickname ?? ''}`.toLowerCase();
    if (memberTokens.some((tok) => cardOwnerText.includes(tok))) {
      score += 30;
      reasons.push(`cardholder ${line.cardMemberHint}`);
    }
  }

  if (score < 45) return null;

  return {
    status,
    score,
    confidence: score >= 75 ? 'high' : 'medium',
    reason: reasons.join(' · '),
  };
}

export function reconcileStatementCredits(input: {
  metadata: StatementMetadata;
  creditLines: ParsedStatementCreditLine[];
  statuses: ReconcilableBenefitStatusInput[];
  /** Map of benefitStatusId -> Set of already-reconciled lineFingerprints. */
  existingClaimsByStatusId?: Map<string, Set<string>>;
  playerFilter?: string | null;
  creditCardId?: string | null;
  referenceDate?: Date;
}): StatementReconcilePreviewResult {
  const referenceDate = input.referenceDate ?? new Date();
  const year = referenceDate.getUTCFullYear();
  const playerFilter = input.playerFilter ?? ALL_PLAYERS_FILTER;
  const existingClaims = input.existingClaimsByStatusId ?? new Map<string, Set<string>>();

  // Filter candidate statuses by explicit cardId & playerFilter, excluding notUsable
  const scopedStatuses = input.statuses.filter((status) => {
    if (status.isNotUsable) return false;
    if (input.creditCardId) {
      return status.benefit.creditCard?.id === input.creditCardId;
    }
    return matchesPlayerFilter(status.benefit.creditCard, playerFilter);
  });

  const groupedMatches = new Map<
    string,
    {
      status: ReconcilableBenefitStatusInput;
      confidence: 'high' | 'medium';
      reasons: Set<string>;
      lines: Array<ParsedStatementCreditLine & { alreadyReconciled: boolean }>;
    }
  >();
  const ambiguousCredits: ReconcilerAmbiguousCredit[] = [];
  const unmatchedLines: ParsedStatementCreditLine[] = [];

  for (const line of input.creditLines) {
    // Fast path: if this exact lineFingerprint was previously reconciled against one of the scoped statuses, bind directly to it
    const previouslyClaimedStatus = scopedStatuses.find((s) =>
      existingClaims.get(s.id)?.has(line.lineFingerprint)
    );
    if (previouslyClaimedStatus) {
      const group = groupedMatches.get(previouslyClaimedStatus.id) ?? {
        status: previouslyClaimedStatus,
        confidence: 'high' as const,
        reasons: new Set<string>(['Previously reconciled statement credit']),
        lines: [],
      };
      group.lines.push({ ...line, alreadyReconciled: true });
      groupedMatches.set(previouslyClaimedStatus.id, group);
      continue;
    }

    const candidates = scopedStatuses
      .map((status) => scoreLineAgainstStatus(line, status, input.metadata, referenceDate))
      .filter((item): item is ScoredCandidate => item !== null)
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) {
      unmatchedLines.push(line);
      continue;
    }

    const top = candidates[0];
    const tiedDifferentCards = candidates.filter(
      (c) =>
        c.status.benefit.creditCard?.id !== top.status.benefit.creditCard?.id &&
        Math.abs(c.score - top.score) <= 5
    );

    if (tiedDifferentCards.length > 0) {
      const tiedAll = [top, ...tiedDifferentCards];
      ambiguousCredits.push({
        line,
        reason:
          'Matches multiple cards in your wallet — select which card or player received this credit.',
        candidates: tiedAll.map((c) => toCandidateBenefit(c.status, year)),
      });
      continue;
    }

    // If multiple occurrences exist on the SAME card in the same cycle, prefer an incomplete one
    const sameCardTies = candidates.filter(
      (c) =>
        c.status.benefit.creditCard?.id === top.status.benefit.creditCard?.id &&
        Math.abs(c.score - top.score) <= 2
    );
    const chosen = sameCardTies.find((c) => !c.status.isCompleted) ?? top;

    const group = groupedMatches.get(chosen.status.id) ?? {
      status: chosen.status,
      confidence: chosen.confidence,
      reasons: new Set<string>(),
      lines: [],
    };
    if (chosen.confidence === 'high') group.confidence = 'high';
    group.reasons.add(chosen.reason);
    group.lines.push({ ...line, alreadyReconciled: false });
    groupedMatches.set(chosen.status.id, group);
  }

  const matchedBenefits: ReconcilerMatchedBenefit[] = [];
  const alreadyClaimedBenefits: ReconcilerMatchedBenefit[] = [];
  const matchedCardIds = new Set<string>();

  for (const [, group] of groupedMatches) {
    const { status, confidence, reasons, lines } = group;
    if (status.benefit.creditCard?.id) {
      matchedCardIds.add(status.benefit.creditCard.id);
    }
    const maxAmount = Math.max(0, status.benefit.maxAmount ?? 0);
    const currentUsedAmount = Math.max(0, status.usedAmount ?? 0);
    const remainingCapacity = status.isCompleted
      ? 0
      : Math.max(0, Math.round((maxAmount - currentUsedAmount) * 100) / 100);

    const rawUnseenSum = lines
      .filter((l) => !l.alreadyReconciled)
      .reduce((sum, l) => sum + l.amount, 0);

    const claimableDeltaAmount = status.isCompleted
      ? 0
      : Math.round(Math.min(remainingCapacity, rawUnseenSum) * 100) / 100;
    const proposedUsedAmount = status.isCompleted
      ? Math.max(currentUsedAmount, maxAmount)
      : Math.round(Math.min(maxAmount, currentUsedAmount + claimableDeltaAmount) * 100) / 100;
    const willComplete = maxAmount > 0 && proposedUsedAmount >= maxAmount - 0.005;
    const alreadyClaimed = status.isCompleted || claimableDeltaAmount <= 0;

    const entry: ReconcilerMatchedBenefit = {
      benefitStatusId: status.id,
      benefitDescription: status.benefit.description,
      category: status.benefit.category,
      maxAmount,
      currentUsedAmount,
      claimableDeltaAmount,
      proposedUsedAmount,
      willComplete,
      alreadyClaimed,
      cycleStartDate: new Date(status.cycleStartDate).toISOString(),
      cycleEndDate: new Date(status.cycleEndDate).toISOString(),
      closesDec31: closesAtYearEnd(status.cycleEndDate, year),
      card: toCardSummary(status.benefit.creditCard),
      confidence,
      matchReason: Array.from(reasons).join('; '),
      matchedLines: lines,
    };

    if (alreadyClaimed) {
      alreadyClaimedBenefits.push(entry);
    } else {
      matchedBenefits.push(entry);
    }
  }

  matchedBenefits.sort(
    (a, b) =>
      Number(b.closesDec31) - Number(a.closesDec31) ||
      b.claimableDeltaAmount - a.claimableDeltaAmount
  );

  // Determine which cards are in scope for "Missing / Unposted Credits"
  const periodAnchorIso = input.metadata.statementPeriodEnd ?? null;
  const missingScopeStatuses = scopedStatuses.filter((status) => {
    if (status.isCompleted || !isStatementReimbursedBenefit(status)) return false;

    // Must be open during the statement period or at referenceDate
    const inPeriod = periodAnchorIso
      ? isDateWithinCycle(periodAnchorIso, status.cycleStartDate, status.cycleEndDate, referenceDate)
      : isDateWithinCycle(null, status.cycleStartDate, status.cycleEndDate, referenceDate);
    if (!inPeriod) return false;

    const card = status.benefit.creditCard;
    if (input.creditCardId) {
      return card?.id === input.creditCardId;
    }
    if (input.metadata.detectedCardDigits && card) {
      return compareCardDigits(card.lastFourDigits, input.metadata.detectedCardDigits) === 'exact' ||
        compareCardDigits(card.lastFourDigits, input.metadata.detectedCardDigits) === 'suffix';
    }
    if (matchedCardIds.size > 0 && card) {
      return matchedCardIds.has(card.id);
    }
    if (input.metadata.detectedCardProduct && card) {
      return card.name.toLowerCase() === input.metadata.detectedCardProduct.toLowerCase();
    }
    if (input.metadata.detectedIssuer && card) {
      return card.issuer.toLowerCase() === input.metadata.detectedIssuer.toLowerCase();
    }
    return true;
  });

  const fullySatisfiedByStatementIds = new Set(
    matchedBenefits.filter((m) => m.willComplete).map((m) => m.benefitStatusId)
  );
  const partialDeltaByStatusId = new Map(
    matchedBenefits.map((m) => [m.benefitStatusId, m.claimableDeltaAmount])
  );

  const missingCredits: ReconcilerMissingBenefit[] = missingScopeStatuses
    .filter((status) => !fullySatisfiedByStatementIds.has(status.id))
    .map((status) => {
      const maxAmount = Math.max(0, status.benefit.maxAmount ?? 0);
      const currentUsedAmount = Math.max(0, status.usedAmount ?? 0);
      const pendingDelta = partialDeltaByStatusId.get(status.id) ?? 0;
      const remainingAmount = Math.max(
        0,
        Math.round((maxAmount - currentUsedAmount - pendingDelta) * 100) / 100
      );
      return {
        benefitStatusId: status.id,
        benefitDescription: status.benefit.description,
        category: status.benefit.category,
        frequency: status.benefit.frequency,
        maxAmount,
        currentUsedAmount: Math.round((currentUsedAmount + pendingDelta) * 100) / 100,
        remainingAmount,
        cycleStartDate: new Date(status.cycleStartDate).toISOString(),
        cycleEndDate: new Date(status.cycleEndDate).toISOString(),
        closesDec31: closesAtYearEnd(status.cycleEndDate, year),
        usageWaySlug: status.usageWaySlug ?? null,
        card: toCardSummary(status.benefit.creditCard),
      };
    })
    .filter((item) => item.remainingAmount > 0)
    .sort(
      (a, b) =>
        Number(b.closesDec31) - Number(a.closesDec31) ||
        new Date(a.cycleEndDate).getTime() - new Date(b.cycleEndDate).getTime() ||
        b.remainingAmount - a.remainingAmount
    );

  const claimableTotalAmount = Math.round(
    matchedBenefits.reduce((sum, m) => sum + m.claimableDeltaAmount, 0) * 100
  ) / 100;
  const missingDec31 = missingCredits.filter((m) => m.closesDec31);
  const missingDec31Amount = Math.round(
    missingDec31.reduce((sum, m) => sum + m.remainingAmount, 0) * 100
  ) / 100;

  return {
    metadata: input.metadata,
    matchedBenefits,
    alreadyClaimedBenefits,
    ambiguousCredits,
    missingCredits,
    unmatchedLines,
    summary: {
      claimableCount: matchedBenefits.length,
      claimableTotalAmount,
      alreadyClaimedCount: alreadyClaimedBenefits.length,
      ambiguousCount: ambiguousCredits.length,
      missingCount: missingCredits.length,
      missingDec31Count: missingDec31.length,
      missingDec31Amount,
    },
  };
}
