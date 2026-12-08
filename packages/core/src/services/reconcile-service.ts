// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { inferBenefitUsageWaySlug } from '../catalog/benefit-usage-matching.js';
import type { CatalogIndex } from '../catalog/catalog-index.js';
import { catalogDay, catalogLifecycleState } from '../catalog/lifecycle.js';
import { toCents } from '../cycles/benefit-status-transitions.js';
import {
  buildBenefitTrackingModeMap,
  resolveBenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import { endOfUtcDay, isValidIsoCalendarDate } from '../cycles/dateUtils.js';
import {
  reconcileStatementCredits,
  type ReconcilableBenefitStatusInput,
} from '../reconciler/matcher.js';
import { parseStatementContent } from '../reconciler/parser.js';
import {
  computeLineFingerprint,
  computeLineFingerprintBaseKey,
  normalizeFingerprintDescription,
} from '../reconciler/parsing-primitives.js';
import type {
  ParsedStatementCreditLine,
  ReconcileClaimSelection,
  ReconcilerAmbiguousCredit,
  ReconcilerMatchedBenefit,
  ReconcilerMissingBenefit,
  StatementMetadata,
  StatementReconcileApplyResult,
  StatementReconcilePreviewResult,
  StatementSourceFormat,
  UnmatchedStatementCreditLine,
} from '../reconciler/types.js';
import type { AuditMeta, LedgerRepository } from '../repository/types.js';
import { CardLifecycleStatus, PerksCoreError, PerksErrorCode } from '../types/index.js';
import { enrichCardsWithDisplayNames } from './selectors.js';

export interface StructuredStatementLineInput {
  postedDate: string | null;
  description: string;
  amount: number;
  cardDigitsHint?: string | null;
  cardMemberHint?: string | null;
  cardProductHint?: string | null;
}

export interface ReconcileStatementLinesInput {
  lines?: StructuredStatementLineInput[];
  text?: string;
  sourceFormat?: StatementSourceFormat;
  fileName?: string | null;
  mode?: 'apply' | 'preview';
  playerFilter?: string | null;
  creditCardId?: string | null;
  expectedRevision?: number;
  idempotencyKey?: string;
  audit?: AuditMeta;
  now?: Date;
}

export interface ReconcileStatementLinesResult {
  mode: 'apply' | 'preview';
  metadata: StatementMetadata;
  applied: StatementReconcileApplyResult['updatedStatuses'];
  matchedBenefits: ReconcilerMatchedBenefit[];
  alreadyClaimedBenefits: ReconcilerMatchedBenefit[];
  ambiguousCredits: ReconcilerAmbiguousCredit[];
  missingCredits: ReconcilerMissingBenefit[];
  unmatchedLines: UnmatchedStatementCreditLine[];
  summary: StatementReconcilePreviewResult['summary'] & {
    appliedCount: number;
    totalRecordedAmount: number;
    skippedIdempotentCount: number;
  };
  auditId?: string;
  revision: number;
  replayed?: boolean;
}

function normalizeStructuredLines(
  lines: readonly StructuredStatementLineInput[]
): { metadata: StatementMetadata; creditLines: ParsedStatementCreditLine[] } {
  const occurrenceCounter = new Map<string, number>();
  const creditLines: ParsedStatementCreditLine[] = [];

  for (const line of lines) {
    if (!line.description || !line.description.trim()) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'Each statement line requires a non-empty description.'
      );
    }
    if (!Number.isFinite(line.amount) || line.amount <= 0) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Statement line "${line.description}" must have a positive USD amount.`
      );
    }
    if (line.postedDate !== null && !isValidIsoCalendarDate(line.postedDate)) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid postedDate "${line.postedDate}"; expected YYYY-MM-DD or null.`
      );
    }

    const description = line.description.replace(/\s+/g, ' ').trim();
    const amount = Math.round(line.amount * 100) / 100;
    const cardDigitsHint = line.cardDigitsHint?.trim() || null;
    const cardMemberHint = line.cardMemberHint?.trim() || null;
    const cardProductHint = line.cardProductHint?.trim() || null;

    const baseKey = computeLineFingerprintBaseKey({
      postedDate: line.postedDate,
      description,
      amount,
      cardDigitsHint,
    });
    const duplicateIndex = occurrenceCounter.get(baseKey) ?? 0;
    occurrenceCounter.set(baseKey, duplicateIndex + 1);

    creditLines.push({
      lineFingerprint: computeLineFingerprint({
        postedDate: line.postedDate,
        description,
        amount,
        cardDigitsHint,
        duplicateIndex,
      }),
      postedDate: line.postedDate,
      description,
      amount,
      rawLine: `${line.postedDate ?? 'undated'} · ${description} · $${amount.toFixed(2)}`,
      cardDigitsHint,
      cardMemberHint,
      cardProductHint,
    });
  }

  const dates = creditLines
    .map((l) => l.postedDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const distinctDigits = Array.from(
    new Set(creditLines.map((l) => l.cardDigitsHint).filter((d): d is string => Boolean(d)))
  );
  const distinctProducts = Array.from(
    new Set(creditLines.map((l) => l.cardProductHint).filter((p): p is string => Boolean(p)))
  );

  const allLinesHaveDigits = creditLines.length > 0 && creditLines.every((l) => Boolean(l.cardDigitsHint));
  const allLinesHaveProduct = creditLines.length > 0 && creditLines.every((l) => Boolean(l.cardProductHint));

  return {
    metadata: {
      sourceFormat: 'text',
      fileName: null,
      detectedCardDigits: allLinesHaveDigits && distinctDigits.length === 1 ? distinctDigits[0] : null,
      detectedIssuer: null,
      detectedCardProduct: allLinesHaveProduct && distinctProducts.length === 1 ? distinctProducts[0] : null,
      statementPeriodStart: dates[0] ?? null,
      statementPeriodEnd: dates[dates.length - 1] ?? null,
      totalRowsScanned: lines.length,
      creditLinesDetected: creditLines.length,
    },
    creditLines,
  };
}

