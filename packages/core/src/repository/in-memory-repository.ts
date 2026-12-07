// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import { getDefaultCatalogIndex } from '../catalog/catalog-index.js';
import { catalogDay, catalogLifecycleState } from '../catalog/lifecycle.js';
import {
  materializeBenefitStatusRows,
  materializeStandardBenefitStatusRows,
} from '../cycles/benefit-cycle-materialization.js';
import { resolveActiveCycleWindow } from '../cycles/cycle-engine.js';
import { fromCents, toCents, transitionAddPartialCompletion } from '../cycles/benefit-status-transitions.js';
import {
  buildBenefitTrackingModeMap,
  initialStatusFieldsForTrackingMode,
  resolveBenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import { deriveNextAnnualFeeDueDate } from '../cycles/card-lifecycle.js';
import { isValidIsoCalendarDate, parseIsoDateOnly } from '../cycles/dateUtils.js';
import { normalizePlayerLabel } from '../cycles/household-players.js';
import type {
  ReconcileClaimSelection,
  StatementReconcileApplyResult,
} from '../reconciler/types.js';
import {
  BenefitCycleAlignment,
  BenefitFrequency,
  BenefitTrackingMode,
  CardLifecycleStatus,
  PerksCoreError,
  PerksErrorCode,
} from '../types/index.js';
import { generateId } from './ids.js';
import {
  CardRecordSchema,
  createEmptyLedgerDocumentV2,
  CustomBenefitRecordSchema,
  LedgerDocumentV2Schema,
  type AuditLogEntry,
  type AuditTargetType,
  type BenefitStatusRecord,
  type CardRecord,
  type CustomBenefitRecord,
  type LedgerDocumentV2,
  type StatementClaimRecord,
  type TrackingPreferenceRecord,
} from './ledger-schema.js';
import { mergeLedgerDocumentsV2, statusNaturalKey, trackingNaturalKey } from './merge.js';
import type {
  AtomicBatchOutcome,
  AuditMeta,
  BenefitUsageWrite,
  CreateCardInput,
  CreateCustomBenefitInput,
  ImportLedgerMode,
  ImportLedgerResult,
  LedgerRepository,
  RepoMutationOptions,
  RunAtomicBatchOptions,
  RunAtomicBatchResult,
  TrackingTarget,
  UndoAuditRepoOptions,
  UndoAuditResult,
  UpdateCardInput,
  UpdateCardRepoOptions,
  WalletState,
} from './types.js';

const DEFAULT_MAX_AUDIT_ENTRIES = 500;

type EntityCollectionName =
  | 'cards'
  | 'customBenefits'
  | 'benefitStatuses'
  | 'trackingPreferences'
  | 'statementClaims';

interface EntityDelta<T = unknown> {
  collection: EntityCollectionName;
  id: string;
  before: T | null;
  after: T | null;
}

interface EntityDeltaEnvelope {
  format: 'entity-deltas-v1';
  deltas: EntityDelta[];
  replayPayload?: unknown;
  catalogVersion?: string;
}

interface LegacySliceSnapshot {
  cards?: CardRecord[];
  customBenefits?: CustomBenefitRecord[];
  benefitStatuses?: BenefitStatusRecord[];
  trackingPreferences?: TrackingPreferenceRecord[];
  statementClaims?: StatementClaimRecord[];
  replayPayload?: unknown;
}

type LedgerCollections = Pick<
  LedgerDocumentV2,
  'cards' | 'customBenefits' | 'benefitStatuses' | 'trackingPreferences' | 'statementClaims' | 'catalogVersion'
>;

const COLLECTIONS: readonly EntityCollectionName[] = [
  'cards',
  'customBenefits',
  'benefitStatuses',
  'trackingPreferences',
  'statementClaims',
];

function clone<T>(value: T): T {
  return structuredClone(value);
}

function formatIsoDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function isStatusActiveAt(status: BenefitStatusRecord, now: Date): boolean {
  const nowMs = now.getTime();
  const startMs = Date.parse(status.cycleStartDate);
  const endMs = Date.parse(status.cycleEndDate);
  return !Number.isNaN(startMs) && !Number.isNaN(endMs) && nowMs >= startMs && nowMs <= endMs;
}

function stableDeepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!stableDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!stableDeepEqual(objA[key], objB[key])) return false;
  }
  return true;
}

function computeEntityDeltas(
  beforeDoc: LedgerCollections,
  afterDoc: LedgerCollections
): EntityDelta[] {
  const deltas: EntityDelta[] = [];
  for (const collection of COLLECTIONS) {
    const beforeMap = new Map<string, { id: string }>(
      beforeDoc[collection].map((item) => [item.id, item])
    );
    const afterMap = new Map<string, { id: string }>(
      afterDoc[collection].map((item) => [item.id, item])
    );

    for (const [id, beforeItem] of beforeMap) {
      const afterItem = afterMap.get(id);
      if (!afterItem) {
        deltas.push({ collection, id, before: clone(beforeItem), after: null });
      } else if (!stableDeepEqual(beforeItem, afterItem)) {
        deltas.push({ collection, id, before: clone(beforeItem), after: clone(afterItem) });
      }
    }
    for (const [id, afterItem] of afterMap) {
      if (!beforeMap.has(id)) {
        deltas.push({ collection, id, before: null, after: clone(afterItem) });
      }
    }
  }
  return deltas;
}

function isEntityDeltaEnvelope(value: unknown): value is EntityDeltaEnvelope {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    (value as { format?: unknown }).format === 'entity-deltas-v1' &&
    Array.isArray((value as { deltas?: unknown }).deltas)
  );
}

function extractEntryReplayPayload(entry: AuditLogEntry): unknown {
  if (isEntityDeltaEnvelope(entry.after)) {
    return entry.after.replayPayload;
  }
  return (entry.after as LegacySliceSnapshot | undefined)?.replayPayload;
}

export interface InMemoryLedgerRepositoryOptions {
  initialDocument?: LedgerDocumentV2;
  catalog?: CatalogIndex;
  maxAuditEntries?: number;
  now?: () => Date;
  onCommit?: (doc: LedgerDocumentV2) => Promise<void> | void;
}

/**
 * Reference in-memory implementation of `LedgerRepository` backed by
 * `LedgerDocumentV2`. Enforces CAS `revision`, operation-scoped `idempotencyKey`
 * replay, per-entity `auditLog` deltas, and conflict-checked targeted `undoAuditEntry`.
 */
export class InMemoryLedgerRepository implements LedgerRepository {
  private doc: LedgerDocumentV2;
  private readonly defaultCatalog: CatalogIndex;
  private readonly maxAuditEntries: number;
  private readonly nowProvider: () => Date;
  private readonly onCommit?: (doc: LedgerDocumentV2) => Promise<void> | void;

  constructor(options: InMemoryLedgerRepositoryOptions = {}) {
    this.defaultCatalog = options.catalog ?? getDefaultCatalogIndex();
    this.maxAuditEntries = options.maxAuditEntries ?? DEFAULT_MAX_AUDIT_ENTRIES;
    this.nowProvider = options.now ?? (() => new Date());
    this.onCommit = options.onCommit;
    this.doc = options.initialDocument
      ? clone(LedgerDocumentV2Schema.parse(options.initialDocument))
      : createEmptyLedgerDocumentV2({
          now: this.nowProvider(),
          catalogVersion: this.defaultCatalog.version,
        });
  }

  private now(): Date {
    return this.nowProvider();
  }

  private snapshotCollections(): LedgerCollections {
    return {
      cards: clone(this.doc.cards),
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
      catalogVersion: this.doc.catalogVersion,
    };
  }

  private async commitDocument(now: Date): Promise<void> {
    this.doc.updatedAt = now.toISOString();
    if (this.onCommit) {
      await this.onCommit(clone(this.doc));
    }
  }

