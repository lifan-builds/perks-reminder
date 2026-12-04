// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type {
  ReconcileClaimSelection,
  ReconcilerMatchedBenefit,
  StatementReconcileApplyResult,
  StatementReconcilePreviewResult,
} from '@/lib/statement-reconciler/types';

export function buildReconcilerClaimSelections(
  preview: StatementReconcilePreviewResult | null,
  selectedStatusIds: ReadonlySet<string>,
  resolvedAmbiguousByFp: Readonly<Record<string, string>>
): ReconcileClaimSelection[] {
  if (!preview) return [];
  const byStatusId = new Map<string, ReconcileClaimSelection['lines']>();

  for (const match of preview.matchedBenefits) {
    if (!selectedStatusIds.has(match.benefitStatusId)) continue;
    const unseen = match.matchedLines
      .filter((l) => !l.alreadyReconciled)
      .map((l) => ({
        lineFingerprint: l.lineFingerprint,
        postedDate: l.postedDate,
        description: l.description,
        amount: l.amount,
      }));
    if (unseen.length > 0) {
      byStatusId.set(match.benefitStatusId, unseen);
    }
  }

  for (const amb of preview.ambiguousCredits) {
    const chosenStatusId = resolvedAmbiguousByFp[amb.line.lineFingerprint];
    if (!chosenStatusId) continue;
    const existing = byStatusId.get(chosenStatusId) ?? [];
    existing.push({
      lineFingerprint: amb.line.lineFingerprint,
      postedDate: amb.line.postedDate,
      description: amb.line.description,
      amount: amb.line.amount,
    });
    byStatusId.set(chosenStatusId, existing);
  }

  return Array.from(byStatusId.entries()).map(([benefitStatusId, lines]) => ({
    benefitStatusId,
    lines,
  }));
}

export function computeSelectedClaimTotal(
  preview: StatementReconcilePreviewResult | null,
  selectedStatusIds: ReadonlySet<string>,
  resolvedAmbiguousByFp: Readonly<Record<string, string>>
): number {
  if (!preview) return 0;
  const plannedByStatus = new Map<string, { rawDelta: number; cap: number }>();

  for (const match of preview.matchedBenefits) {
    if (!selectedStatusIds.has(match.benefitStatusId)) continue;
    plannedByStatus.set(match.benefitStatusId, {
      rawDelta: match.claimableDeltaAmount,
      cap: Math.max(0, match.maxAmount - match.currentUsedAmount),
    });
  }

  for (const amb of preview.ambiguousCredits) {
    const chosenId = resolvedAmbiguousByFp[amb.line.lineFingerprint];
    if (!chosenId) continue;
    const candidate = amb.candidates.find((c) => c.benefitStatusId === chosenId);
    const existing = plannedByStatus.get(chosenId) ?? {
      rawDelta: 0,
      cap: candidate
        ? Math.max(0, candidate.maxAmount - candidate.currentUsedAmount)
        : amb.line.amount,
    };
    existing.rawDelta += amb.line.amount;
    plannedByStatus.set(chosenId, existing);
  }

  let sum = 0;
  for (const { rawDelta, cap } of plannedByStatus.values()) {
    sum += Math.min(cap, rawDelta);
  }
  return Math.round(sum * 100) / 100;
}

