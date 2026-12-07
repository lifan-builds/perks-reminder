// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  PerksCoreError,
  PerksErrorCode,
  type BenefitStatusClaimSource,
  type BenefitTrackingMode,
} from '../types/index.js';

export interface BenefitStatusTransitionInput {
  isCompleted: boolean;
  usedAmount: number | null;
  benefit: {
    maxAmount: number | null;
  };
}

export interface BenefitStatusTransitionData {
  isCompleted: boolean;
  completedAt: Date | null;
  usedAmount: number;
}

export interface BenefitUsageMutationInput {
  usedAmount?: number;
  addAmount?: number;
  markComplete?: boolean;
  markUnused?: boolean;
  markNotUsable?: boolean;
  status?: 'completed' | 'open' | 'not_usable' | 'partial';
}

export interface BenefitUsageMutationResult {
  usedAmount: number;
  isCompleted: boolean;
  completedAt: Date | null;
  isNotUsable: boolean;
  claimSource: BenefitStatusClaimSource | null;
}

/** Convert a dollar figure cleanly to integer cents, avoiding IEEE-754 drift. */
export function toCents(amount: number | null | undefined): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100);
}

/** Convert integer cents back to exact 2-decimal USD. */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function transitionToggleCompletion(
  status: BenefitStatusTransitionInput,
  completedAt: Date = new Date()
): BenefitStatusTransitionData {
  return !status.isCompleted
    ? transitionFullCompletion(status, completedAt)
    : transitionResetCompletion();
}

export function transitionAddPartialCompletion(
  status: BenefitStatusTransitionInput,
  amount: number,
  completedAt: Date = new Date()
): BenefitStatusTransitionData {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive number.');
  }

  const maxCents = Math.max(0, toCents(status.benefit.maxAmount));
  const currentCents = Math.max(0, toCents(status.usedAmount));
  const addCents = toCents(amount);
  const nextCents =
    maxCents > 0 ? Math.min(currentCents + addCents, maxCents) : currentCents + addCents;
  const isCompleted = maxCents > 0 && nextCents >= maxCents;

  return {
    usedAmount: fromCents(nextCents),
    isCompleted,
    completedAt: isCompleted ? completedAt : null,
  };
}

export function transitionFullCompletion(
  status: BenefitStatusTransitionInput,
  completedAt: Date = new Date()
): BenefitStatusTransitionData {
  const maxCents = Math.max(0, toCents(status.benefit.maxAmount));
  const preservedCents = Math.max(0, toCents(status.usedAmount));
  return {
    usedAmount: maxCents > 0 ? fromCents(maxCents) : fromCents(preservedCents),
    isCompleted: true,
    completedAt,
  };
}

export function transitionResetCompletion(): BenefitStatusTransitionData {
  return {
    usedAmount: 0,
    isCompleted: false,
    completedAt: null,
  };
}

/**
 * Single authoritative BenefitStatus state-machine transition helper used by
 * `setBenefitUsage`, `batchSetBenefitUsage`, and `ingestBenefitStatus`.
 */
