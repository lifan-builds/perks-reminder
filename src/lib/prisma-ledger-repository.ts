// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { Prisma, PrismaClient } from '@/generated/prisma';
import {
  AuditLogEntrySchema,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  parseIsoDateOnly,
  PerksCoreError,
  PerksErrorCode,
  type AtomicBatchOutcome,
  type AuditLogEntry,
  type AuditMeta,
  type BenefitStatusRecord,
  type BenefitTrackingMode,
  type BenefitUsageWrite,
  type CardEventRecord,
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
  type RunAtomicBatchOptions,
  type RunAtomicBatchResult,
  type StatementClaimRecord,
  type StatementReconcileApplyResult,
  type TrackingPreferenceRecord,
  type TrackingTarget,
  type UndoAuditResult,
  type UpdateCardInput,
  type WalletState,
} from '@perks-reminder/core';
import { exportUserLedgerV2 } from './ledger-portability';

const DEFAULT_MAX_AUDIT_ENTRIES = 100;
const UPDATE_CHUNK_SIZE = 10;

export interface PrismaLedgerRepositoryOptions {
  catalog?: CatalogIndex;
  now?: () => Date;
  maxAuditEntries?: number;
}

interface LoadedLedgerSnapshot {
  doc: LedgerDocumentV2;
  hadState: boolean;
  baseRevision: number;
}

function parseOptionalIsoDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  return parseIsoDateOnly(value) ?? new Date(`${value}T00:00:00.000Z`);
}

function parseStoredAuditLog(raw: unknown, maxAuditEntries: number): AuditLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const parsed: AuditLogEntry[] = [];
  for (const item of raw) {
    const result = AuditLogEntrySchema.safeParse(item);
    if (result.success) {
      parsed.push(result.data);
    }
  }
  return parsed.length > maxAuditEntries ? parsed.slice(-maxAuditEntries) : parsed;
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function cardScalarFieldsEqual(a: CardRecord, b: CardRecord): boolean {
  return (
    a.cardCatalogKey === b.cardCatalogKey &&
    a.name === b.name &&
    a.issuer === b.issuer &&
    a.nickname === b.nickname &&
    a.playerLabel === b.playerLabel &&
    a.lastFourDigits === b.lastFourDigits &&
    a.openedDate === b.openedDate &&
    a.lifecycleStatus === b.lifecycleStatus &&
    a.closedDate === b.closedDate &&
    a.annualFeeAmount === b.annualFeeAmount &&
    a.annualFeeDueDate === b.annualFeeDueDate &&
    a.signupBonusDeadline === b.signupBonusDeadline &&
    a.spendDeadline === b.spendDeadline &&
    a.productChangedFrom === b.productChangedFrom &&
    a.productChangedTo === b.productChangedTo &&
    a.lifecycleNotes === b.lifecycleNotes
  );
}

function cardEventEqual(a: CardEventRecord, b: CardEventRecord): boolean {
  return (
    a.eventType === b.eventType &&
    a.eventDate === b.eventDate &&
    a.description === b.description &&
    JSON.stringify(a.metadata ?? null) === JSON.stringify(b.metadata ?? null)
  );
}

function customBenefitEqual(a: CustomBenefitRecord, b: CustomBenefitRecord): boolean {
  return (
    a.creditCardId === b.creditCardId &&
    a.description === b.description &&
    a.category === b.category &&
    a.maxAmount === b.maxAmount &&
    a.frequency === b.frequency &&
    a.startDate === b.startDate &&
    a.endDate === b.endDate &&
    a.cycleAlignment === b.cycleAlignment &&
    a.fixedCycleStartMonth === b.fixedCycleStartMonth &&
    a.fixedCycleDurationMonths === b.fixedCycleDurationMonths &&
    a.occurrencesInCycle === b.occurrencesInCycle
  );
}

function benefitStatusEqual(a: BenefitStatusRecord, b: BenefitStatusRecord): boolean {
  return (
    a.creditCardId === b.creditCardId &&
    a.benefitCatalogKey === b.benefitCatalogKey &&
    a.customBenefitId === b.customBenefitId &&
    a.cycleStartDate === b.cycleStartDate &&
    a.cycleEndDate === b.cycleEndDate &&
    a.occurrenceIndex === b.occurrenceIndex &&
    a.usedAmount === b.usedAmount &&
    a.isCompleted === b.isCompleted &&
    a.completedAt === b.completedAt &&
    a.isNotUsable === b.isNotUsable &&
    a.claimSource === b.claimSource
  );
}