export function applyOptimisticReconcileResult(
  current: StatementReconcilePreviewResult,
  result: StatementReconcileApplyResult,
  resolvedAmbiguousByFp: Readonly<Record<string, string>>
): StatementReconcilePreviewResult {
  const updatedMap = new Map(result.updatedStatuses.map((u) => [u.benefitStatusId, u]));

  const remainingMatched = current.matchedBenefits.filter(
    (m) => !updatedMap.has(m.benefitStatusId)
  );

  const claimedByStatusId = new Map<string, ReconcilerMatchedBenefit>();
  for (const existing of current.alreadyClaimedBenefits) {
    claimedByStatusId.set(existing.benefitStatusId, existing);
  }

  for (const matched of current.matchedBenefits) {
    const u = updatedMap.get(matched.benefitStatusId);
    if (!u) continue;
    claimedByStatusId.set(matched.benefitStatusId, {
      ...matched,
      currentUsedAmount: u.usedAmount,
      claimableDeltaAmount: 0,
      proposedUsedAmount: u.usedAmount,
      willComplete: u.isCompleted,
      alreadyClaimed: true,
      matchedLines: matched.matchedLines.map((l) => ({ ...l, alreadyReconciled: true })),
    });
  }

  const remainingAmbiguous = current.ambiguousCredits.filter(
    (amb) => !resolvedAmbiguousByFp[amb.line.lineFingerprint]
  );

  for (const amb of current.ambiguousCredits) {
    const chosenStatusId = resolvedAmbiguousByFp[amb.line.lineFingerprint];
    if (!chosenStatusId) continue;
    const u = updatedMap.get(chosenStatusId);
    const candidate = amb.candidates.find((c) => c.benefitStatusId === chosenStatusId);
    const existingClaimed = claimedByStatusId.get(chosenStatusId);
    const reconciledLine = { ...amb.line, alreadyReconciled: true };

    if (existingClaimed) {
      claimedByStatusId.set(chosenStatusId, {
        ...existingClaimed,
        currentUsedAmount: u ? u.usedAmount : existingClaimed.currentUsedAmount,
        proposedUsedAmount: u ? u.usedAmount : existingClaimed.proposedUsedAmount,
        willComplete: u ? u.isCompleted : existingClaimed.willComplete,
        matchedLines: [...existingClaimed.matchedLines, reconciledLine],
      });
    } else if (candidate) {
      const usedAmount = u ? u.usedAmount : candidate.currentUsedAmount;
      const isCompleted = u ? u.isCompleted : candidate.isCompleted;
      claimedByStatusId.set(chosenStatusId, {
        benefitStatusId: chosenStatusId,
        benefitDescription: candidate.benefitDescription,
        category: candidate.category,
        maxAmount: candidate.maxAmount,
        currentUsedAmount: usedAmount,
        claimableDeltaAmount: 0,
        proposedUsedAmount: usedAmount,
        willComplete: isCompleted,
        alreadyClaimed: true,
        cycleStartDate: candidate.cycleStartDate,
        cycleEndDate: candidate.cycleEndDate,
        closesDec31: candidate.closesDec31,
        card: candidate.card,
        confidence: 'high',
        matchReason: 'Assigned by cardholder',
        matchedLines: [reconciledLine],
      });
    }
  }

  const nextMissingCredits = current.missingCredits
    .map((missing) => {
      const u = updatedMap.get(missing.benefitStatusId);
      if (!u) return missing;
      if (u.isCompleted) return null;
      const remainingAmount = Math.max(
        0,
        Math.round((u.maxAmount - u.usedAmount) * 100) / 100
      );
      if (remainingAmount <= 0) return null;
      return {
        ...missing,
        currentUsedAmount: u.usedAmount,
        remainingAmount,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const nextAlreadyClaimed = Array.from(claimedByStatusId.values());
  const nextMissingDec31 = nextMissingCredits.filter((m) => m.closesDec31);

  return {
    ...current,
    matchedBenefits: remainingMatched,
    alreadyClaimedBenefits: nextAlreadyClaimed,
    ambiguousCredits: remainingAmbiguous,
    missingCredits: nextMissingCredits,
    summary: {
      claimableCount: remainingMatched.length,
      claimableTotalAmount:
        Math.round(remainingMatched.reduce((s, m) => s + m.claimableDeltaAmount, 0) * 100) / 100,
      alreadyClaimedCount: nextAlreadyClaimed.length,
      ambiguousCount: remainingAmbiguous.length,
      missingCount: nextMissingCredits.length,
      missingDec31Count: nextMissingDec31.length,
      missingDec31Amount:
        Math.round(nextMissingDec31.reduce((s, m) => s + m.remainingAmount, 0) * 100) / 100,
    },
  };
}
