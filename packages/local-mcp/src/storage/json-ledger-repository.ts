// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import { ZodError } from 'zod';
import {
  createEmptyLedgerDocumentV2,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  PerksCoreError,
  PerksErrorCode,
  type AtomicBatchOutcome,
  type AuditLogEntry,
  type AuditMeta,
  type BenefitStatusRecord,
  type BenefitTrackingMode,
  type BenefitUsageWrite,
  type CardRecord,
  type CatalogIndex,
  type CreateCardInput,
  type CreateCustomBenefitInput,
  type CustomBenefitRecord,
  type ImportLedgerMode,
  type ImportLedgerResult,
  type LedgerDocumentV2,
  type LedgerRepository,
  type ReconcileClaimSelection,
  type RepoMutationOptions,
  type RunAtomicBatchOptions,
  type RunAtomicBatchResult,
  type StatementReconcileApplyResult,
  type TrackingPreferenceRecord,
  type TrackingTarget,
  type UndoAuditResult,
  type UpdateCardInput,
  type UpdateCardRepoOptions,
  type WalletState,
} from '@perks-reminder/core';
import { atomicWriteFileSync, createFileExclusiveSync } from './atomic-write.js';
import { expandUserPath, resolveLedgerPath } from './config.js';

export interface JsonLedgerRepositoryOptions {
  /** Explicit ledger path; falls back to `resolveLedgerPath()` precedence if omitted. */
  ledgerPath?: string;
  catalog?: CatalogIndex;
  getCatalog?: () => CatalogIndex;
  maxAuditEntries?: number;
  now?: () => Date;
  env?: Record<string, string | undefined>;
  homeDir?: string;
  configPath?: string;
}

/**
 * Disk-backed `LedgerRepository` storing canonical `LedgerDocumentV2` JSON.
 *
 * Guarantees:
 * - Auto-initializes a clean empty `LedgerDocumentV2` if the target file does not exist.
 * - Reloads from disk before each read and serializes writes within this instance.
 * - Writes atomically via same-directory temp file + `fsync` + `renameSync`.
 * - Delegates all domain state transitions to `@perks-reminder/core`'s `InMemoryLedgerRepository`
 *   to avoid duplicating business rules.
 */
export class JsonLedgerRepository implements LedgerRepository {
  public readonly ledgerPath: string;
  private readonly getCatalog: () => CatalogIndex;
  private readonly maxAuditEntries?: number;
  private readonly nowProvider: () => Date;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(options: JsonLedgerRepositoryOptions = {}) {
    this.ledgerPath = options.ledgerPath
      ? expandUserPath(options.ledgerPath, { homeDir: options.homeDir })
      : resolveLedgerPath({
          env: options.env,
          homeDir: options.homeDir,
          configPath: options.configPath,
        }).ledgerPath;
    const defaultCatalog = options.catalog ?? getDefaultCatalogIndex();
    this.getCatalog = options.getCatalog ?? (() => defaultCatalog);
    this.maxAuditEntries = options.maxAuditEntries;
    this.nowProvider = options.now ?? (() => new Date());
  }

  private readLedgerFile(): string | null {
    try {
      return fs.readFileSync(this.ledgerPath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') {
        return null;
      }
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Failed to read ledger file ${this.ledgerPath}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private loadOrInitDocument(): LedgerDocumentV2 {
    const raw = this.readLedgerFile();
    if (raw !== null) return this.parseJson(raw);

    const initial = createEmptyLedgerDocumentV2({
      now: this.nowProvider(),
      catalogVersion: this.getCatalog().version,
    });
    const serialized = `${JSON.stringify(initial, null, 2)}\n`;
    const created = createFileExclusiveSync(this.ledgerPath, serialized);
    if (created) {
      return initial;
    }

    // Another process created the file concurrently; read their initialized copy.
    const concurrent = this.readLedgerFile();
    if (concurrent === null) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Ledger file disappeared during initialization: ${this.ledgerPath}`
      );
    }
    return this.parseJson(concurrent);
  }

  private parseJson(raw: string): LedgerDocumentV2 {
    try {
      return JSON.parse(raw);
    } catch (error) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Corrupted JSON in ledger file ${this.ledgerPath}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private openLedger(onCommit?: (doc: LedgerDocumentV2) => void): InMemoryLedgerRepository {
    const initialDocument = this.loadOrInitDocument();
    const catalog = this.getCatalog();
    try {
      // The repository constructor validates the entire document, including audit history.
      return new InMemoryLedgerRepository({
        initialDocument,
        catalog,
        maxAuditEntries: this.maxAuditEntries,
        now: this.nowProvider,
        onCommit,
      });
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid ledger.json v2.0 schema in ${this.ledgerPath}: ${error.issues[0]?.message ?? 'schema mismatch'}`,
        { details: { issues: error.issues } }
      );
    }
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private withWriteTransaction<T>(fn: (repo: InMemoryLedgerRepository) => Promise<T>): Promise<T> {
    return this.runSerialized(async () => {
      let committedDoc: LedgerDocumentV2 | null = null;
      const memRepo = this.openLedger((nextDoc) => {
        committedDoc = nextDoc;
      });

      const result = await fn(memRepo);

      if (committedDoc !== null) {
        atomicWriteFileSync(this.ledgerPath, `${JSON.stringify(committedDoc, null, 2)}\n`);
      }

      return result;
    });
  }

  async getRevision(): Promise<number> {
    return this.openLedger().getRevision();
  }

  async ensureCyclesMaterialized(
    now: Date,
    catalog: CatalogIndex
  ): Promise<{ inserted: number }> {
    return this.withWriteTransaction((repo) => repo.ensureCyclesMaterialized(now, catalog));
  }

  async loadMaterializedWalletState(now: Date, catalog: CatalogIndex): Promise<WalletState> {
    return this.withWriteTransaction(async (repo) => {
      await repo.ensureCyclesMaterialized(now, catalog);
      return repo.loadWalletState(now);
    });
  }

  async loadWalletState(now: Date): Promise<WalletState> {
    return this.openLedger().loadWalletState(now);
  }

  async createCards(
    items: CreateCardInput[],
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ cards: CardRecord[]; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.createCards(items, audit, opts));
  }

