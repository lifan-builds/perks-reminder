// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { closesAtYearEnd } from '../ics/year-end-rescue.js';
import {
  ALL_PLAYERS_FILTER,
  matchesPlayerFilter,
  resolveCardPlayerLabel,
} from '../cycles/household-players.js';
import {
  CREDIT_FAMILY_RULES,
  isStatementReimbursedBenefit,
  significantTokens,
  type CreditFamilyRule,
} from './credit-families.js';
import {
  detectCardProductFromText,
  detectIssuerFromText,
} from './parsing-primitives.js';
import type {
  ParsedStatementCreditLine,
  ReconcilerAmbiguousCredit,
  ReconcilerCandidateBenefit,
  ReconcilerCardSummary,
  ReconcilerMatchedBenefit,
  ReconcilerMissingBenefit,
  StatementMetadata,
  StatementReconcilePreviewResult,
} from './types.js';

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
      (r) =>
        r.id !== 'travel-portal' && r.id !== 'dining' && r.statementPattern.test(line.description)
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

  const toleranceCap = matchedFamily?.allowSalesTaxOverage ? maxAmount * 1.2 : maxAmount + 0.01;
  if (line.amount > toleranceCap) {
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

  // Soft-score issuer agreement so a merchant mention like "CITI BIKE" or a
  // multi-issuer paste never hard-rejects a valid card match. Explicit issuer
  // mentions in the line description itself (e.g. "CHASE SAPPHIRE TRAVEL CREDIT")
  // take precedence over statement-wide headerIssuer.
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
      } else {
        score -= 18;
      }
    } else if (familyIssuer && cardIssuerLower === familyIssuer.toLowerCase()) {
      score += 12;
    } else if (headerIssuer && cardIssuerLower === headerIssuer.toLowerCase()) {
      score += 12;
    } else if (familyIssuer || headerIssuer) {
      score -= 15;
    }
  }

  if (/\bplatinum\b/i.test(line.description) && card && !/\bplatinum\b/i.test(card.name)) {
    score -= 18;
  }
  if (/\bsapphire\b/i.test(line.description) && card) {
    score += /\bsapphire\b/i.test(card.name) ? 14 : -14;
  }
  if (/\bventure\s*x\b/i.test(line.description) && card) {
    score += /\bventure\s*x\b/i.test(card.name) ? 14 : -14;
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
  const playerFilter = input.playerFilter ?? ALL_PLAYERS_FILTER;
  const existingClaims = input.existingClaimsByStatusId ?? new Map<string, Set<string>>();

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
    // Only bind prior StatementCreditClaim rows when the status still holds active
    // recorded usage; if the user undid/reset the benefit (usedAmount === 0 && !isCompleted),
    // allow the credit line to be re-claimed cleanly.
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
        candidates: tiedAll.map((c) => toCandidateBenefit(c.status)),
      });
      continue;
    }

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

  const claimableTotalAmount =
    Math.round(matchedBenefits.reduce((sum, m) => sum + m.claimableDeltaAmount, 0) * 100) / 100;
  const missingDec31 = missingCredits.filter((m) => m.closesDec31);
  const missingDec31Amount =
    Math.round(missingDec31.reduce((sum, m) => sum + m.remainingAmount, 0) * 100) / 100;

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
