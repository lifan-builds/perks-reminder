// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import type {
  ReconcileClaimSelection,
  StatementReconcileApplyResult,
} from '../reconciler/types.js';
import type {
  BenefitCycleAlignment,
  BenefitFrequency,
  BenefitStatusClaimSource,
  BenefitTrackingMode,
  CardEventType,
  CardLifecycleStatus,
} from '../types/index.js';
import type {
  AuditActor,
  AuditLogEntry,
  BenefitStatusRecord,
  CardRecord,
  CustomBenefitRecord,
  LedgerDocumentV2,
  StatementClaimRecord,
  TrackingPreferenceRecord,
} from './ledger-schema.js';

export interface AuditMeta {
  actor: AuditActor;
  clientName?: string;
  toolName: string;
  summary?: string;
  idempotencyKey?: string;
  requestHash?: string;
}

export interface WalletState {
  revision: number;
  updatedAt: string;
  catalogVersion: string;
  cards: CardRecord[];
  customBenefits: CustomBenefitRecord[];
  benefitStatuses: BenefitStatusRecord[];
  trackingPreferences: TrackingPreferenceRecord[];
  statementClaims: StatementClaimRecord[];
}

export interface CreateCardInput {
  cardCatalogKey: string;
  name: string;
  issuer: string;
  openedDate?: string | null;
  biltFirstAnniversary?: string | null;
  biltLegacyElection?: boolean | null;
  lastFourDigits?: string | null;
  nickname?: string | null;
  playerLabel?: string | null;
  annualFeeAmount?: number | null;
  annualFeeDueDate?: string | null;
  syncKey?: string;
}

export interface AppendCardEventInput {
  eventType: CardEventType;
  eventDate: string;
  description: string;
  metadata?: unknown;
}

export interface UpdateCardInput {
  nickname?: string | null;
  playerLabel?: string | null;
  lastFourDigits?: string | null;
  openedDate?: string | null;
  biltFirstAnniversary?: string | null;
  biltLegacyElection?: boolean | null;
  lifecycleStatus?: CardLifecycleStatus;
  closedDate?: string | null;
  annualFeeAmount?: number | null;
  annualFeeDueDate?: string | null;
  signupBonusDeadline?: string | null;
  spendDeadline?: string | null;
  productChangedFrom?: string | null;
  productChangedTo?: string | null;
  lifecycleNotes?: string | null;
  appendEvent?: AppendCardEventInput;
}

export interface CreateCustomBenefitInput {
  creditCardId?: string | null;
  description: string;
  category: string;
  maxAmount: number | null;
  frequency: BenefitFrequency;
  startDate: string;
  endDate?: string | null;
  cycleAlignment?: BenefitCycleAlignment;
  fixedCycleStartMonth?: number | null;
  fixedCycleDurationMonths?: number | null;
  occurrencesInCycle?: number;
  syncKey?: string;
}

export interface BenefitUsageWrite {
  benefitStatusId: string;
  usedAmount: number;
  isCompleted: boolean;
  completedAt: string | null;
  isNotUsable: boolean;
  claimSource: BenefitStatusClaimSource | null;
}

export interface TrackingTarget {
  creditCardId: string | null;
  benefitCatalogKey: string | null;
  customBenefitId: string | null;
}

export type ImportLedgerMode = 'merge' | 'replace';

export interface UndoAuditResult {
  undoneAuditId: string;
  compensatingAuditId: string;
  revision: number;
  alreadyUndone: boolean;
  restoredSummary: string;
}

export interface ImportLedgerResult {
  mode: ImportLedgerMode;
  revision: number;
  counts: {
    cards: number;
    customBenefits: number;
    benefitStatuses: number;
    trackingPreferences: number;
    statementClaims: number;
  };
}

export interface AtomicBatchOutcome<T> {
  value: T;
  mutated: boolean;
  summary: string;
  targetIds: string[];
}

export interface RunAtomicBatchOptions {
  idempotencyKey?: string;
  dryRun?: boolean;
  audit: AuditMeta;
  now?: Date;
  catalog?: CatalogIndex;
}

export interface RunAtomicBatchResult<T> {
  value: T;
  auditId: string | null;
  revision: number;
  replayed: boolean;
  mutated: boolean;
}

export interface RepoMutationOptions {
  now?: Date;
}

export interface UpdateCardRepoOptions extends RepoMutationOptions {
  expectedRevision?: number;
  catalog?: CatalogIndex;
}

/**
 * Storage-agnostic repository contract implemented identically by:
 * - `InMemoryLedgerRepository` (`@perks-reminder/core` reference/tests)
 * - `JsonLedgerRepository` (`perks-reminder` Local MCP/CLI)
 * - `PrismaLedgerRepository` / `NeonHttpLedgerRepository` (Web Remote MCP)
 */
export interface LedgerRepository {
  getRevision(): Promise<number>;

  findIdempotentReplay?(
    operation: string,
    idempotencyKey: string
  ): Promise<{
    auditId: string;
    revision: number;
    replayPayload: unknown;
    requestHash?: string;
  } | null>;

  ensureCyclesMaterialized(now: Date, catalog: CatalogIndex): Promise<{ inserted: number }>;

  /** Read the freshly materialized state in one transaction when supported. */
  loadMaterializedWalletState?(now: Date, catalog: CatalogIndex): Promise<WalletState>;

  loadWalletState(now: Date): Promise<WalletState>;

  createCards(
    items: CreateCardInput[],
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ cards: CardRecord[]; auditId: string; revision: number }>;

  updateCard(
    cardId: string,
    patch: UpdateCardInput,
    audit: AuditMeta,
    opts?: UpdateCardRepoOptions
  ): Promise<{ card: CardRecord; auditId: string; revision: number }>;

  deleteCard(
    cardId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ deletedCardId: string; auditId: string; revision: number }>;

  createCustomBenefit(
    input: CreateCustomBenefitInput,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ benefit: CustomBenefitRecord; auditId: string; revision: number }>;

  deleteCustomBenefit(
    benefitId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ deletedBenefitId: string; auditId: string; revision: number }>;

  applyBenefitUsageUpdates(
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
  }>;

  setTrackingMode(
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
  }>;

  applyReconciledClaims(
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
  }>;

  listAuditLog(limit: number): Promise<AuditLogEntry[]>;

  undoAuditEntry(
    auditId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<UndoAuditResult>;

  exportLedgerV2(): Promise<LedgerDocumentV2>;

  importLedgerV2(
    doc: LedgerDocumentV2,
    mode: ImportLedgerMode,
    audit?: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<ImportLedgerResult>;

  /**
   * Single-audit atomic batch execution hook. Executes multi-step mutations
   * against an isolated staging snapshot and commits all resulting changes
   * under one undoable `batch` audit entry (with idempotency replay).
   */
  runAtomicBatch<T>(
    opts: RunAtomicBatchOptions,
    executor: (stagingRepo: LedgerRepository) => Promise<AtomicBatchOutcome<T>>
  ): Promise<RunAtomicBatchResult<T>>;
}