/**
 * Transport-agnostic statement reconciliation service shared across Local MCP/CLI
 * and Web Remote MCP. Parses structured `lines[]` or raw `text`, matches against
 * materialized tracked benefit cycles, and in `'apply'` mode idempotently records
 * all unambiguous matches via SHA-256 `lineFingerprint` dedupe.
 */
export async function reconcileStatementLines(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: ReconcileStatementLinesInput
): Promise<ReconcileStatementLinesResult> {
  const hasLines = Array.isArray(input.lines) && input.lines.length > 0;
  const hasText = typeof input.text === 'string' && input.text.trim().length > 0;

  if (!hasLines && !hasText) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Provide either structured lines[] or raw statement text to reconcile.'
    );
  }

  const now = input.now ?? new Date();
  const mode = input.mode ?? 'apply';
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'reconcile_statement_lines',
    idempotencyKey: input.idempotencyKey,
  };

  await repo.ensureCyclesMaterialized(now, catalog);
  const state = await repo.loadWalletState(now);
  const today = catalogDay(now);

  const enrichedCards = enrichCardsWithDisplayNames(state.cards);
  const cardById = new Map(enrichedCards.map((c) => [c.id, c]));
  const customById = new Map(state.customBenefits.map((b) => [b.id, b]));
  const trackingModeMap = buildBenefitTrackingModeMap(
    state.trackingPreferences.map((pref) => ({
      creditCardId: pref.creditCardId,
      benefitCatalogKey: pref.benefitCatalogKey,
      customBenefitId: pref.customBenefitId,
      mode: pref.mode,
    }))
  );

  const reconcilableStatuses: ReconcilableBenefitStatusInput[] = [];
  const activeClaimedStatusIds = new Set<string>();

  for (const status of state.benefitStatuses) {
    const trackingMode = resolveBenefitTrackingMode(trackingModeMap, {
      creditCardId: status.creditCardId,
      benefitCatalogKey: status.benefitCatalogKey,
      customBenefitId: status.customBenefitId,
    });
    if (trackingMode === 'IGNORE') continue;

    const card = status.creditCardId ? (cardById.get(status.creditCardId) ?? null) : null;
    // C3: Do not match credits against closed or product-changed cards unless explicitly targeted.
    if (card && card.lifecycleStatus !== CardLifecycleStatus.ACTIVE && !input.creditCardId) {
      continue;
    }

    let benefitMeta: {
      id: string;
      category: string;
      description: string;
      frequency: string;
      maxAmount: number | null;
      reimbursementMechanism?: string | null;
    } | null = null;
    let usageWaySlug: string | null = null;
    let effectiveCycleEndIso = status.cycleEndDate;

    if (status.benefitCatalogKey) {
      const found = catalog.getUsageWayForBenefit(status.benefitCatalogKey);
      if (!found) continue;
      if (
        catalogLifecycleState(found.card, today) !== 'active' ||
        catalogLifecycleState(found.benefit, today) !== 'active'
      ) {
        continue;
      }
      const upperBound = [found.benefit.sunsetAfter, found.card.sunsetAfter]
        .filter((x): x is string => Boolean(x))
        .sort()[0];
      if (upperBound) {
        if (status.cycleStartDate.slice(0, 10) > upperBound) continue;
        const boundIso = endOfUtcDay(upperBound).toISOString();
        if (boundIso < effectiveCycleEndIso) effectiveCycleEndIso = boundIso;
      }
      benefitMeta = {
        id: found.benefit.catalogKey,
        category: found.benefit.category,
        description: found.benefit.description,
        frequency: found.benefit.frequency,
        maxAmount: found.benefit.maxAmount,
        reimbursementMechanism:
          (found.benefit as { reimbursementMechanism?: string }).reimbursementMechanism ?? null,
      };
      usageWaySlug = found.usageWay?.slug ?? found.usageWaySlug;
    } else if (status.customBenefitId) {
      const custom = customById.get(status.customBenefitId);
      if (!custom) continue;
      if (today < custom.startDate || (custom.endDate && today > custom.endDate)) {
        continue;
      }
      if (custom.endDate) {
        if (status.cycleStartDate.slice(0, 10) > custom.endDate) continue;
        const boundIso = endOfUtcDay(custom.endDate).toISOString();
        if (boundIso < effectiveCycleEndIso) effectiveCycleEndIso = boundIso;
      }
      benefitMeta = {
        id: custom.id,
        category: custom.category,
        description: custom.description,
        frequency: custom.frequency,
        maxAmount: custom.maxAmount,
      };
      usageWaySlug = inferBenefitUsageWaySlug({
        category: custom.category,
        description: custom.description,
        cardName: card?.name ?? null,
      });
    } else {
      continue;
    }

    if (status.isCompleted || status.usedAmount > 0) {
      activeClaimedStatusIds.add(status.id);
    }

    reconcilableStatuses.push({
      id: status.id,
      cycleStartDate: status.cycleStartDate,
      cycleEndDate: effectiveCycleEndIso,
      occurrenceIndex: status.occurrenceIndex,
      isCompleted: status.isCompleted,
      isNotUsable: status.isNotUsable,
      usedAmount: status.usedAmount,
      usageWaySlug,
      benefit: {
        ...benefitMeta,
        creditCard: card
          ? {
              id: card.id,
              name: card.name,
              displayName: card.displayName,
              issuer: card.issuer,
              lastFourDigits: card.lastFourDigits,
              nickname: card.nickname,
              playerLabel: card.resolvedPlayerLabel,
            }
          : null,
      },
    });
  }

  const existingClaimsByStatusId = new Map<string, Set<string>>();
  const existingClaimTupleCountsByStatusId = new Map<string, Map<string, number>>();
  for (const claim of state.statementClaims) {
    if (!activeClaimedStatusIds.has(claim.benefitStatusId)) continue;
    const set = existingClaimsByStatusId.get(claim.benefitStatusId) ?? new Set<string>();
    set.add(claim.lineFingerprint);
    existingClaimsByStatusId.set(claim.benefitStatusId, set);

    const tupleKey = `${claim.postedDate ?? 'undated'}|${normalizeFingerprintDescription(claim.description)}|${toCents(claim.amount)}`;
    const tupleMap =
      existingClaimTupleCountsByStatusId.get(claim.benefitStatusId) ?? new Map<string, number>();
    tupleMap.set(tupleKey, (tupleMap.get(tupleKey) ?? 0) + 1);
    existingClaimTupleCountsByStatusId.set(claim.benefitStatusId, tupleMap);
  }

  const parsed = hasLines
    ? normalizeStructuredLines(input.lines!)
    : parseStatementContent({
        text: input.text!,
        sourceFormat: input.sourceFormat,
        fileName: input.fileName ?? null,
        referenceDate: now,
      });

  const preview = reconcileStatementCredits({
    metadata: parsed.metadata,
    creditLines: parsed.creditLines,
    statuses: reconcilableStatuses,
    existingClaimsByStatusId,
    existingClaimTupleCountsByStatusId,
    playerFilter: input.playerFilter ?? null,
    creditCardId: input.creditCardId ?? null,
    referenceDate: now,
  });

  if (mode === 'preview') {
    return {
      mode: 'preview',
      metadata: preview.metadata,
      applied: [],
      matchedBenefits: preview.matchedBenefits,
      alreadyClaimedBenefits: preview.alreadyClaimedBenefits,
      ambiguousCredits: preview.ambiguousCredits,
      missingCredits: preview.missingCredits,
      unmatchedLines: preview.unmatchedLines,
      summary: {
        ...preview.summary,
        appliedCount: 0,
        totalRecordedAmount: 0,
        skippedIdempotentCount: 0,
      },
      revision: state.revision,
    };
  }

  const selections: ReconcileClaimSelection[] = preview.matchedBenefits
    .map((match) => ({
      benefitStatusId: match.benefitStatusId,
      lines: match.matchedLines
        .filter((line) => !line.alreadyReconciled)
        .map((line) => ({
          lineFingerprint: line.lineFingerprint,
          postedDate: line.postedDate,
          description: line.description,
          amount: line.amount,
        })),
    }))
    .filter((selection) => selection.lines.length > 0);

  const applied = await repo.applyReconciledClaims(selections, {
    expectedRevision: input.expectedRevision,
    idempotencyKey: input.idempotencyKey,
    audit,
    now,
    catalog,
  });

  return {
    mode: 'apply',
    metadata: preview.metadata,
    applied: applied.result.updatedStatuses,
    matchedBenefits: preview.matchedBenefits,
    alreadyClaimedBenefits: preview.alreadyClaimedBenefits,
    ambiguousCredits: preview.ambiguousCredits,
    missingCredits: preview.missingCredits,
    unmatchedLines: preview.unmatchedLines,
    summary: {
      ...preview.summary,
      appliedCount: applied.result.updatedCount,
      totalRecordedAmount: applied.result.totalRecordedAmount,
      skippedIdempotentCount: applied.result.skippedIdempotentCount,
    },
    ...(applied.auditId ? { auditId: applied.auditId } : {}),
    revision: applied.revision,
    replayed: applied.replayed,
  };
}
