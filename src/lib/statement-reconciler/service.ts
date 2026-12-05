// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { Prisma, type PrismaClient } from '@/generated/prisma';
import { createCardDisplayNameMap } from '@perks-reminder/core';
import { deduplicateBenefitStatusesForDashboard } from '@/lib/benefit-dashboard';
import {
  fetchEffectiveBenefitStatuses,
  fetchEffectiveCardTerms,
  findEffectiveBenefitStatus,
} from '@/lib/effective-benefit';
import { excludeIgnoredBenefits } from '@perks-reminder/core';
import { loadBenefitTrackingModes } from '@/lib/benefit-tracking-preferences';
import { transitionAddPartialCompletion } from '@perks-reminder/core';
import { isValidIsoCalendarDate, parseStatementContent } from '@perks-reminder/core';
import { reconcileStatementCredits, type ReconcilableBenefitStatusInput } from '@perks-reminder/core';
import type {
  ReconcileClaimSelection,
  StatementReconcileApplyResult,
  StatementReconcilePreviewResult,
  StatementSourceFormat,
} from '@perks-reminder/core';

const PRIOR_YEAR_LOOKBACK_MS = 90 * 86_400_000;

type ReconcilerDatabase = Pick<
  PrismaClient,
  | '$queryRaw'
  | '$transaction'
  | 'creditCard'
  | 'benefitStatus'
  | 'benefitTrackingPreference'
  | 'statementCreditClaim'
>;

export async function previewStatementReconciliationForUser(
  database: ReconcilerDatabase,
  input: {
    userId: string;
    text: string;
    sourceFormat?: StatementSourceFormat;
    fileName?: string | null;
    playerFilter?: string | null;
    creditCardId?: string | null;
    now?: Date;
  }
): Promise<StatementReconcilePreviewResult> {
  const now = input.now ?? new Date();
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
  const lookbackStart = new Date(now.getTime() - PRIOR_YEAR_LOOKBACK_MS);
  const cycleEndOnOrAfter = lookbackStart < yearStart ? lookbackStart : yearStart;

  const [storedCards, cardTerms, rawStatuses, trackingModes, priorClaims] = await Promise.all([
    database.creditCard.findMany({ where: { userId: input.userId } }),
    fetchEffectiveCardTerms(database, input.userId),
    fetchEffectiveBenefitStatuses(database, {
      userId: input.userId,
      cycleEndOnOrAfter,
    }),
    loadBenefitTrackingModes(database, input.userId),
    database.statementCreditClaim.findMany({
      where: { userId: input.userId },
      select: { benefitStatusId: true, lineFingerprint: true },
    }),
  ]);

  const termsById = new Map(cardTerms.map((term) => [term.creditCardId, term]));
  const mergedCards = storedCards.map((card) => {
    const terms = termsById.get(card.id);
    return terms ? { ...card, name: terms.name, issuer: terms.issuer } : card;
  });
  const displayNameMap = createCardDisplayNameMap(mergedCards);
  const cardById = new Map(mergedCards.map((c) => [c.id, c]));

  const trackedStatuses = excludeIgnoredBenefits(rawStatuses, trackingModes);
  const augmented = trackedStatuses.map((status) => {
    const card = status.benefit.creditCard;
    if (!card) {
      return {
        ...status,
        benefit: { ...status.benefit, creditCard: null },
      };
    }
    const storedCard = cardById.get(card.id);
    return {
      ...status,
      benefit: {
        ...status.benefit,
        creditCard: {
          ...card,
          playerLabel: storedCard?.playerLabel ?? card.playerLabel ?? null,
          displayName: displayNameMap.get(card.id) ?? card.name,
        },
      },
    };
  });

  const deduplicated = deduplicateBenefitStatusesForDashboard(augmented);
  const activeClaimedStatusIds = new Set(
    deduplicated
      .filter((s) => s.isCompleted || Math.max(0, s.usedAmount ?? 0) > 0)
      .map((s) => s.id)
  );

  const existingClaimsByStatusId = new Map<string, Set<string>>();
  for (const claim of priorClaims) {
    if (!activeClaimedStatusIds.has(claim.benefitStatusId)) continue;
    const set = existingClaimsByStatusId.get(claim.benefitStatusId) ?? new Set<string>();
    set.add(claim.lineFingerprint);
    existingClaimsByStatusId.set(claim.benefitStatusId, set);
  }

  const parsed = parseStatementContent({
    text: input.text,
    sourceFormat: input.sourceFormat,
    fileName: input.fileName ?? null,
    referenceDate: now,
  });

  return reconcileStatementCredits({
    metadata: parsed.metadata,
    creditLines: parsed.creditLines,
    statuses: deduplicated as ReconcilableBenefitStatusInput[],
    existingClaimsByStatusId,
    playerFilter: input.playerFilter ?? null,
    creditCardId: input.creditCardId ?? null,
    referenceDate: now,
  });
}

