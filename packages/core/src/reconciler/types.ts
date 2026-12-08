// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

export type StatementSourceFormat = 'csv' | 'pdf' | 'text' | 'image';

export interface ParsedStatementCreditLine {
  /** Deterministic SHA-256 fingerprint for idempotent claiming. */
  lineFingerprint: string;
  /** YYYY-MM-DD in UTC when present on the statement row. */
  postedDate: string | null;
  description: string;
  /** Positive dollar value of the statement credit (e.g. 50 for -$50.00 credit). */
  amount: number;
  /** Raw source line or CSV row summary for audit display. */
  rawLine: string;
  /** Optional last 4 or 5 card digits extracted from row or statement header. */
  cardDigitsHint: string | null;
  /** Optional cardholder / member name extracted from CSV (e.g. Amex Card Member). */
  cardMemberHint: string | null;
  /** Optional issuer or product hint detected from statement header. */
  cardProductHint: string | null;
}

export interface StatementMetadata {
  sourceFormat: StatementSourceFormat;
  fileName: string | null;
  detectedCardDigits: string | null;
  detectedIssuer: string | null;
  detectedCardProduct: string | null;
  statementPeriodStart: string | null;
  statementPeriodEnd: string | null;
  totalRowsScanned: number;
  creditLinesDetected: number;
}

export interface ReconcilerCardSummary {
  id: string;
  name: string;
  displayName: string;
  issuer: string;
  lastFourDigits: string | null;
  nickname: string | null;
  playerLabel: string | null;
}

export interface ReconcilerCandidateBenefit {
  benefitStatusId: string;
  benefitDescription: string;
  category: string;
  frequency: string;
  maxAmount: number;
  currentUsedAmount: number;
  isCompleted: boolean;
  cycleStartDate: string;
  cycleEndDate: string;
  closesDec31: boolean;
  usageWaySlug: string | null;
  card: ReconcilerCardSummary | null;
}

export interface ReconcilerMatchedBenefit {
  benefitStatusId: string;
  benefitDescription: string;
  category: string;
  maxAmount: number;
  currentUsedAmount: number;
  /** Amount from unseen statement lines that will be added if claimed. */
  claimableDeltaAmount: number;
  /** Resulting usedAmount after applying claimableDeltaAmount (capped at maxAmount). */
  proposedUsedAmount: number;
  willComplete: boolean;
  alreadyClaimed: boolean;
  cycleStartDate: string;
  cycleEndDate: string;
  closesDec31: boolean;
  card: ReconcilerCardSummary | null;
  confidence: 'high' | 'medium';
  matchReason: string;
  matchedLines: Array<ParsedStatementCreditLine & { alreadyReconciled: boolean }>;
}

export interface ReconcilerAmbiguousCredit {
  line: ParsedStatementCreditLine;
  reason: string;
  candidates: ReconcilerCandidateBenefit[];
}

export interface ReconcilerMissingBenefit {
  benefitStatusId: string;
  benefitDescription: string;
  category: string;
  frequency: string;
  maxAmount: number;
  currentUsedAmount: number;
  remainingAmount: number;
  cycleStartDate: string;
  cycleEndDate: string;
  closesDec31: boolean;
  usageWaySlug: string | null;
  card: ReconcilerCardSummary | null;
}

export type ReconcilerUnmatchedReason =
  | 'no_merchant_match'
  | 'outside_cycle'
  | 'no_matching_card'
  | 'already_completed';

export interface ReconcilerUnmatchedReasonsSummary {
  no_merchant_match: number;
  outside_cycle: number;
  no_matching_card: number;
  already_completed: number;
}

export interface UnmatchedStatementCreditLine extends ParsedStatementCreditLine {
  /** Structured non-PII classification explaining why this line did not match an open benefit. */
  unmatchedReason?: ReconcilerUnmatchedReason;
}

export interface StatementReconcilePreviewResult {
  metadata: StatementMetadata;
  matchedBenefits: ReconcilerMatchedBenefit[];
  alreadyClaimedBenefits: ReconcilerMatchedBenefit[];
  ambiguousCredits: ReconcilerAmbiguousCredit[];
  missingCredits: ReconcilerMissingBenefit[];
  unmatchedLines: UnmatchedStatementCreditLine[];
  summary: {
    claimableCount: number;
    claimableTotalAmount: number;
    alreadyClaimedCount: number;
    ambiguousCount: number;
    missingCount: number;
    missingDec31Count: number;
    missingDec31Amount: number;
    unmatchedReasons: ReconcilerUnmatchedReasonsSummary;
  };
}

export interface ReconcileClaimSelection {
  benefitStatusId: string;
  lines: Array<{
    lineFingerprint: string;
    postedDate: string | null;
    description: string;
    amount: number;
  }>;
}

export interface StatementReconcileApplyResult {
  success: boolean;
  updatedCount: number;
  skippedIdempotentCount: number;
  totalRecordedAmount: number;
  updatedStatuses: Array<{
    benefitStatusId: string;
    usedAmount: number;
    isCompleted: boolean;
    maxAmount: number;
  }>;
}
