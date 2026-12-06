// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import { transitionAddPartialCompletion } from '../cycles/benefit-status-transitions.js';
import {
  IsoDateSchema,
  type BenefitStatusRecord,
  type CustomBenefitRecord,
} from '../repository/ledger-schema.js';
import type {
  AuditMeta,
  BenefitUsageWrite,
  CreateCustomBenefitInput,
  LedgerRepository,
} from '../repository/types.js';
import {
  BenefitCycleAlignment,
  BenefitFrequency,
  PerksCoreError,
  PerksErrorCode,
} from '../types/index.js';
import {
  resolveBenefitStatusSelector,
  type BenefitSelectorInput,
  type ResolvedStatusDescriptor,
} from './selectors.js';

export interface SetBenefitUsageItem extends BenefitSelectorInput {
  usedAmount?: number;
  markComplete?: boolean;
  markUnused?: boolean;
  markNotUsable?: boolean;
  addAmount?: number;
}

export interface SetBenefitUsageInput extends SetBenefitUsageItem {
  expectedRevision?: number;
  idempotencyKey?: string;
  audit?: AuditMeta;
  now?: Date;
}

export interface BatchSetBenefitUsageInput {
  updates: SetBenefitUsageItem[];
  expectedRevision?: number;
  idempotencyKey?: string;
  audit?: AuditMeta;
  now?: Date;
}

function computeBenefitUsageWrite(
  resolved: ResolvedStatusDescriptor,
  item: SetBenefitUsageItem,
  now: Date
): BenefitUsageWrite {
  const mutationFlags = [
    item.usedAmount !== undefined,
    item.markComplete === true,
    item.markUnused === true,
    item.markNotUsable === true,
    item.addAmount !== undefined,
  ].filter(Boolean).length;

  if (mutationFlags === 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Provide one usage mutation: usedAmount, markComplete, markUnused, markNotUsable, or addAmount.'
    );
  }

  const maxAmount = Math.max(0, resolved.maxAmount ?? 0);

  if (item.markUnused) {
    return {
      benefitStatusId: resolved.status.id,
      usedAmount: 0,
      isCompleted: false,
      completedAt: null,
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  if (item.markNotUsable) {
    return {
      benefitStatusId: resolved.status.id,
      usedAmount: resolved.status.usedAmount,
      isCompleted: false,
      completedAt: null,
      isNotUsable: true,
      claimSource: 'USER',
    };
  }

  if (item.markComplete) {
    return {
      benefitStatusId: resolved.status.id,
      usedAmount: maxAmount > 0 ? maxAmount : resolved.status.usedAmount,
      isCompleted: true,
      completedAt: now.toISOString(),
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  if (item.usedAmount !== undefined) {
    if (!Number.isFinite(item.usedAmount) || item.usedAmount < 0) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'usedAmount must be a finite number >= 0.'
      );
    }
    const clamped =
      maxAmount > 0 ? Math.min(item.usedAmount, maxAmount) : item.usedAmount;
    const rounded = Math.round(clamped * 100) / 100;
    const isCompleted = maxAmount > 0 && rounded >= maxAmount - 0.005;
    return {
      benefitStatusId: resolved.status.id,
      usedAmount: rounded,
      isCompleted,
      completedAt: isCompleted ? now.toISOString() : null,
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  if (item.addAmount !== undefined) {
    if (!Number.isFinite(item.addAmount) || item.addAmount <= 0) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'addAmount must be a finite number > 0.'
      );
    }
    const transition = transitionAddPartialCompletion(
      {
        isCompleted: resolved.status.isCompleted,
        usedAmount: resolved.status.usedAmount,
        benefit: { maxAmount: resolved.maxAmount },
      },
      item.addAmount,
      now
    );
    return {
      benefitStatusId: resolved.status.id,
      usedAmount: Math.round(transition.usedAmount * 100) / 100,
      isCompleted: transition.isCompleted,
      completedAt: transition.completedAt ? transition.completedAt.toISOString() : null,
      isNotUsable: false,
      claimSource: 'USER',
    };
  }

  throw new PerksCoreError(
    PerksErrorCode.VALIDATION_ERROR,
    'Unsupported benefit usage mutation.'
  );
}

export async function setBenefitUsage(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: SetBenefitUsageInput
): Promise<{
  benefitStatus: BenefitStatusRecord;
  auditId: string;
  revision: number;
  replayed: boolean;
}> {
  const now = input.now ?? new Date();
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'set_benefit_usage',
    idempotencyKey: input.idempotencyKey,
  };

  await repo.ensureCyclesMaterialized(now, catalog);
  const state = await repo.loadWalletState(now);
  const resolved = resolveBenefitStatusSelector(state, catalog, now, input);
  const write = computeBenefitUsageWrite(resolved, input, now);

  const result = await repo.applyBenefitUsageUpdates([write], {
    expectedRevision: input.expectedRevision,
    idempotencyKey: input.idempotencyKey,
    audit: {
      ...audit,
      summary:
        audit.summary ??
        `Set ${resolved.description}${resolved.card ? ` on ${resolved.card.displayName}` : ''} to $${write.usedAmount}`,
    },
    now,
  });

  return {
    benefitStatus: result.updated[0],
    auditId: result.auditId,
    revision: result.revision,
    replayed: result.replayed,
  };
}

