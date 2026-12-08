// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { toCents, fromCents } from '../cycles/benefit-status-transitions.js';
import {
  ALL_PLAYERS_FILTER,
  matchesPlayerFilter,
  resolveCardPlayerLabel,
} from '../cycles/household-players.js';
import { closesAtYearEnd } from '../ics/year-end-rescue.js';
import {
  CREDIT_FAMILY_RULES,
  isStatementReimbursedBenefit,
  significantTokens,
  type CreditFamilyRule,
} from './credit-families.js';
import {
  detectCardProductFromText,
  detectIssuerFromText,
  hasExplicitIssuerOrCreditQualifier,
  isMerchantReturnDescription,
  normalizeFingerprintDescription,
} from './parsing-primitives.js';
import type {
  ParsedStatementCreditLine,
  ReconcilerAmbiguousCredit,
  ReconcilerCandidateBenefit,
  ReconcilerCardSummary,
  ReconcilerMatchedBenefit,
  ReconcilerMissingBenefit,
  ReconcilerUnmatchedReason,
  ReconcilerUnmatchedReasonsSummary,
  StatementMetadata,
  StatementReconcilePreviewResult,
  UnmatchedStatementCreditLine,
} from './types.js';

export interface ReconcilableBenefitStatusInput {
  id: string;
  cycleStartDate: Date | string;
  cycleEndDate: Date | string;
  occurrenceIndex?: number;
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
    reimbursementMechanism?: string | null;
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
    (cleanHint.length === 5 && cleanCard.length === 4 && cleanFilterEndsWithCard(cleanCard, cleanHint))
  ) {
    return 'suffix';
  }
  return 'mismatch';
}

function cleanFilterEndsWithCard(cleanCard: string, cleanHint: string): boolean {
  return cleanHint.length === 5 && cleanCard.length === 4 && cleanHint.endsWith(cleanCard);
}

