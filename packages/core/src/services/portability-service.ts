// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  LedgerDocumentV2Schema,
  type LedgerDocumentV2,
} from '../repository/ledger-schema.js';
import type {
  AuditMeta,
  ImportLedgerMode,
  ImportLedgerResult,
  LedgerRepository,
} from '../repository/types.js';
import { PerksCoreError, PerksErrorCode } from '../types/index.js';

export async function exportLedgerV2(repo: LedgerRepository): Promise<LedgerDocumentV2> {
  return repo.exportLedgerV2();
}

export async function importLedgerV2(
  repo: LedgerRepository,
  rawDocument: unknown,
  mode: ImportLedgerMode = 'merge',
  audit?: AuditMeta
): Promise<ImportLedgerResult> {
  const parsed = LedgerDocumentV2Schema.safeParse(rawDocument);
  if (!parsed.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ledger.json v2.0 payload: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
      { details: { issues: parsed.error.issues } }
    );
  }
  return repo.importLedgerV2(parsed.data, mode, audit);
}