export async function batchSetBenefitUsage(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: BatchSetBenefitUsageInput
): Promise<{
  updated: BenefitStatusRecord[];
  auditId: string;
  revision: number;
  replayed: boolean;
}> {
  if (!Array.isArray(input.updates) || input.updates.length === 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'updates[] must contain at least one benefit usage update.'
    );
  }

  const now = input.now ?? new Date();
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'batch_set_benefit_usage',
    idempotencyKey: input.idempotencyKey,
  };

  await repo.ensureCyclesMaterialized(now, catalog);
  const state = await repo.loadWalletState(now);

  // Resolve and validate every item before executing any write (atomic batch).
  const writes: BenefitUsageWrite[] = input.updates.map((item) => {
    const resolved = resolveBenefitStatusSelector(state, catalog, now, item);
    return computeBenefitUsageWrite(resolved, item, now);
  });

  return repo.applyBenefitUsageUpdates(writes, {
    expectedRevision: input.expectedRevision,
    idempotencyKey: input.idempotencyKey,
    audit,
    now,
  });
}

export type ManageCustomBenefitInput =
  | ({
      action: 'create';
      audit?: AuditMeta;
      now?: Date;
    } & CreateCustomBenefitInput)
  | {
      action: 'delete';
      benefitId: string;
      audit?: AuditMeta;
      now?: Date;
    };

export async function manageCustomBenefit(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: ManageCustomBenefitInput
): Promise<
  | { benefit: CustomBenefitRecord; materializedCycleCount: number; auditId: string; revision: number }
  | { deletedBenefitId: string; auditId: string; revision: number }
> {
  const now = input.now ?? new Date();
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'manage_custom_benefit',
  };

  if (input.action === 'delete') {
    if (!input.benefitId?.trim()) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'benefitId is required when action is "delete".'
      );
    }
    return repo.deleteCustomBenefit(input.benefitId.trim(), audit);
  }

  if (!input.description?.trim() || !input.category?.trim()) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'description and category are required when creating a custom benefit.'
    );
  }
  if (!IsoDateSchema.safeParse(input.startDate).success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid startDate "${input.startDate}"; expected YYYY-MM-DD.`
    );
  }
  if (input.endDate !== undefined && input.endDate !== null && !IsoDateSchema.safeParse(input.endDate).success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid endDate "${input.endDate}"; expected YYYY-MM-DD.`
    );
  }
  if (input.maxAmount !== null && (!Number.isFinite(input.maxAmount) || input.maxAmount < 0)) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'maxAmount must be null or a finite number >= 0.'
    );
  }
  if (
    input.cycleAlignment === BenefitCycleAlignment.CALENDAR_FIXED &&
    (input.fixedCycleDurationMonths ?? 0) > 12
  ) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'CALENDAR_FIXED windows longer than 12 months are not supported; use CARD_ANNIVERSARY.'
    );
  }

  const created = await repo.createCustomBenefit(
    {
      creditCardId: input.creditCardId ?? null,
      description: input.description.trim(),
      category: input.category.trim(),
      maxAmount: input.maxAmount,
      frequency: input.frequency as BenefitFrequency,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      cycleAlignment: input.cycleAlignment ?? BenefitCycleAlignment.CARD_ANNIVERSARY,
      fixedCycleStartMonth: input.fixedCycleStartMonth ?? null,
      fixedCycleDurationMonths: input.fixedCycleDurationMonths ?? null,
      occurrencesInCycle: input.occurrencesInCycle ?? 1,
    },
    audit
  );
  const { inserted } = await repo.ensureCyclesMaterialized(now, catalog);

  return {
    benefit: created.benefit,
    materializedCycleCount: inserted,
    auditId: created.auditId,
    revision: created.revision,
  };
}
