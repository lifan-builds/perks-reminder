// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import { isBenefitTrackingMode } from '../cycles/benefit-tracking-modes.js';
import type {
  BenefitStatusRecord,
  TrackingPreferenceRecord,
} from '../repository/ledger-schema.js';
import type { AuditMeta, LedgerRepository } from '../repository/types.js';
import {
  PerksCoreError,
  PerksErrorCode,
  type BenefitTrackingMode,
} from '../types/index.js';
import { resolveTrackingTargetSelector, type BenefitSelectorInput } from './selectors.js';

export interface SetTrackingModeInput extends BenefitSelectorInput {
  mode: BenefitTrackingMode;
  expectedRevision?: number;
  audit?: AuditMeta;
  now?: Date;
}

export async function setTrackingMode(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: SetTrackingModeInput
): Promise<{
  trackingPreference: TrackingPreferenceRecord;
  updatedOpenStatus: BenefitStatusRecord | null;
  updatedOpenStatuses: BenefitStatusRecord[];
  auditId: string;
  revision: number;
}> {
  if (!isBenefitTrackingMode(input.mode)) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid tracking mode "${String(input.mode)}"; expected TRACK, AUTO_CLAIM, or IGNORE.`
    );
  }

  const now = input.now ?? new Date();
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'set_tracking_mode',
  };

  await repo.ensureCyclesMaterialized(now, catalog);
  const state = await repo.loadWalletState(now);
  const target = resolveTrackingTargetSelector(state, catalog, now, input);

  const result = await repo.setTrackingMode(target, input.mode, now, audit, catalog, {
    expectedRevision: input.expectedRevision,
  });
  return {
    trackingPreference: result.trackingPreference,
    updatedOpenStatus: result.updatedOpenStatus,
    updatedOpenStatuses: result.updatedOpenStatuses,
    auditId: result.auditId,
    revision: result.revision,
  };
}