function computeCycleClosesDec31(cycleEndDate: Date | string): boolean {
  const endDate = new Date(cycleEndDate);
  if (Number.isNaN(endDate.getTime())) return false;
  return closesAtYearEnd(endDate, endDate.getUTCFullYear());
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

function toCandidateBenefit(status: ReconcilableBenefitStatusInput): ReconcilerCandidateBenefit {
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
    closesDec31: computeCycleClosesDec31(status.cycleEndDate),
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

function doesCycleOverlapStatementScope(
  status: ReconcilableBenefitStatusInput,
  metadata: StatementMetadata,
  creditLines: readonly ParsedStatementCreditLine[],
  referenceDate: Date
): boolean {
  const startMs = new Date(status.cycleStartDate).setUTCHours(0, 0, 0, 0);
  const endMs = new Date(status.cycleEndDate).setUTCHours(23, 59, 59, 999);

  if (metadata.statementPeriodStart && metadata.statementPeriodEnd) {
    const periodStartMs = Date.parse(`${metadata.statementPeriodStart}T00:00:00.000Z`);
    const periodEndMs = Date.parse(`${metadata.statementPeriodEnd}T23:59:59.999Z`);
    if (!Number.isNaN(periodStartMs) && !Number.isNaN(periodEndMs)) {
      return startMs <= periodEndMs && endMs >= periodStartMs;
    }
  }

  if (metadata.statementPeriodEnd) {
    return isDateWithinCycle(
      metadata.statementPeriodEnd,
      status.cycleStartDate,
      status.cycleEndDate,
      referenceDate
    );
  }

  if (isDateWithinCycle(null, status.cycleStartDate, status.cycleEndDate, referenceDate)) {
    return true;
  }

  return creditLines.some(
    (line) =>
      Boolean(line.postedDate) &&
      isDateWithinCycle(line.postedDate, status.cycleStartDate, status.cycleEndDate, referenceDate)
  );
}

interface ScoredCandidate {
  status: ReconcilableBenefitStatusInput;
  score: number;
  confidence: 'high' | 'medium';
  reason: string;
}

const SPECIFIC_CONFLICT_FREE_FAMILIES = new Set(['travel-portal', 'dining']);

interface ScoreLineOptions {
  ignoreDateWindow?: boolean;
  ignoreCardConstraints?: boolean;
}

function scoreLineAgainstStatus(
  line: ParsedStatementCreditLine,
  status: ReconcilableBenefitStatusInput,
  metadata: StatementMetadata,
  referenceDate: Date,
  lyftCapableCardIds: ReadonlySet<string>,
  options?: ScoreLineOptions
): ScoredCandidate | null {
  const maxAmount = status.benefit.maxAmount ?? 0;
  if (maxAmount <= 0) return null;
  if (
    !options?.ignoreDateWindow &&
    !isDateWithinCycle(line.postedDate, status.cycleStartDate, status.cycleEndDate, referenceDate)
  ) {
    return null;
  }

  // H9: Reject merchant return/refund lines and bare merchant refunds lacking any credit/issuer qualifier
  if (isMerchantReturnDescription(line.description)) {
    return null;
  }
  if (!hasExplicitIssuerOrCreditQualifier(line.description)) {
    return null;
  }

  const card = status.benefit.creditCard;
  const effectiveDigitsHint = line.cardDigitsHint ?? metadata.detectedCardDigits;
  const digitsComparison = options?.ignoreCardConstraints
    ? 'none'
    : compareCardDigits(card?.lastFourDigits, effectiveDigitsHint);
  if (digitsComparison === 'mismatch') {
    return null;
  }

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

  // H9: Allow a Lyft credit to match a generic Rideshare benefit ONLY if the card does not
  // already have a dedicated Lyft benefit (e.g. HSBC Elite has both $5 Lyft + $10 Rideshare).
  if (
    !matchedFamily &&
    /\blyft\b/i.test(line.description) &&
    /\brideshare\b/i.test(status.benefit.description) &&
    (!card || !lyftCapableCardIds.has(card.id))
  ) {
    matchedFamily = CREDIT_FAMILY_RULES.find((r) => r.id === 'rideshare') ?? null;
    if (matchedFamily) {
      semanticScore = 58;
    }
  }

  if (!matchedFamily) {
    const lineTriggeredSpecificFamily = CREDIT_FAMILY_RULES.some(
      (r) =>
        !SPECIFIC_CONFLICT_FREE_FAMILIES.has(r.id) && r.statementPattern.test(line.description)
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

  const toleranceCapCents = matchedFamily?.allowSalesTaxOverage
    ? Math.round(toCents(maxAmount) * 1.2)
    : toCents(maxAmount) + 1;
  if (toCents(line.amount) > toleranceCapCents) {
    return null;
  }

  let score = semanticScore;
  const reasons: string[] = [matchedFamily ? matchedFamily.label : 'Keyword match'];

  const lineCents = toCents(line.amount);
  const maxCents = toCents(maxAmount);
  if (Math.abs(lineCents - maxCents) <= 2) {
    score += 20;
    reasons.push(`exact $${maxAmount} amount`);
  } else if (
    matchedFamily?.allowSalesTaxOverage &&
    lineCents >= maxCents &&
    lineCents <= Math.round(maxCents * 1.2)
  ) {
    score += 18;
    reasons.push('membership + tax amount');
  } else if (lineCents < maxCents) {
    score += 10;
    reasons.push(`partial $${line.amount.toFixed(2)} of $${maxAmount}`);
  }

  if (digitsComparison === 'exact') {
    score += 45;
    reasons.push(`card ending ${card?.lastFourDigits}`);
  } else if (digitsComparison === 'suffix') {
    score += 38;
    reasons.push(`card ending ${card?.lastFourDigits}`);
  }

  const effectiveProductHint =
    line.cardProductHint ??
    detectCardProductFromText(line.description) ??
    metadata.detectedCardProduct;
  if (effectiveProductHint && card) {
    if (card.name.toLowerCase() === effectiveProductHint.toLowerCase()) {
      score += 25;
      reasons.push(card.name);
    }
  }

  const rawLineIssuer = detectIssuerFromText(line.description);
  const lineIssuer =
    rawLineIssuer === 'Citi' && /\bciti\s+bike\b/i.test(line.description) ? null : rawLineIssuer;
  const familyIssuer = matchedFamily?.issuerHint ?? null;
  const headerIssuer = metadata.detectedIssuer ?? null;
  if (card) {
    const cardIssuerLower = card.issuer.toLowerCase();
    if (lineIssuer) {
      if (cardIssuerLower === lineIssuer.toLowerCase()) {
        score += 18;
      } else if (!options?.ignoreCardConstraints) {
        score -= 18;
      }
    } else if (familyIssuer && cardIssuerLower === familyIssuer.toLowerCase()) {
      score += 12;
    } else if (headerIssuer && cardIssuerLower === headerIssuer.toLowerCase()) {
      score += 12;
    } else if ((familyIssuer || headerIssuer) && !options?.ignoreCardConstraints) {
      score -= 15;
    }
  }

  if (
    !options?.ignoreCardConstraints &&
    /\bplatinum\b/i.test(line.description) &&
    card &&
    !/\bplatinum\b/i.test(card.name)
  ) {
    score -= 18;
  }
  if (/\bsapphire\b/i.test(line.description) && card) {
    if (/\bsapphire\b/i.test(card.name)) {
      score += 14;
    } else if (!options?.ignoreCardConstraints) {
      score -= 14;
    }
  }
  if (/\bventure\s*x\b/i.test(line.description) && card) {
    if (/\bventure\s*x\b/i.test(card.name)) {
      score += 14;
    } else if (!options?.ignoreCardConstraints) {
      score -= 14;
    }
  }

  if (line.cardMemberHint && card) {
    const memberTokens = line.cardMemberHint
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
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

function hasActiveRecordedUsage(status: ReconcilableBenefitStatusInput): boolean {
  return status.isCompleted || Math.max(0, status.usedAmount ?? 0) > 0;
}

function classifyUnmatchedLineReason(
  line: ParsedStatementCreditLine,
  metadata: StatementMetadata,
  scopeFilteredStatuses: readonly ReconcilableBenefitStatusInput[],
  scopedStatuses: readonly ReconcilableBenefitStatusInput[],
  allStatuses: readonly ReconcilableBenefitStatusInput[],
  referenceDate: Date,
  lyftCapableCardIds: ReadonlySet<string>
): ReconcilerUnmatchedReason {
  // Merchant returns/refunds or bare merchant lines lacking any credit/issuer qualifier never match perks.
  if (
    isMerchantReturnDescription(line.description) ||
    !hasExplicitIssuerOrCreditQualifier(line.description)
  ) {
    return 'no_merchant_match';
  }

  // 1. Matched a benefit cycle in scope that was explicitly closed out (marked not usable for this cycle).
  const closedInScope = scopeFilteredStatuses.filter((s) => s.isNotUsable);
  if (
    closedInScope.some(
      (status) =>
        scoreLineAgainstStatus(line, status, metadata, referenceDate, lyftCapableCardIds) !== null
    )
  ) {
    return 'already_completed';
  }

  // 2. Would have matched a card & benefit in scope if postedDate fell inside the active cycle window.
  if (
    scopeFilteredStatuses.some(
      (status) =>
        scoreLineAgainstStatus(line, status, metadata, referenceDate, lyftCapableCardIds, {
          ignoreDateWindow: true,
        }) !== null
    )
  ) {
    return 'outside_cycle';
  }

  // 3. No active tracked card in scope matched this credit's card digits, scope filter, issuer, product, or family.
  if (scopedStatuses.length === 0) {
    return 'no_matching_card';
  }

  const scopedIds = new Set(scopedStatuses.map((s) => s.id));
  if (
    allStatuses.some(
      (status) =>
        !scopedIds.has(status.id) &&
        !status.isNotUsable &&
        scoreLineAgainstStatus(line, status, metadata, referenceDate, lyftCapableCardIds) !== null
    )
  ) {
    return 'no_matching_card';
  }

  if (
    scopedStatuses.some(
      (status) =>
        scoreLineAgainstStatus(line, status, metadata, referenceDate, lyftCapableCardIds, {
          ignoreCardConstraints: true,
        }) !== null
    )
  ) {
    return 'no_matching_card';
  }

  const effectiveDigitsHint = line.cardDigitsHint ?? metadata.detectedCardDigits;
  if (effectiveDigitsHint) {
    const cardsInScope = scopedStatuses
      .map((s) => s.benefit.creditCard)
      .filter((c): c is NonNullable<ReconcilableBenefitStatusInput['benefit']['creditCard']> => Boolean(c));
    if (
      cardsInScope.length > 0 &&
      cardsInScope.every((c) => compareCardDigits(c.lastFourDigits, effectiveDigitsHint) === 'mismatch')
    ) {
      return 'no_matching_card';
    }
  }

  const effectiveProductHint =
    line.cardProductHint ?? detectCardProductFromText(line.description) ?? metadata.detectedCardProduct;
  if (
    effectiveProductHint &&
    !scopedStatuses.some(
      (s) => s.benefit.creditCard?.name.toLowerCase() === effectiveProductHint.toLowerCase()
    )
  ) {
    return 'no_matching_card';
  }

  const rawLineIssuer = detectIssuerFromText(line.description);
  const lineIssuer =
    rawLineIssuer === 'Citi' && /\bciti\s+bike\b/i.test(line.description) ? null : rawLineIssuer;
  const explicitIssuer = lineIssuer ?? metadata.detectedIssuer ?? null;
  if (
    explicitIssuer &&
    !scopedStatuses.some(
      (s) => s.benefit.creditCard?.issuer.toLowerCase() === explicitIssuer.toLowerCase()
    )
  ) {
    return 'no_matching_card';
  }

  const matchedFamily = CREDIT_FAMILY_RULES.find((r) => r.statementPattern.test(line.description));
  if (matchedFamily) {
    const hasBenefitForFamily = scopedStatuses.some(
      (s) =>
        matchedFamily.benefitPattern.test(s.benefit.description) ||
        (/\blyft\b/i.test(line.description) && /\brideshare\b/i.test(s.benefit.description))
    );
    if (!hasBenefitForFamily) {
      return 'no_matching_card';
    }
  }

  return 'no_merchant_match';
}

export function reconcileStatementCredits(input: {
  metadata: StatementMetadata;
  creditLines: ParsedStatementCreditLine[];
  statuses: ReconcilableBenefitStatusInput[];
  /** Map of benefitStatusId -> Set of already-reconciled lineFingerprints. */
  existingClaimsByStatusId?: Map<string, Set<string>>;
  /** Optional map of benefitStatusId -> existing semantic claim tuple counts (postedDate|normDesc|cents). */
  existingClaimTupleCountsByStatusId?: Map<string, Map<string, number>>;
  playerFilter?: string | null;
  creditCardId?: string | null;
  referenceDate?: Date;
}): StatementReconcilePreviewResult {
  const referenceDate = input.referenceDate ?? new Date();
  const playerFilter = input.playerFilter ?? ALL_PLAYERS_FILTER;
  const existingClaims = input.existingClaimsByStatusId ?? new Map<string, Set<string>>();
  const existingTupleCounts = input.existingClaimTupleCountsByStatusId;

  const scopeFilteredStatuses = input.statuses.filter((status) => {
    if (input.creditCardId) {
      return status.benefit.creditCard?.id === input.creditCardId;
    }
    return matchesPlayerFilter(status.benefit.creditCard, playerFilter);
  });
  const scopedStatuses = scopeFilteredStatuses.filter((status) => !status.isNotUsable);

  const lyftCapableCardIds = new Set<string>();
  for (const s of scopedStatuses) {
    if (s.benefit.creditCard && /\blyft\b/i.test(s.benefit.description)) {
      lyftCapableCardIds.add(s.benefit.creditCard.id);
    }
  }

  // C6: Track mutable remaining cents per status across lines so multi-occurrence
  // benefits (e.g. 2x $250 The Edit) spill cleanly from occ 0 to occ 1.
  const remainingCentsByStatusId = new Map<string, number>();
  for (const s of scopedStatuses) {
    const maxCents = Math.max(0, toCents(s.benefit.maxAmount));
    const usedCents = Math.max(0, toCents(s.usedAmount));
    remainingCentsByStatusId.set(
      s.id,
      s.isCompleted ? 0 : Math.max(0, maxCents - usedCents)
    );
  }

  const consumedExistingTupleCount = new Map<string, Map<string, number>>();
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
  const unmatchedLines: UnmatchedStatementCreditLine[] = [];
  const unmatchedReasons: ReconcilerUnmatchedReasonsSummary = {
    no_merchant_match: 0,
    outside_cycle: 0,
    no_matching_card: 0,
    already_completed: 0,
  };

  for (const line of input.creditLines) {
    const previouslyClaimedStatus = scopedStatuses.find(
      (s) => hasActiveRecordedUsage(s) && existingClaims.get(s.id)?.has(line.lineFingerprint)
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
      .map((status) =>
        scoreLineAgainstStatus(line, status, input.metadata, referenceDate, lyftCapableCardIds)
      )
      .filter((item): item is ScoredCandidate => item !== null)
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) {
      const unmatchedReason = classifyUnmatchedLineReason(
        line,
        input.metadata,
        scopeFilteredStatuses,
        scopedStatuses,
        input.statuses,
        referenceDate,
        lyftCapableCardIds
      );
      unmatchedReasons[unmatchedReason] += 1;
      unmatchedLines.push({ ...line, unmatchedReason });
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
        candidates: tiedAll.map((c) => toCandidateBenefit(c.status)),
      });
      continue;
    }

    const sameCardTies = candidates
      .filter(
        (c) =>
          c.status.benefit.creditCard?.id === top.status.benefit.creditCard?.id &&
          Math.abs(c.score - top.score) <= 2
      )
      .sort((a, b) => {
        const occA = a.status.occurrenceIndex ?? 0;
        const occB = b.status.occurrenceIndex ?? 0;
        if (occA !== occB) return occA - occB;
        return Date.parse(String(a.status.cycleStartDate)) - Date.parse(String(b.status.cycleStartDate));
      });

    // C6 & M5: First check if any active-usage tie on the same card already recorded
    // this semantic tuple (e.g. CSV with digits then text without digits) so retrying
    // does not spill a duplicate line into occ 1.
    const lineCents = toCents(line.amount);
    const tupleKey = `${line.postedDate ?? 'undated'}|${normalizeFingerprintDescription(line.description)}|${lineCents}`;

    let existingMatchCandidate: ScoredCandidate | null = null;
    for (const candidate of sameCardTies) {
      if (!hasActiveRecordedUsage(candidate.status)) continue;
      const totalExisting = existingTupleCounts?.get(candidate.status.id)?.get(tupleKey) ?? 0;
      const consumedMap = consumedExistingTupleCount.get(candidate.status.id);
      const consumed = consumedMap?.get(tupleKey) ?? 0;
      if (totalExisting > consumed) {
        const nextMap = consumedMap ?? new Map<string, number>();
        nextMap.set(tupleKey, consumed + 1);
        consumedExistingTupleCount.set(candidate.status.id, nextMap);
        existingMatchCandidate = candidate;
        break;
      }
    }

    const availableTies = sameCardTies.filter(
      (c) => (remainingCentsByStatusId.get(c.status.id) ?? 0) > 0
    );
    const chosen =
      existingMatchCandidate ??
      availableTies.find((c) => (remainingCentsByStatusId.get(c.status.id) ?? 0) === lineCents) ??
      availableTies[0] ??
      sameCardTies.find((c) => !c.status.isCompleted) ??
      top;

    const isSemanticDuplicate = existingMatchCandidate !== null;
    if (!isSemanticDuplicate) {
      const prevRem = remainingCentsByStatusId.get(chosen.status.id) ?? 0;
      remainingCentsByStatusId.set(chosen.status.id, Math.max(0, prevRem - lineCents));
    }

    const group = groupedMatches.get(chosen.status.id) ?? {
      status: chosen.status,
      confidence: chosen.confidence,
      reasons: new Set<string>(),
      lines: [],
    };
    if (chosen.confidence === 'high') group.confidence = 'high';
    group.reasons.add(
      isSemanticDuplicate ? 'Previously reconciled statement credit' : chosen.reason
    );
    group.lines.push({ ...line, alreadyReconciled: isSemanticDuplicate });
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
    const maxCents = Math.max(0, toCents(status.benefit.maxAmount));
    const currentUsedCents = Math.max(0, toCents(status.usedAmount));
    const remainingCapacityCents = status.isCompleted
      ? 0
      : Math.max(0, maxCents - currentUsedCents);

    const rawUnseenCents = lines
      .filter((l) => !l.alreadyReconciled)
      .reduce((sum, l) => sum + toCents(l.amount), 0);

    const claimableDeltaCents = status.isCompleted
      ? 0
      : Math.min(remainingCapacityCents, rawUnseenCents);
    const proposedUsedCents = status.isCompleted
      ? Math.max(currentUsedCents, maxCents)
      : Math.min(maxCents, currentUsedCents + claimableDeltaCents);
    const willComplete = maxCents > 0 && proposedUsedCents >= maxCents;
    const alreadyClaimed = status.isCompleted || claimableDeltaCents <= 0;

    const entry: ReconcilerMatchedBenefit = {
      benefitStatusId: status.id,
      benefitDescription: status.benefit.description,
      category: status.benefit.category,
      maxAmount: fromCents(maxCents),
      currentUsedAmount: fromCents(currentUsedCents),
      claimableDeltaAmount: fromCents(claimableDeltaCents),
      proposedUsedAmount: fromCents(proposedUsedCents),
      willComplete,
      alreadyClaimed,
      cycleStartDate: new Date(status.cycleStartDate).toISOString(),
      cycleEndDate: new Date(status.cycleEndDate).toISOString(),
      closesDec31: computeCycleClosesDec31(status.cycleEndDate),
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

  const missingScopeStatuses = scopedStatuses.filter((status) => {
    if (status.isCompleted || !isStatementReimbursedBenefit(status.benefit)) return false;
    if (!doesCycleOverlapStatementScope(status, input.metadata, input.creditLines, referenceDate)) {
      return false;
    }

    const card = status.benefit.creditCard;
    if (input.creditCardId) {
      return card?.id === input.creditCardId;
    }
    if (input.metadata.detectedCardDigits && card) {
      return (
        compareCardDigits(card.lastFourDigits, input.metadata.detectedCardDigits) === 'exact' ||
        compareCardDigits(card.lastFourDigits, input.metadata.detectedCardDigits) === 'suffix'
      );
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
  const partialDeltaCentsByStatusId = new Map(
    matchedBenefits.map((m) => [m.benefitStatusId, toCents(m.claimableDeltaAmount)])
  );

  const missingCredits: ReconcilerMissingBenefit[] = missingScopeStatuses
    .filter((status) => !fullySatisfiedByStatementIds.has(status.id))
    .map((status) => {
      const maxCents = Math.max(0, toCents(status.benefit.maxAmount));
      const currentUsedCents = Math.max(0, toCents(status.usedAmount));
      const pendingDeltaCents = partialDeltaCentsByStatusId.get(status.id) ?? 0;
      const remainingCents = Math.max(0, maxCents - currentUsedCents - pendingDeltaCents);
      return {
        benefitStatusId: status.id,
        benefitDescription: status.benefit.description,
        category: status.benefit.category,
        frequency: status.benefit.frequency,
        maxAmount: fromCents(maxCents),
        currentUsedAmount: fromCents(currentUsedCents + pendingDeltaCents),
        remainingAmount: fromCents(remainingCents),
        cycleStartDate: new Date(status.cycleStartDate).toISOString(),
        cycleEndDate: new Date(status.cycleEndDate).toISOString(),
        closesDec31: computeCycleClosesDec31(status.cycleEndDate),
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

  const claimableTotalAmount = fromCents(
    matchedBenefits.reduce((sum, m) => sum + toCents(m.claimableDeltaAmount), 0)
  );
  const missingDec31 = missingCredits.filter((m) => m.closesDec31);
  const missingDec31Amount = fromCents(
    missingDec31.reduce((sum, m) => sum + toCents(m.remainingAmount), 0)
  );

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
      unmatchedReasons,
    },
  };
}