  private appendDeltaAuditEntry(params: {
    now: Date;
    audit: AuditMeta;
    summary: string;
    targetType: AuditTargetType;
    targetIds: string[];
    beforeState: LedgerCollections;
    idempotencyKey?: string;
    replayPayload?: unknown;
  }): AuditLogEntry {
    const deltas = computeEntityDeltas(params.beforeState, this.doc);
    const beforeEnvelope: EntityDeltaEnvelope = {
      format: 'entity-deltas-v1',
      deltas: deltas.map((d) => ({ collection: d.collection, id: d.id, before: d.before, after: null })),
      ...(params.beforeState.catalogVersion !== this.doc.catalogVersion
        ? { catalogVersion: params.beforeState.catalogVersion }
        : {}),
    };
    const afterEnvelope: EntityDeltaEnvelope = {
      format: 'entity-deltas-v1',
      deltas: deltas.map((d) => ({ collection: d.collection, id: d.id, before: d.before, after: d.after })),
      ...(params.replayPayload !== undefined ? { replayPayload: clone(params.replayPayload) } : {}),
      ...(params.beforeState.catalogVersion !== this.doc.catalogVersion
        ? { catalogVersion: this.doc.catalogVersion }
        : {}),
    };

    const entry: AuditLogEntry = {
      id: generateId('aud'),
      createdAt: params.now.toISOString(),
      actor: params.audit.actor,
      ...(params.audit.clientName ? { clientName: params.audit.clientName } : {}),
      toolName: params.audit.toolName,
      ...(params.idempotencyKey ?? params.audit.idempotencyKey
        ? { idempotencyKey: params.idempotencyKey ?? params.audit.idempotencyKey }
        : {}),
      ...(params.audit.requestHash ? { requestHash: params.audit.requestHash } : {}),
      summary: params.audit.summary ?? params.summary,
      targetType: params.targetType,
      targetIds: params.targetIds,
      before: beforeEnvelope,
      after: afterEnvelope,
      undoneByAuditId: null,
    };

    this.doc.auditLog.push(entry);
    if (this.doc.auditLog.length > this.maxAuditEntries) {
      this.doc.auditLog = this.doc.auditLog.slice(this.doc.auditLog.length - this.maxAuditEntries);
    }
    this.doc.revision += 1;
    return entry;
  }

  private assertExpectedRevision(expectedRevision?: number): void {
    if (expectedRevision !== undefined && expectedRevision !== this.doc.revision) {
      throw new PerksCoreError(
        PerksErrorCode.CONFLICT_REVISION,
        `Revision conflict: expected revision ${expectedRevision}, but current ledger revision is ${this.doc.revision}.`,
        {
          expectedRevision,
          actualRevision: this.doc.revision,
        }
      );
    }
  }

  private findScopedIdempotentEntry(
    operation: string,
    idempotencyKey?: string
  ): AuditLogEntry | undefined {
    if (!idempotencyKey) return undefined;
    for (let i = this.doc.auditLog.length - 1; i >= 0; i -= 1) {
      const entry = this.doc.auditLog[i];
      if (
        entry.idempotencyKey === idempotencyKey &&
        entry.toolName === operation &&
        entry.undoneByAuditId === null
      ) {
        return entry;
      }
    }
    return undefined;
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
    const entry = this.findScopedIdempotentEntry(operation, idempotencyKey);
    if (!entry) return null;
    return {
      auditId: entry.id,
      revision: this.doc.revision,
      replayPayload: clone(extractEntryReplayPayload(entry)),
      ...(entry.requestHash ? { requestHash: entry.requestHash } : {}),
    };
  }

  private resolveMaxAmountForStatus(
    status: BenefitStatusRecord,
    catalog: CatalogIndex
  ): number | null {
    if (status.benefitCatalogKey) {
      return (
        catalog.getBenefitByKey(status.benefitCatalogKey, { includeRetired: true })?.benefit
          .maxAmount ?? null
      );
    }
    if (status.customBenefitId) {
      const custom = this.doc.customBenefits.find((b) => b.id === status.customBenefitId);
      return custom?.maxAmount ?? null;
    }
    return null;
  }