export async function applyStatementReconciliationClaims(
  database: ReconcilerDatabase,
  input: {
    userId: string;
    claims: ReconcileClaimSelection[];
    now?: Date;
  }
): Promise<StatementReconcileApplyResult> {
  const now = input.now ?? new Date();
  if (input.claims.length === 0) {
    return {
      success: true,
      updatedCount: 0,
      skippedIdempotentCount: 0,
      totalRecordedAmount: 0,
      updatedStatuses: [],
    };
  }

  // Coalesce duplicate benefitStatusId entries in claims[] and validate postedDate format upfront
  const mergedLinesByStatusId = new Map<string, ReconcileClaimSelection['lines']>();
  const statusOrder: string[] = [];
  for (const selection of input.claims) {
    for (const line of selection.lines) {
      if (line.postedDate !== null && !isValidIsoCalendarDate(line.postedDate)) {
        throw new Error('Invalid postedDate format; expected YYYY-MM-DD.');
      }
    }
    const existing = mergedLinesByStatusId.get(selection.benefitStatusId);
    if (existing) {
      existing.push(...selection.lines);
    } else {
      statusOrder.push(selection.benefitStatusId);
      mergedLinesByStatusId.set(selection.benefitStatusId, [...selection.lines]);
    }
  }

  // Lock BenefitStatus rows in deterministic sorted order to prevent deadlocks and concurrent lost updates
  const sortedLockIds = [...statusOrder].sort((a, b) => a.localeCompare(b));

  return database.$transaction(async (tx) => {
    for (const lockId of sortedLockIds) {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id"
        FROM "BenefitStatus"
        WHERE "id" = ${lockId} AND "userId" = ${input.userId}
        FOR UPDATE
      `);
    }

    let updatedCount = 0;
    let skippedIdempotentCount = 0;
    let totalRecordedAmount = 0;
    const updatedStatuses: StatementReconcileApplyResult['updatedStatuses'] = [];

    for (const benefitStatusId of statusOrder) {
      const rawLines = mergedLinesByStatusId.get(benefitStatusId) ?? [];
      const status = await findEffectiveBenefitStatus(tx, input.userId, benefitStatusId);
      if (!status) {
        throw new Error('Benefit status not found or permission denied.');
      }

      const uniqueLinesByFp = new Map<string, ReconcileClaimSelection['lines'][number]>();
      for (const line of rawLines) {
        if (line.amount > 0 && line.lineFingerprint) {
          uniqueLinesByFp.set(line.lineFingerprint, line);
        }
      }
      const candidateLines = Array.from(uniqueLinesByFp.values());
      if (candidateLines.length === 0) continue;

      const currentUsed = Math.max(0, status.usedAmount ?? 0);
      const existingClaims = await tx.statementCreditClaim.findMany({
        where: {
          userId: input.userId,
          benefitStatusId: status.id,
          lineFingerprint: { in: candidateLines.map((l) => l.lineFingerprint) },
        },
        select: { lineFingerprint: true },
      });

      // If the user undid/reset the benefit back to $0 && !isCompleted, purge stale
      // StatementCreditClaim rows so the credit can be cleanly re-claimed.
      let existingFpSet: Set<string>;
      if (!status.isCompleted && currentUsed === 0) {
        if (existingClaims.length > 0) {
          await tx.statementCreditClaim.deleteMany({
            where: {
              userId: input.userId,
              benefitStatusId: status.id,
            },
          });
        }
        existingFpSet = new Set<string>();
      } else {
        existingFpSet = new Set(existingClaims.map((c) => c.lineFingerprint));
      }

      const unseenLines = candidateLines.filter((l) => !existingFpSet.has(l.lineFingerprint));
      skippedIdempotentCount += candidateLines.length - unseenLines.length;

      if (unseenLines.length === 0) {
        continue;
      }

      if (status.isCompleted) {
        skippedIdempotentCount += unseenLines.length;
        continue;
      }

      const rawDelta = unseenLines.reduce((sum, l) => sum + l.amount, 0);
      if (rawDelta <= 0) continue;

      const transition = transitionAddPartialCompletion(
        {
          isCompleted: status.isCompleted,
          usedAmount: status.usedAmount,
          benefit: { maxAmount: status.benefit.maxAmount },
        },
        rawDelta,
        now
      );

      const updated = await tx.benefitStatus.updateMany({
        where: { id: status.id, userId: input.userId },
        data: {
          usedAmount: transition.usedAmount,
          isCompleted: transition.isCompleted,
          completedAt: transition.completedAt,
          isNotUsable: false,
          claimSource: 'USER',
        },
      });
      if (updated.count === 0) {
        throw new Error('Benefit status not found or permission denied.');
      }

      await tx.statementCreditClaim.createMany({
        data: unseenLines.map((line) => ({
          userId: input.userId,
          benefitStatusId: status.id,
          creditCardId: status.creditCardId ?? status.benefit.creditCard?.id ?? null,
          lineFingerprint: line.lineFingerprint,
          postedDate: line.postedDate ? new Date(`${line.postedDate}T00:00:00.000Z`) : null,
          description: line.description.slice(0, 300),
          amount: Math.round(line.amount * 100) / 100,
        })),
        skipDuplicates: true,
      });

      const recordedDelta = Math.max(
        0,
        Math.round((transition.usedAmount - currentUsed) * 100) / 100
      );
      totalRecordedAmount = Math.round((totalRecordedAmount + recordedDelta) * 100) / 100;
      updatedCount += 1;
      updatedStatuses.push({
        benefitStatusId: status.id,
        usedAmount: transition.usedAmount,
        isCompleted: transition.isCompleted,
        maxAmount: Math.max(0, status.benefit.maxAmount ?? 0),
      });
    }

    return {
      success: true,
      updatedCount,
      skippedIdempotentCount,
      totalRecordedAmount,
      updatedStatuses,
    };
  });
}