function trackingPrefEqual(a: TrackingPreferenceRecord, b: TrackingPreferenceRecord): boolean {
  return (
    a.creditCardId === b.creditCardId &&
    a.benefitCatalogKey === b.benefitCatalogKey &&
    a.customBenefitId === b.customBenefitId &&
    a.mode === b.mode
  );
}

function statementClaimEqual(a: StatementClaimRecord, b: StatementClaimRecord): boolean {
  return (
    a.benefitStatusId === b.benefitStatusId &&
    a.creditCardId === b.creditCardId &&
    a.lineFingerprint === b.lineFingerprint &&
    a.postedDate === b.postedDate &&
    a.description === b.description &&
    a.amount === b.amount &&
    a.createdAt === b.createdAt
  );
}

async function runInChunks<T>(items: T[], fn: (item: T) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < items.length; i += UPDATE_CHUNK_SIZE) {
    const chunk = items.slice(i, i + UPDATE_CHUNK_SIZE);
    await Promise.all(chunk.map(fn));
  }
}

/**
 * Prisma/Postgres-backed `LedgerRepository` powering Web Remote MCP (`/mcp`)
 * and Consumer Cloud-Agent REST endpoints (`/api/v1/*`).
 *
 * Delegates 100% of domain rules (cycle math, ambiguity checks, SHA-256 dedupe,
 * `runAtomicBatch`, `idempotencyKey` replay, and `undo_audit_entry` snapshots)
 * to `@perks-reminder/core`'s `InMemoryLedgerRepository`, then persists ONLY the
 * ID-preserving diff against Postgres inside a single CAS-checked transaction.
 */
export class PrismaLedgerRepository implements LedgerRepository {
  private readonly prisma: PrismaClient;
  private readonly userId: string;
  private readonly catalog: CatalogIndex;
  private readonly nowProvider: () => Date;
  private readonly maxAuditEntries: number;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(prisma: PrismaClient, userId: string, options: PrismaLedgerRepositoryOptions = {}) {
    this.prisma = prisma;
    this.userId = userId;
    this.catalog = options.catalog ?? getDefaultCatalogIndex();
    this.nowProvider = options.now ?? (() => new Date());
    this.maxAuditEntries = Math.max(1, options.maxAuditEntries ?? DEFAULT_MAX_AUDIT_ENTRIES);
  }

  private createMemoryRepo(
    initialDocument: LedgerDocumentV2,
    onCommit?: (doc: LedgerDocumentV2) => void
  ): InMemoryLedgerRepository {
    return new InMemoryLedgerRepository({
      initialDocument,
      catalog: this.catalog,
      maxAuditEntries: this.maxAuditEntries,
      now: this.nowProvider,
      onCommit,
    });
  }