export function applyBenefitUsageMutation(
  current: {
    usedAmount: number;
    isCompleted: boolean;
    maxAmount: number | null;
    trackingMode?: BenefitTrackingMode;
  },
  mutation: BenefitUsageMutationInput,
  now: Date = new Date()
): BenefitUsageMutationResult {
  const maxCents = Math.max(0, toCents(current.maxAmount));
  const statusHint = mutation.status;

  if (statusHint !== undefined) {
    // Structured ingest path (`status` + optional numeric amounts)
    if (
      mutation.markComplete === true ||
      mutation.markUnused === true ||
      mutation.markNotUsable === true
    ) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'Cannot combine status with markComplete, markUnused, or markNotUsable flags.'
      );
    }
    if (mutation.usedAmount !== undefined && mutation.addAmount !== undefined) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'Provide either usedAmount or addAmount, not both.'
      );
    }

    if (statusHint === 'completed') {
      if (mutation.usedAmount !== undefined) {
        if (!Number.isFinite(mutation.usedAmount) || mutation.usedAmount < 0) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            'usedAmount must be a finite number >= 0.'
          );
        }
        if (maxCents > 0 && toCents(mutation.usedAmount) < maxCents) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            `Conflicting mutation: status="completed" requires usedAmount >= maxAmount (${fromCents(maxCents)}), got ${mutation.usedAmount}.`
          );
        }
      }
      if (mutation.addAmount !== undefined) {
        if (!Number.isFinite(mutation.addAmount) || mutation.addAmount <= 0) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            'addAmount must be a finite number > 0.'
          );
        }
        const next = transitionAddPartialCompletion(
          { isCompleted: current.isCompleted, usedAmount: current.usedAmount, benefit: { maxAmount: current.maxAmount } },
          mutation.addAmount,
          now
        );
        return {
          usedAmount: maxCents > 0 ? fromCents(maxCents) : next.usedAmount,
          isCompleted: true,
          completedAt: now,
          isNotUsable: false,
          claimSource: 'USER',
        };
      }
      const next = transitionFullCompletion(
        { isCompleted: current.isCompleted, usedAmount: current.usedAmount, benefit: { maxAmount: current.maxAmount } },
        now
      );
      return {
        ...next,
        isNotUsable: false,
        claimSource: 'USER',
      };
    }

    if (statusHint === 'not_usable') {
      if (mutation.usedAmount !== undefined || mutation.addAmount !== undefined) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Cannot combine status="not_usable" with usedAmount or addAmount.'
        );
      }
      return {
        usedAmount: fromCents(Math.max(0, toCents(current.usedAmount))),
        isCompleted: false,
        completedAt: null,
        isNotUsable: true,
        claimSource: 'USER',
      };
    }

    if (statusHint === 'open' && mutation.usedAmount === undefined && mutation.addAmount === undefined) {
      return {
        ...transitionResetCompletion(),
        isNotUsable: false,
        claimSource: current.trackingMode === 'AUTO_CLAIM' ? 'USER' : null,
      };
    }
    // Falls through to `usedAmount` / `addAmount` for 'partial' or 'open' with numeric value
  }

  const mutationFlags = [
    mutation.usedAmount !== undefined,
    mutation.markComplete === true,
    mutation.markUnused === true,
    mutation.markNotUsable === true,
    mutation.addAmount !== undefined,
  ].filter(Boolean).length;

  if (mutationFlags === 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Provide one usage mutation: usedAmount, markComplete, markUnused, markNotUsable, or addAmount.'
    );
  }
  if (mutationFlags > 1) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Conflicting usage mutations: specify only one of usedAmount, addAmount, markComplete, markUnused, or markNotUsable.'
    );
  }

  if (mutation.markUnused) {
    return {
      ...transitionResetCompletion(),
      isNotUsable: false,
      claimSource: current.trackingMode === 'AUTO_CLAIM' ? 'USER' : null,
    };
  }

  if (mutation.markNotUsable) {
    return {
      usedAmount: fromCents(Math.max(0, toCents(current.usedAmount))),
      isCompleted: false,
      completedAt: null,
      isNotUsable: true,
      claimSource: 'USER',
    };
  }

  if (mutation.markComplete) {
    const next = transitionFullCompletion(
      { isCompleted: current.isCompleted, usedAmount: current.usedAmount, benefit: { maxAmount: current.maxAmount } },
      now
    );
    return {
      ...next,
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  if (mutation.usedAmount !== undefined) {
    if (!Number.isFinite(mutation.usedAmount) || mutation.usedAmount < 0) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'usedAmount must be a finite number >= 0.'
      );
    }
    const rawCents = toCents(mutation.usedAmount);
    const nextCents = maxCents > 0 ? Math.min(rawCents, maxCents) : rawCents;
    const isCompleted = maxCents > 0 && nextCents >= maxCents;
    return {
      usedAmount: fromCents(nextCents),
      isCompleted,
      completedAt: isCompleted ? now : null,
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  if (mutation.addAmount !== undefined) {
    if (!Number.isFinite(mutation.addAmount) || mutation.addAmount <= 0) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'addAmount must be a finite number > 0.'
      );
    }
    const next = transitionAddPartialCompletion(
      { isCompleted: current.isCompleted, usedAmount: current.usedAmount, benefit: { maxAmount: current.maxAmount } },
      mutation.addAmount,
      now
    );
    return {
      ...next,
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  throw new PerksCoreError(PerksErrorCode.VALIDATION_ERROR, 'Unsupported benefit usage mutation.');
}
