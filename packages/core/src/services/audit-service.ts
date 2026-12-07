// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { AuditLogEntry } from '../repository/ledger-schema.js';
import type { AuditMeta, LedgerRepository, UndoAuditResult } from '../repository/types.js';
import { PerksCoreError, PerksErrorCode } from '../types/index.js';

export interface UndoOrListAuditInput {
  auditId?: string;
  listRecentLimit?: number;
  expectedRevision?: number;
  force?: boolean;
  audit?: AuditMeta;
  now?: Date;
}

export async function undoOrListAuditEntries(
  repo: LedgerRepository,
  input: UndoOrListAuditInput = {}
): Promise<UndoAuditResult | { entries: AuditLogEntry[] }> {
  if (input.auditId && input.auditId.trim()) {
    const audit: AuditMeta = input.audit ?? {
      actor: 'agent',
      toolName: 'undo_audit_entry',
    };
    return repo.undoAuditEntry(input.auditId.trim(), audit, {
      expectedRevision: input.expectedRevision,
      force: input.force,
      now: input.now,
    });
  }

  const limit = input.listRecentLimit ?? 10;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'listRecentLimit must be a positive integer.'
    );
  }

  const entries = await repo.listAuditLog(limit);
  return { entries };
}
