// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import { applyBenefitUsageMutation } from '../cycles/benefit-status-transitions.js';
import {
  buildBenefitTrackingModeMap,
  resolveBenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import {
  CustomBenefitRecordSchema,
  type BenefitStatusRecord,
  type CustomBenefitRecord,
} from '../repository/ledger-schema.js';
import type {
  AuditMeta,
  BenefitUsageWrite,
  CreateCustomBenefitInput,
  LedgerRepository,
  WalletState,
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
  state: WalletState,
  now: Date
): BenefitUsageWrite {
  const modeMap = buildBenefitTrackingModeMap(
    state.trackingPreferences.map((p) => ({
      creditCardId: p.creditCardId,
      benefitCatalogKey: p.benefitCatalogKey,
      customBenefitId: p.customBenefitId,
      mode: p.mode,
    }))
  );
  const trackingMode = resolveBenefitTrackingMode(modeMap, {
    creditCardId: resolved.status.creditCardId,
    benefitCatalogKey: resolved.status.benefitCatalogKey,
    customBenefitId: resolved.status.customBenefitId,
  });

  const next = applyBenefitUsageMutation(
    {
      usedAmount: resolved.status.usedAmount,
      isCompleted: resolved.status.isCompleted,
      maxAmount: resolved.maxAmount,
      trackingMode,
    },
    {
      usedAmount: item.usedAmount,
      addAmount: item.addAmount,
      markComplete: item.markComplete,
      markUnused: item.markUnused,
      markNotUsable: item.markNotUsable,
    },
    now
  );

  return {
    benefitStatusId: resolved.status.id,
    usedAmount: next.usedAmount,
    isCompleted: next.isCompleted,
    completedAt: next.completedAt ? next.completedAt.toISOString() : null,
    isNotUsable: next.isNotUsable,
    claimSource: next.claimSource,
  };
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
  const idempotencyKey = input.idempotencyKey ?? input.audit?.idempotencyKey;
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'set_benefit_usage',
    idempotencyKey,
  };

  // H5: Replay matching idempotencyKey before selector resolution so retries across
  // cycle boundaries or after state changes remain cleanly idempotent.
  if (idempotencyKey && typeof repo.findIdempotentReplay === 'function') {
    const replay = await repo.findIdempotentReplay(audit.toolName, idempotencyKey);
    if (replay && Array.isArray(replay.replayPayload) && replay.replayPayload.length > 0) {
      return {
        benefitStatus: replay.replayPayload[0] as BenefitStatusRecord,
        auditId: replay.auditId,
        revision: replay.revision,
        replayed: true,
      };
    }
  }

  await repo.ensureCyclesMaterialized(now, catalog);
  const state = await repo.loadWalletState(now);
  const resolved = resolveBenefitStatusSelector(state, catalog, now, {
    ...input,
    preferClaimed: input.markUnused === true,
  });
  const write = computeBenefitUsageWrite(resolved, input, state, now);

  const result = await repo.applyBenefitUsageUpdates([write], {
    expectedRevision: input.expectedRevision,
    idempotencyKey,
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
  const idempotencyKey = input.idempotencyKey ?? input.audit?.idempotencyKey;
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'batch_set_benefit_usage',
    idempotencyKey,
  };

  if (idempotencyKey && typeof repo.findIdempotentReplay === 'function') {
    const replay = await repo.findIdempotentReplay(audit.toolName, idempotencyKey);
    if (replay && Array.isArray(replay.replayPayload)) {
      return {
        updated: replay.replayPayload as BenefitStatusRecord[],
        auditId: replay.auditId,
        revision: replay.revision,
        replayed: true,
      };
    }
  }

  await repo.ensureCyclesMaterialized(now, catalog);
  const baseState = await repo.loadWalletState(now);

  // H4: Evaluate batch updates sequentially against an evolving in-memory copy of
  // benefitStatuses so consecutive addAmount entries accumulate and multi-occurrence
  // items step across occ 0, occ 1, ... instead of colliding on stale state.
  const workingState: WalletState = {
    ...baseState,
    benefitStatuses: baseState.benefitStatuses.map((s) => ({ ...s })),
  };

  const writes: BenefitUsageWrite[] = [];
  for (const item of input.updates) {
    const resolved = resolveBenefitStatusSelector(workingState, catalog, now, {
      ...item,
      preferClaimed: item.markUnused === true,
    });
    const write = computeBenefitUsageWrite(resolved, item, workingState, now);
    writes.push(write);

    const statusIdx = workingState.benefitStatuses.findIndex(
      (s) => s.id === write.benefitStatusId
    );
    if (statusIdx !== -1) {
      workingState.benefitStatuses[statusIdx] = {
        ...workingState.benefitStatuses[statusIdx],
        usedAmount: write.usedAmount,
        isCompleted: write.isCompleted,
        completedAt: write.completedAt,
        isNotUsable: write.isNotUsable,
        claimSource: write.claimSource,
      };
    }
  }

  return repo.applyBenefitUsageUpdates(writes, {
    expectedRevision: input.expectedRevision,
    idempotencyKey,
    audit,
    now,
  });
}

export type ManageCustomBenefitInput =
  | ({
      action: 'create';
      expectedRevision?: number;
      audit?: AuditMeta;
      now?: Date;
    } & CreateCustomBenefitInput)
  | {
      action: 'delete';
      benefitId: string;
      expectedRevision?: number;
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
    return repo.deleteCustomBenefit(input.benefitId.trim(), audit, {
      expectedRevision: input.expectedRevision,
      now,
    });
  }

  // H6: Validate complete CustomBenefitRecordSchema (occurrencesInCycle 1..12, endDate >= startDate,
  // valid enums, calendar-fixed duration <= 12) BEFORE calling repo.createCustomBenefit.
  const normalizedCandidate: CustomBenefitRecord = {
    id: 'cben_validation_probe',
    creditCardId: input.creditCardId ?? null,
    description: typeof input.description === 'string' ? input.description.trim() : '',
    category: typeof input.category === 'string' ? input.category.trim() : '',
    maxAmount: input.maxAmount,
    frequency: input.frequency as BenefitFrequency,
    startDate: input.startDate,
    endDate: input.endDate ?? null,
    cycleAlignment: input.cycleAlignment ?? BenefitCycleAlignment.CARD_ANNIVERSARY,
    fixedCycleStartMonth: input.fixedCycleStartMonth ?? null,
    fixedCycleDurationMonths: input.fixedCycleDurationMonths ?? null,
    occurrencesInCycle: input.occurrencesInCycle ?? 1,
  };

  const parsed = CustomBenefitRecordSchema.safeParse(normalizedCandidate);
  if (!parsed.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      parsed.error.issues[0]?.message ?? 'Invalid custom benefit configuration.',
      { details: { issues: parsed.error.issues } }
    );
  }

  const created = await repo.createCustomBenefit(
    {
      creditCardId: parsed.data.creditCardId,
      description: parsed.data.description,
      category: parsed.data.category,
      maxAmount: parsed.data.maxAmount,
      frequency: parsed.data.frequency,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      cycleAlignment: parsed.data.cycleAlignment,
      fixedCycleStartMonth: parsed.data.fixedCycleStartMonth,
      fixedCycleDurationMonths: parsed.data.fixedCycleDurationMonths,
      occurrencesInCycle: parsed.data.occurrencesInCycle,
    },
    audit,
    { expectedRevision: input.expectedRevision, now }
  );
  const { inserted } = await repo.ensureCyclesMaterialized(now, catalog);

  return {
    benefit: created.benefit,
    materializedCycleCount: inserted,
    auditId: created.auditId,
    revision: created.revision,
  };
}