  private async loadSnapshot(): Promise<LoadedLedgerSnapshot> {
    const [exported, stateRow] = await Promise.all([
      exportUserLedgerV2(this.prisma, this.userId, {
        catalog: this.catalog,
        now: this.nowProvider(),
      }),
      this.prisma.userLedgerState.findUnique({
        where: { userId: this.userId },
      }),
    ]);

    const hadState = stateRow !== null;
    const baseRevision = stateRow?.revision ?? 0;
    const auditLog = parseStoredAuditLog(stateRow?.auditLog, this.maxAuditEntries);

    return {
      doc: {
        ...exported,
        revision: baseRevision,
        auditLog,
      },
      hadState,
      baseRevision,
    };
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
      const snapshot = await this.loadSnapshot();
      let committedDoc: LedgerDocumentV2 | null = null;
      const memRepo = this.createMemoryRepo(snapshot.doc, (nextDoc) => {
        committedDoc = nextDoc;
      });

      const result = await fn(memRepo);

      if (committedDoc !== null) {
        await this.persistDiffToPrisma(
          snapshot.doc,
          committedDoc,
          snapshot.hadState,
          snapshot.baseRevision
        );
      }

      return result;
    });
  }

  private async persistDiffToPrisma(
    beforeDoc: LedgerDocumentV2,
    afterDoc: LedgerDocumentV2,
    hadState: boolean,
    beforeRevision: number
  ): Promise<void> {
    // 1. Diff cards and card events
    const beforeCardById = new Map(beforeDoc.cards.map((c) => [c.id, c]));
    const afterCardById = new Map(afterDoc.cards.map((c) => [c.id, c]));

    const deletedCardIds: string[] = [];
    for (const card of beforeDoc.cards) {
      if (!afterCardById.has(card.id)) {
        deletedCardIds.push(card.id);
      }
    }

    const createdCards: CardRecord[] = [];
    const updatedCards: CardRecord[] = [];
    const eventsToDeleteIds: string[] = [];
    const eventsToCreate: Array<{ creditCardId: string; event: CardEventRecord }> = [];

    for (const afterCard of afterDoc.cards) {
      const beforeCard = beforeCardById.get(afterCard.id);
      if (!beforeCard) {
        createdCards.push(afterCard);
        for (const ev of afterCard.events) {
          eventsToCreate.push({ creditCardId: afterCard.id, event: ev });
        }
        continue;
      }

      if (!cardScalarFieldsEqual(beforeCard, afterCard)) {
        updatedCards.push(afterCard);
      }

      const beforeEventsById = new Map(beforeCard.events.map((ev) => [ev.id, ev]));
      const afterEventsById = new Map(afterCard.events.map((ev) => [ev.id, ev]));

      for (const beforeEv of beforeCard.events) {
        const afterEv = afterEventsById.get(beforeEv.id);
        if (!afterEv || !cardEventEqual(beforeEv, afterEv)) {
          eventsToDeleteIds.push(beforeEv.id);
        }
      }
      for (const afterEv of afterCard.events) {
        const beforeEv = beforeEventsById.get(afterEv.id);
        if (!beforeEv || !cardEventEqual(beforeEv, afterEv)) {
          eventsToCreate.push({ creditCardId: afterCard.id, event: afterEv });
        }
      }
    }

    // 2. Diff custom benefits
    const beforeCbById = new Map(beforeDoc.customBenefits.map((b) => [b.id, b]));
    const afterCbById = new Map(afterDoc.customBenefits.map((b) => [b.id, b]));

    const deletedCbIds: string[] = [];
    for (const cb of beforeDoc.customBenefits) {
      if (!afterCbById.has(cb.id)) {
        deletedCbIds.push(cb.id);
      }
    }

    const createdCustomBenefits: CustomBenefitRecord[] = [];
    const updatedCustomBenefits: CustomBenefitRecord[] = [];
    for (const afterCb of afterDoc.customBenefits) {
      const beforeCb = beforeCbById.get(afterCb.id);
      if (!beforeCb) {
        createdCustomBenefits.push(afterCb);
      } else if (!customBenefitEqual(beforeCb, afterCb)) {
        updatedCustomBenefits.push(afterCb);
      }
    }

    // 3. Diff benefit statuses
    const beforeStatusById = new Map(beforeDoc.benefitStatuses.map((s) => [s.id, s]));
    const afterStatusById = new Map(afterDoc.benefitStatuses.map((s) => [s.id, s]));

    const deletedStatusIds: string[] = [];
    for (const st of beforeDoc.benefitStatuses) {
      if (!afterStatusById.has(st.id)) {
        deletedStatusIds.push(st.id);
      }
    }

    const createdStatuses: BenefitStatusRecord[] = [];
    const updatedStatuses: BenefitStatusRecord[] = [];
    for (const afterSt of afterDoc.benefitStatuses) {
      const beforeSt = beforeStatusById.get(afterSt.id);
      if (!beforeSt) {
        createdStatuses.push(afterSt);
      } else if (!benefitStatusEqual(beforeSt, afterSt)) {
        updatedStatuses.push(afterSt);
      }
    }

    // 4. Diff tracking preferences
    const beforePrefById = new Map(beforeDoc.trackingPreferences.map((p) => [p.id, p]));
    const afterPrefById = new Map(afterDoc.trackingPreferences.map((p) => [p.id, p]));

    const deletedPrefIds: string[] = [];
    for (const pref of beforeDoc.trackingPreferences) {
      const next = afterPrefById.get(pref.id);
      if (!next || next.mode === 'TRACK') {
        deletedPrefIds.push(pref.id);
      }
    }

    const createdPrefs: TrackingPreferenceRecord[] = [];
    const updatedPrefs: TrackingPreferenceRecord[] = [];
    for (const afterPref of afterDoc.trackingPreferences) {
      if (afterPref.mode === 'TRACK') continue;
      const beforePref = beforePrefById.get(afterPref.id);
      if (!beforePref) {
        createdPrefs.push(afterPref);
      } else if (!trackingPrefEqual(beforePref, afterPref)) {
        updatedPrefs.push(afterPref);
      }
    }

    // 5. Diff statement claims
    const beforeClaimById = new Map(beforeDoc.statementClaims.map((c) => [c.id, c]));
    const afterClaimById = new Map(afterDoc.statementClaims.map((c) => [c.id, c]));

    const deletedClaimIds: string[] = [];
    for (const claim of beforeDoc.statementClaims) {
      if (!afterClaimById.has(claim.id)) {
        deletedClaimIds.push(claim.id);
      }
    }

    const createdClaims: StatementClaimRecord[] = [];
    const updatedClaims: StatementClaimRecord[] = [];
    for (const afterClaim of afterDoc.statementClaims) {
      const beforeClaim = beforeClaimById.get(afterClaim.id);
      if (!beforeClaim) {
        createdClaims.push(afterClaim);
      } else if (!statementClaimEqual(beforeClaim, afterClaim)) {
        updatedClaims.push(afterClaim);
      }
    }

    // Preload PredefinedCard rows ONLY for newly added or changed cards.
    const cardsNeedingLookup = [...createdCards, ...updatedCards];
    const predefinedCardByKey = new Map<
      string,
      {
        id: string;
        catalogKey: string | null;
        name: string;
        issuer: string;
        annualFee: number;
        productKey: string | null;
      }
    >();
    const predefinedCardByName = new Map<
      string,
      {
        id: string;
        catalogKey: string | null;
        name: string;
        issuer: string;
        annualFee: number;
        productKey: string | null;
      }
    >();

    if (cardsNeedingLookup.length > 0) {
      const cardKeys = Array.from(new Set(cardsNeedingLookup.map((c) => c.cardCatalogKey)));
      const cardNames = Array.from(
        new Set(
          cardsNeedingLookup.flatMap((c) => {
            const fallbackName = this.catalog.getCardByKey(c.cardCatalogKey)?.name;
            return fallbackName ? [c.name, fallbackName] : [c.name];
          })
        )
      );

      const dbCards = await this.prisma.predefinedCard.findMany({
        where: {
          OR: [{ catalogKey: { in: cardKeys } }, { name: { in: cardNames } }],
        },
        select: {
          id: true,
          catalogKey: true,
          name: true,
          issuer: true,
          annualFee: true,
          productKey: true,
        },
      });
      for (const row of dbCards) {
        if (row.catalogKey) predefinedCardByKey.set(row.catalogKey, row);
        predefinedCardByName.set(row.name.toLowerCase(), row);
      }
    }

    // Preload PredefinedBenefit rows ONLY for newly inserted standard statuses / prefs.
    const neededBenefitKeys = Array.from(
      new Set([
        ...createdStatuses
          .map((s) => s.benefitCatalogKey)
          .filter((k): k is string => Boolean(k)),
        ...createdPrefs
          .map((p) => p.benefitCatalogKey)
          .filter((k): k is string => Boolean(k)),
      ])
    );

    const predefinedBenefitByKey = new Map<string, { id: string; catalogKey: string | null }>();
    if (neededBenefitKeys.length > 0) {
      const dbBenefits = await this.prisma.predefinedBenefit.findMany({
        where: { catalogKey: { in: neededBenefitKeys } },
        select: { id: true, catalogKey: true },
      });
      for (const row of dbBenefits) {
        if (row.catalogKey) predefinedBenefitByKey.set(row.catalogKey, row);
      }
    }

    const boundedAuditLog = afterDoc.auditLog.slice(-this.maxAuditEntries);

    await this.prisma.$transaction(
      async (tx) => {
        // a. CAS revision check on UserLedgerState
        if (!hadState) {
          try {
            await tx.userLedgerState.create({
              data: {
                userId: this.userId,
                revision: afterDoc.revision,
                auditLog: boundedAuditLog as unknown as Prisma.InputJsonValue,
              },
            });
          } catch (error) {
            if (isPrismaUniqueConstraintError(error)) {
              throw new PerksCoreError(
                PerksErrorCode.CONFLICT_REVISION,
                `Revision conflict: ledger state for user ${this.userId} was initialized concurrently.`,
                { expectedRevision: beforeRevision }
              );
            }
            throw error;
          }
        } else {
          const updated = await tx.userLedgerState.updateMany({
            where: { userId: this.userId, revision: beforeRevision },
            data: {
              revision: afterDoc.revision,
              auditLog: boundedAuditLog as unknown as Prisma.InputJsonValue,
            },
          });
          if (updated.count !== 1) {
            throw new PerksCoreError(
              PerksErrorCode.CONFLICT_REVISION,
              `Revision conflict: expected revision ${beforeRevision}, but the ledger was modified concurrently.`,
              { expectedRevision: beforeRevision }
            );
          }
        }

        // b. Deletes in strict FK-safe leaf -> root order
        if (deletedClaimIds.length > 0) {
          await tx.statementCreditClaim.deleteMany({
            where: { userId: this.userId, id: { in: deletedClaimIds } },
          });
        }

        if (deletedPrefIds.length > 0) {
          await tx.benefitTrackingPreference.deleteMany({
            where: { userId: this.userId, id: { in: deletedPrefIds } },
          });
        }

        if (deletedStatusIds.length > 0) {
          await tx.benefitStatus.deleteMany({
            where: { userId: this.userId, id: { in: deletedStatusIds } },
          });
        }

        if (eventsToDeleteIds.length > 0) {
          await tx.creditCardEvent.deleteMany({
            where: { userId: this.userId, id: { in: eventsToDeleteIds } },
          });
        }

        if (deletedCbIds.length > 0) {
          await tx.statementCreditClaim.deleteMany({
            where: {
              userId: this.userId,
              benefitStatus: { benefitId: { in: deletedCbIds } },
            },
          });
          await tx.benefitTrackingPreference.deleteMany({
            where: { userId: this.userId, benefitId: { in: deletedCbIds } },
          });
          await tx.benefitStatus.deleteMany({
            where: { userId: this.userId, benefitId: { in: deletedCbIds } },
          });
          await tx.benefit.deleteMany({
            where: {
              id: { in: deletedCbIds },
              OR: [{ userId: this.userId }, { creditCard: { userId: this.userId } }],
            },
          });
        }

        if (deletedCardIds.length > 0) {
          await tx.globalBenefitCategoryRepairOccurrence.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.globalBenefitCategoryRepair.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.catalogMigrationLedger.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.statementCreditClaim.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.benefitTrackingPreference.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.benefitStatus.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.creditCardEvent.deleteMany({
            where: { userId: this.userId, creditCardId: { in: deletedCardIds } },
          });
          await tx.benefit.deleteMany({
            where: {
              creditCardId: { in: deletedCardIds },
              OR: [{ userId: this.userId }, { creditCard: { userId: this.userId } }],
            },
          });
          await tx.creditCard.deleteMany({
            where: { userId: this.userId, id: { in: deletedCardIds } },
          });
        }

        // c. Creates & updates in strict FK-safe root -> leaf order
        const resolvePredefinedCard = (card: CardRecord) => {
          const catalogFallback = this.catalog.getCardByKey(card.cardCatalogKey);
          return (
            predefinedCardByKey.get(card.cardCatalogKey) ??
            (catalogFallback
              ? predefinedCardByName.get(catalogFallback.name.toLowerCase())
              : undefined) ??
            predefinedCardByName.get(card.name.toLowerCase())
          );
        };

        for (const card of createdCards) {
          const predefined = resolvePredefinedCard(card);
          await tx.creditCard.create({
            data: {
              id: card.id,
              userId: this.userId,
              name: predefined?.name ?? card.name,
              issuer: predefined?.issuer ?? card.issuer,
              predefinedCardId: predefined?.id ?? null,
              productKey: predefined?.productKey ?? null,
              nickname: card.nickname ?? null,
              playerLabel: card.playerLabel ?? null,
              lastFourDigits: card.lastFourDigits ?? null,
              openedDate: parseOptionalIsoDate(card.openedDate),
              lifecycleStatus: card.lifecycleStatus,
              closedDate: parseOptionalIsoDate(card.closedDate),
              annualFeeAmount: card.annualFeeAmount ?? predefined?.annualFee ?? null,
              annualFeeDueDate: parseOptionalIsoDate(card.annualFeeDueDate),
              signupBonusDeadline: parseOptionalIsoDate(card.signupBonusDeadline),
              spendDeadline: parseOptionalIsoDate(card.spendDeadline),
              productChangedFrom: card.productChangedFrom ?? null,
              productChangedTo: card.productChangedTo ?? null,
              lifecycleNotes: card.lifecycleNotes ?? null,
            },
          });
        }

        await runInChunks(updatedCards, (card) => {
          const predefined = resolvePredefinedCard(card);
          return tx.creditCard.update({
            where: { id: card.id },
            data: {
              name: predefined?.name ?? card.name,
              issuer: predefined?.issuer ?? card.issuer,
              ...(predefined
                ? { predefinedCardId: predefined.id, productKey: predefined.productKey }
                : {}),
              nickname: card.nickname ?? null,
              playerLabel: card.playerLabel ?? null,
              lastFourDigits: card.lastFourDigits ?? null,
              openedDate: parseOptionalIsoDate(card.openedDate),
              lifecycleStatus: card.lifecycleStatus,
              closedDate: parseOptionalIsoDate(card.closedDate),
              annualFeeAmount: card.annualFeeAmount ?? null,
              annualFeeDueDate: parseOptionalIsoDate(card.annualFeeDueDate),
              signupBonusDeadline: parseOptionalIsoDate(card.signupBonusDeadline),
              spendDeadline: parseOptionalIsoDate(card.spendDeadline),
              productChangedFrom: card.productChangedFrom ?? null,
              productChangedTo: card.productChangedTo ?? null,
              lifecycleNotes: card.lifecycleNotes ?? null,
            },
          });
        });

        if (eventsToCreate.length > 0) {
          await tx.creditCardEvent.createMany({
            data: eventsToCreate.map(({ creditCardId, event }) => ({
              id: event.id,
              creditCardId,
              userId: this.userId,
              eventType: event.eventType,
              eventDate:
                parseOptionalIsoDate(event.eventDate) ??
                new Date(`${event.eventDate}T00:00:00.000Z`),
              description: event.description,
              ...(event.metadata !== undefined && event.metadata !== null
                ? { metadata: event.metadata as Prisma.InputJsonValue }
                : {}),
            })),
            skipDuplicates: true,
          });
        }

        for (const cb of createdCustomBenefits) {
          await tx.benefit.create({
            data: {
              id: cb.id,
              userId: this.userId,
              creditCardId: cb.creditCardId ?? null,
              description: cb.description,
              category: cb.category,
              percentage: 0,
              maxAmount: cb.maxAmount,
              frequency: cb.frequency,
              startDate:
                parseOptionalIsoDate(cb.startDate) ?? new Date(`${cb.startDate}T00:00:00.000Z`),
              endDate: parseOptionalIsoDate(cb.endDate),
              cycleAlignment: cb.cycleAlignment,
              fixedCycleStartMonth: cb.fixedCycleStartMonth ?? null,
              fixedCycleDurationMonths: cb.fixedCycleDurationMonths ?? null,
              occurrencesInCycle: cb.occurrencesInCycle,
            },
          });
        }

        await runInChunks(updatedCustomBenefits, (cb) =>
          tx.benefit.update({
            where: { id: cb.id },
            data: {
              creditCardId: cb.creditCardId ?? null,
              description: cb.description,
              category: cb.category,
              maxAmount: cb.maxAmount,
              frequency: cb.frequency,
              startDate:
                parseOptionalIsoDate(cb.startDate) ?? new Date(`${cb.startDate}T00:00:00.000Z`),
              endDate: parseOptionalIsoDate(cb.endDate),
              cycleAlignment: cb.cycleAlignment,
              fixedCycleStartMonth: cb.fixedCycleStartMonth ?? null,
              fixedCycleDurationMonths: cb.fixedCycleDurationMonths ?? null,
              occurrencesInCycle: cb.occurrencesInCycle,
            },
          })
        );

        const skippedCreatedStatusIds = new Set<string>();
        if (createdStatuses.length > 0) {
          const rowsToCreate: Prisma.BenefitStatusCreateManyInput[] = [];
          for (const st of createdStatuses) {
            let predefinedBenefitId: string | null = null;
            let benefitId: string | null = null;
            if (st.benefitCatalogKey) {
              const found = predefinedBenefitByKey.get(st.benefitCatalogKey);
              if (!found) {
                skippedCreatedStatusIds.add(st.id);
                continue;
              }
              predefinedBenefitId = found.id;
            } else if (st.customBenefitId) {
              benefitId = st.customBenefitId;
            } else {
              skippedCreatedStatusIds.add(st.id);
              continue;
            }

            rowsToCreate.push({
              id: st.id,
              userId: this.userId,
              creditCardId: st.creditCardId ?? null,
              predefinedBenefitId,
              benefitId,
              cycleStartDate: new Date(st.cycleStartDate),
              cycleEndDate: new Date(st.cycleEndDate),
              occurrenceIndex: st.occurrenceIndex,
              usedAmount: st.usedAmount,
              isCompleted: st.isCompleted,
              completedAt: st.completedAt ? new Date(st.completedAt) : null,
              isNotUsable: st.isNotUsable,
              claimSource: st.claimSource,
            });
          }

          if (rowsToCreate.length > 0) {
            await tx.benefitStatus.createMany({
              data: rowsToCreate,
              skipDuplicates: true,
            });
          }
        }

        await runInChunks(updatedStatuses, (st) =>
          tx.benefitStatus.update({
            where: { id: st.id },
            data: {
              cycleStartDate: new Date(st.cycleStartDate),
              cycleEndDate: new Date(st.cycleEndDate),
              usedAmount: st.usedAmount,
              isCompleted: st.isCompleted,
              completedAt: st.completedAt ? new Date(st.completedAt) : null,
              isNotUsable: st.isNotUsable,
              claimSource: st.claimSource,
            },
          })
        );

        if (createdPrefs.length > 0) {
          const prefsToCreate: Prisma.BenefitTrackingPreferenceCreateManyInput[] = [];
          for (const pref of createdPrefs) {
            let predefinedBenefitId: string | null = null;
            let benefitId: string | null = null;
            if (pref.benefitCatalogKey) {
              const found = predefinedBenefitByKey.get(pref.benefitCatalogKey);
              if (!found) continue;
              predefinedBenefitId = found.id;
            } else if (pref.customBenefitId) {
              benefitId = pref.customBenefitId;
            } else {
              continue;
            }

            prefsToCreate.push({
              id: pref.id,
              userId: this.userId,
              creditCardId: pref.creditCardId ?? null,
              predefinedBenefitId,
              benefitId,
              mode: pref.mode,
            });
          }

          if (prefsToCreate.length > 0) {
            await tx.benefitTrackingPreference.createMany({
              data: prefsToCreate,
              skipDuplicates: true,
            });
          }
        }

        await runInChunks(updatedPrefs, (pref) =>
          tx.benefitTrackingPreference.update({
            where: { id: pref.id },
            data: {
              mode: pref.mode,
            },
          })
        );

        if (createdClaims.length > 0) {
          const claimsToCreate: Prisma.StatementCreditClaimCreateManyInput[] = [];
          for (const claim of createdClaims) {
            if (skippedCreatedStatusIds.has(claim.benefitStatusId)) continue;
            claimsToCreate.push({
              id: claim.id,
              userId: this.userId,
              benefitStatusId: claim.benefitStatusId,
              creditCardId: claim.creditCardId ?? null,
              lineFingerprint: claim.lineFingerprint,
              postedDate: parseOptionalIsoDate(claim.postedDate),
              description: claim.description,
              amount: claim.amount,
              createdAt: new Date(claim.createdAt),
            });
          }

          if (claimsToCreate.length > 0) {
            await tx.statementCreditClaim.createMany({
              data: claimsToCreate,
              skipDuplicates: true,
            });
          }
        }

        await runInChunks(updatedClaims, (claim) =>
          tx.statementCreditClaim.update({
            where: { id: claim.id },
            data: {
              creditCardId: claim.creditCardId ?? null,
              postedDate: parseOptionalIsoDate(claim.postedDate),
              description: claim.description,
              amount: claim.amount,
            },
          })
        );
      },
      { maxWait: 10_000, timeout: 30_000 }
    );
  }

  async getRevision(): Promise<number> {
    const row = await this.prisma.userLedgerState.findUnique({
      where: { userId: this.userId },
      select: { revision: true },
    });
    return row?.revision ?? 0;
  }

  async ensureCyclesMaterialized(
    now: Date,
    catalog: CatalogIndex
  ): Promise<{ inserted: number }> {
    return this.withWriteTransaction((repo) => repo.ensureCyclesMaterialized(now, catalog));
  }

  async loadWalletState(now: Date): Promise<WalletState> {
    const snapshot = await this.loadSnapshot();
    return this.createMemoryRepo(snapshot.doc).loadWalletState(now);
  }

  async createCards(
    items: CreateCardInput[],
    audit: AuditMeta
  ): Promise<{ cards: CardRecord[]; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.createCards(items, audit));
  }

  async updateCard(
    cardId: string,
    patch: UpdateCardInput,
    audit: AuditMeta
  ): Promise<{ card: CardRecord; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.updateCard(cardId, patch, audit));
  }

  async deleteCard(
    cardId: string,
    audit: AuditMeta
  ): Promise<{ deletedCardId: string; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.deleteCard(cardId, audit));
  }

  async createCustomBenefit(
    input: CreateCustomBenefitInput,
    audit: AuditMeta
  ): Promise<{ benefit: CustomBenefitRecord; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.createCustomBenefit(input, audit));
  }

  async deleteCustomBenefit(
    benefitId: string,
    audit: AuditMeta
  ): Promise<{ deletedBenefitId: string; auditId: string; revision: number }> {
    return this.withWriteTransaction((repo) => repo.deleteCustomBenefit(benefitId, audit));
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
      repo.setTrackingMode(target, mode, now, audit, catalog ?? this.catalog)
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
        catalog: opts.catalog ?? this.catalog,
      })
    );
  }

  async listAuditLog(limit: number): Promise<AuditLogEntry[]> {
    const row = await this.prisma.userLedgerState.findUnique({
      where: { userId: this.userId },
      select: { auditLog: true },
    });
    const entries = parseStoredAuditLog(row?.auditLog, this.maxAuditEntries);
    const safeLimit = Math.max(1, Math.min(this.maxAuditEntries, Math.floor(limit)));
    return structuredClone(entries.slice(-safeLimit).reverse());
  }

  async undoAuditEntry(auditId: string, audit: AuditMeta): Promise<UndoAuditResult> {
    return this.withWriteTransaction((repo) => repo.undoAuditEntry(auditId, audit));
  }

  async exportLedgerV2(): Promise<LedgerDocumentV2> {
    const snapshot = await this.loadSnapshot();
    return this.createMemoryRepo(snapshot.doc).exportLedgerV2();
  }

  async importLedgerV2(
    doc: LedgerDocumentV2,
    mode: ImportLedgerMode,
    audit?: AuditMeta
  ): Promise<ImportLedgerResult> {
    return this.withWriteTransaction((repo) => repo.importLedgerV2(doc, mode, audit));
  }

  async runAtomicBatch<T>(
    opts: RunAtomicBatchOptions,
    executor: (stagingRepo: LedgerRepository) => Promise<AtomicBatchOutcome<T>>
  ): Promise<RunAtomicBatchResult<T>> {
    return this.withWriteTransaction((repo) =>
      repo.runAtomicBatch(
        {
          ...opts,
          catalog: opts.catalog ?? this.catalog,
        },
        executor
      )
    );
  }
}