  private deriveCardFallbackAnchorYear(card: CardRecord, now: Date): number {
    if (card.createdAt) {
      const parsed = Date.parse(card.createdAt);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed).getUTCFullYear();
      }
    }
    let earliestYear: number | null = null;
    for (const status of this.doc.benefitStatuses) {
      if (status.creditCardId !== card.id || !status.benefitCatalogKey) continue;
      const startYear = Number.parseInt(status.cycleStartDate.slice(0, 4), 10);
      if (!Number.isNaN(startYear) && (earliestYear === null || startYear < earliestYear)) {
        earliestYear = startYear;
      }
    }
    return earliestYear ?? now.getUTCFullYear();
  }

  async getRevision(): Promise<number> {
    return this.doc.revision;
  }

  async ensureCyclesMaterialized(
    now: Date,
    catalog: CatalogIndex
  ): Promise<{ inserted: number }> {
    const today = catalogDay(now);
    const nowMs = now.getTime();
    const existingKeys = new Set(this.doc.benefitStatuses.map((s) => statusNaturalKey(s)));
    const modeMap = buildBenefitTrackingModeMap(
      this.doc.trackingPreferences.map((pref) => ({
        creditCardId: pref.creditCardId,
        benefitCatalogKey: pref.benefitCatalogKey,
        customBenefitId: pref.customBenefitId,
        mode: pref.mode,
      }))
    );

    const cardById = new Map(this.doc.cards.map((card) => [card.id, card]));
    const customById = new Map(this.doc.customBenefits.map((custom) => [custom.id, custom]));
    let inserted = 0;

    // 1. Standard catalog benefits for ACTIVE cards
    for (const card of this.doc.cards) {
      if (card.lifecycleStatus !== CardLifecycleStatus.ACTIVE) continue;
      const catalogCard = catalog.getCardByKey(card.cardCatalogKey);
      if (!catalogCard) continue;
      if (catalogLifecycleState(catalogCard, today) !== 'active') continue;

      const cardOpenedDate = card.openedDate ? parseIsoDateOnly(card.openedDate) : null;
      const fallbackYear = this.deriveCardFallbackAnchorYear(card, now);
      const fallbackCalendarAnchor = new Date(Date.UTC(fallbackYear, 0, 1, 0, 0, 0, 0));

      for (const benefit of catalogCard.benefits) {
        if (catalogLifecycleState(benefit, today) !== 'active') continue;

        const effectiveAlignment =
          benefit.cycleAlignment ??
          (benefit.frequency === BenefitFrequency.YEARLY
            ? BenefitCycleAlignment.CARD_ANNIVERSARY
            : BenefitCycleAlignment.CALENDAR_FIXED);

        const usesCardAnchor =
          (benefit.frequency === BenefitFrequency.YEARLY &&
            effectiveAlignment !== BenefitCycleAlignment.CALENDAR_FIXED) ||
          (benefit.frequency === BenefitFrequency.QUARTERLY &&
            effectiveAlignment === BenefitCycleAlignment.CARD_ANNIVERSARY) ||
          (benefit.frequency === BenefitFrequency.YEARLY &&
            (benefit.fixedCycleDurationMonths ?? 0) > 12);

        const materialized = materializeStandardBenefitStatusRows(
          {
            id: benefit.catalogKey,
            creditCardId: card.id,
            frequency: benefit.frequency,
            startDate: cardOpenedDate,
            effectiveFrom: benefit.effectiveFrom,
            sunsetAfter: benefit.sunsetAfter,
            description: benefit.description,
            cycleAlignment: effectiveAlignment,
            fixedCycleStartMonth: benefit.fixedCycleStartMonth ?? null,
            fixedCycleDurationMonths: benefit.fixedCycleDurationMonths ?? null,
            occurrencesInCycle: benefit.occurrencesInCycle ?? 1,
          },
          { userId: 'local', creditCardId: card.id },
          {
            referenceDate: now,
            cardOpenedDate,
            fallbackAnchorDate: usesCardAnchor && !cardOpenedDate ? fallbackCalendarAnchor : null,
            cardEffectiveFrom: catalogCard.effectiveFrom,
            cardSunsetAfter: catalogCard.sunsetAfter,
            validateCycles: true,
          }
        );

        const mode = resolveBenefitTrackingMode(modeMap, {
          creditCardId: card.id,
          benefitCatalogKey: benefit.catalogKey,
        });

        for (const row of materialized.rows) {
          // C1 guard: when openedDate is missing, never insert overlapping fallback cycles
          if (!cardOpenedDate && usesCardAnchor) {
            const hasActiveCoverage = this.doc.benefitStatuses.some(
              (s) =>
                s.creditCardId === card.id &&
                s.benefitCatalogKey === benefit.catalogKey &&
                s.occurrenceIndex === row.occurrenceIndex &&
                isStatusActiveAt(s, now)
            );
            if (hasActiveCoverage) continue;
          }

          const cycleStartIso = row.cycleStartDate.toISOString();
          const cycleEndIso = row.cycleEndDate.toISOString();
          const key = statusNaturalKey({
            creditCardId: card.id,
            benefitCatalogKey: benefit.catalogKey,
            customBenefitId: null,
            cycleStartDate: cycleStartIso,
            occurrenceIndex: row.occurrenceIndex,
          });
          if (existingKeys.has(key)) continue;

          // Audit 3 C5: only auto-claim when the materialized window actually contains `now`.
          const windowActiveNow =
            row.cycleStartDate.getTime() <= nowMs && nowMs <= row.cycleEndDate.getTime();
          const initial = windowActiveNow
            ? initialStatusFieldsForTrackingMode(mode, benefit.maxAmount, now)
            : { isCompleted: false, completedAt: null, usedAmount: 0, claimSource: null };

          this.doc.benefitStatuses.push({
            id: generateId('bst'),
            syncKey: generateId('sync'),
            creditCardId: card.id,
            benefitCatalogKey: benefit.catalogKey,
            customBenefitId: null,
            cycleStartDate: cycleStartIso,
            cycleEndDate: cycleEndIso,
            occurrenceIndex: row.occurrenceIndex,
            usedAmount: initial.usedAmount,
            isCompleted: initial.isCompleted,
            completedAt: initial.completedAt ? initial.completedAt.toISOString() : null,
            isNotUsable: false,
            claimSource: initial.claimSource,
            updatedAt: now.toISOString(),
          });
          existingKeys.add(key);
          inserted += 1;
        }
      }
    }

    // 2. User-defined custom benefits
    for (const custom of this.doc.customBenefits) {
      if (custom.endDate && custom.endDate < today) continue;
      if (today < custom.startDate) continue;
      const linkedCard = custom.creditCardId ? cardById.get(custom.creditCardId) : undefined;
      if (linkedCard && linkedCard.lifecycleStatus !== CardLifecycleStatus.ACTIVE) continue;

      const cardOpenedDate = linkedCard?.openedDate ? parseIsoDateOnly(linkedCard.openedDate) : null;
      const startDate = parseIsoDateOnly(custom.startDate);
      const endDate = custom.endDate ? parseIsoDateOnly(custom.endDate) : null;

      const materialized = materializeBenefitStatusRows(
        {
          id: custom.id,
          userId: 'local',
          creditCardId: custom.creditCardId,
          frequency: custom.frequency,
          startDate,
          endDate,
          description: custom.description,
          cycleAlignment: custom.cycleAlignment,
          fixedCycleStartMonth: custom.fixedCycleStartMonth,
          fixedCycleDurationMonths: custom.fixedCycleDurationMonths,
          occurrencesInCycle: custom.occurrencesInCycle,
          isCustom: true,
        },
        {
          referenceDate: now,
          cardOpenedDate,
          validateCycles: true,
        }
      );

      const mode = resolveBenefitTrackingMode(modeMap, {
        creditCardId: custom.creditCardId,
        customBenefitId: custom.id,
      });

      for (const row of materialized.rows) {
        const cycleStartIso = row.cycleStartDate.toISOString();
        const cycleEndIso = row.cycleEndDate.toISOString();
        const key = statusNaturalKey({
          creditCardId: custom.creditCardId,
          benefitCatalogKey: null,
          customBenefitId: custom.id,
          cycleStartDate: cycleStartIso,
          occurrenceIndex: row.occurrenceIndex,
        });
        if (existingKeys.has(key)) continue;

        const windowActiveNow =
          row.cycleStartDate.getTime() <= nowMs && nowMs <= row.cycleEndDate.getTime();
        const initial = windowActiveNow
          ? initialStatusFieldsForTrackingMode(mode, custom.maxAmount, now)
          : { isCompleted: false, completedAt: null, usedAmount: 0, claimSource: null };

        this.doc.benefitStatuses.push({
          id: generateId('bst'),
          syncKey: generateId('sync'),
          creditCardId: custom.creditCardId,
          benefitCatalogKey: null,
          customBenefitId: custom.id,
          cycleStartDate: cycleStartIso,
          cycleEndDate: cycleEndIso,
          occurrenceIndex: row.occurrenceIndex,
          usedAmount: initial.usedAmount,
          isCompleted: initial.isCompleted,
          completedAt: initial.completedAt ? initial.completedAt.toISOString() : null,
          isNotUsable: false,
          claimSource: initial.claimSource,
          updatedAt: now.toISOString(),
        });
        existingKeys.add(key);
        inserted += 1;
      }
    }

    // 3. Window-entry AUTO_CLAIM sweep for existing untouched open rows whose cycle is now active
    let autoSwept = 0;
    for (let i = 0; i < this.doc.benefitStatuses.length; i += 1) {
      const status = this.doc.benefitStatuses[i];
      if (
        status.isCompleted ||
        status.usedAmount !== 0 ||
        status.isNotUsable ||
        status.claimSource !== null
      ) {
        continue;
      }
      if (!isStatusActiveAt(status, now)) continue;
      if (status.creditCardId) {
        const ownerCard = cardById.get(status.creditCardId);
        if (!ownerCard || ownerCard.lifecycleStatus !== CardLifecycleStatus.ACTIVE) continue;
        if (status.benefitCatalogKey) {
          const catalogCard = catalog.getCardByKey(ownerCard.cardCatalogKey);
          const catalogEntry = catalog.getBenefitByKey(status.benefitCatalogKey);
          if (!catalogCard || !catalogEntry) continue;
          if (
            catalogLifecycleState(catalogCard, today) !== 'active' ||
            catalogLifecycleState(catalogEntry.benefit, today) !== 'active'
          ) {
            continue;
          }
        }
      }
      if (status.customBenefitId) {
        const custom = customById.get(status.customBenefitId);
        if (!custom || today < custom.startDate || (custom.endDate && custom.endDate < today)) {
          continue;
        }
      }
      const mode = resolveBenefitTrackingMode(modeMap, {
        creditCardId: status.creditCardId,
        benefitCatalogKey: status.benefitCatalogKey,
        customBenefitId: status.customBenefitId,
      });
      if (mode !== BenefitTrackingMode.AUTO_CLAIM) continue;

      const maxAmount = this.resolveMaxAmountForStatus(status, catalog);
      const autoFields = initialStatusFieldsForTrackingMode(
        BenefitTrackingMode.AUTO_CLAIM,
        maxAmount,
        now
      );
      this.doc.benefitStatuses[i] = {
        ...status,
        isCompleted: autoFields.isCompleted,
        completedAt: autoFields.completedAt ? autoFields.completedAt.toISOString() : null,
        usedAmount: autoFields.usedAmount,
        claimSource: autoFields.claimSource,
        updatedAt: now.toISOString(),
      };
      autoSwept += 1;
    }

    if (inserted > 0 || autoSwept > 0) {
      this.doc.catalogVersion = catalog.version;
      await this.commitDocument(now);
    }

    return { inserted };
  }

  async loadWalletState(_now: Date): Promise<WalletState> {
    return {
      revision: this.doc.revision,
      updatedAt: this.doc.updatedAt,
      catalogVersion: this.doc.catalogVersion,
      cards: clone(this.doc.cards),
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };
  }

  async createCards(
    items: CreateCardInput[],
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ cards: CardRecord[]; auditId: string; revision: number }> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const now = opts?.now ?? this.now();
    const beforeState = this.snapshotCollections();

    const created: CardRecord[] = [];
    for (const item of items) {
      const openedDate = item.openedDate ?? null;
      const derivedFeeDue =
        item.annualFeeDueDate !== undefined
          ? item.annualFeeDueDate
          : openedDate
            ? formatIsoDateOnly(deriveNextAnnualFeeDueDate(openedDate, now))
            : null;
      const events: CardRecord['events'] = [];
      if (openedDate) {
        events.push({
          id: generateId('evt'),
          eventType: 'OPENED',
          eventDate: openedDate,
          description: `Opened ${item.name}`,
        });
      }
      const candidate: CardRecord = {
        id: generateId('card'),
        syncKey: item.syncKey ?? generateId('sync'),
        cardCatalogKey: item.cardCatalogKey,
        name: item.name,
        issuer: item.issuer,
        nickname: item.nickname?.trim() || null,
        playerLabel: normalizePlayerLabel(item.playerLabel),
        lastFourDigits: item.lastFourDigits?.trim() || null,
        openedDate,
        lifecycleStatus: CardLifecycleStatus.ACTIVE,
        closedDate: null,
        annualFeeAmount: item.annualFeeAmount ?? null,
        annualFeeDueDate: derivedFeeDue,
        signupBonusDeadline: null,
        spendDeadline: null,
        productChangedFrom: null,
        productChangedTo: null,
        lifecycleNotes: null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        events,
      };
      const parsed = CardRecordSchema.safeParse(candidate);
      if (!parsed.success) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          `Invalid card record: ${parsed.error.issues[0]?.message ?? 'validation failed'}`,
          { details: { issues: parsed.error.issues } }
        );
      }
      created.push(parsed.data);
    }

    this.doc.cards.push(...created);
    const entry = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: `Added ${created.length} card${created.length === 1 ? '' : 's'}: ${created.map((c) => c.name).join(', ')}`,
      targetType: created.length === 1 ? 'card' : 'batch',
      targetIds: created.map((c) => c.id),
      beforeState,
    });

    await this.commitDocument(now);
    return {
      cards: clone(created),
      auditId: entry.id,
      revision: this.doc.revision,
    };
  }

  async updateCard(
    cardId: string,
    patch: UpdateCardInput,
    audit: AuditMeta,
    opts?: UpdateCardRepoOptions
  ): Promise<{ card: CardRecord; auditId: string; revision: number }> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const now = opts?.now ?? this.now();
    const catalog = opts?.catalog ?? this.defaultCatalog;
    const index = this.doc.cards.findIndex((c) => c.id === cardId);
    if (index === -1) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Card not found: ${cardId}`);
    }

    const existing = this.doc.cards[index];
    const openedDateChanged =
      patch.openedDate !== undefined && patch.openedDate !== existing.openedDate;

    const candidate: CardRecord = {
      ...clone(existing),
      ...(patch.nickname !== undefined ? { nickname: patch.nickname?.trim() || null } : {}),
      ...(patch.playerLabel !== undefined
        ? { playerLabel: normalizePlayerLabel(patch.playerLabel) }
        : {}),
      ...(patch.lastFourDigits !== undefined
        ? { lastFourDigits: patch.lastFourDigits?.trim() || null }
        : {}),
      ...(patch.openedDate !== undefined ? { openedDate: patch.openedDate } : {}),
      ...(patch.lifecycleStatus !== undefined ? { lifecycleStatus: patch.lifecycleStatus } : {}),
      ...(patch.closedDate !== undefined ? { closedDate: patch.closedDate } : {}),
      ...(patch.annualFeeAmount !== undefined ? { annualFeeAmount: patch.annualFeeAmount } : {}),
      ...(patch.annualFeeDueDate !== undefined ? { annualFeeDueDate: patch.annualFeeDueDate } : {}),
      ...(patch.signupBonusDeadline !== undefined
        ? { signupBonusDeadline: patch.signupBonusDeadline }
        : {}),
      ...(patch.spendDeadline !== undefined ? { spendDeadline: patch.spendDeadline } : {}),
      ...(patch.productChangedFrom !== undefined
        ? { productChangedFrom: patch.productChangedFrom }
        : {}),
      ...(patch.productChangedTo !== undefined
        ? { productChangedTo: patch.productChangedTo }
        : {}),
      ...(patch.lifecycleNotes !== undefined ? { lifecycleNotes: patch.lifecycleNotes } : {}),
      updatedAt: now.toISOString(),
      events: [...existing.events],
    };

    if (openedDateChanged && patch.annualFeeDueDate === undefined && candidate.openedDate) {
      candidate.annualFeeDueDate = formatIsoDateOnly(
        deriveNextAnnualFeeDueDate(candidate.openedDate, now)
      );
    }

    if (patch.appendEvent) {
      candidate.events.push({
        id: generateId('evt'),
        eventType: patch.appendEvent.eventType,
        eventDate: patch.appendEvent.eventDate,
        description: patch.appendEvent.description,
        ...(patch.appendEvent.metadata !== undefined ? { metadata: patch.appendEvent.metadata } : {}),
      });
    }

    const parsed = CardRecordSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid card update: ${parsed.error.issues[0]?.message ?? 'validation failed'}`,
        { details: { issues: parsed.error.issues } }
      );
    }

    const beforeState = this.snapshotCollections();
    const updated = parsed.data;
    this.doc.cards[index] = updated;

    // H3: Clean up untouched and AUTO-claimed anniversary rows across standard AND custom
    // card-linked benefits, and re-anchor active overlapping USER fallback rows in place.
    if (openedDateChanged) {
      const catalogCard = catalog.getCardByKey(updated.cardCatalogKey);
      const standardBenefitByKey = new Map(
        (catalogCard?.benefits ?? [])
          .filter((b) => {
            const align =
              b.cycleAlignment ??
              (b.frequency === BenefitFrequency.YEARLY
                ? BenefitCycleAlignment.CARD_ANNIVERSARY
                : BenefitCycleAlignment.CALENDAR_FIXED);
            return (
              (b.frequency === BenefitFrequency.YEARLY &&
                align !== BenefitCycleAlignment.CALENDAR_FIXED) ||
              (b.frequency === BenefitFrequency.QUARTERLY &&
                align === BenefitCycleAlignment.CARD_ANNIVERSARY) ||
              (b.frequency === BenefitFrequency.YEARLY && (b.fixedCycleDurationMonths ?? 0) > 12)
            );
          })
          .map((b) => [b.catalogKey, b])
      );
      const customAnniversaryById = new Map(
        this.doc.customBenefits
          .filter(
            (b) =>
              b.creditCardId === cardId &&
              (b.frequency === BenefitFrequency.YEARLY || b.frequency === BenefitFrequency.QUARTERLY) &&
              b.cycleAlignment === BenefitCycleAlignment.CARD_ANNIVERSARY
          )
          .map((b) => [b.id, b])
      );

      const newOpened = updated.openedDate ? parseIsoDateOnly(updated.openedDate) : null;
      const existingNaturalKeys = new Set(
        this.doc.benefitStatuses.map((s) => statusNaturalKey(s))
      );

      const nextStatuses: BenefitStatusRecord[] = [];
      for (const status of this.doc.benefitStatuses) {
        if (status.creditCardId !== cardId) {
          nextStatuses.push(status);
          continue;
        }
        const stdBenefit = status.benefitCatalogKey
          ? standardBenefitByKey.get(status.benefitCatalogKey)
          : undefined;
        const customBenefit = status.customBenefitId
          ? customAnniversaryById.get(status.customBenefitId)
          : undefined;

        if (!stdBenefit && !customBenefit) {
          nextStatuses.push(status);
          continue;
        }

        const untouched =
          status.usedAmount === 0 &&
          !status.isCompleted &&
          !status.isNotUsable &&
          status.claimSource === null;
        if (untouched || status.claimSource === 'AUTO') {
          existingNaturalKeys.delete(statusNaturalKey(status));
          continue;
        }

        // Re-anchor an active overlapping USER fallback row in place when newOpened is known.
        if (newOpened) {
          const newWindow = stdBenefit
            ? resolveActiveCycleWindow(
                {
                  id: stdBenefit.catalogKey,
                  frequency: stdBenefit.frequency,
                  cycleAlignment:
                    stdBenefit.cycleAlignment ??
                    (stdBenefit.frequency === BenefitFrequency.YEARLY
                      ? BenefitCycleAlignment.CARD_ANNIVERSARY
                      : BenefitCycleAlignment.CALENDAR_FIXED),
                  fixedCycleStartMonth: stdBenefit.fixedCycleStartMonth ?? null,
                  fixedCycleDurationMonths: stdBenefit.fixedCycleDurationMonths ?? null,
                  effectiveFrom: stdBenefit.effectiveFrom,
                  sunsetAfter: stdBenefit.sunsetAfter,
                },
                now,
                {
                  cardOpenedDate: newOpened,
                  cardEffectiveFrom: catalogCard?.effectiveFrom,
                  cardSunsetAfter: catalogCard?.sunsetAfter,
                }
              )
            : customBenefit
              ? resolveActiveCycleWindow(
                  {
                    id: customBenefit.id,
                    frequency: customBenefit.frequency,
                    cycleAlignment: customBenefit.cycleAlignment,
                    startDate: parseIsoDateOnly(customBenefit.startDate),
                    endDate: customBenefit.endDate ? parseIsoDateOnly(customBenefit.endDate) : null,
                    fixedCycleStartMonth: customBenefit.fixedCycleStartMonth,
                    fixedCycleDurationMonths: customBenefit.fixedCycleDurationMonths,
                    creditCardId: customBenefit.creditCardId,
                    isCustom: true,
                  },
                  now,
                  { cardOpenedDate: newOpened }
                )
              : null;

          if (newWindow) {
            const oldStartMs = Date.parse(status.cycleStartDate);
            const oldEndMs = Date.parse(status.cycleEndDate);
            const overlapsNew =
              oldStartMs <= newWindow.cycleEndDate.getTime() &&
              oldEndMs >= newWindow.cycleStartDate.getTime();
            const newStartIso = newWindow.cycleStartDate.toISOString();
            const newEndIso = newWindow.cycleEndDate.toISOString();
            if (
              overlapsNew &&
              (status.cycleStartDate.slice(0, 10) !== newStartIso.slice(0, 10) ||
                status.cycleEndDate.slice(0, 10) !== newEndIso.slice(0, 10))
            ) {
              const targetKey = statusNaturalKey({
                creditCardId: status.creditCardId,
                benefitCatalogKey: status.benefitCatalogKey,
                customBenefitId: status.customBenefitId,
                cycleStartDate: newStartIso,
                occurrenceIndex: status.occurrenceIndex,
              });
              if (!existingNaturalKeys.has(targetKey)) {
                existingNaturalKeys.delete(statusNaturalKey(status));
                existingNaturalKeys.add(targetKey);
                nextStatuses.push({
                  ...status,
                  cycleStartDate: newStartIso,
                  cycleEndDate: newEndIso,
                  updatedAt: now.toISOString(),
                });
                continue;
              }
            }
          }
        }

        nextStatuses.push(status);
      }
      this.doc.benefitStatuses = nextStatuses;
    }

    const entry = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: `Updated card ${updated.name}`,
      targetType: 'card',
      targetIds: [cardId],
      beforeState,
    });

    await this.commitDocument(now);
    return {
      card: clone(updated),
      auditId: entry.id,
      revision: this.doc.revision,
    };
  }

  async deleteCard(
    cardId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ deletedCardId: string; auditId: string; revision: number }> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const now = opts?.now ?? this.now();
    const existing = this.doc.cards.find((c) => c.id === cardId);
    if (!existing) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Card not found: ${cardId}`);
    }

    const beforeState = this.snapshotCollections();

    const removedCustomIds = new Set(
      this.doc.customBenefits.filter((b) => b.creditCardId === cardId).map((b) => b.id)
    );
    const removedStatusIds = new Set(
      this.doc.benefitStatuses
        .filter(
          (s) =>
            s.creditCardId === cardId ||
            (s.customBenefitId !== null && removedCustomIds.has(s.customBenefitId))
        )
        .map((s) => s.id)
    );

    this.doc.cards = this.doc.cards.filter((c) => c.id !== cardId);
    this.doc.customBenefits = this.doc.customBenefits.filter((b) => b.creditCardId !== cardId);
    this.doc.benefitStatuses = this.doc.benefitStatuses.filter((s) => !removedStatusIds.has(s.id));
    this.doc.trackingPreferences = this.doc.trackingPreferences.filter(
      (p) =>
        p.creditCardId !== cardId &&
        !(p.customBenefitId !== null && removedCustomIds.has(p.customBenefitId))
    );
    this.doc.statementClaims = this.doc.statementClaims.filter(
      (c) => c.creditCardId !== cardId && !removedStatusIds.has(c.benefitStatusId)
    );

    const entry = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: `Deleted card ${existing.name}`,
      targetType: 'card',
      targetIds: [cardId],
      beforeState,
    });

    await this.commitDocument(now);
    return {
      deletedCardId: cardId,
      auditId: entry.id,
      revision: this.doc.revision,
    };
  }

  async createCustomBenefit(
    input: CreateCustomBenefitInput,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ benefit: CustomBenefitRecord; auditId: string; revision: number }> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const now = opts?.now ?? this.now();
    if (input.creditCardId) {
      const cardExists = this.doc.cards.some((c) => c.id === input.creditCardId);
      if (!cardExists) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Credit card not found: ${input.creditCardId}`
        );
      }
    }

    const candidate: CustomBenefitRecord = {
      id: generateId('cben'),
      syncKey: input.syncKey ?? generateId('sync'),
      creditCardId: input.creditCardId ?? null,
      description: input.description.trim(),
      category: input.category.trim(),
      maxAmount: input.maxAmount,
      frequency: input.frequency,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      cycleAlignment: input.cycleAlignment ?? BenefitCycleAlignment.CARD_ANNIVERSARY,
      fixedCycleStartMonth: input.fixedCycleStartMonth ?? null,
      fixedCycleDurationMonths: input.fixedCycleDurationMonths ?? null,
      occurrencesInCycle: input.occurrencesInCycle ?? 1,
      updatedAt: now.toISOString(),
    };

    // H6: Validate schema + bounds before mutating this.doc
    const parsed = CustomBenefitRecordSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid custom benefit: ${parsed.error.issues[0]?.message ?? 'validation failed'}`,
        { details: { issues: parsed.error.issues } }
      );
    }

    const beforeState = this.snapshotCollections();
    const benefit = parsed.data;
    this.doc.customBenefits.push(benefit);

    const entry = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: `Created custom benefit: ${benefit.description}`,
      targetType: 'custom_benefit',
      targetIds: [benefit.id],
      beforeState,
    });

    await this.commitDocument(now);
    return {
      benefit: clone(benefit),
      auditId: entry.id,
      revision: this.doc.revision,
    };
  }

  async deleteCustomBenefit(
    benefitId: string,
    audit: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<{ deletedBenefitId: string; auditId: string; revision: number }> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const now = opts?.now ?? this.now();
    const existing = this.doc.customBenefits.find((b) => b.id === benefitId);
    if (!existing) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Custom benefit not found: ${benefitId}`);
    }

    const beforeState = this.snapshotCollections();
    const removedStatusIds = new Set(
      this.doc.benefitStatuses.filter((s) => s.customBenefitId === benefitId).map((s) => s.id)
    );

    this.doc.customBenefits = this.doc.customBenefits.filter((b) => b.id !== benefitId);
    this.doc.benefitStatuses = this.doc.benefitStatuses.filter((s) => !removedStatusIds.has(s.id));
    this.doc.trackingPreferences = this.doc.trackingPreferences.filter(
      (p) => p.customBenefitId !== benefitId
    );
    this.doc.statementClaims = this.doc.statementClaims.filter(
      (c) => !removedStatusIds.has(c.benefitStatusId)
    );

    const entry = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: `Deleted custom benefit: ${existing.description}`,
      targetType: 'custom_benefit',
      targetIds: [benefitId],
      beforeState,
    });

    await this.commitDocument(now);
    return {
      deletedBenefitId: benefitId,
      auditId: entry.id,
      revision: this.doc.revision,
    };
  }

  async applyBenefitUsageUpdates(
    updates: BenefitUsageWrite[],
    opts: {
      expectedRevision?: number;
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
    const idempotencyKey = opts.idempotencyKey ?? opts.audit.idempotencyKey;
    const prior = this.findScopedIdempotentEntry(opts.audit.toolName, idempotencyKey);
    if (prior) {
      const priorPayload = extractEntryReplayPayload(prior);
      const replayedUpdated = Array.isArray(priorPayload)
        ? (clone(priorPayload) as BenefitStatusRecord[])
        : this.doc.benefitStatuses
            .filter((s) => prior.targetIds.includes(s.id))
            .map((s) => clone(s));
      return {
        updated: replayedUpdated,
        auditId: prior.id,
        revision: this.doc.revision,
        replayed: true,
      };
    }

    this.assertExpectedRevision(opts.expectedRevision);
    const now = opts.now ?? this.now();

    const statusIndexById = new Map(this.doc.benefitStatuses.map((s, idx) => [s.id, idx]));
    for (const update of updates) {
      if (!statusIndexById.has(update.benefitStatusId)) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Benefit status not found: ${update.benefitStatusId}`
        );
      }
    }

    const beforeState = this.snapshotCollections();
    const updatedRecords: BenefitStatusRecord[] = [];
    const resetStatusIds = new Set<string>();

    for (const update of updates) {
      const idx = statusIndexById.get(update.benefitStatusId)!;
      const usedAmount = fromCents(Math.max(0, toCents(update.usedAmount)));
      const next: BenefitStatusRecord = {
        ...this.doc.benefitStatuses[idx],
        usedAmount,
        isCompleted: update.isCompleted,
        completedAt: update.completedAt,
        isNotUsable: update.isNotUsable,
        claimSource: update.claimSource,
        updatedAt: now.toISOString(),
      };
      this.doc.benefitStatuses[idx] = next;
      updatedRecords.push(clone(next));

      if (usedAmount === 0 && !next.isCompleted) {
        resetStatusIds.add(next.id);
      } else {
        resetStatusIds.delete(next.id);
      }
    }

    // H7: Immediately prune statementClaims for any status reset to $0 open so manual partial
    // edits afterward never resurrect stale fingerprints.
    if (resetStatusIds.size > 0) {
      this.doc.statementClaims = this.doc.statementClaims.filter(
        (c) => !resetStatusIds.has(c.benefitStatusId)
      );
    }

    const targetIds = updates.map((u) => u.benefitStatusId);
    const entry = this.appendDeltaAuditEntry({
      now,
      audit: opts.audit,
      idempotencyKey,
      summary: `Updated ${updates.length} benefit status${updates.length === 1 ? '' : 'es'}`,
      targetType: updates.length === 1 ? 'benefit_status' : 'batch',
      targetIds,
      beforeState,
      replayPayload: updatedRecords,
    });

    await this.commitDocument(now);
    return {
      updated: updatedRecords,
      auditId: entry.id,
      revision: this.doc.revision,
      replayed: false,
    };
  }

  async setTrackingMode(
    target: TrackingTarget,
    mode: BenefitTrackingMode,
    now: Date,
    audit: AuditMeta,
    catalog: CatalogIndex = this.defaultCatalog,
    opts?: { expectedRevision?: number }
  ): Promise<{
    trackingPreference: TrackingPreferenceRecord;
    updatedOpenStatus: BenefitStatusRecord | null;
    updatedOpenStatuses: BenefitStatusRecord[];
    auditId: string;
    revision: number;
  }> {
    if (!target.benefitCatalogKey && !target.customBenefitId) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'Tracking target must specify benefitCatalogKey or customBenefitId.'
      );
    }

    this.assertExpectedRevision(opts?.expectedRevision);
    const targetKey = trackingNaturalKey(target);
    const existingPrefIdx = this.doc.trackingPreferences.findIndex(
      (p) => trackingNaturalKey(p) === targetKey
    );
    const previousMode: BenefitTrackingMode =
      existingPrefIdx >= 0
        ? this.doc.trackingPreferences[existingPrefIdx].mode
        : BenefitTrackingMode.TRACK;

    // Peek before snapshot before mutating
    const beforeState = this.snapshotCollections();

    let preferenceRecord: TrackingPreferenceRecord;
    if (mode === BenefitTrackingMode.TRACK) {
      const existingPref = existingPrefIdx >= 0 ? this.doc.trackingPreferences[existingPrefIdx] : null;
      if (existingPrefIdx >= 0) {
        this.doc.trackingPreferences.splice(existingPrefIdx, 1);
      }
      preferenceRecord = {
        id: existingPref?.id ?? generateId('pref'),
        ...(existingPref?.syncKey ? { syncKey: existingPref.syncKey } : {}),
        creditCardId: target.creditCardId,
        benefitCatalogKey: target.benefitCatalogKey,
        customBenefitId: target.customBenefitId,
        mode: BenefitTrackingMode.TRACK,
        updatedAt: now.toISOString(),
      };
    } else if (existingPrefIdx >= 0) {
      preferenceRecord = {
        ...this.doc.trackingPreferences[existingPrefIdx],
        mode,
        updatedAt: now.toISOString(),
      };
      this.doc.trackingPreferences[existingPrefIdx] = preferenceRecord;
    } else {
      preferenceRecord = {
        id: generateId('pref'),
        syncKey: generateId('sync'),
        creditCardId: target.creditCardId,
        benefitCatalogKey: target.benefitCatalogKey,
        customBenefitId: target.customBenefitId,
        mode,
        updatedAt: now.toISOString(),
      };
      this.doc.trackingPreferences.push(preferenceRecord);
    }

    const updatedOpenStatuses: BenefitStatusRecord[] = [];
    const nowMs = now.getTime();
    for (let i = 0; i < this.doc.benefitStatuses.length; i += 1) {
      const status = this.doc.benefitStatuses[i];
      const matches = target.benefitCatalogKey
        ? status.creditCardId === target.creditCardId &&
          status.benefitCatalogKey === target.benefitCatalogKey
        : status.customBenefitId === target.customBenefitId;
      if (!matches) continue;

      if (mode === BenefitTrackingMode.AUTO_CLAIM) {
        if (!isStatusActiveAt(status, now)) continue;
        const untouched =
          !status.isCompleted &&
          status.usedAmount === 0 &&
          !status.isNotUsable &&
          status.claimSource === null;
        if (untouched) {
          const maxAmount = this.resolveMaxAmountForStatus(status, catalog);
          const autoFields = initialStatusFieldsForTrackingMode(
            BenefitTrackingMode.AUTO_CLAIM,
            maxAmount,
            now
          );
          const updated: BenefitStatusRecord = {
            ...status,
            isCompleted: autoFields.isCompleted,
            completedAt: autoFields.completedAt ? autoFields.completedAt.toISOString() : null,
            usedAmount: autoFields.usedAmount,
            claimSource: autoFields.claimSource,
            updatedAt: now.toISOString(),
          };
          this.doc.benefitStatuses[i] = updated;
          updatedOpenStatuses.push(clone(updated));
        }
      } else if (status.claimSource === 'AUTO') {
        // C2 & M3: Revert any AUTO-claimed active or future cycle whenever leaving AUTO_CLAIM
        // (even if preference row was missing or target mode is IGNORE).
        const endMs = Date.parse(status.cycleEndDate);
        if (!Number.isNaN(endMs) && endMs >= nowMs) {
          const reverted: BenefitStatusRecord = {
            ...status,
            isCompleted: false,
            completedAt: null,
            usedAmount: 0,
            claimSource: null,
            updatedAt: now.toISOString(),
          };
          this.doc.benefitStatuses[i] = reverted;
          updatedOpenStatuses.push(clone(reverted));
        }
      }
    }

    // M3: Short-circuit no-op mode transitions when neither preference nor any status changed.
    if (previousMode === mode && updatedOpenStatuses.length === 0) {
      return {
        trackingPreference: clone(preferenceRecord),
        updatedOpenStatus: null,
        updatedOpenStatuses: [],
        auditId: '',
        revision: this.doc.revision,
      };
    }

    const entry = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: `Set tracking mode to ${mode} for ${target.benefitCatalogKey ?? target.customBenefitId}`,
      targetType: 'tracking_mode',
      targetIds: [preferenceRecord.id, ...updatedOpenStatuses.map((s) => s.id)],
      beforeState,
    });

    await this.commitDocument(now);
    return {
      trackingPreference: clone(preferenceRecord),
      updatedOpenStatus: updatedOpenStatuses[0] ?? null,
      updatedOpenStatuses,
      auditId: entry.id,
      revision: this.doc.revision,
    };
  }

  async applyReconciledClaims(
    claims: ReconcileClaimSelection[],
    opts: {
      expectedRevision?: number;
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
    const idempotencyKey = opts.idempotencyKey ?? opts.audit.idempotencyKey;
    const prior = this.findScopedIdempotentEntry(opts.audit.toolName, idempotencyKey);
    if (prior) {
      const priorPayload = extractEntryReplayPayload(prior) as
        | StatementReconcileApplyResult
        | undefined;
      const replayedResult: StatementReconcileApplyResult = priorPayload ?? {
        success: true,
        updatedCount: 0,
        skippedIdempotentCount: 0,
        totalRecordedAmount: 0,
        updatedStatuses: [],
      };
      return {
        result: clone(replayedResult),
        auditId: prior.id,
        revision: this.doc.revision,
        replayed: true,
      };
    }

    this.assertExpectedRevision(opts.expectedRevision);
    const now = opts.now ?? this.now();
    const catalog = opts.catalog ?? this.defaultCatalog;

    if (claims.length === 0) {
      return {
        result: {
          success: true,
          updatedCount: 0,
          skippedIdempotentCount: 0,
          totalRecordedAmount: 0,
          updatedStatuses: [],
        },
        auditId: '',
        revision: this.doc.revision,
        replayed: false,
      };
    }

    const mergedLinesByStatusId = new Map<string, ReconcileClaimSelection['lines']>();
    const statusOrder: string[] = [];
    for (const selection of claims) {
      for (const line of selection.lines) {
        if (line.postedDate !== null && !isValidIsoCalendarDate(line.postedDate)) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            `Invalid postedDate "${line.postedDate}"; expected YYYY-MM-DD.`
          );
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

    const statusIndexById = new Map(this.doc.benefitStatuses.map((s, idx) => [s.id, idx]));
    for (const statusId of statusOrder) {
      if (!statusIndexById.has(statusId)) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Benefit status not found: ${statusId}`
        );
      }
    }

    const beforeState = this.snapshotCollections();

    let updatedCount = 0;
    let skippedIdempotentCount = 0;
    let totalRecordedCents = 0;
    const updatedStatuses: StatementReconcileApplyResult['updatedStatuses'] = [];

    for (const statusId of statusOrder) {
      const idx = statusIndexById.get(statusId)!;
      const status = this.doc.benefitStatuses[idx];
      const rawLines = mergedLinesByStatusId.get(statusId) ?? [];

      const uniqueLinesByFp = new Map<string, ReconcileClaimSelection['lines'][number]>();
      for (const line of rawLines) {
        if (line.amount > 0 && line.lineFingerprint) {
          uniqueLinesByFp.set(line.lineFingerprint, line);
        }
      }
      const candidateLines = Array.from(uniqueLinesByFp.values());
      if (candidateLines.length === 0) continue;

      const currentUsedCents = Math.max(0, toCents(status.usedAmount));

      let existingFpSet: Set<string>;
      if (!status.isCompleted && currentUsedCents === 0) {
        this.doc.statementClaims = this.doc.statementClaims.filter(
          (c) => c.benefitStatusId !== status.id
        );
        existingFpSet = new Set<string>();
      } else {
        existingFpSet = new Set(
          this.doc.statementClaims
            .filter((c) => c.benefitStatusId === status.id)
            .map((c) => c.lineFingerprint)
        );
      }

      const unseenLines = candidateLines.filter((l) => !existingFpSet.has(l.lineFingerprint));
      skippedIdempotentCount += candidateLines.length - unseenLines.length;
      if (unseenLines.length === 0) continue;

      if (status.isCompleted) {
        skippedIdempotentCount += unseenLines.length;
        continue;
      }

      const rawDeltaCents = unseenLines.reduce((sum, l) => sum + toCents(l.amount), 0);
      if (rawDeltaCents <= 0) continue;

      const maxAmount = this.resolveMaxAmountForStatus(status, catalog);
      const transition = transitionAddPartialCompletion(
        {
          isCompleted: status.isCompleted,
          usedAmount: status.usedAmount,
          benefit: { maxAmount },
        },
        fromCents(rawDeltaCents),
        now
      );

      this.doc.benefitStatuses[idx] = {
        ...status,
        usedAmount: transition.usedAmount,
        isCompleted: transition.isCompleted,
        completedAt: transition.completedAt ? transition.completedAt.toISOString() : null,
        isNotUsable: false,
        claimSource: 'USER',
        updatedAt: now.toISOString(),
      };

      for (const line of unseenLines) {
        this.doc.statementClaims.push({
          id: generateId('clm'),
          benefitStatusId: status.id,
          creditCardId: status.creditCardId,
          lineFingerprint: line.lineFingerprint,
          postedDate: line.postedDate,
          description: line.description.slice(0, 300),
          amount: fromCents(toCents(line.amount)),
          createdAt: now.toISOString(),
        });
      }

      const recordedDeltaCents = Math.max(0, toCents(transition.usedAmount) - currentUsedCents);
      totalRecordedCents += recordedDeltaCents;
      updatedCount += 1;
      updatedStatuses.push({
        benefitStatusId: status.id,
        usedAmount: transition.usedAmount,
        isCompleted: transition.isCompleted,
        maxAmount: Math.max(0, maxAmount ?? 0),
      });
    }

    const result: StatementReconcileApplyResult = {
      success: true,
      updatedCount,
      skippedIdempotentCount,
      totalRecordedAmount: fromCents(totalRecordedCents),
      updatedStatuses,
    };

    if (updatedCount === 0) {
      return {
        result,
        auditId: '',
        revision: this.doc.revision,
        replayed: false,
      };
    }

    const entry = this.appendDeltaAuditEntry({
      now,
      audit: opts.audit,
      idempotencyKey,
      summary: `Reconciled ${updatedCount} benefit credit${updatedCount === 1 ? '' : 's'} ($${result.totalRecordedAmount.toFixed(2)})`,
      targetType: 'batch',
      targetIds: updatedStatuses.map((s) => s.benefitStatusId),
      beforeState,
      replayPayload: result,
    });

    await this.commitDocument(now);
    return {
      result,
      auditId: entry.id,
      revision: this.doc.revision,
      replayed: false,
    };
  }

  async listAuditLog(limit: number): Promise<AuditLogEntry[]> {
    const safeLimit = Math.max(1, Math.min(this.maxAuditEntries, Math.floor(limit)));
    return clone(this.doc.auditLog.slice(-safeLimit).reverse());
  }

  private getCollectionArray(collection: EntityCollectionName): Array<{ id: string }> {
    return this.doc[collection] as Array<{ id: string }>;
  }

  private cascadeOrphansFromRestoredEntities(): void {
    const validCardIds = new Set(this.doc.cards.map((c) => c.id));
    this.doc.customBenefits = this.doc.customBenefits.filter(
      (b) => b.creditCardId === null || validCardIds.has(b.creditCardId)
    );
    const validCustomIds = new Set(this.doc.customBenefits.map((b) => b.id));
    this.doc.benefitStatuses = this.doc.benefitStatuses.filter(
      (s) =>
        (s.creditCardId === null || validCardIds.has(s.creditCardId)) &&
        (s.customBenefitId === null || validCustomIds.has(s.customBenefitId))
    );
    const validStatusIds = new Set(this.doc.benefitStatuses.map((s) => s.id));
    this.doc.trackingPreferences = this.doc.trackingPreferences.filter(
      (p) =>
        (p.creditCardId === null || validCardIds.has(p.creditCardId)) &&
        (p.customBenefitId === null || validCustomIds.has(p.customBenefitId))
    );
    this.doc.statementClaims = this.doc.statementClaims.filter(
      (c) =>
        (c.creditCardId === null || validCardIds.has(c.creditCardId)) &&
        validStatusIds.has(c.benefitStatusId)
    );
  }

  async undoAuditEntry(
    auditId: string,
    audit: AuditMeta,
    opts?: UndoAuditRepoOptions
  ): Promise<UndoAuditResult> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const now = opts?.now ?? this.now();
    const targetIdx = this.doc.auditLog.findIndex((e) => e.id === auditId);
    if (targetIdx === -1) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Audit entry not found: ${auditId}`);
    }

    const target = this.doc.auditLog[targetIdx];
    if (target.undoneByAuditId) {
      return {
        undoneAuditId: target.id,
        compensatingAuditId: target.undoneByAuditId,
        revision: this.doc.revision,
        alreadyUndone: true,
        restoredSummary: `Audit entry ${target.id} was already reverted by ${target.undoneByAuditId}.`,
      };
    }

    const beforeState = this.snapshotCollections();

    if (isEntityDeltaEnvelope(target.after)) {
      const targetDeltas = target.after.deltas;

      // C5: Conflict detection per touched entity unless forced — allows non-latest
      // undo of disjoint records cleanly while protecting overwritten records.
      if (!opts?.force) {
        const conflictedIds: string[] = [];
        for (const delta of targetDeltas) {
          const current = this.getCollectionArray(delta.collection).find((x) => x.id === delta.id) ?? null;
          if (!stableDeepEqual(current, delta.after)) {
            conflictedIds.push(`${delta.collection}:${delta.id}`);
          }
        }
        if (conflictedIds.length > 0) {
          throw new PerksCoreError(
            PerksErrorCode.CONFLICT_REVISION,
            `Cannot undo audit entry ${auditId}: later mutation modified ${conflictedIds.join(', ')}. Undo newer changes first or pass force.`,
            {
              actualRevision: this.doc.revision,
              details: { conflictedEntities: conflictedIds },
            }
          );
        }
      }

      for (const delta of targetDeltas) {
        const arr = this.getCollectionArray(delta.collection);
        const existingIdx = arr.findIndex((item) => item.id === delta.id);
        if (delta.before === null) {
          if (existingIdx !== -1) arr.splice(existingIdx, 1);
        } else if (existingIdx !== -1) {
          arr[existingIdx] = clone(delta.before) as { id: string };
        } else {
          arr.push(clone(delta.before) as { id: string });
        }
      }

      if (isEntityDeltaEnvelope(target.before) && target.before.catalogVersion) {
        this.doc.catalogVersion = target.before.catalogVersion;
      }

      this.cascadeOrphansFromRestoredEntities();
    } else {
      // Backward-compatible legacy whole-slice snapshot fallback (still conflict-checked via diff)
      const legacyBefore = (target.before ?? {}) as LegacySliceSnapshot;
      const legacyAfter = (target.after ?? {}) as LegacySliceSnapshot;
      const syntheticBefore: LedgerCollections = {
        cards: legacyBefore.cards ?? this.doc.cards,
        customBenefits: legacyBefore.customBenefits ?? this.doc.customBenefits,
        benefitStatuses: legacyBefore.benefitStatuses ?? this.doc.benefitStatuses,
        trackingPreferences: legacyBefore.trackingPreferences ?? this.doc.trackingPreferences,
        statementClaims: legacyBefore.statementClaims ?? this.doc.statementClaims,
        catalogVersion: this.doc.catalogVersion,
      };
      const syntheticAfter: LedgerCollections = {
        cards: legacyAfter.cards ?? this.doc.cards,
        customBenefits: legacyAfter.customBenefits ?? this.doc.customBenefits,
        benefitStatuses: legacyAfter.benefitStatuses ?? this.doc.benefitStatuses,
        trackingPreferences: legacyAfter.trackingPreferences ?? this.doc.trackingPreferences,
        statementClaims: legacyAfter.statementClaims ?? this.doc.statementClaims,
        catalogVersion: this.doc.catalogVersion,
      };
      const legacyDeltas = computeEntityDeltas(syntheticBefore, syntheticAfter);
      if (!opts?.force) {
        const conflictedIds: string[] = [];
        for (const delta of legacyDeltas) {
          const current = this.getCollectionArray(delta.collection).find((x) => x.id === delta.id) ?? null;
          if (!stableDeepEqual(current, delta.after)) {
            conflictedIds.push(`${delta.collection}:${delta.id}`);
          }
        }
        if (conflictedIds.length > 0) {
          throw new PerksCoreError(
            PerksErrorCode.CONFLICT_REVISION,
            `Cannot undo audit entry ${auditId}: later mutation modified ${conflictedIds.join(', ')}.`,
            {
              actualRevision: this.doc.revision,
              details: { conflictedEntities: conflictedIds },
            }
          );
        }
      }
      for (const delta of legacyDeltas) {
        const arr = this.getCollectionArray(delta.collection);
        const existingIdx = arr.findIndex((item) => item.id === delta.id);
        if (delta.before === null) {
          if (existingIdx !== -1) arr.splice(existingIdx, 1);
        } else if (existingIdx !== -1) {
          arr[existingIdx] = clone(delta.before) as { id: string };
        } else {
          arr.push(clone(delta.before) as { id: string });
        }
      }
      this.cascadeOrphansFromRestoredEntities();
    }

    const restoredSummary = `Reverted "${target.summary}" (${target.id})`;
    const compensating = this.appendDeltaAuditEntry({
      now,
      audit,
      summary: restoredSummary,
      targetType: target.targetType,
      targetIds: [...target.targetIds],
      beforeState,
    });

    const refreshedTarget = this.doc.auditLog.find((e) => e.id === auditId);
    if (refreshedTarget) {
      refreshedTarget.undoneByAuditId = compensating.id;
    }

    await this.commitDocument(now);
    return {
      undoneAuditId: auditId,
      compensatingAuditId: compensating.id,
      revision: this.doc.revision,
      alreadyUndone: false,
      restoredSummary,
    };
  }

  async exportLedgerV2(): Promise<LedgerDocumentV2> {
    return clone(this.doc);
  }

  async importLedgerV2(
    rawDoc: LedgerDocumentV2,
    mode: ImportLedgerMode,
    audit?: AuditMeta,
    opts?: RepoMutationOptions
  ): Promise<ImportLedgerResult> {
    this.assertExpectedRevision(opts?.expectedRevision);
    const parsed = LedgerDocumentV2Schema.safeParse(rawDoc);
    if (!parsed.success) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid ledger.json v2.0 document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
        { details: { issues: parsed.error.issues } }
      );
    }
    const incoming = parsed.data;
    const now = opts?.now ?? this.now();
    const beforeState = this.snapshotCollections();

    if (mode === 'replace') {
      this.doc.cards = clone(incoming.cards);
      this.doc.customBenefits = clone(incoming.customBenefits);
      this.doc.benefitStatuses = clone(incoming.benefitStatuses);
      this.doc.trackingPreferences = clone(incoming.trackingPreferences);
      this.doc.statementClaims = clone(incoming.statementClaims);
      this.doc.catalogVersion = incoming.catalogVersion;
      this.doc.auditLog = clone(incoming.auditLog).slice(-this.maxAuditEntries);
      this.doc.revision = Math.max(this.doc.revision, incoming.revision);
    } else {
      const merged = mergeLedgerDocumentsV2(this.doc, incoming, { now });
      this.doc.cards = merged.document.cards;
      this.doc.customBenefits = merged.document.customBenefits;
      this.doc.benefitStatuses = merged.document.benefitStatuses;
      this.doc.trackingPreferences = merged.document.trackingPreferences;
      this.doc.statementClaims = merged.document.statementClaims;
      this.doc.catalogVersion = merged.document.catalogVersion;
    }

    if (audit) {
      this.appendDeltaAuditEntry({
        now,
        audit,
        summary: `Imported ledger.json v2.0 (${mode})`,
        targetType: 'batch',
        targetIds: this.doc.cards.map((c) => c.id),
        beforeState,
      });
    } else {
      this.doc.revision += 1;
    }

    await this.commitDocument(now);
    return {
      mode,
      revision: this.doc.revision,
      counts: {
        cards: this.doc.cards.length,
        customBenefits: this.doc.customBenefits.length,
        benefitStatuses: this.doc.benefitStatuses.length,
        trackingPreferences: this.doc.trackingPreferences.length,
        statementClaims: this.doc.statementClaims.length,
      },
    };
  }

  async runAtomicBatch<T>(
    opts: RunAtomicBatchOptions,
    executor: (stagingRepo: LedgerRepository) => Promise<AtomicBatchOutcome<T>>
  ): Promise<RunAtomicBatchResult<T>> {
    const idempotencyKey = opts.idempotencyKey ?? opts.audit.idempotencyKey;
    if (!opts.dryRun) {
      const prior = this.findScopedIdempotentEntry(opts.audit.toolName, idempotencyKey);
      if (prior) {
        const priorPayload = extractEntryReplayPayload(prior);
        if (priorPayload !== undefined) {
          return {
            value: clone(priorPayload) as T,
            auditId: prior.id,
            revision: this.doc.revision,
            replayed: true,
            mutated: false,
          };
        }
      }
    }

    this.assertExpectedRevision(opts.expectedRevision);
    const now = opts.now ?? this.now();
    const catalog = opts.catalog ?? this.defaultCatalog;
    const beforeState = this.snapshotCollections();

    const staging = new InMemoryLedgerRepository({
      initialDocument: clone(this.doc),
      catalog,
      maxAuditEntries: this.maxAuditEntries,
      now: () => now,
    });

    const outcome = await executor(staging);

    if (opts.dryRun || !outcome.mutated) {
      return {
        value: clone(outcome.value),
        auditId: null,
        revision: this.doc.revision,
        replayed: false,
        mutated: outcome.mutated,
      };
    }

    const stagedDoc = await staging.exportLedgerV2();
    this.doc.cards = stagedDoc.cards;
    this.doc.customBenefits = stagedDoc.customBenefits;
    this.doc.benefitStatuses = stagedDoc.benefitStatuses;
    this.doc.trackingPreferences = stagedDoc.trackingPreferences;
    this.doc.statementClaims = stagedDoc.statementClaims;
    this.doc.catalogVersion = stagedDoc.catalogVersion;

    const entry = this.appendDeltaAuditEntry({
      now,
      audit: opts.audit,
      idempotencyKey,
      summary: outcome.summary,
      targetType: 'batch',
      targetIds: outcome.targetIds,
      beforeState,
      replayPayload: outcome.value,
    });

    await this.commitDocument(now);
    return {
      value: clone(outcome.value),
      auditId: entry.id,
      revision: this.doc.revision,
      replayed: false,
      mutated: true,
    };
  }
}
