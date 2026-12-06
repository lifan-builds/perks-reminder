// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { Prisma, PrismaClient } from '@/generated/prisma';
import {
  getDefaultCatalogIndex,
  LedgerDocumentV2Schema,
  normalizePlayerLabel,
  parseIsoDateOnly,
  validateCardDigits,
  type BenefitStatusRecord,
  type CardRecord,
  type CatalogIndex,
  type CustomBenefitRecord,
  type LedgerDocumentV2,
  type StatementClaimRecord,
  type TrackingPreferenceRecord,
} from '@perks-reminder/core';

export type WebLedgerImportMode = 'merge' | 'replace';
export const MAX_LEDGER_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MiB

export interface WebLedgerImportResult {
  mode: WebLedgerImportMode;
  cardsCreated: number;
  cardsUpdated: number;
  eventsCreated: number;
  customBenefitsUpserted: number;
  benefitStatusesUpserted: number;
  trackingPreferencesUpserted: number;
  statementClaimsUpserted: number;
  skippedUnknownCatalogKeys: string[];
}

export class LedgerPortabilityValidationError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = 'LedgerPortabilityValidationError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

function toIsoDateOnly(date: Date | null | undefined): string | null {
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

function dbStatusNaturalKey(row: {
  creditCardId: string | null;
  predefinedBenefitId: string | null;
  benefitId: string | null;
  cycleStartDate: Date;
  occurrenceIndex: number;
}): string {
  const startDay = row.cycleStartDate.toISOString().slice(0, 10);
  if (row.predefinedBenefitId) {
    return `std|${row.creditCardId ?? ''}|${row.predefinedBenefitId}|${startDay}|${row.occurrenceIndex}`;
  }
  return `cus|${row.benefitId ?? ''}|${startDay}|${row.occurrenceIndex}`;
}

function shouldPreferStatus(candidate: BenefitStatusRecord, current: BenefitStatusRecord): boolean {
  if (candidate.isCompleted !== current.isCompleted) return candidate.isCompleted;
  if (candidate.usedAmount !== current.usedAmount) return candidate.usedAmount > current.usedAmount;
  if (candidate.isNotUsable !== current.isNotUsable) return candidate.isNotUsable;
  return candidate.id < current.id;
}

/**
 * Losslessly exports a user's full Perks Reminder Web account (cards, events,
 * canonical and custom benefit statuses, tracking preferences, and statement
 * credit claims) into canonical `LedgerDocumentV2` JSON.
 *
 * Safely filters out legacy standard `Benefit` rows bridged via
 * `CatalogMigrationLedger` or repaired via `GlobalBenefitCategoryRepair`, so
 * migrated prod accounts export zero phantom custom benefits.
 */
export async function exportUserLedgerV2(
  prisma: PrismaClient,
  userId: string,
  options?: { catalog?: CatalogIndex; now?: Date }
): Promise<LedgerDocumentV2> {
  const catalog = options?.catalog ?? getDefaultCatalogIndex();
  const now = options?.now ?? new Date();

  const [
    userCards,
    statuses,
    trackingPrefs,
    claims,
    rawBenefits,
    standardMigrations,
    appliedRepairs,
  ] = await Promise.all([
    prisma.creditCard.findMany({
      where: { userId },
      include: {
        predefinedCard: {
          select: { id: true, catalogKey: true, name: true, issuer: true },
        },
        events: {
          orderBy: [{ eventDate: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.benefitStatus.findMany({
      where: { userId },
      include: {
        predefinedBenefit: {
          select: { id: true, catalogKey: true },
        },
      },
      orderBy: [{ cycleStartDate: 'asc' }, { occurrenceIndex: 'asc' }, { id: 'asc' }],
    }),
    prisma.benefitTrackingPreference.findMany({
      where: { userId, mode: { not: 'TRACK' } },
      include: {
        predefinedBenefit: {
          select: { id: true, catalogKey: true },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.statementCreditClaim.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.benefit.findMany({
      where: {
        OR: [{ userId }, { creditCard: { userId } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.catalogMigrationLedger.findMany({
      where: {
        userId,
        classification: 'STANDARD',
        phase: { not: 'ROLLED_BACK' },
      },
      select: { legacyBenefitId: true },
    }),
    prisma.globalBenefitCategoryRepair.findMany({
      where: { userId, phase: 'APPLIED' },
      select: { legacyBenefitId: true },
    }),
  ]);

  const legacySupersededBenefitIds = new Set<string>([
    ...standardMigrations.map((row) => row.legacyBenefitId),
    ...appliedRepairs.map((row) => row.legacyBenefitId),
  ]);

  const cards: CardRecord[] = [];
  const exportedCardIds = new Set<string>();
  for (const card of userCards) {
    const resolvedKey =
      card.predefinedCard?.catalogKey ??
      catalog.getCardByName(card.name)?.catalogKey ??
      null;
    if (!resolvedKey) {
      continue;
    }
    exportedCardIds.add(card.id);
    cards.push({
      id: card.id,
      cardCatalogKey: resolvedKey,
      name: card.predefinedCard?.name ?? card.name,
      issuer: card.predefinedCard?.issuer ?? card.issuer,
      nickname: card.nickname ?? null,
      playerLabel: normalizePlayerLabel(card.playerLabel),
      lastFourDigits: card.lastFourDigits ?? null,
      openedDate: toIsoDateOnly(card.openedDate),
      lifecycleStatus: card.lifecycleStatus,
      closedDate: toIsoDateOnly(card.closedDate),
      annualFeeAmount:
        typeof card.annualFeeAmount === 'number' && Number.isFinite(card.annualFeeAmount)
          ? card.annualFeeAmount
          : null,
      annualFeeDueDate: toIsoDateOnly(card.annualFeeDueDate),
      signupBonusDeadline: toIsoDateOnly(card.signupBonusDeadline),
      spendDeadline: toIsoDateOnly(card.spendDeadline),
      productChangedFrom: card.productChangedFrom ?? null,
      productChangedTo: card.productChangedTo ?? null,
      lifecycleNotes: card.lifecycleNotes ?? null,
      events: card.events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        eventDate: event.eventDate.toISOString().slice(0, 10),
        description: event.description,
        ...(event.metadata !== null && event.metadata !== undefined
          ? { metadata: event.metadata }
          : {}),
      })),
    });
  }

  const customBenefits: CustomBenefitRecord[] = [];
  const exportedCustomIds = new Set<string>();
  for (const benefit of rawBenefits) {
    if (legacySupersededBenefitIds.has(benefit.id)) continue;
    if (benefit.creditCardId && !exportedCardIds.has(benefit.creditCardId)) continue;
    exportedCustomIds.add(benefit.id);
    customBenefits.push({
      id: benefit.id,
      creditCardId: benefit.creditCardId ?? null,
      description: benefit.description,
      category: benefit.category,
      maxAmount:
        typeof benefit.maxAmount === 'number' && Number.isFinite(benefit.maxAmount)
          ? Math.max(0, benefit.maxAmount)
          : null,
      frequency: benefit.frequency,
      startDate: benefit.startDate.toISOString().slice(0, 10),
      endDate: toIsoDateOnly(benefit.endDate),
      cycleAlignment: benefit.cycleAlignment ?? 'CARD_ANNIVERSARY',
      fixedCycleStartMonth: benefit.fixedCycleStartMonth ?? null,
      fixedCycleDurationMonths: benefit.fixedCycleDurationMonths ?? null,
      occurrencesInCycle: Math.min(12, Math.max(1, benefit.occurrencesInCycle ?? 1)),
    });
  }

  const statusByKey = new Map<string, BenefitStatusRecord>();
  for (const status of statuses) {
    const benefitCatalogKey = status.predefinedBenefit?.catalogKey ?? null;
    const customBenefitId =
      !benefitCatalogKey && status.benefitId && exportedCustomIds.has(status.benefitId)
        ? status.benefitId
        : null;

    if (!benefitCatalogKey && !customBenefitId) continue;
    if (status.creditCardId && !exportedCardIds.has(status.creditCardId)) continue;

    const record: BenefitStatusRecord = {
      id: status.id,
      creditCardId: status.creditCardId ?? null,
      benefitCatalogKey,
      customBenefitId,
      cycleStartDate: status.cycleStartDate.toISOString(),
      cycleEndDate: status.cycleEndDate.toISOString(),
      occurrenceIndex: Math.min(11, Math.max(0, status.occurrenceIndex ?? 0)),
      usedAmount:
        typeof status.usedAmount === 'number' && Number.isFinite(status.usedAmount)
          ? Math.max(0, status.usedAmount)
          : 0,
      isCompleted: Boolean(status.isCompleted),
      completedAt: status.completedAt ? status.completedAt.toISOString() : null,
      isNotUsable: Boolean(status.isNotUsable),
      claimSource: status.claimSource ?? null,
    };

    const key = statusNaturalKey(record);
    const existing = statusByKey.get(key);
    if (!existing || shouldPreferStatus(record, existing)) {
      statusByKey.set(key, record);
    }
  }
  const benefitStatuses = Array.from(statusByKey.values());
  const exportedStatusIds = new Set(benefitStatuses.map((s) => s.id));

  const trackingPreferences: TrackingPreferenceRecord[] = [];
  for (const pref of trackingPrefs) {
    const benefitCatalogKey = pref.predefinedBenefit?.catalogKey ?? null;
    const customBenefitId =
      !benefitCatalogKey && pref.benefitId && exportedCustomIds.has(pref.benefitId)
        ? pref.benefitId
        : null;
    if (!benefitCatalogKey && !customBenefitId) continue;
    if (pref.creditCardId && !exportedCardIds.has(pref.creditCardId)) continue;

    trackingPreferences.push({
      id: pref.id,
      creditCardId: pref.creditCardId ?? null,
      benefitCatalogKey,
      customBenefitId,
      mode: pref.mode,
    });
  }

  const statementClaims: StatementClaimRecord[] = [];
  for (const claim of claims) {
    if (!exportedStatusIds.has(claim.benefitStatusId)) continue;
    if (claim.creditCardId && !exportedCardIds.has(claim.creditCardId)) continue;
    if (!Number.isFinite(claim.amount) || claim.amount <= 0) continue;
    statementClaims.push({
      id: claim.id,
      benefitStatusId: claim.benefitStatusId,
      creditCardId: claim.creditCardId ?? null,
      lineFingerprint: claim.lineFingerprint,
      postedDate: toIsoDateOnly(claim.postedDate),
      description: claim.description,
      amount: claim.amount,
      createdAt: claim.createdAt.toISOString(),
    });
  }

  const document: LedgerDocumentV2 = {
    schemaVersion: '2.0',
    revision: 0,
    updatedAt: now.toISOString(),
    catalogVersion: catalog.version,
    cards,
    customBenefits,
    benefitStatuses,
    trackingPreferences,
    statementClaims,
    auditLog: [],
  };

  return LedgerDocumentV2Schema.parse(document);
}

/**
 * Losslessly imports a `LedgerDocumentV2` JSON payload into a user's Web
 * Postgres account. Supports `'merge'` (preserves existing data, matches owned
 * IDs and natural keys) and `'replace'` (atomically replaces the user's wallet
 * inside one transaction).
 */
export async function importUserLedgerV2(
  prisma: PrismaClient,
  userId: string,
  rawDocument: unknown,
  mode: WebLedgerImportMode = 'merge',
  options?: { catalog?: CatalogIndex }
): Promise<WebLedgerImportResult> {
  if (mode !== 'merge' && mode !== 'replace') {
    throw new LedgerPortabilityValidationError(
      `Invalid import mode "${String(mode)}"; expected "merge" or "replace".`
    );
  }

  const parsed = LedgerDocumentV2Schema.safeParse(rawDocument);
  if (!parsed.success) {
    throw new LedgerPortabilityValidationError(
      `Invalid ledger.json v2.0 payload: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
      400,
      { issues: parsed.error.issues }
    );
  }
  const doc = parsed.data;
  const catalog = options?.catalog ?? getDefaultCatalogIndex();

  // Preload catalog rows from Postgres so validation happens before mutating.
  const [dbPredefinedCards, dbPredefinedBenefits] = await Promise.all([
    prisma.predefinedCard.findMany({
      select: {
        id: true,
        catalogKey: true,
        name: true,
        issuer: true,
        annualFee: true,
        productKey: true,
      },
    }),
    prisma.predefinedBenefit.findMany({
      select: {
        id: true,
        catalogKey: true,
        predefinedCardId: true,
      },
    }),
  ]);

  const predefinedCardByKey = new Map<string, (typeof dbPredefinedCards)[number]>();
  const predefinedCardByName = new Map<string, (typeof dbPredefinedCards)[number]>();
  for (const row of dbPredefinedCards) {
    if (row.catalogKey) predefinedCardByKey.set(row.catalogKey, row);
    predefinedCardByName.set(row.name.toLowerCase(), row);
  }

  const predefinedBenefitByKey = new Map<string, (typeof dbPredefinedBenefits)[number]>();
  for (const row of dbPredefinedBenefits) {
    if (row.catalogKey) predefinedBenefitByKey.set(row.catalogKey, row);
  }

  const skippedUnknownCatalogKeys = new Set<string>();

  // Validate card digits and catalog resolution upfront.
  const resolvedCards: Array<{
    incoming: CardRecord;
    predefinedCard: (typeof dbPredefinedCards)[number];
    normalizedDigits: string | null;
    normalizedPlayer: string | null;
  }> = [];

  for (const card of doc.cards) {
    const catalogFallback = catalog.getCardByKey(card.cardCatalogKey);
    const predefinedCard =
      predefinedCardByKey.get(card.cardCatalogKey) ??
      (catalogFallback ? predefinedCardByName.get(catalogFallback.name.toLowerCase()) : undefined) ??
      predefinedCardByName.get(card.name.toLowerCase());

    if (!predefinedCard) {
      skippedUnknownCatalogKeys.add(card.cardCatalogKey);
      continue;
    }

    const digits = card.lastFourDigits?.trim() || null;
    if (digits) {
      const check = validateCardDigits(digits, predefinedCard.issuer);
      if (!check.valid) {
        throw new LedgerPortabilityValidationError(
          `Invalid lastFourDigits "${digits}" for ${predefinedCard.name}: ${check.error}`
        );
      }
    }

    resolvedCards.push({
      incoming: card,
      predefinedCard,
      normalizedDigits: digits,
      normalizedPlayer: normalizePlayerLabel(card.playerLabel),
    });
  }

  return prisma.$transaction(async (tx) => {
    let cardsCreated = 0;
    let cardsUpdated = 0;
    let eventsCreated = 0;
    let customBenefitsUpserted = 0;
    let benefitStatusesUpserted = 0;
    let trackingPreferencesUpserted = 0;
    let statementClaimsUpserted = 0;

    if (mode === 'replace') {
      // Delete user rows in strict FK-safe order (respecting Restrict FKs).
      await tx.globalBenefitCategoryRepairOccurrence.deleteMany({ where: { userId } });
      await tx.globalBenefitCategoryRepair.deleteMany({ where: { userId } });
      await tx.catalogMigrationLedger.deleteMany({ where: { userId } });
      await tx.statementCreditClaim.deleteMany({ where: { userId } });
      await tx.benefitTrackingPreference.deleteMany({ where: { userId } });
      await tx.benefitStatus.deleteMany({ where: { userId } });
      await tx.creditCardEvent.deleteMany({ where: { userId } });
      await tx.benefit.deleteMany({
        where: { OR: [{ userId }, { creditCard: { userId } }] },
      });
      await tx.creditCard.deleteMany({ where: { userId } });
    }

    const existingOwnedCards =
      mode === 'merge'
        ? await tx.creditCard.findMany({
            where: { userId },
            include: { events: true },
          })
        : [];
    const ownedCardById = new Map(existingOwnedCards.map((c) => [c.id, c]));
    const exactMatchedOwnedIds = new Set(
      resolvedCards
        .map((entry) => entry.incoming.id)
        .filter((id) => ownedCardById.has(id))
    );
    const incomingCountByPredefinedId = new Map<string, number>();
    const unresolvedDigitsPlayerCount = new Map<string, number>();
    const unresolvedDigitsAnyPlayerCount = new Map<string, number>();
    const unresolvedNickPlayerCount = new Map<string, number>();
    const unresolvedNickAnyPlayerCount = new Map<string, number>();
    const unresolvedUniqueCopyCount = new Map<string, number>();
    const bump = (map: Map<string, number>, key: string) => {
      map.set(key, (map.get(key) ?? 0) + 1);
    };

    for (const entry of resolvedCards) {
      const pId = entry.predefinedCard.id;
      bump(incomingCountByPredefinedId, pId);
      if (mode !== 'merge' || exactMatchedOwnedIds.has(entry.incoming.id)) {
        continue;
      }
      const digits = entry.normalizedDigits;
      const lowerNick = entry.incoming.nickname?.trim().toLowerCase() || null;
      const player = entry.normalizedPlayer;
      if (digits) {
        bump(unresolvedDigitsPlayerCount, `${pId}|${digits}|${player ?? ''}`);
        bump(unresolvedDigitsAnyPlayerCount, `${pId}|${digits}`);
      } else if (lowerNick) {
        bump(unresolvedNickPlayerCount, `${pId}|${lowerNick}|${player ?? ''}`);
        bump(unresolvedNickAnyPlayerCount, `${pId}|${lowerNick}`);
      } else {
        bump(unresolvedUniqueCopyCount, `${pId}|${player ?? ''}`);
      }
    }

    const playersConflict = (a: string | null, b: string | null): boolean =>
      a !== null && b !== null && a !== b;

    const claimedOwnedCardIds = new Set<string>();
    const cardIdMap = new Map<string, string>();

    for (const entry of resolvedCards) {
      const { incoming, predefinedCard, normalizedDigits, normalizedPlayer } = entry;
      const normalizedNickname = incoming.nickname?.trim() || null;

      let existing =
        ownedCardById.get(incoming.id) && !claimedOwnedCardIds.has(incoming.id)
          ? ownedCardById.get(incoming.id)
          : undefined;

      // In merge mode, if a local-first card (`crd_...`) was pushed before, match the
      // unique unclaimed Web card by natural key so repeated `perks-reminder push` never
      // creates duplicate cards. Never merge across conflicting non-null playerLabels
      // (e.g. shared-digits Visa/MC AU cards or shared nicknames across P1/P2) and never
      // claim when >1 unresolved incoming cards collide on the same natural key.
      if (!existing && mode === 'merge') {
        const unclaimedSameProduct = existingOwnedCards.filter(
          (c) =>
            !claimedOwnedCardIds.has(c.id) &&
            !exactMatchedOwnedIds.has(c.id) &&
            c.predefinedCardId === predefinedCard.id
        );

        const pickSingleCompatibleByPlayer = (
          candidates: typeof unclaimedSameProduct,
          allowNullFallback: boolean
        ) => {
          const nonConflicting = candidates.filter(
            (c) => !playersConflict(normalizePlayerLabel(c.playerLabel), normalizedPlayer)
          );
          const exactPlayer = nonConflicting.filter(
            (c) => normalizePlayerLabel(c.playerLabel) === normalizedPlayer
          );
          if (exactPlayer.length === 1) return exactPlayer[0];
          if (exactPlayer.length > 1) return undefined;
          if (allowNullFallback && nonConflicting.length === 1) {
            return nonConflicting[0];
          }
          return undefined;
        };

        if (normalizedDigits) {
          const sameDigitsPlayerCount =
            unresolvedDigitsPlayerCount.get(
              `${predefinedCard.id}|${normalizedDigits}|${normalizedPlayer ?? ''}`
            ) ?? 0;
          const sameDigitsAnyPlayerCount =
            unresolvedDigitsAnyPlayerCount.get(`${predefinedCard.id}|${normalizedDigits}`) ?? 0;

          if (sameDigitsPlayerCount === 1) {
            const byDigits = unclaimedSameProduct.filter(
              (c) => (c.lastFourDigits?.trim() || null) === normalizedDigits
            );
            existing = pickSingleCompatibleByPlayer(
              byDigits,
              sameDigitsAnyPlayerCount === 1
            );
          }
        } else if (normalizedNickname) {
          const lowerNick = normalizedNickname.toLowerCase();
          const sameNickPlayerCount =
            unresolvedNickPlayerCount.get(
              `${predefinedCard.id}|${lowerNick}|${normalizedPlayer ?? ''}`
            ) ?? 0;
          const sameNickAnyPlayerCount =
            unresolvedNickAnyPlayerCount.get(`${predefinedCard.id}|${lowerNick}`) ?? 0;

          if (sameNickPlayerCount === 1) {
            const byNick = unclaimedSameProduct.filter(
              (c) =>
                (c.lastFourDigits?.trim() || null) === null &&
                (c.nickname?.trim().toLowerCase() || null) === lowerNick
            );
            existing = pickSingleCompatibleByPlayer(
              byNick,
              sameNickAnyPlayerCount === 1
            );
          }
        } else if (
          incomingCountByPredefinedId.get(predefinedCard.id) === 1 &&
          (unresolvedUniqueCopyCount.get(`${predefinedCard.id}|${normalizedPlayer ?? ''}`) ?? 0) === 1
        ) {
          const byUniqueCopy = unclaimedSameProduct.filter(
            (c) =>
              (c.lastFourDigits?.trim() || null) === null &&
              (c.nickname?.trim() || null) === null &&
              normalizePlayerLabel(c.playerLabel) === normalizedPlayer
          );
          if (byUniqueCopy.length === 1) {
            existing = byUniqueCopy[0];
          }
        }
      }

      if (existing) {
        claimedOwnedCardIds.add(existing.id);
      }

      const cardData = {
        name: predefinedCard.name,
        issuer: predefinedCard.issuer,
        predefinedCardId: predefinedCard.id,
        productKey: predefinedCard.productKey,
        nickname: normalizedNickname,
        playerLabel: normalizedPlayer,
        lastFourDigits: normalizedDigits,
        openedDate: incoming.openedDate ? parseIsoDateOnly(incoming.openedDate) : null,
        lifecycleStatus: incoming.lifecycleStatus,
        closedDate: incoming.closedDate ? parseIsoDateOnly(incoming.closedDate) : null,
        annualFeeAmount: incoming.annualFeeAmount ?? predefinedCard.annualFee,
        annualFeeDueDate: incoming.annualFeeDueDate
          ? parseIsoDateOnly(incoming.annualFeeDueDate)
          : null,
        signupBonusDeadline: incoming.signupBonusDeadline
          ? parseIsoDateOnly(incoming.signupBonusDeadline)
          : null,
        spendDeadline: incoming.spendDeadline ? parseIsoDateOnly(incoming.spendDeadline) : null,
        productChangedFrom: incoming.productChangedFrom ?? null,
        productChangedTo: incoming.productChangedTo ?? null,
        lifecycleNotes: incoming.lifecycleNotes ?? null,
      };

      let dbCardId: string;
      const existingEventKeys = new Set<string>();

      if (existing) {
        await tx.creditCard.update({
          where: { id: existing.id },
          data: cardData,
        });
        dbCardId = existing.id;
        cardsUpdated += 1;
        for (const ev of existing.events) {
          existingEventKeys.add(
            `${ev.eventType}|${ev.eventDate.toISOString().slice(0, 10)}|${ev.description}`
          );
        }
      } else {
        const created = await tx.creditCard.create({
          data: {
            userId,
            ...cardData,
          },
        });
        dbCardId = created.id;
        cardsCreated += 1;
      }

      cardIdMap.set(incoming.id, dbCardId);

      const newEvents = incoming.events.filter((ev) => {
        const key = `${ev.eventType}|${ev.eventDate}|${ev.description}`;
        if (existingEventKeys.has(key)) return false;
        existingEventKeys.add(key);
        return true;
      });

      if (newEvents.length > 0) {
        await tx.creditCardEvent.createMany({
          data: newEvents.map((ev) => ({
            creditCardId: dbCardId,
            userId,
            eventType: ev.eventType,
            eventDate: parseIsoDateOnly(ev.eventDate) ?? new Date(`${ev.eventDate}T00:00:00.000Z`),
            description: ev.description,
            ...(ev.metadata !== undefined && ev.metadata !== null
              ? { metadata: ev.metadata as Prisma.InputJsonValue }
              : {}),
          })),
        });
        eventsCreated += newEvents.length;
      }
    }

    // Custom benefits — preserve userId on both standalone AND card-linked custom
    // benefits so Web effective-benefit authority keeps them editable/deletable,
    // and match local-first custom benefits by natural key in merge mode so
    // repeated `perks-reminder push` never duplicates custom perks.
    const existingCustomBenefits =
      mode === 'merge'
        ? await tx.benefit.findMany({
            where: { OR: [{ userId }, { creditCard: { userId } }] },
          })
        : [];
    const ownedCustomById = new Map(existingCustomBenefits.map((b) => [b.id, b]));
    const exactMatchedCustomIds = new Set(
      doc.customBenefits.map((b) => b.id).filter((id) => ownedCustomById.has(id))
    );
    const customNaturalKey = (row: {
      creditCardId: string | null;
      description: string;
      category: string;
      frequency: string;
      startDate: string;
    }) =>
      `${row.creditCardId ?? ''}|${row.description.trim().toLowerCase()}|${row.category.trim().toLowerCase()}|${row.frequency}|${row.startDate}`;

    const unresolvedCustomKeyCount = new Map<string, number>();
    if (mode === 'merge') {
      for (const custom of doc.customBenefits) {
        if (exactMatchedCustomIds.has(custom.id)) continue;
        const mappedCardId = custom.creditCardId ? (cardIdMap.get(custom.creditCardId) ?? null) : null;
        if (custom.creditCardId && !mappedCardId) continue;
        const key = customNaturalKey({
          creditCardId: mappedCardId,
          description: custom.description,
          category: custom.category,
          frequency: custom.frequency,
          startDate: custom.startDate.slice(0, 10),
        });
        unresolvedCustomKeyCount.set(key, (unresolvedCustomKeyCount.get(key) ?? 0) + 1);
      }
    }

    const claimedCustomIds = new Set<string>();
    const customIdMap = new Map<string, string>();

    for (const custom of doc.customBenefits) {
      const mappedCardId = custom.creditCardId ? (cardIdMap.get(custom.creditCardId) ?? null) : null;
      if (custom.creditCardId && !mappedCardId) continue;

      const benefitData = {
        creditCardId: mappedCardId,
        userId,
        description: custom.description,
        category: custom.category,
        percentage: 0,
        maxAmount: custom.maxAmount,
        frequency: custom.frequency,
        startDate:
          parseIsoDateOnly(custom.startDate) ?? new Date(`${custom.startDate}T00:00:00.000Z`),
        endDate: custom.endDate ? parseIsoDateOnly(custom.endDate) : null,
        cycleAlignment: custom.cycleAlignment,
        fixedCycleStartMonth: custom.fixedCycleStartMonth,
        fixedCycleDurationMonths: custom.fixedCycleDurationMonths,
        occurrencesInCycle: custom.occurrencesInCycle,
      };

      let existing =
        ownedCustomById.get(custom.id) && !claimedCustomIds.has(custom.id)
          ? ownedCustomById.get(custom.id)
          : undefined;

      if (!existing && mode === 'merge') {
        const key = customNaturalKey({
          creditCardId: mappedCardId,
          description: custom.description,
          category: custom.category,
          frequency: custom.frequency,
          startDate: custom.startDate.slice(0, 10),
        });
        if ((unresolvedCustomKeyCount.get(key) ?? 0) === 1) {
          const matches = existingCustomBenefits.filter(
            (b) =>
              !claimedCustomIds.has(b.id) &&
              !exactMatchedCustomIds.has(b.id) &&
              customNaturalKey({
                creditCardId: b.creditCardId ?? null,
                description: b.description,
                category: b.category,
                frequency: b.frequency,
                startDate: b.startDate.toISOString().slice(0, 10),
              }) === key
          );
          if (matches.length === 1) {
            existing = matches[0];
          }
        }
      }

      if (existing) {
        claimedCustomIds.add(existing.id);
        await tx.benefit.update({
          where: { id: existing.id },
          data: benefitData,
        });
        customIdMap.set(custom.id, existing.id);
      } else {
        const created = await tx.benefit.create({ data: benefitData });
        customIdMap.set(custom.id, created.id);
      }
      customBenefitsUpserted += 1;
    }

    // Benefit statuses — batch inserts via createMany and only update changed rows
    // so large 300+ row wallets finish well under Neon transaction latency budgets.
    const existingStatuses =
      mode === 'merge'
        ? await tx.benefitStatus.findMany({
            where: { userId },
          })
        : [];
    const existingStatusByKey = new Map(
      existingStatuses.map((row) => [dbStatusNaturalKey(row), row])
    );
    const statusIdMap = new Map<string, string>();
    const incomingIdByNaturalKey = new Map<string, string>();
    const statusesToCreateByKey = new Map<
      string,
      {
        userId: string;
        creditCardId: string | null;
        predefinedBenefitId: string | null;
        benefitId: string | null;
        cycleStartDate: Date;
        cycleEndDate: Date;
        occurrenceIndex: number;
        usedAmount: number;
        isCompleted: boolean;
        completedAt: Date | null;
        isNotUsable: boolean;
        claimSource: 'AUTO' | 'USER' | null;
      }
    >();
    const statusesToUpdateById = new Map<
      string,
      {
        cycleStartDate: Date;
        cycleEndDate: Date;
        usedAmount: number;
        isCompleted: boolean;
        completedAt: Date | null;
        isNotUsable: boolean;
        claimSource: 'AUTO' | 'USER' | null;
      }
    >();
    const processedStatusKeys = new Set<string>();

    for (const status of doc.benefitStatuses) {
      const mappedCardId = status.creditCardId ? (cardIdMap.get(status.creditCardId) ?? null) : null;
      if (status.creditCardId && !mappedCardId) continue;

      let predefinedBenefitId: string | null = null;
      let benefitId: string | null = null;

      if (status.benefitCatalogKey) {
        const found = predefinedBenefitByKey.get(status.benefitCatalogKey);
        if (!found) {
          skippedUnknownCatalogKeys.add(status.benefitCatalogKey);
          continue;
        }
        predefinedBenefitId = found.id;
      } else if (status.customBenefitId) {
        const mappedCustom = customIdMap.get(status.customBenefitId);
        if (!mappedCustom) continue;
        benefitId = mappedCustom;
      } else {
        continue;
      }

      const cycleStartDate = new Date(status.cycleStartDate);
      const cycleEndDate = new Date(status.cycleEndDate);
      const completedAt = status.completedAt ? new Date(status.completedAt) : null;

      const key = dbStatusNaturalKey({
        creditCardId: mappedCardId,
        predefinedBenefitId,
        benefitId,
        cycleStartDate,
        occurrenceIndex: status.occurrenceIndex,
      });

      incomingIdByNaturalKey.set(key, status.id);

      const existing = existingStatusByKey.get(key);
      if (existing) {
        statusIdMap.set(status.id, existing.id);
        const changed =
          existing.cycleStartDate.getTime() !== cycleStartDate.getTime() ||
          existing.cycleEndDate.getTime() !== cycleEndDate.getTime() ||
          existing.usedAmount !== status.usedAmount ||
          existing.isCompleted !== status.isCompleted ||
          (existing.completedAt?.getTime() ?? null) !== (completedAt?.getTime() ?? null) ||
          existing.isNotUsable !== status.isNotUsable ||
          (existing.claimSource ?? null) !== (status.claimSource ?? null);
        if (changed) {
          statusesToUpdateById.set(existing.id, {
            cycleStartDate,
            cycleEndDate,
            usedAmount: status.usedAmount,
            isCompleted: status.isCompleted,
            completedAt,
            isNotUsable: status.isNotUsable,
            claimSource: status.claimSource,
          });
        } else {
          statusesToUpdateById.delete(existing.id);
        }
      } else {
        // Last entry wins for duplicate natural keys within the same payload.
        statusesToCreateByKey.set(key, {
          userId,
          creditCardId: mappedCardId,
          predefinedBenefitId,
          benefitId,
          cycleStartDate,
          cycleEndDate,
          occurrenceIndex: status.occurrenceIndex,
          usedAmount: status.usedAmount,
          isCompleted: status.isCompleted,
          completedAt,
          isNotUsable: status.isNotUsable,
          claimSource: status.claimSource,
        });
      }
      processedStatusKeys.add(key);
    }

    benefitStatusesUpserted = processedStatusKeys.size;
    const statusesToCreate = Array.from(statusesToCreateByKey.values());
    const statusesToUpdate = Array.from(statusesToUpdateById.entries()).map(([id, data]) => ({
      id,
      data,
    }));

    if (statusesToCreate.length > 0) {
      await tx.benefitStatus.createMany({ data: statusesToCreate });
    }
    for (let i = 0; i < statusesToUpdate.length; i += 10) {
      const chunk = statusesToUpdate.slice(i, i + 10);
      await Promise.all(
        chunk.map((item) =>
          tx.benefitStatus.update({
            where: { id: item.id },
            data: item.data,
          })
        )
      );
    }

    if (doc.statementClaims.length > 0 && statusesToCreate.length > 0) {
      const refreshedStatuses = await tx.benefitStatus.findMany({
        where: { userId },
        select: {
          id: true,
          creditCardId: true,
          predefinedBenefitId: true,
          benefitId: true,
          cycleStartDate: true,
          occurrenceIndex: true,
        },
      });
      for (const row of refreshedStatuses) {
        const key = dbStatusNaturalKey(row);
        const incomingId = incomingIdByNaturalKey.get(key);
        if (incomingId) {
          statusIdMap.set(incomingId, row.id);
        }
      }
    }

    // Tracking preferences — deduplicate by natural key before planning deletes/updates/creates
    // so conflicting duplicates (e.g., IGNORE then TRACK for the same row) never delete+update.
    const existingPrefs =
      mode === 'merge'
        ? await tx.benefitTrackingPreference.findMany({ where: { userId } })
        : [];
    const existingPrefByKey = new Map<string, (typeof existingPrefs)[number]>();
    for (const row of existingPrefs) {
      const k = row.predefinedBenefitId
        ? `std|${row.creditCardId ?? ''}|${row.predefinedBenefitId}`
        : `cus|${row.benefitId ?? ''}`;
      existingPrefByKey.set(k, row);
    }

    const dedupedPrefsByKey = new Map<
      string,
      {
        creditCardId: string | null;
        predefinedBenefitId: string | null;
        benefitId: string | null;
        mode: 'TRACK' | 'AUTO_CLAIM' | 'IGNORE';
      }
    >();

    for (const pref of doc.trackingPreferences) {
      const mappedCardId = pref.creditCardId ? (cardIdMap.get(pref.creditCardId) ?? null) : null;
      if (pref.creditCardId && !mappedCardId) continue;

      if (pref.benefitCatalogKey) {
        const found = predefinedBenefitByKey.get(pref.benefitCatalogKey);
        if (!found) {
          skippedUnknownCatalogKeys.add(pref.benefitCatalogKey);
          continue;
        }
        const key = `std|${mappedCardId ?? ''}|${found.id}`;
        dedupedPrefsByKey.set(key, {
          creditCardId: mappedCardId,
          predefinedBenefitId: found.id,
          benefitId: null,
          mode: pref.mode,
        });
      } else if (pref.customBenefitId) {
        const mappedCustom = customIdMap.get(pref.customBenefitId);
        if (!mappedCustom) continue;
        const key = `cus|${mappedCustom}`;
        dedupedPrefsByKey.set(key, {
          creditCardId: mappedCardId,
          predefinedBenefitId: null,
          benefitId: mappedCustom,
          mode: pref.mode,
        });
      }
    }

    const prefsToCreate: Array<{
      userId: string;
      creditCardId: string | null;
      predefinedBenefitId: string | null;
      benefitId: string | null;
      mode: 'AUTO_CLAIM' | 'IGNORE';
    }> = [];
    const prefIdsToDelete: string[] = [];
    const prefsToUpdate: Array<{ id: string; mode: 'AUTO_CLAIM' | 'IGNORE'; creditCardId?: string | null }> = [];

    for (const [key, pref] of dedupedPrefsByKey.entries()) {
      const existing = existingPrefByKey.get(key);
      if (pref.mode === 'TRACK') {
        if (existing) prefIdsToDelete.push(existing.id);
      } else {
        if (existing) {
          const cardChanged =
            pref.benefitId !== null && existing.creditCardId !== pref.creditCardId;
          if (existing.mode !== pref.mode || cardChanged) {
            prefsToUpdate.push({
              id: existing.id,
              mode: pref.mode,
              ...(pref.benefitId !== null ? { creditCardId: pref.creditCardId } : {}),
            });
          }
        } else {
          prefsToCreate.push({
            userId,
            creditCardId: pref.creditCardId,
            predefinedBenefitId: pref.predefinedBenefitId,
            benefitId: pref.benefitId,
            mode: pref.mode,
          });
        }
        trackingPreferencesUpserted += 1;
      }
    }

    if (prefIdsToDelete.length > 0) {
      await tx.benefitTrackingPreference.deleteMany({
        where: { userId, id: { in: prefIdsToDelete } },
      });
    }
    if (prefsToCreate.length > 0) {
      await tx.benefitTrackingPreference.createMany({ data: prefsToCreate });
    }
    for (let i = 0; i < prefsToUpdate.length; i += 10) {
      const chunk = prefsToUpdate.slice(i, i + 10);
      await Promise.all(
        chunk.map((item) =>
          tx.benefitTrackingPreference.update({
            where: { id: item.id },
            data: {
              mode: item.mode,
              ...(item.creditCardId !== undefined ? { creditCardId: item.creditCardId } : {}),
            },
          })
        )
      );
    }

    // Statement credit claims
    for (const claim of doc.statementClaims) {
      const mappedStatusId = statusIdMap.get(claim.benefitStatusId);
      if (!mappedStatusId) continue;
      const mappedCardId = claim.creditCardId ? (cardIdMap.get(claim.creditCardId) ?? null) : null;

      await tx.statementCreditClaim.upsert({
        where: {
          userId_benefitStatusId_lineFingerprint: {
            userId,
            benefitStatusId: mappedStatusId,
            lineFingerprint: claim.lineFingerprint,
          },
        },
        update: {
          creditCardId: mappedCardId,
          postedDate: claim.postedDate ? parseIsoDateOnly(claim.postedDate) : null,
          description: claim.description,
          amount: claim.amount,
        },
        create: {
          userId,
          benefitStatusId: mappedStatusId,
          creditCardId: mappedCardId,
          lineFingerprint: claim.lineFingerprint,
          postedDate: claim.postedDate ? parseIsoDateOnly(claim.postedDate) : null,
          description: claim.description,
          amount: claim.amount,
          createdAt: new Date(claim.createdAt),
        },
      });
      statementClaimsUpserted += 1;
    }

    return {
      mode,
      cardsCreated,
      cardsUpdated,
      eventsCreated,
      customBenefitsUpserted,
      benefitStatusesUpserted,
      trackingPreferencesUpserted,
      statementClaimsUpserted,
      skippedUnknownCatalogKeys: Array.from(skippedUnknownCatalogKeys).sort(),
    };
  }, { maxWait: 10_000, timeout: 30_000 });
}