  async updateCard(
    cardId: string,
    patch: UpdateCardInput,
    audit: AuditMeta,
    opts?: UpdateCardRepoOptions
  ): Promise<{ card: CardRecord; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) =>
      repo.updateCard(cardId, patch, audit, {
        ...opts,
        catalog: opts?.catalog ?? this.getCatalog(),
      })
    );
  }

  async deleteCard(
    cardId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ deletedCardId: string; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.deleteCard(cardId, audit, opts));
  }

  async createCustomBenefit(
    input: CreateCustomBenefitInput,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ benefit: CustomBenefitRecord; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.createCustomBenefit(input, audit, opts));
  }

  async deleteCustomBenefit(
    benefitId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ deletedBenefitId: string; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.deleteCustomBenefit(benefitId, audit, opts));
  }

  async applyBenefitUsageUpdates(
    updates: BenefitUsageWrite[],
    opts: {
      idempotencyKey?: string;
      audit: AuditMeta;
      now?: Date;
    }
  ): Promise<{
    updated: BenefitStatusRecord[];
    auditId: string;
    revision: number;
    replayed: boolean;
  }> {
    return this.withWriteTransaction((repo) => repo.applyBenefitUsageUpdates(updates, opts));
  }

  async setTrackingMode(
    target: TrackingTarget,
    mode: BenefitTrackingMode,
    now: Date,
    audit: AuditMeta,
    catalog?: CatalogIndex
  ): Promise<{
    trackingPreference: TrackingPreferenceRecord;
    updatedOpenStatus: BenefitStatusRecord | null;
    updatedOpenStatuses: BenefitStatusRecord[];
    auditId: string;
    revision: number;
  }> {
    return this.withWriteTransaction((repo) =>
      repo.setTrackingMode(target, mode, now, audit, catalog ?? this.getCatalog())
    );
  }

  async applyReconciledClaims(
    claims: ReconcileClaimSelection[],
    opts: {
      idempotencyKey?: string;
      audit: AuditMeta;
      now?: Date;
      catalog?: CatalogIndex;
    }
  ): Promise<{
    result: StatementReconcileApplyResult;
    auditId: string;
    revision: number;
    replayed: boolean;
  }> {
    return this.withWriteTransaction((repo) =>
      repo.applyReconciledClaims(claims, {
        ...opts,
        catalog: opts.catalog ?? this.getCatalog(),
      })
    );
  }

  async findIdempotentReplay(
    operation: string,
    idempotencyKey: string
  ): Promise<{
    auditId: string;
    revision: number;
    replayPayload: unknown;
    requestHash?: string;
  } | null> {
    return this.openLedger().findIdempotentReplay(operation, idempotencyKey);
  }

  async listAuditLog(limit: number): Promise<AuditLogEntry[]> {
    return this.openLedger().listAuditLog(limit);
  }

  async undoAuditEntry(
    auditId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<UndoAuditResult> {
    return this.withWriteTransaction((repo) => repo.undoAuditEntry(auditId, audit, opts));
  }

  async exportLedgerV2(): Promise<LedgerDocumentV2> {
    return this.openLedger().exportLedgerV2();
  }

  async importLedgerV2(
    doc: LedgerDocumentV2,
    mode: ImportLedgerMode,
    audit?: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<ImportLedgerResult> {
    return this.withWriteTransaction((repo) => repo.importLedgerV2(doc, mode, audit, opts));
  }

  async runAtomicBatch<T>(
    opts: RunAtomicBatchOptions,
    executor: (stagingRepo: LedgerRepository) => Promise<AtomicBatchOutcome<T>>
  ): Promise<RunAtomicBatchResult<T>> {
    return this.withWriteTransaction((repo) =>
      repo.runAtomicBatch(
        {
          ...opts,
          catalog: opts.catalog ?? this.getCatalog(),
        },
        executor
      )
    );
  }
}
