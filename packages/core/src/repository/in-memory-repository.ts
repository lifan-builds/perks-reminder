// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { CatalogIndex } from '../catalog/catalog-index.js';
import { getDefaultCatalogIndex } from '../catalog/catalog-index.js';
import { catalogDay, catalogLifecycleState } from '../catalog/lifecycle.js';
import {
  materializeBenefitStatusRows,
  materializeStandardBenefitStatusRows,
} from '../cycles/benefit-cycle-materialization.js';
import { transitionAddPartialCompletion } from '../cycles/benefit-status-transitions.js';
import {
  buildBenefitTrackingModeMap,
  initialStatusFieldsForTrackingMode,
  resolveBenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import { deriveNextAnnualFeeDueDate, parseIsoDateOnly } from '../cycles/card-lifecycle.js';
import { normalizePlayerLabel } from '../cycles/household-players.js';
import { isValidIsoCalendarDate } from '../reconciler/parsing-primitives.js';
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
  createEmptyLedgerDocumentV2,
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
import type {
  AtomicBatchOutcome,
  AuditMeta,
  BenefitUsageWrite,
  CreateCardInput,
  CreateCustomBenefitInput,
  ImportLedgerMode,
  ImportLedgerResult,
  LedgerRepository,
  RunAtomicBatchOptions,
  RunAtomicBatchResult,
  TrackingTarget,
  UndoAuditResult,
  UpdateCardInput,
  WalletState,
} from './types.js';

const DEFAULT_MAX_AUDIT_ENTRIES = 500;

interface UndoableSliceSnapshot {
  cards?: CardRecord[];
  customBenefits?: CustomBenefitRecord[];
  benefitStatuses?: BenefitStatusRecord[];
  trackingPreferences?: TrackingPreferenceRecord[];
  statementClaims?: StatementClaimRecord[];
  /** Optional replay payload for idempotencyKey lookup. */
  replayPayload?: unknown;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function formatIsoDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function statusNaturalKey(row: {
  creditCardId: string | null;
  benefitCatalogKey: string | null;
  customBenefitId: string | null;
  cycleStartDate: string;
  occurrenceIndex: number;
}): string {
  const startDay = row.cycleStartDate.slice(0, 10);
  if (row.benefitCatalogKey) {
    return `std|${row.creditCardId ?? ''}|${row.benefitCatalogKey}|${startDay}|${row.occurrenceIndex}`;
  }
  return `cus|${row.customBenefitId ?? ''}|${startDay}|${row.occurrenceIndex}`;
}

function trackingNaturalKey(target: TrackingTarget): string {
  if (target.benefitCatalogKey) {
    return `std|${target.creditCardId ?? ''}|${target.benefitCatalogKey}`;
  }
  return `cus|${target.customBenefitId ?? ''}`;
}

function isStatusActiveAt(status: BenefitStatusRecord, now: Date): boolean {
  const nowMs = now.getTime();
  const startMs = Date.parse(status.cycleStartDate);
  const endMs = Date.parse(status.cycleEndDate);
  return !Number.isNaN(startMs) && !Number.isNaN(endMs) && nowMs >= startMs && nowMs <= endMs;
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
 * `LedgerDocumentV2`. Enforces CAS `revision`, `idempotencyKey` replay,
 * append-only `auditLog` snapshots, and lossless `undoAuditEntry`.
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

  private async commitDocument(now: Date): Promise<void> {
    this.doc.updatedAt = now.toISOString();
    if (this.onCommit) {
      await this.onCommit(clone(this.doc));
    }
  }

  private appendAuditEntry(params: {
    now: Date;
    audit: AuditMeta;
    summary: string;
    targetType: AuditTargetType;
    targetIds: string[];
    before: UndoableSliceSnapshot;
    after: UndoableSliceSnapshot;
    idempotencyKey?: string;
  }): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: generateId('aud'),
      createdAt: params.now.toISOString(),
      actor: params.audit.actor,
      ...(params.audit.clientName ? { clientName: params.audit.clientName } : {}),
      toolName: params.audit.toolName,
      ...(params.idempotencyKey ?? params.audit.idempotencyKey
        ? { idempotencyKey: params.idempotencyKey ?? params.audit.idempotencyKey }
        : {}),
      summary: params.audit.summary ?? params.summary,
      targetType: params.targetType,
      targetIds: params.targetIds,
      before: clone(params.before),
      after: clone(params.after),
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

  private findIdempotentEntry(idempotencyKey?: string): AuditLogEntry | undefined {
    if (!idempotencyKey) return undefined;
    for (let i = this.doc.auditLog.length - 1; i >= 0; i -= 1) {
      if (this.doc.auditLog[i].idempotencyKey === idempotencyKey) {
        return this.doc.auditLog[i];
      }
    }
    return undefined;
  }

  private resolveMaxAmountForStatus(
    status: BenefitStatusRecord,
    catalog: CatalogIndex
  ): number | null {
    if (status.benefitCatalogKey) {
      return catalog.getBenefitByKey(status.benefitCatalogKey)?.benefit.maxAmount ?? null;
    }
    if (status.customBenefitId) {
      const custom = this.doc.customBenefits.find((b) => b.id === status.customBenefitId);
      return custom?.maxAmount ?? null;
    }
    return null;
  }

  async getRevision(): Promise<number> {
    return this.doc.revision;
  }

  async ensureCyclesMaterialized(
    now: Date,
    catalog: CatalogIndex
  ): Promise<{ inserted: number }> {
    const today = catalogDay(now);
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
    let inserted = 0;

    // 1. Standard catalog benefits for ACTIVE cards
    for (const card of this.doc.cards) {
      if (card.lifecycleStatus !== CardLifecycleStatus.ACTIVE) continue;
      const catalogCard = catalog.getCardByKey(card.cardCatalogKey);
      if (!catalogCard) continue;

      const cardOpenedDate = card.openedDate ? parseIsoDateOnly(card.openedDate) : null;
      const fallbackCalendarAnchor = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));

      for (const benefit of catalogCard.benefits) {
        if (catalogLifecycleState(benefit, today) !== 'active') continue;

        const needsFallbackAnchor =
          benefit.frequency === BenefitFrequency.YEARLY &&
          benefit.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED &&
          !cardOpenedDate;

        const materialized = materializeStandardBenefitStatusRows(
          {
            id: benefit.catalogKey,
            creditCardId: card.id,
            frequency: benefit.frequency,
            startDate: cardOpenedDate ?? (needsFallbackAnchor ? fallbackCalendarAnchor : undefined),
            description: benefit.description,
            cycleAlignment: benefit.cycleAlignment ?? BenefitCycleAlignment.CARD_ANNIVERSARY,
            fixedCycleStartMonth: benefit.fixedCycleStartMonth ?? null,
            fixedCycleDurationMonths: benefit.fixedCycleDurationMonths ?? null,
            occurrencesInCycle: benefit.occurrencesInCycle ?? 1,
          },
          { userId: 'local', creditCardId: card.id },
          {
            referenceDate: now,
            cardOpenedDate,
            validateCycles: true,
          }
        );

        const mode = resolveBenefitTrackingMode(modeMap, {
          creditCardId: card.id,
          benefitCatalogKey: benefit.catalogKey,
        });

        for (const row of materialized.rows) {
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

          const initial = initialStatusFieldsForTrackingMode(mode, benefit.maxAmount, now);
          this.doc.benefitStatuses.push({
            id: generateId('bst'),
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
          });
          existingKeys.add(key);
          inserted += 1;
        }
      }
    }

    // 2. User-defined custom benefits
    for (const custom of this.doc.customBenefits) {
      if (custom.endDate && custom.endDate < today) continue;
      const linkedCard = custom.creditCardId ? cardById.get(custom.creditCardId) : undefined;
      if (linkedCard && linkedCard.lifecycleStatus !== CardLifecycleStatus.ACTIVE) continue;

      const cardOpenedDate = linkedCard?.openedDate ? parseIsoDateOnly(linkedCard.openedDate) : null;
      const startDate = parseIsoDateOnly(custom.startDate);

      const materialized = materializeBenefitStatusRows(
        {
          id: custom.id,
          userId: 'local',
          creditCardId: custom.creditCardId,
          frequency: custom.frequency,
          startDate,
          description: custom.description,
          cycleAlignment: custom.cycleAlignment,
          fixedCycleStartMonth: custom.fixedCycleStartMonth,
          fixedCycleDurationMonths: custom.fixedCycleDurationMonths,
          occurrencesInCycle: custom.occurrencesInCycle,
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

        const initial = initialStatusFieldsForTrackingMode(mode, custom.maxAmount, now);
        this.doc.benefitStatuses.push({
          id: generateId('bst'),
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
        });
        existingKeys.add(key);
        inserted += 1;
      }
    }

    if (inserted > 0) {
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
    audit: AuditMeta
  ): Promise<{ cards: CardRecord[]; auditId: string; revision: number }> {
    const now = this.now();
    const beforeCards = clone(this.doc.cards);

    const created: CardRecord[] = items.map((item) => {
      const openedDate = item.openedDate ?? null;
      const derivedFeeDue =
        item.annualFeeDueDate !== undefined
          ? item.annualFeeDueDate
          : openedDate
            ? formatIsoDateOnly(deriveNextAnnualFeeDueDate(openedDate, now))
            : null;
      const cardId = generateId('card');
      const events: CardRecord['events'] = [];
      if (openedDate) {
        events.push({
          id: generateId('evt'),
          eventType: 'OPENED',
          eventDate: openedDate,
          description: `Opened ${item.name}`,
        });
      }
      return {
        id: cardId,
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
        events,
      };
    });

    this.doc.cards.push(...created);
    const entry = this.appendAuditEntry({
      now,
      audit,
      summary: `Added ${created.length} card${created.length === 1 ? '' : 's'}: ${created.map((c) => c.name).join(', ')}`,
      targetType: created.length === 1 ? 'card' : 'batch',
      targetIds: created.map((c) => c.id),
      before: { cards: beforeCards },
      after: { cards: clone(this.doc.cards) },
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
    audit: AuditMeta
  ): Promise<{ card: CardRecord; auditId: string; revision: number }> {
    const now = this.now();
    const index = this.doc.cards.findIndex((c) => c.id === cardId);
    if (index === -1) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Card not found: ${cardId}`);
    }

    const beforeCards = clone(this.doc.cards);
    const beforeStatuses = clone(this.doc.benefitStatuses);
    const existing = this.doc.cards[index];
    const openedDateChanged =
      patch.openedDate !== undefined && patch.openedDate !== existing.openedDate;

    const updated: CardRecord = {
      ...existing,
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
      events: [...existing.events],
    };

    if (openedDateChanged && patch.annualFeeDueDate === undefined && updated.openedDate) {
      updated.annualFeeDueDate = formatIsoDateOnly(deriveNextAnnualFeeDueDate(updated.openedDate, now));
    }

    if (patch.appendEvent) {
      updated.events.push({
        id: generateId('evt'),
        eventType: patch.appendEvent.eventType,
        eventDate: patch.appendEvent.eventDate,
        description: patch.appendEvent.description,
        ...(patch.appendEvent.metadata !== undefined ? { metadata: patch.appendEvent.metadata } : {}),
      });
    }

    this.doc.cards[index] = updated;

    // If openedDate changed, remove untouched fallback calendar-year statuses for
    // CARD_ANNIVERSARY YEARLY benefits so the next materialization aligns them
    // cleanly to the card's exact anniversary without losing any user usage.
    if (openedDateChanged) {
      const catalogCard = this.defaultCatalog.getCardByKey(updated.cardCatalogKey);
      const anniversaryKeys = new Set(
        (catalogCard?.benefits ?? [])
          .filter(
            (b) =>
              b.frequency === BenefitFrequency.YEARLY &&
              b.cycleAlignment !== BenefitCycleAlignment.CALENDAR_FIXED
          )
          .map((b) => b.catalogKey)
      );
      if (anniversaryKeys.size > 0) {
        this.doc.benefitStatuses = this.doc.benefitStatuses.filter((status) => {
          if (status.creditCardId !== cardId) return true;
          if (!status.benefitCatalogKey || !anniversaryKeys.has(status.benefitCatalogKey)) return true;
          const untouched =
            status.usedAmount === 0 &&
            !status.isCompleted &&
            !status.isNotUsable &&
            status.claimSource === null;
          return !untouched;
        });
      }
    }

    const entry = this.appendAuditEntry({
      now,
      audit,
      summary: `Updated card ${updated.name}`,
      targetType: 'card',
      targetIds: [cardId],
      before: { cards: beforeCards, benefitStatuses: beforeStatuses },
      after: { cards: clone(this.doc.cards), benefitStatuses: clone(this.doc.benefitStatuses) },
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
    audit: AuditMeta
  ): Promise<{ deletedCardId: string; auditId: string; revision: number }> {
    const now = this.now();
    const existing = this.doc.cards.find((c) => c.id === cardId);
    if (!existing) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Card not found: ${cardId}`);
    }

    const before: UndoableSliceSnapshot = {
      cards: clone(this.doc.cards),
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };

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

    const after: UndoableSliceSnapshot = {
      cards: clone(this.doc.cards),
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };

    const entry = this.appendAuditEntry({
      now,
      audit,
      summary: `Deleted card ${existing.name}`,
      targetType: 'card',
      targetIds: [cardId],
      before,
      after,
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
    audit: AuditMeta
  ): Promise<{ benefit: CustomBenefitRecord; auditId: string; revision: number }> {
    const now = this.now();
    if (input.creditCardId) {
      const cardExists = this.doc.cards.some((c) => c.id === input.creditCardId);
      if (!cardExists) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Credit card not found: ${input.creditCardId}`
        );
      }
    }

    const beforeBenefits = clone(this.doc.customBenefits);
    const benefit: CustomBenefitRecord = {
      id: generateId('cben'),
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
    };

    this.doc.customBenefits.push(benefit);
    const entry = this.appendAuditEntry({
      now,
      audit,
      summary: `Created custom benefit: ${benefit.description}`,
      targetType: 'custom_benefit',
      targetIds: [benefit.id],
      before: { customBenefits: beforeBenefits },
      after: { customBenefits: clone(this.doc.customBenefits) },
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
    audit: AuditMeta
  ): Promise<{ deletedBenefitId: string; auditId: string; revision: number }> {
    const now = this.now();
    const existing = this.doc.customBenefits.find((b) => b.id === benefitId);
    if (!existing) {
      throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Custom benefit not found: ${benefitId}`);
    }

    const before: UndoableSliceSnapshot = {
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };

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

    const after: UndoableSliceSnapshot = {
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };

    const entry = this.appendAuditEntry({
      now,
      audit,
      summary: `Deleted custom benefit: ${existing.description}`,
      targetType: 'custom_benefit',
      targetIds: [benefitId],
      before,
      after,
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
    const prior = this.findIdempotentEntry(idempotencyKey);
    if (prior) {
      const priorAfter = prior.after as UndoableSliceSnapshot | undefined;
      const replayedUpdated = Array.isArray(priorAfter?.replayPayload)
        ? (clone(priorAfter.replayPayload) as BenefitStatusRecord[])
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

    // Validate every target status exists before mutating anything (atomic batch).
    const statusIndexById = new Map(this.doc.benefitStatuses.map((s, idx) => [s.id, idx]));
    for (const update of updates) {
      if (!statusIndexById.has(update.benefitStatusId)) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Benefit status not found: ${update.benefitStatusId}`
        );
      }
    }

    const beforeStatuses = clone(this.doc.benefitStatuses);
    const updatedRecords: BenefitStatusRecord[] = [];

    for (const update of updates) {
      const idx = statusIndexById.get(update.benefitStatusId)!;
      const next: BenefitStatusRecord = {
        ...this.doc.benefitStatuses[idx],
        usedAmount: Math.round(Math.max(0, update.usedAmount) * 100) / 100,
        isCompleted: update.isCompleted,
        completedAt: update.completedAt,
        isNotUsable: update.isNotUsable,
        claimSource: update.claimSource,
      };
      this.doc.benefitStatuses[idx] = next;
      updatedRecords.push(clone(next));
    }

    const targetIds = updates.map((u) => u.benefitStatusId);
    const entry = this.appendAuditEntry({
      now,
      audit: opts.audit,
      idempotencyKey,
      summary: `Updated ${updates.length} benefit status${updates.length === 1 ? '' : 'es'}`,
      targetType: updates.length === 1 ? 'benefit_status' : 'batch',
      targetIds,
      before: { benefitStatuses: beforeStatuses },
      after: {
        benefitStatuses: clone(this.doc.benefitStatuses),
        replayPayload: clone(updatedRecords),
      },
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
    catalog: CatalogIndex = this.defaultCatalog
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

    const beforePrefs = clone(this.doc.trackingPreferences);
    const beforeStatuses = clone(this.doc.benefitStatuses);
    const targetKey = trackingNaturalKey(target);

    const existingPrefIdx = this.doc.trackingPreferences.findIndex(
      (p) => trackingNaturalKey(p) === targetKey
    );
    const previousMode: BenefitTrackingMode =
      existingPrefIdx >= 0 ? this.doc.trackingPreferences[existingPrefIdx].mode : BenefitTrackingMode.TRACK;

    let preferenceRecord: TrackingPreferenceRecord;
    if (mode === BenefitTrackingMode.TRACK) {
      const existingId =
        existingPrefIdx >= 0 ? this.doc.trackingPreferences[existingPrefIdx].id : generateId('pref');
      if (existingPrefIdx >= 0) {
        this.doc.trackingPreferences.splice(existingPrefIdx, 1);
      }
      preferenceRecord = {
        id: existingId,
        creditCardId: target.creditCardId,
        benefitCatalogKey: target.benefitCatalogKey,
        customBenefitId: target.customBenefitId,
        mode: BenefitTrackingMode.TRACK,
      };
    } else if (existingPrefIdx >= 0) {
      preferenceRecord = {
        ...this.doc.trackingPreferences[existingPrefIdx],
        mode,
      };
      this.doc.trackingPreferences[existingPrefIdx] = preferenceRecord;
    } else {
      preferenceRecord = {
        id: generateId('pref'),
        creditCardId: target.creditCardId,
        benefitCatalogKey: target.benefitCatalogKey,
        customBenefitId: target.customBenefitId,
        mode,
      };
      this.doc.trackingPreferences.push(preferenceRecord);
    }

    // Apply AUTO_CLAIM / leave-AUTO_CLAIM rules to matching open cycles.
    const updatedOpenStatuses: BenefitStatusRecord[] = [];
    for (let i = 0; i < this.doc.benefitStatuses.length; i += 1) {
      const status = this.doc.benefitStatuses[i];
      const matches = target.benefitCatalogKey
        ? status.creditCardId === target.creditCardId &&
          status.benefitCatalogKey === target.benefitCatalogKey
        : status.customBenefitId === target.customBenefitId;
      if (!matches || !isStatusActiveAt(status, now)) continue;

      if (mode === BenefitTrackingMode.AUTO_CLAIM) {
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
          };
          this.doc.benefitStatuses[i] = updated;
          updatedOpenStatuses.push(clone(updated));
        }
      } else if (previousMode === BenefitTrackingMode.AUTO_CLAIM && status.claimSource === 'AUTO') {
        // Leaving AUTO_CLAIM reverts ONLY AUTO rows and leaves USER edits untouched.
        const reverted: BenefitStatusRecord = {
          ...status,
          isCompleted: false,
          completedAt: null,
          usedAmount: 0,
          claimSource: null,
        };
        this.doc.benefitStatuses[i] = reverted;
        updatedOpenStatuses.push(clone(reverted));
      }
    }

    const entry = this.appendAuditEntry({
      now,
      audit,
      summary: `Set tracking mode to ${mode} for ${target.benefitCatalogKey ?? target.customBenefitId}`,
      targetType: 'tracking_mode',
      targetIds: [preferenceRecord.id, ...updatedOpenStatuses.map((s) => s.id)],
      before: {
        trackingPreferences: beforePrefs,
        benefitStatuses: beforeStatuses,
      },
      after: {
        trackingPreferences: clone(this.doc.trackingPreferences),
        benefitStatuses: clone(this.doc.benefitStatuses),
      },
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
    const prior = this.findIdempotentEntry(idempotencyKey);
    if (prior) {
      const priorAfter = prior.after as UndoableSliceSnapshot | undefined;
      const replayedResult = (priorAfter?.replayPayload as StatementReconcileApplyResult | undefined) ?? {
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

    // Coalesce duplicate benefitStatusId selections and validate postedDate upfront.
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

    const beforeStatuses = clone(this.doc.benefitStatuses);
    const beforeClaims = clone(this.doc.statementClaims);

    let updatedCount = 0;
    let skippedIdempotentCount = 0;
    let totalRecordedAmount = 0;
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

      const currentUsed = Math.max(0, status.usedAmount);

      let existingFpSet: Set<string>;
      if (!status.isCompleted && currentUsed === 0) {
        // User reset/undid this benefit; clear stale claims so lines can be cleanly re-claimed.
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

      const rawDelta = unseenLines.reduce((sum, l) => sum + l.amount, 0);
      if (rawDelta <= 0) continue;

      const maxAmount = this.resolveMaxAmountForStatus(status, catalog);
      const transition = transitionAddPartialCompletion(
        {
          isCompleted: status.isCompleted,
          usedAmount: status.usedAmount,
          benefit: { maxAmount },
        },
        rawDelta,
        now
      );

      this.doc.benefitStatuses[idx] = {
        ...status,
        usedAmount: Math.round(transition.usedAmount * 100) / 100,
        isCompleted: transition.isCompleted,
        completedAt: transition.completedAt ? transition.completedAt.toISOString() : null,
        isNotUsable: false,
        claimSource: 'USER',
      };

      for (const line of unseenLines) {
        this.doc.statementClaims.push({
          id: generateId('clm'),
          benefitStatusId: status.id,
          creditCardId: status.creditCardId,
          lineFingerprint: line.lineFingerprint,
          postedDate: line.postedDate,
          description: line.description.slice(0, 300),
          amount: Math.round(line.amount * 100) / 100,
          createdAt: now.toISOString(),
        });
      }

      const recordedDelta = Math.max(
        0,
        Math.round((transition.usedAmount - currentUsed) * 100) / 100
      );
      totalRecordedAmount = Math.round((totalRecordedAmount + recordedDelta) * 100) / 100;
      updatedCount += 1;
      updatedStatuses.push({
        benefitStatusId: status.id,
        usedAmount: Math.round(transition.usedAmount * 100) / 100,
        isCompleted: transition.isCompleted,
        maxAmount: Math.max(0, maxAmount ?? 0),
      });
    }

    const result: StatementReconcileApplyResult = {
      success: true,
      updatedCount,
      skippedIdempotentCount,
      totalRecordedAmount,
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

    const entry = this.appendAuditEntry({
      now,
      audit: opts.audit,
      idempotencyKey,
      summary: `Reconciled ${updatedCount} benefit credit${updatedCount === 1 ? '' : 's'} ($${totalRecordedAmount.toFixed(2)})`,
      targetType: 'batch',
      targetIds: updatedStatuses.map((s) => s.benefitStatusId),
      before: {
        benefitStatuses: beforeStatuses,
        statementClaims: beforeClaims,
      },
      after: {
        benefitStatuses: clone(this.doc.benefitStatuses),
        statementClaims: clone(this.doc.statementClaims),
        replayPayload: clone(result),
      },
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

  async undoAuditEntry(auditId: string, audit: AuditMeta): Promise<UndoAuditResult> {
    const now = this.now();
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

    const beforeToRestore = (target.before ?? {}) as UndoableSliceSnapshot;
    const preUndoSnapshot: UndoableSliceSnapshot = {
      ...(beforeToRestore.cards !== undefined ? { cards: clone(this.doc.cards) } : {}),
      ...(beforeToRestore.customBenefits !== undefined
        ? { customBenefits: clone(this.doc.customBenefits) }
        : {}),
      ...(beforeToRestore.benefitStatuses !== undefined
        ? { benefitStatuses: clone(this.doc.benefitStatuses) }
        : {}),
      ...(beforeToRestore.trackingPreferences !== undefined
        ? { trackingPreferences: clone(this.doc.trackingPreferences) }
        : {}),
      ...(beforeToRestore.statementClaims !== undefined
        ? { statementClaims: clone(this.doc.statementClaims) }
        : {}),
    };

    if (beforeToRestore.cards !== undefined) {
      this.doc.cards = clone(beforeToRestore.cards);
      const validCardIds = new Set(this.doc.cards.map((c) => c.id));
      if (beforeToRestore.benefitStatuses === undefined) {
        const removedStatusIds = new Set(
          this.doc.benefitStatuses
            .filter((s) => s.creditCardId !== null && !validCardIds.has(s.creditCardId))
            .map((s) => s.id)
        );
        if (removedStatusIds.size > 0) {
          this.doc.benefitStatuses = this.doc.benefitStatuses.filter((s) => !removedStatusIds.has(s.id));
          this.doc.statementClaims = this.doc.statementClaims.filter(
            (c) => !removedStatusIds.has(c.benefitStatusId)
          );
        }
      }
      if (beforeToRestore.trackingPreferences === undefined) {
        this.doc.trackingPreferences = this.doc.trackingPreferences.filter(
          (p) => p.creditCardId === null || validCardIds.has(p.creditCardId)
        );
      }
    }
    if (beforeToRestore.customBenefits !== undefined) {
      this.doc.customBenefits = clone(beforeToRestore.customBenefits);
      const validCustomIds = new Set(this.doc.customBenefits.map((b) => b.id));
      if (beforeToRestore.benefitStatuses === undefined) {
        const removedStatusIds = new Set(
          this.doc.benefitStatuses
            .filter((s) => s.customBenefitId !== null && !validCustomIds.has(s.customBenefitId))
            .map((s) => s.id)
        );
        if (removedStatusIds.size > 0) {
          this.doc.benefitStatuses = this.doc.benefitStatuses.filter((s) => !removedStatusIds.has(s.id));
          this.doc.statementClaims = this.doc.statementClaims.filter(
            (c) => !removedStatusIds.has(c.benefitStatusId)
          );
        }
      }
      if (beforeToRestore.trackingPreferences === undefined) {
        this.doc.trackingPreferences = this.doc.trackingPreferences.filter(
          (p) => p.customBenefitId === null || validCustomIds.has(p.customBenefitId)
        );
      }
    }
    if (beforeToRestore.benefitStatuses !== undefined) {
      this.doc.benefitStatuses = clone(beforeToRestore.benefitStatuses);
    }
    if (beforeToRestore.trackingPreferences !== undefined) {
      this.doc.trackingPreferences = clone(beforeToRestore.trackingPreferences);
    }
    if (beforeToRestore.statementClaims !== undefined) {
      this.doc.statementClaims = clone(beforeToRestore.statementClaims);
    }

    const restoredSummary = `Reverted "${target.summary}" (${target.id})`;
    const compensating = this.appendAuditEntry({
      now,
      audit,
      summary: restoredSummary,
      targetType: target.targetType,
      targetIds: [...target.targetIds],
      before: preUndoSnapshot,
      after: clone(beforeToRestore),
    });

    // Re-locate target in case audit log was trimmed at the cap.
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
    audit?: AuditMeta
  ): Promise<ImportLedgerResult> {
    const parsed = LedgerDocumentV2Schema.safeParse(rawDoc);
    if (!parsed.success) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid ledger.json v2.0 document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
        { details: { issues: parsed.error.issues } }
      );
    }
    const incoming = parsed.data;
    const now = this.now();

    const before: UndoableSliceSnapshot = {
      cards: clone(this.doc.cards),
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };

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
      // Lossless merge anchored on immutable IDs and natural keys.
      const cardById = new Map(this.doc.cards.map((c) => [c.id, c]));
      for (const card of incoming.cards) {
        cardById.set(card.id, clone(card));
      }
      this.doc.cards = Array.from(cardById.values());

      const customById = new Map(this.doc.customBenefits.map((b) => [b.id, b]));
      for (const custom of incoming.customBenefits) {
        customById.set(custom.id, clone(custom));
      }
      this.doc.customBenefits = Array.from(customById.values());

      const statusByNaturalKey = new Map(
        this.doc.benefitStatuses.map((s) => [statusNaturalKey(s), s])
      );
      for (const status of incoming.benefitStatuses) {
        statusByNaturalKey.set(statusNaturalKey(status), clone(status));
      }
      this.doc.benefitStatuses = Array.from(statusByNaturalKey.values());

      const prefByNaturalKey = new Map(
        this.doc.trackingPreferences.map((p) => [trackingNaturalKey(p), p])
      );
      for (const pref of incoming.trackingPreferences) {
        if (pref.mode === BenefitTrackingMode.TRACK) {
          prefByNaturalKey.delete(trackingNaturalKey(pref));
        } else {
          prefByNaturalKey.set(trackingNaturalKey(pref), clone(pref));
        }
      }
      this.doc.trackingPreferences = Array.from(prefByNaturalKey.values());

      const claimByKey = new Map(
        this.doc.statementClaims.map((c) => [`${c.benefitStatusId}|${c.lineFingerprint}`, c])
      );
      for (const claim of incoming.statementClaims) {
        claimByKey.set(`${claim.benefitStatusId}|${claim.lineFingerprint}`, clone(claim));
      }
      this.doc.statementClaims = Array.from(claimByKey.values());
    }

    if (audit) {
      this.appendAuditEntry({
        now,
        audit,
        summary: `Imported ledger.json v2.0 (${mode})`,
        targetType: 'batch',
        targetIds: this.doc.cards.map((c) => c.id),
        before,
        after: {
          cards: clone(this.doc.cards),
          customBenefits: clone(this.doc.customBenefits),
          benefitStatuses: clone(this.doc.benefitStatuses),
          trackingPreferences: clone(this.doc.trackingPreferences),
          statementClaims: clone(this.doc.statementClaims),
        },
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
      const prior = this.findIdempotentEntry(idempotencyKey);
      if (prior) {
        const priorAfter = prior.after as UndoableSliceSnapshot | undefined;
        if (priorAfter && priorAfter.replayPayload !== undefined) {
          return {
            value: clone(priorAfter.replayPayload) as T,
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

    const before: UndoableSliceSnapshot = {
      cards: clone(this.doc.cards),
      customBenefits: clone(this.doc.customBenefits),
      benefitStatuses: clone(this.doc.benefitStatuses),
      trackingPreferences: clone(this.doc.trackingPreferences),
      statementClaims: clone(this.doc.statementClaims),
    };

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

    const entry = this.appendAuditEntry({
      now,
      audit: opts.audit,
      idempotencyKey,
      summary: outcome.summary,
      targetType: 'batch',
      targetIds: outcome.targetIds,
      before,
      after: {
        cards: clone(this.doc.cards),
        customBenefits: clone(this.doc.customBenefits),
        benefitStatuses: clone(this.doc.benefitStatuses),
        trackingPreferences: clone(this.doc.trackingPreferences),
        statementClaims: clone(this.doc.statementClaims),
        replayPayload: clone(outcome.value),
      },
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
