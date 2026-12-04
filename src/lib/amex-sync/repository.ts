// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getPrismaClient } from "@/lib/prisma";
import {
  amexDestinationDefinitionFingerprint,
  resolveAmexGlobalDefinitionAuthority,
  type AmexSyncDestinationContext,
  type AmexSyncPlanRow,
  type DestinationPredefinedBenefitSnapshot,
  type DestinationPredefinedCardSnapshot,
  type StatusStateProjection,
  type AmexDestinationLegacyAuthority,
} from "./authority";
import { classifyGlobalBenefitCategoryRepairAuthority } from "@/lib/global-benefit-category-repair-authority";
import type { GlobalBenefitDefinition, GlobalCardDefinition } from "@/lib/global-benefit-migration";
import { Prisma } from "@/generated/prisma";

interface SyncDelegate {
  findMany(args: unknown): Promise<unknown[]>;
  findUnique(args: unknown): Promise<unknown | null>;
  create(args: unknown): Promise<unknown>;
  update(args: unknown): Promise<unknown>;
  updateMany(args: unknown): Promise<{ count: number }>;
  upsert(args: unknown): Promise<unknown>;
  deleteMany(args: unknown): Promise<{ count: number }>;
}

interface SyncPrismaClient {
  creditCard: SyncDelegate;
  externalCardMapping: SyncDelegate;
  amexSyncAttempt: SyncDelegate;
  amexSyncRowAudit: SyncDelegate;
  benefitStatus: SyncDelegate;
  benefitStatusSourceProvenance: SyncDelegate;
  $queryRaw<T = unknown>(query: unknown): Promise<T>;
  $transaction<T>(
    callback: (transaction: SyncPrismaClient) => Promise<T>,
    options?: { isolationLevel: "Serializable" },
  ): Promise<T>;
}

function client(): SyncPrismaClient {
  return getPrismaClient() as unknown as SyncPrismaClient;
}

interface RawDestinationStatus {
  id: string;
  benefitId: string | null;
  creditCardId: string | null;
  predefinedBenefitId: string | null;
  userId: string;
  cycleStartDate: Date;
  cycleEndDate: Date;
  occurrenceIndex: number;
  usedAmount: number;
  isCompleted: boolean;
  completedAt: Date | null;
  isNotUsable: boolean;
  updatedAt: Date;
  sourceProvenance: Array<{
    observedAt: Date;
    sourceObservationIdentity: string;
    sourceObservationDigest: string;
  }>;
  legacyAuthority?: AmexDestinationLegacyAuthority;
}

interface RawDestinationBenefit {
  id: string;
  catalogKey: string | null;
  predefinedCardId: string;
  category: string;
  description: string;
  percentage: number;
  maxAmount: number | null;
  frequency: string;
  cycleAlignment: string | null;
  fixedCycleDurationMonths: number | null;
  fixedCycleStartMonth: number | null;
  occurrencesInCycle: number;
  productKey: string | null;
  creditFamilyKey: string | null;
  periodKey: string | null;
  retiredAt: Date | null;
  benefitStatuses: RawDestinationStatus[];
}

interface RawDestinationPredefinedCard {
  id: string;
  catalogKey: string | null;
  name: string;
  issuer: string;
  productKey: string | null;
  retiredAt: Date | null;
  benefits: RawDestinationBenefit[];
}

interface RawDestinationCard {
  id: string;
  userId: string;
  name: string;
  nickname: string | null;
  issuer: string;
  lastFourDigits: string | null;
  lifecycleStatus: "ACTIVE" | "CLOSED" | "PRODUCT_CHANGED";
  predefinedCard: RawDestinationPredefinedCard | null;
}

interface RawLegacyAuthorityRow {
  statusId: string;
  statusBenefitId: string | null;
  statusCreditCardId: string | null;
  statusPredefinedBenefitId: string | null;
  statusUserId: string;
  cycleStartDate: Date;
  cycleEndDate: Date;
  occurrenceIndex: number;
  strictLegacyBenefitId: string | null;
  strictUserId: string | null;
  strictCreditCardId: string | null;
  strictPredefinedCardId: string | null;
  strictPredefinedBenefitId: string | null;
  strictClassification: string | null;
  strictPhase: string | null;
  repairId: string | null;
  repairLegacyBenefitId: string | null;
  repairLedgerId: string | null;
  repairUserId: string | null;
  repairCreditCardId: string | null;
  repairPredefinedCardId: string | null;
  repairPredefinedBenefitId: string | null;
  targetCardCatalogKey: string | null;
  targetBenefitCatalogKey: string | null;
  definitionFingerprint: string | null;
  repairPlanFingerprint: string | null;
  repairPostimageFingerprint: string | null;
  evidenceVersion: number | null;
  repairPhase: string | null;
  repairRolledBackAt: Date | null;
  ledgerId: string | null;
  ledgerLegacyBenefitId: string | null;
  ledgerUserId: string | null;
  ledgerCreditCardId: string | null;
  ledgerPredefinedCardId: string | null;
  ledgerPredefinedBenefitId: string | null;
  ledgerClassification: string | null;
  ledgerPhase: string | null;
  ledgerDestinationFingerprint: string | null;
  occurrenceRepairId: string | null;
  occurrenceUserId: string | null;
  occurrenceCreditCardId: string | null;
  occurrencePredefinedBenefitId: string | null;
  occurrenceTargetBenefitCatalogKey: string | null;
  occurrenceAction: string | null;
  occurrenceKeeperSource: string | null;
  occurrenceKeeperStatusId: string | null;
  occurrenceCycleStartDate: Date | null;
  occurrenceCycleEndDate: Date | null;
  occurrenceIndexEvidence: number | null;
  keeperBaselineVersion: number | null;
  removedStatusPreimageVersion: number | null;
  auditMetadataVersion: number | null;
}

function definitionForRuntime(
  benefit: Omit<RawDestinationBenefit, 'benefitStatuses'>,
): GlobalBenefitDefinition {
  return {
    id: benefit.id,
    catalogKey: benefit.catalogKey ?? '',
    predefinedCardId: benefit.predefinedCardId,
    category: benefit.category,
    description: benefit.description,
    percentage: benefit.percentage,
    maxAmount: benefit.maxAmount,
    frequency: benefit.frequency,
    cycleAlignment: benefit.cycleAlignment,
    fixedCycleStartMonth: benefit.fixedCycleStartMonth,
    fixedCycleDurationMonths: benefit.fixedCycleDurationMonths,
    occurrencesInCycle: benefit.occurrencesInCycle,
    productKey: benefit.productKey,
    creditFamilyKey: benefit.creditFamilyKey,
    periodKey: benefit.periodKey,
    retiredAt: benefit.retiredAt,
  };
}

function classifyLoadedAmexLegacyAuthority(input: {
  row: RawLegacyAuthorityRow;
  card: Pick<RawDestinationCard, 'id' | 'userId'>;
  product: Omit<RawDestinationPredefinedCard, 'benefits'>;
  benefit: Omit<RawDestinationBenefit, 'benefitStatuses'>;
}): AmexDestinationLegacyAuthority {
  const { row, card, product, benefit } = input;
  if (row.repairId && row.repairLegacyBenefitId && row.repairLedgerId
    && row.repairUserId && row.repairCreditCardId && row.repairPredefinedCardId
    && row.repairPredefinedBenefitId && row.targetCardCatalogKey
    && row.targetBenefitCatalogKey && row.definitionFingerprint
    && row.repairPlanFingerprint && row.repairPostimageFingerprint
    && row.evidenceVersion !== null && row.repairPhase
    && row.ledgerId && row.ledgerLegacyBenefitId && row.ledgerUserId
    && row.occurrenceRepairId && row.occurrenceUserId
    && row.occurrenceCreditCardId && row.occurrencePredefinedBenefitId
    && row.occurrenceTargetBenefitCatalogKey && row.occurrenceAction
    && row.occurrenceKeeperSource && row.occurrenceKeeperStatusId
    && row.occurrenceCycleStartDate && row.occurrenceCycleEndDate
    && row.occurrenceIndexEvidence !== null && row.keeperBaselineVersion !== null
    && row.auditMetadataVersion !== null) {
    const globalBenefit = definitionForRuntime(benefit);
    const globalProduct: GlobalCardDefinition = {
      id: product.id,
      catalogKey: product.catalogKey ?? '',
      name: product.name,
      issuer: product.issuer,
      productKey: product.productKey,
      retiredAt: product.retiredAt,
      benefits: [globalBenefit],
    };
    const state = classifyGlobalBenefitCategoryRepairAuthority({
      sourceBenefitId: row.repairLegacyBenefitId,
      ledger: {
        id: row.ledgerId,
        legacyBenefitId: row.ledgerLegacyBenefitId,
        userId: row.ledgerUserId,
        creditCardId: row.ledgerCreditCardId,
        predefinedCardId: row.ledgerPredefinedCardId,
        predefinedBenefitId: row.ledgerPredefinedBenefitId,
        classification: row.ledgerClassification ?? '',
        phase: row.ledgerPhase ?? '',
        destinationFingerprint: row.ledgerDestinationFingerprint,
      },
      repair: {
        id: row.repairId,
        legacyBenefitId: row.repairLegacyBenefitId,
        catalogMigrationLedgerId: row.repairLedgerId,
        userId: row.repairUserId,
        creditCardId: row.repairCreditCardId,
        predefinedCardId: row.repairPredefinedCardId,
        predefinedBenefitId: row.repairPredefinedBenefitId,
        targetPredefinedCardCatalogKey: row.targetCardCatalogKey,
        targetPredefinedBenefitCatalogKey: row.targetBenefitCatalogKey,
        definitionFingerprint: row.definitionFingerprint,
        evidenceVersion: row.evidenceVersion,
        phase: row.repairPhase,
        rolledBackAt: row.repairRolledBackAt,
      },
      card: { id: card.id, userId: card.userId, predefinedCardId: product.id },
      product: globalProduct,
      benefit: globalBenefit,
      status: {
        id: row.statusId,
        benefitId: row.statusBenefitId,
        creditCardId: row.statusCreditCardId,
        predefinedBenefitId: row.statusPredefinedBenefitId,
        userId: row.statusUserId,
        cycleStartDate: row.cycleStartDate,
        cycleEndDate: row.cycleEndDate,
        occurrenceIndex: row.occurrenceIndex,
      },
      occurrence: {
        repairId: row.occurrenceRepairId,
        userId: row.occurrenceUserId,
        creditCardId: row.occurrenceCreditCardId,
        predefinedBenefitId: row.occurrencePredefinedBenefitId,
        targetPredefinedBenefitCatalogKey: row.occurrenceTargetBenefitCatalogKey,
        action: row.occurrenceAction,
        keeperSource: row.occurrenceKeeperSource,
        keeperStatusId: row.occurrenceKeeperStatusId,
        cycleStartDate: row.occurrenceCycleStartDate,
        cycleEndDate: row.occurrenceCycleEndDate,
        occurrenceIndex: row.occurrenceIndexEvidence,
        keeperBaselineVersion: row.keeperBaselineVersion,
        removedStatusPreimageVersion: row.removedStatusPreimageVersion,
        repairAddedAuditMetadataVersion: row.auditMetadataVersion,
      },
    });
    if (state === 'APPLIED_VALID') {
      return {
        kind: 'ACTIVE_CATEGORY_REPAIR',
        repairId: row.repairId,
        repairEvidenceVersion: row.evidenceVersion,
        repairPostimageFingerprint: row.repairPostimageFingerprint,
        repairPlanFingerprint: row.repairPlanFingerprint,
        targetCardCatalogKey: row.targetCardCatalogKey,
        targetBenefitCatalogKey: row.targetBenefitCatalogKey,
        legacyBenefitId: row.repairLegacyBenefitId,
      };
    }
  }
  const strictBridge = row.statusBenefitId !== null
    && row.strictLegacyBenefitId === row.statusBenefitId
    && row.strictUserId === row.statusUserId
    && row.strictCreditCardId === row.statusCreditCardId
    && row.strictPredefinedCardId === product.id
    && row.strictPredefinedBenefitId === benefit.id
    && row.strictClassification === 'STANDARD'
    && row.strictPhase === 'BRIDGED';
  if (strictBridge || (row.statusBenefitId === null && row.repairId === null)) {
    return { kind: 'STRICT_STANDARD', legacyBenefitId: row.statusBenefitId };
  }
  return { kind: 'INVALID_RETAINED_BENEFIT' };
}

function sameAmexLegacyAuthority(
  current: AmexDestinationLegacyAuthority,
  expected: AmexDestinationLegacyAuthority | null | undefined,
): boolean {
  if (!expected || current.kind !== expected.kind) return false;
  if (current.kind === 'INVALID_RETAINED_BENEFIT') return false;
  if (current.kind === 'STRICT_STANDARD') {
    return expected.kind === 'STRICT_STANDARD'
      && current.legacyBenefitId === expected.legacyBenefitId;
  }
  return expected.kind === 'ACTIVE_CATEGORY_REPAIR'
    && current.repairId === expected.repairId
    && current.repairEvidenceVersion === expected.repairEvidenceVersion
    && current.repairPostimageFingerprint === expected.repairPostimageFingerprint
    && current.repairPlanFingerprint === expected.repairPlanFingerprint
    && current.targetCardCatalogKey === expected.targetCardCatalogKey
    && current.targetBenefitCatalogKey === expected.targetBenefitCatalogKey
    && current.legacyBenefitId === expected.legacyBenefitId;
}

async function loadTransactionalAmexLegacyAuthority(input: {
  transaction: SyncPrismaClient;
  userId: string;
  statusId: string;
  status: TransactionalDestinationStatus;
}): Promise<AmexDestinationLegacyAuthority | null> {
  const { transaction, userId, statusId, status } = input;
  if (!status.creditCard?.predefinedCard || !status.predefinedBenefit) return null;
  const rows = await transaction.$queryRaw<RawLegacyAuthorityRow[]>(Prisma.sql`
    SELECT
      bs."id" AS "statusId",
      bs."benefitId" AS "statusBenefitId",
      bs."creditCardId" AS "statusCreditCardId",
      bs."predefinedBenefitId" AS "statusPredefinedBenefitId",
      bs."userId" AS "statusUserId",
      bs."cycleStartDate",
      bs."cycleEndDate",
      bs."occurrenceIndex",
      strict_ledger."legacyBenefitId" AS "strictLegacyBenefitId",
      strict_ledger."userId" AS "strictUserId",
      strict_ledger."creditCardId" AS "strictCreditCardId",
      strict_ledger."predefinedCardId" AS "strictPredefinedCardId",
      strict_ledger."predefinedBenefitId" AS "strictPredefinedBenefitId",
      strict_ledger."classification"::text AS "strictClassification",
      strict_ledger."phase"::text AS "strictPhase",
      repair."id" AS "repairId",
      repair."legacyBenefitId" AS "repairLegacyBenefitId",
      repair."catalogMigrationLedgerId" AS "repairLedgerId",
      repair."userId" AS "repairUserId",
      repair."creditCardId" AS "repairCreditCardId",
      repair."predefinedCardId" AS "repairPredefinedCardId",
      repair."predefinedBenefitId" AS "repairPredefinedBenefitId",
      repair."targetPredefinedCardCatalogKey" AS "targetCardCatalogKey",
      repair."targetPredefinedBenefitCatalogKey" AS "targetBenefitCatalogKey",
      repair."definitionFingerprint",
      repair."planFingerprint" AS "repairPlanFingerprint",
      repair."postimageFingerprint" AS "repairPostimageFingerprint",
      repair."evidenceVersion",
      repair."phase"::text AS "repairPhase",
      repair."rolledBackAt" AS "repairRolledBackAt",
      repair_ledger."id" AS "ledgerId",
      repair_ledger."legacyBenefitId" AS "ledgerLegacyBenefitId",
      repair_ledger."userId" AS "ledgerUserId",
      repair_ledger."creditCardId" AS "ledgerCreditCardId",
      repair_ledger."predefinedCardId" AS "ledgerPredefinedCardId",
      repair_ledger."predefinedBenefitId" AS "ledgerPredefinedBenefitId",
      repair_ledger."classification"::text AS "ledgerClassification",
      repair_ledger."phase"::text AS "ledgerPhase",
      repair_ledger."destinationFingerprint" AS "ledgerDestinationFingerprint",
      occurrence."repairId" AS "occurrenceRepairId",
      occurrence."userId" AS "occurrenceUserId",
      occurrence."creditCardId" AS "occurrenceCreditCardId",
      occurrence."predefinedBenefitId" AS "occurrencePredefinedBenefitId",
      occurrence."targetPredefinedBenefitCatalogKey" AS "occurrenceTargetBenefitCatalogKey",
      occurrence."action"::text AS "occurrenceAction",
      occurrence."keeperSource"::text AS "occurrenceKeeperSource",
      occurrence."keeperStatusId" AS "occurrenceKeeperStatusId",
      occurrence."cycleStartDate" AS "occurrenceCycleStartDate",
      occurrence."cycleEndDate" AS "occurrenceCycleEndDate",
      occurrence."occurrenceIndex" AS "occurrenceIndexEvidence",
      occurrence."keeperBaselineVersion",
      occurrence."removedStatusPreimageVersion",
      occurrence."repairAddedAuditMetadataVersion" AS "auditMetadataVersion"
    FROM "BenefitStatus" bs
    LEFT JOIN "CatalogMigrationLedger" strict_ledger
      ON strict_ledger."legacyBenefitId" = bs."benefitId"
    LEFT JOIN "GlobalBenefitCategoryRepairOccurrence" occurrence
      ON occurrence."keeperStatusId" = bs."id"
    LEFT JOIN "GlobalBenefitCategoryRepair" repair ON repair."id" = occurrence."repairId"
    LEFT JOIN "CatalogMigrationLedger" repair_ledger
      ON repair_ledger."id" = repair."catalogMigrationLedgerId"
    WHERE bs."id" = ${statusId} AND bs."userId" = ${userId}
  `);
  if (rows.length !== 1) return null;
  return classifyLoadedAmexLegacyAuthority({
    row: rows[0],
    card: status.creditCard,
    product: status.creditCard.predefinedCard,
    benefit: status.predefinedBenefit,
  });
}

export interface IssuerSyncPersistencePolicy {
  readonly source: "AMEX" | "CHASE";
  readonly contractVersion: string;
  readonly issuerName: string;
  readonly endingDigitsPattern: RegExp;
  readonly requireExactSourcePeriodDates: boolean;
  readonly requireStoredProviderKeys: boolean;
  verifyDefinitionAuthority(input: {
    product: DestinationPredefinedCardSnapshot;
    benefit: DestinationPredefinedBenefitSnapshot;
    row: AmexSyncPlanRow;
  }): boolean;
}

const DEFAULT_AMEX_PERSISTENCE_POLICY: IssuerSyncPersistencePolicy = {
  source: "AMEX",
  contractVersion: "amex-benefits/3",
  issuerName: "American Express",
  endingDigitsPattern: /^\d{5}$/,
  requireExactSourcePeriodDates: true,
  requireStoredProviderKeys: true,
  verifyDefinitionAuthority({ product, benefit, row }) {
    const sourceIdentity = resolveAmexGlobalDefinitionAuthority({
      product,
      benefit,
      sourceCreditKey: row.sourceCreditKey,
    });
    return Boolean(
      sourceIdentity
      && amexDestinationDefinitionFingerprint({ product, benefit, sourceIdentity }) === row.destinationDefinitionFingerprint,
    );
  },
};

export async function loadIssuerSyncDestinationContext(
  userId: string,
  source: "AMEX" | "CHASE",
  injectedClient?: SyncPrismaClient,
): Promise<AmexSyncDestinationContext> {
  // The optional client is a server-internal test/operator seam. Request DTOs and
  // service entry points never accept or forward a database selection.
  const db = injectedClient ?? client();
  const cardsRequest = db.creditCard.findMany({
      where: { userId },
      select: {
        id: true,
        userId: true,
        name: true,
        nickname: true,
        issuer: true,
        lastFourDigits: true,
        lifecycleStatus: true,
        predefinedCard: {
          select: {
            id: true,
            catalogKey: true,
            name: true,
            issuer: true,
            productKey: true,
            retiredAt: true,
            benefits: {
              select: {
                id: true,
                catalogKey: true,
                predefinedCardId: true,
                category: true,
                description: true,
                percentage: true,
                maxAmount: true,
                frequency: true,
                cycleAlignment: true,
                fixedCycleDurationMonths: true,
                fixedCycleStartMonth: true,
                occurrencesInCycle: true,
                productKey: true,
                creditFamilyKey: true,
                periodKey: true,
                retiredAt: true,
                benefitStatuses: {
                  where: { userId },
                  select: {
                    id: true,
                    benefitId: true,
                    creditCardId: true,
                    predefinedBenefitId: true,
                    userId: true,
                    cycleStartDate: true,
                    cycleEndDate: true,
                    occurrenceIndex: true,
                    usedAmount: true,
                    isCompleted: true,
                    completedAt: true,
                    isNotUsable: true,
                    updatedAt: true,
                    sourceProvenance: {
                      where: { source },
                      take: 1,
                      select: {
                        observedAt: true,
                        sourceObservationIdentity: true,
                        sourceObservationDigest: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  const authorityRequest = db.$queryRaw<RawLegacyAuthorityRow[]>(Prisma.sql`
    SELECT
      bs."id" AS "statusId",
      bs."benefitId" AS "statusBenefitId",
      bs."creditCardId" AS "statusCreditCardId",
      bs."predefinedBenefitId" AS "statusPredefinedBenefitId",
      bs."userId" AS "statusUserId",
      bs."cycleStartDate",
      bs."cycleEndDate",
      bs."occurrenceIndex",
      strict_ledger."legacyBenefitId" AS "strictLegacyBenefitId",
      strict_ledger."userId" AS "strictUserId",
      strict_ledger."creditCardId" AS "strictCreditCardId",
      strict_ledger."predefinedCardId" AS "strictPredefinedCardId",
      strict_ledger."predefinedBenefitId" AS "strictPredefinedBenefitId",
      strict_ledger."classification"::text AS "strictClassification",
      strict_ledger."phase"::text AS "strictPhase",
      repair."id" AS "repairId",
      repair."legacyBenefitId" AS "repairLegacyBenefitId",
      repair."catalogMigrationLedgerId" AS "repairLedgerId",
      repair."userId" AS "repairUserId",
      repair."creditCardId" AS "repairCreditCardId",
      repair."predefinedCardId" AS "repairPredefinedCardId",
      repair."predefinedBenefitId" AS "repairPredefinedBenefitId",
      repair."targetPredefinedCardCatalogKey" AS "targetCardCatalogKey",
      repair."targetPredefinedBenefitCatalogKey" AS "targetBenefitCatalogKey",
      repair."definitionFingerprint",
      repair."planFingerprint" AS "repairPlanFingerprint",
      repair."postimageFingerprint" AS "repairPostimageFingerprint",
      repair."evidenceVersion",
      repair."phase"::text AS "repairPhase",
      repair."rolledBackAt" AS "repairRolledBackAt",
      repair_ledger."id" AS "ledgerId",
      repair_ledger."legacyBenefitId" AS "ledgerLegacyBenefitId",
      repair_ledger."userId" AS "ledgerUserId",
      repair_ledger."creditCardId" AS "ledgerCreditCardId",
      repair_ledger."predefinedCardId" AS "ledgerPredefinedCardId",
      repair_ledger."predefinedBenefitId" AS "ledgerPredefinedBenefitId",
      repair_ledger."classification"::text AS "ledgerClassification",
      repair_ledger."phase"::text AS "ledgerPhase",
      repair_ledger."destinationFingerprint" AS "ledgerDestinationFingerprint",
      occurrence."repairId" AS "occurrenceRepairId",
      occurrence."userId" AS "occurrenceUserId",
      occurrence."creditCardId" AS "occurrenceCreditCardId",
      occurrence."predefinedBenefitId" AS "occurrencePredefinedBenefitId",
      occurrence."targetPredefinedBenefitCatalogKey" AS "occurrenceTargetBenefitCatalogKey",
      occurrence."action"::text AS "occurrenceAction",
      occurrence."keeperSource"::text AS "occurrenceKeeperSource",
      occurrence."keeperStatusId" AS "occurrenceKeeperStatusId",
      occurrence."cycleStartDate" AS "occurrenceCycleStartDate",
      occurrence."cycleEndDate" AS "occurrenceCycleEndDate",
      occurrence."occurrenceIndex" AS "occurrenceIndexEvidence",
      occurrence."keeperBaselineVersion",
      occurrence."removedStatusPreimageVersion",
      occurrence."repairAddedAuditMetadataVersion" AS "auditMetadataVersion"
    FROM "BenefitStatus" bs
    LEFT JOIN "CatalogMigrationLedger" strict_ledger
      ON strict_ledger."legacyBenefitId" = bs."benefitId"
    LEFT JOIN "GlobalBenefitCategoryRepairOccurrence" occurrence
      ON occurrence."keeperStatusId" = bs."id"
    LEFT JOIN "GlobalBenefitCategoryRepair" repair ON repair."id" = occurrence."repairId"
    LEFT JOIN "CatalogMigrationLedger" repair_ledger
      ON repair_ledger."id" = repair."catalogMigrationLedgerId"
    WHERE bs."userId" = ${userId}
      AND bs."predefinedBenefitId" IS NOT NULL
    ORDER BY bs."id"
  `);
  const [rawCards, authorityRows] = await Promise.all([cardsRequest, authorityRequest]);
  const authorityByStatus = new Map(authorityRows.map((row) => [row.statusId, row]));
  const cards = rawCards as unknown as RawDestinationCard[];
  for (const card of cards) {
    const product = card.predefinedCard;
    if (!product) continue;
    for (const benefit of product.benefits) {
      for (const status of benefit.benefitStatuses) {
        const authorityRow = authorityByStatus.get(status.id);
        status.legacyAuthority = authorityRow
          ? classifyLoadedAmexLegacyAuthority({ row: authorityRow, card, product, benefit })
          : { kind: 'INVALID_RETAINED_BENEFIT' };
      }
    }
  }
  return {
    cards: cards.map((card) => ({
      id: card.id,
      userId: card.userId,
      displayName: card.nickname ? `${card.nickname} (${card.name})` : card.name,
      issuer: card.issuer,
      lastFourDigits: card.lastFourDigits,
      lifecycleStatus: card.lifecycleStatus,
      predefinedCard: card.predefinedCard ? {
        ...card.predefinedCard,
        benefits: card.predefinedCard.benefits.map((benefit) => ({
          ...benefit,
          statuses: benefit.benefitStatuses
            .filter((status) => status.creditCardId === card.id)
            .map((status) => ({
              ...status,
              provenance: status.sourceProvenance[0] ?? null,
            })),
        })),
      } : null,
    })),
  };
}

export async function loadAmexSyncDestinationContext(
  userId: string,
  injectedClient?: SyncPrismaClient,
): Promise<AmexSyncDestinationContext> {
  return loadIssuerSyncDestinationContext(userId, "AMEX", injectedClient);
}

export const AMEX_SYNC_ATTEMPT_LEASE_MS = 60_000;

export interface StoredAttemptResult {
  id: string;
  state: "PROCESSING" | "COMPLETED" | "PARTIAL_FAILED";
  confirmedAt: Date;
  rowAudits: StoredRowResult[];
}

export interface StoredRowResult {
  sourceRowIdentity: string;
  disposition: "UPDATED" | "UNCHANGED" | "SKIPPED" | "FAILED";
  reasonCode: string;
  destinationCardId: string | null;
  beforeUsedAmount: number | null;
  beforeIsCompleted: boolean | null;
  beforeCompletedAt: Date | string | null;
  beforeIsNotUsable: boolean | null;
  afterUsedAmount: number | null;
  afterIsCompleted: boolean | null;
  afterCompletedAt: Date | string | null;
  afterIsNotUsable: boolean | null;
}

const storedRowResultSelect = {
  sourceRowIdentity: true,
  disposition: true,
  reasonCode: true,
  destinationCardId: true,
  beforeUsedAmount: true,
  beforeIsCompleted: true,
  beforeCompletedAt: true,
  beforeIsNotUsable: true,
  afterUsedAmount: true,
  afterIsCompleted: true,
  afterCompletedAt: true,
  afterIsNotUsable: true,
} as const;

export async function findAmexSyncAttempt(userId: string, idempotencyKey: string): Promise<StoredAttemptResult | null> {
  return client().amexSyncAttempt.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey } },
    select: {
      id: true,
      state: true,
      confirmedAt: true,
      rowAudits: { select: storedRowResultSelect },
    },
  }) as Promise<StoredAttemptResult | null>;
}

export async function claimAmexSyncAttempt(input: {
  attemptId: string;
  userId: string;
  now: Date;
  leaseDurationMs?: number;
}): Promise<boolean> {
  const staleBefore = new Date(input.now.getTime() - (input.leaseDurationMs ?? AMEX_SYNC_ATTEMPT_LEASE_MS));
  const updated = await client().amexSyncAttempt.updateMany({
    where: {
      id: input.attemptId,
      userId: input.userId,
      OR: [
        { state: "PARTIAL_FAILED" },
        { state: "PROCESSING", confirmedAt: { lte: staleBefore } },
      ],
    },
    data: {
      state: "PROCESSING",
      confirmedAt: input.now,
      completedAt: null,
    },
  });
  return updated.count === 1;
}

export async function createAmexSyncAttempt(input: {
  userId: string;
  idempotencyKey: string;
  envelopeDigest: string;
  confirmedAt: Date;
  expiresAt: Date;
}): Promise<{ id: string }> {
  return client().amexSyncAttempt.create({
    data: {
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      envelopeDigest: input.envelopeDigest,
      mode: "WRITE",
      state: "PROCESSING",
      confirmedAt: input.confirmedAt,
      expiresAt: input.expiresAt,
    },
    select: { id: true },
  }) as Promise<{ id: string }>;
}

function auditSnapshot(prefix: "before" | "after", state: StatusStateProjection | null): Record<string, unknown> {
  const label = (field: string): string => `${prefix}${field}`;
  return {
    [label("UsedAmount")]: state?.usedAmount ?? null,
    [label("IsCompleted")]: state?.isCompleted ?? null,
    [label("CompletedAt")]: state?.completedAt ? new Date(state.completedAt) : null,
    [label("IsNotUsable")]: state?.isNotUsable ?? null,
  };
}

function auditData(
  attemptId: string,
  row: AmexSyncPlanRow,
  disposition: string,
  reasonCode: string,
  contractVersion = "amex-benefits/3",
): Record<string, unknown> {
  return {
    attemptId,
    sourceRowIdentity: row.sourceRowIdentity,
    sourceObservationIdentity: row.sourceObservationIdentity,
    observedAt: new Date(row.observedAt),
    contractVersion,
    parserVersion: row.parserVersion,
    disposition,
    reasonCode,
    destinationCardId: row.destinationCardId,
    destinationBenefitId: row.destinationBenefitId,
    destinationPredefinedBenefitId: row.destinationPredefinedBenefitId,
    destinationDefinitionFingerprint: row.destinationDefinitionFingerprint,
    destinationStatusId: row.destinationStatusId,
    ...auditSnapshot("before", row.before),
    ...auditSnapshot("after", row.after),
  };
}

function storedResultFromPlan(
  row: AmexSyncPlanRow,
  disposition: StoredRowResult["disposition"],
  reasonCode: string,
): StoredRowResult {
  return {
    sourceRowIdentity: row.sourceRowIdentity,
    disposition,
    reasonCode,
    destinationCardId: row.destinationCardId,
    beforeUsedAmount: row.before?.usedAmount ?? null,
    beforeIsCompleted: row.before?.isCompleted ?? null,
    beforeCompletedAt: row.before?.completedAt ?? null,
    beforeIsNotUsable: row.before?.isNotUsable ?? null,
    afterUsedAmount: row.after?.usedAmount ?? null,
    afterIsCompleted: row.after?.isCompleted ?? null,
    afterCompletedAt: row.after?.completedAt ?? null,
    afterIsNotUsable: row.after?.isNotUsable ?? null,
  };
}

export async function recordNonAppliedAmexSyncRow(
  attemptId: string,
  row: AmexSyncPlanRow,
  policy: IssuerSyncPersistencePolicy = DEFAULT_AMEX_PERSISTENCE_POLICY,
): Promise<StoredRowResult> {
  const disposition = row.disposition === "unchanged" ? "UNCHANGED" : "SKIPPED";
  const successfulAudit = auditData(attemptId, row, disposition, row.reason, policy.contractVersion);
  return client().$transaction(async (transaction) => {
    const existingAudit = await transaction.amexSyncRowAudit.findUnique({
      where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
      select: storedRowResultSelect,
    }) as StoredRowResult | null;
    if (existingAudit && existingAudit.disposition !== "FAILED") return existingAudit;

    if (existingAudit) {
      await transaction.amexSyncRowAudit.update({
        where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
        data: successfulAudit,
      });
    } else {
      await transaction.amexSyncRowAudit.create({ data: successfulAudit });
    }
    return storedResultFromPlan(row, disposition, row.reason);
  }, { isolationLevel: "Serializable" });
}

function provenanceUpsertArgs(
  attemptId: string,
  row: AmexSyncPlanRow,
  policy: IssuerSyncPersistencePolicy = DEFAULT_AMEX_PERSISTENCE_POLICY,
): { where: Record<string, unknown>; create: Record<string, unknown>; update: Record<string, unknown> } {
  if (!row.destinationStatusId || !row.periodKey) {
    throw new Error("A provenance-bearing sync row is incomplete.");
  }
  const observation = {
    sourceObservationIdentity: row.sourceObservationIdentity,
    sourceObservationDigest: row.sourceObservationDigest,
    observedAt: new Date(row.observedAt),
    contractVersion: policy.contractVersion,
    parserVersion: row.parserVersion,
    productKey: row.productKey,
    creditFamilyKey: row.creditFamilyKey,
    periodKey: row.periodKey,
    attemptId,
  };
  return {
    where: {
      benefitStatusId_source: {
        benefitStatusId: row.destinationStatusId,
        source: policy.source,
      },
    },
    create: {
      benefitStatusId: row.destinationStatusId,
      source: policy.source,
      ...observation,
    },
    update: {
      ...observation,
      appliedAt: new Date(),
    },
  };
}

interface TransactionalDestinationStatus {
  benefitId: string | null;
  creditCardId: string | null;
  predefinedBenefitId: string | null;
  userId: string;
  usedAmount: number;
  isCompleted: boolean;
  completedAt: Date | null;
  isNotUsable: boolean;
  cycleStartDate: Date;
  cycleEndDate: Date;
  occurrenceIndex: number;
  creditCard: {
    id: string;
    userId: string;
    issuer: string;
    lastFourDigits: string | null;
    lifecycleStatus: "ACTIVE" | "CLOSED" | "PRODUCT_CHANGED";
    predefinedCardId: string | null;
    predefinedCard: Omit<DestinationPredefinedCardSnapshot, "benefits"> | null;
  } | null;
  predefinedBenefit: Omit<DestinationPredefinedBenefitSnapshot, "statuses"> & {
    predefinedCard: Omit<DestinationPredefinedCardSnapshot, "benefits">;
  } | null;
}

function stateMatchesProjection(
  status: TransactionalDestinationStatus | null,
  userId: string,
  expected: StatusStateProjection,
): boolean {
  return Boolean(status
    && status.userId === userId
    && status.usedAmount === expected.usedAmount
    && status.isCompleted === expected.isCompleted
    && (status.completedAt?.toISOString() ?? null) === expected.completedAt
    && status.isNotUsable === expected.isNotUsable);
}

async function assertAmexProvenanceCanAdvance(
  transaction: SyncPrismaClient,
  row: AmexSyncPlanRow,
  source: "AMEX" | "CHASE" = "AMEX",
): Promise<void> {
  if (!row.destinationStatusId) throw new Error("conflict_repreview_required");
  const currentProvenance = await transaction.benefitStatusSourceProvenance.findUnique({
    where: {
      benefitStatusId_source: {
        benefitStatusId: row.destinationStatusId,
        source,
      },
    },
    select: {
      observedAt: true,
      sourceObservationIdentity: true,
      sourceObservationDigest: true,
    },
  }) as { observedAt: Date; sourceObservationIdentity: string; sourceObservationDigest: string } | null;
  const expected = row.beforeProvenance;
  if ((currentProvenance === null) !== (expected === null)
    || (currentProvenance && expected
      && (currentProvenance.observedAt.toISOString() !== expected.observedAt
        || currentProvenance.sourceObservationIdentity !== expected.sourceObservationIdentity
        || currentProvenance.sourceObservationDigest !== expected.sourceObservationDigest))) {
    throw new Error("conflict_repreview_required");
  }
  const observedAt = new Date(row.observedAt);
  if (currentProvenance
    && (currentProvenance.observedAt.getTime() > observedAt.getTime()
      || (currentProvenance.observedAt.getTime() === observedAt.getTime()
        && currentProvenance.sourceObservationDigest !== row.sourceObservationDigest))) {
    throw new Error("conflict_repreview_required");
  }
}

async function loadAuthorizedDestinationStatus(
  transaction: SyncPrismaClient,
  userId: string,
  row: AmexSyncPlanRow,
  policy: IssuerSyncPersistencePolicy = DEFAULT_AMEX_PERSISTENCE_POLICY,
): Promise<TransactionalDestinationStatus | null> {
  if (!row.destinationStatusId
    || !row.destinationPredefinedCardId
    || !row.destinationProductCatalogKey
    || !row.destinationPredefinedBenefitId
    || !row.destinationBenefitCatalogKey
    || !row.destinationDefinitionFingerprint
    || !row.destinationLegacyAuthority
    || row.destinationLegacyAuthority.kind === 'INVALID_RETAINED_BENEFIT'
    || !row.destinationCardId
    || row.destinationOccurrenceIndex === null
    || !row.periodKey
    || !row.sourcePeriodStartDate
    || !row.sourcePeriodEndDate
    || !row.destinationCycleStartInstant
    || !row.destinationCycleEndInstant) return null;

  const status = await transaction.benefitStatus.findUnique({
    where: { id: row.destinationStatusId },
    select: {
      benefitId: true,
      creditCardId: true,
      predefinedBenefitId: true,
      userId: true,
      usedAmount: true,
      isCompleted: true,
      completedAt: true,
      isNotUsable: true,
      cycleStartDate: true,
      cycleEndDate: true,
      occurrenceIndex: true,
      creditCard: {
        select: {
          id: true,
          userId: true,
          issuer: true,
          lastFourDigits: true,
          lifecycleStatus: true,
          predefinedCardId: true,
          predefinedCard: {
            select: {
              id: true,
              catalogKey: true,
              name: true,
              issuer: true,
              productKey: true,
              retiredAt: true,
            },
          },
        },
      },
      predefinedBenefit: {
        select: {
          id: true,
          catalogKey: true,
          predefinedCardId: true,
          category: true,
          description: true,
          percentage: true,
          maxAmount: true,
          frequency: true,
          cycleAlignment: true,
          fixedCycleDurationMonths: true,
          fixedCycleStartMonth: true,
          occurrencesInCycle: true,
          productKey: true,
          creditFamilyKey: true,
          periodKey: true,
          retiredAt: true,
          predefinedCard: {
            select: {
              id: true,
              catalogKey: true,
              name: true,
              issuer: true,
              productKey: true,
              retiredAt: true,
            },
          },
        },
      },
    },
  }) as TransactionalDestinationStatus | null;
  if (!status
    || status.userId !== userId
    || status.occurrenceIndex !== row.destinationOccurrenceIndex
    || status.cycleStartDate.toISOString() !== row.destinationCycleStartInstant
    || status.cycleEndDate.toISOString() !== row.destinationCycleEndInstant
    || (policy.requireExactSourcePeriodDates
      && (status.cycleStartDate.toISOString().slice(0, 10) !== row.sourcePeriodStartDate
        || status.cycleEndDate.toISOString().slice(0, 10) !== row.sourcePeriodEndDate))
    || status.creditCardId !== row.destinationCardId
    || status.predefinedBenefitId !== row.destinationPredefinedBenefitId
    || status.benefitId !== row.destinationBenefitId
    || !status.creditCard
    || status.creditCard.id !== row.destinationCardId
    || status.creditCard.userId !== userId
    || status.creditCard.issuer !== policy.issuerName
    || status.creditCard.lifecycleStatus !== "ACTIVE"
    || status.creditCard.predefinedCardId !== row.destinationPredefinedCardId
    || !policy.endingDigitsPattern.test(status.creditCard.lastFourDigits ?? "")
    || status.creditCard.lastFourDigits !== row.sourceEndingDigits
    || !status.creditCard.predefinedCard
    || status.creditCard.predefinedCard.id !== row.destinationPredefinedCardId
    || status.creditCard.predefinedCard.catalogKey !== row.destinationProductCatalogKey
    || (policy.requireStoredProviderKeys && status.creditCard.predefinedCard.productKey !== row.productKey)
    || status.creditCard.predefinedCard.issuer !== policy.issuerName
    || !status.predefinedBenefit
    || status.predefinedBenefit.id !== row.destinationPredefinedBenefitId
    || status.predefinedBenefit.catalogKey !== row.destinationBenefitCatalogKey
    || status.predefinedBenefit.predefinedCardId !== row.destinationPredefinedCardId
    || status.predefinedBenefit.predefinedCard.id !== row.destinationPredefinedCardId
    || status.predefinedBenefit.predefinedCard.catalogKey !== row.destinationProductCatalogKey
    || (policy.requireStoredProviderKeys && (
      status.predefinedBenefit.productKey !== row.productKey
      || status.predefinedBenefit.creditFamilyKey !== row.creditFamilyKey
      || status.predefinedBenefit.periodKey !== row.periodKey
    ))) return null;

  const product: DestinationPredefinedCardSnapshot = {
    ...status.creditCard.predefinedCard,
    benefits: [],
  };
  const benefit: DestinationPredefinedBenefitSnapshot = {
    ...status.predefinedBenefit,
    statuses: [],
  };
  if (!policy.verifyDefinitionAuthority({ product, benefit, row })) {
    return null;
  }
  const currentLegacyAuthority = await loadTransactionalAmexLegacyAuthority({
    transaction,
    userId,
    statusId: row.destinationStatusId,
    status,
  });
  if (!currentLegacyAuthority
    || !sameAmexLegacyAuthority(currentLegacyAuthority, row.destinationLegacyAuthority)) {
    return null;
  }
  return status;
}

/**
 * Advances replay-defense provenance for a newer observation whose destination
 * values are already current. The serializable transaction prevents a
 * concurrent status edit from being acknowledged as observed.
 */
export async function recordCurrentAmexSyncRow(input: {
  attemptId: string;
  userId: string;
  row: AmexSyncPlanRow;
  policy?: IssuerSyncPersistencePolicy;
}): Promise<StoredRowResult> {
  const { attemptId, userId, row, policy = DEFAULT_AMEX_PERSISTENCE_POLICY } = input;
  if (row.disposition !== "unchanged"
    || row.reason !== "already_current"
    || !row.destinationStatusId
    || !row.destinationPredefinedBenefitId
    || !row.destinationDefinitionFingerprint
    || !row.destinationCardId
    || row.destinationOccurrenceIndex === null
    || !row.before
    || !row.after
    || !row.periodKey
    || !row.sourcePeriodStartDate
    || !row.sourcePeriodEndDate) {
    throw new Error("A current sync row is incomplete.");
  }

  const before = row.before;
  return client().$transaction(async (transaction) => {
    const existingAudit = await transaction.amexSyncRowAudit.findUnique({
      where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
      select: storedRowResultSelect,
    }) as StoredRowResult | null;
    if (existingAudit && existingAudit.disposition !== "FAILED") return existingAudit;

    const currentStatus = await loadAuthorizedDestinationStatus(transaction, userId, row, policy);
    if (!stateMatchesProjection(currentStatus, userId, before)) {
      throw new Error("conflict_repreview_required");
    }

    await assertAmexProvenanceCanAdvance(transaction, row, policy.source);

    await transaction.benefitStatusSourceProvenance.upsert(
      provenanceUpsertArgs(attemptId, row, policy),
    );
    const successfulAudit = auditData(attemptId, row, "UNCHANGED", row.reason, policy.contractVersion);
    if (existingAudit) {
      await transaction.amexSyncRowAudit.update({
        where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
        data: successfulAudit,
      });
    } else {
      await transaction.amexSyncRowAudit.create({ data: successfulAudit });
    }
    return storedResultFromPlan(row, "UNCHANGED", row.reason);
  }, { isolationLevel: "Serializable" });
}

export async function applyAmexSyncRow(input: {
  attemptId: string;
  userId: string;
  row: AmexSyncPlanRow;
  policy?: IssuerSyncPersistencePolicy;
}): Promise<StoredRowResult> {
  const { attemptId, userId, row, policy = DEFAULT_AMEX_PERSISTENCE_POLICY } = input;
  if (!row.destinationStatusId
    || !row.destinationCardId
    || !row.destinationPredefinedBenefitId
    || !row.destinationDefinitionFingerprint
    || row.destinationOccurrenceIndex === null
    || !row.before
    || !row.after
    || !row.periodKey
    || !row.sourcePeriodStartDate
    || !row.sourcePeriodEndDate) {
    throw new Error("An applied sync row is incomplete.");
  }
  const before = row.before;
  const after = row.after;
  return client().$transaction(async (transaction) => {
    const existingAudit = await transaction.amexSyncRowAudit.findUnique({
      where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
      select: storedRowResultSelect,
    }) as StoredRowResult | null;
    if (existingAudit && existingAudit.disposition !== "FAILED") return existingAudit;

    const currentStatus = await loadAuthorizedDestinationStatus(transaction, userId, row, policy);
    if (!currentStatus || !stateMatchesProjection(currentStatus, userId, before)) {
      throw new Error("conflict_repreview_required");
    }
    await assertAmexProvenanceCanAdvance(transaction, row, policy.source);

    const update = await transaction.benefitStatus.updateMany({
      where: {
        id: row.destinationStatusId,
        userId,
        benefitId: row.destinationBenefitId,
        creditCardId: row.destinationCardId,
        predefinedBenefitId: row.destinationPredefinedBenefitId,
        cycleStartDate: currentStatus.cycleStartDate,
        cycleEndDate: currentStatus.cycleEndDate,
        occurrenceIndex: row.destinationOccurrenceIndex,
        usedAmount: before.usedAmount,
        isCompleted: before.isCompleted,
        completedAt: before.completedAt ? new Date(before.completedAt) : null,
        isNotUsable: before.isNotUsable,
      },
      data: {
        usedAmount: after.usedAmount,
        isCompleted: after.isCompleted,
        completedAt: after.completedAt ? new Date(after.completedAt) : null,
        // An applied AMEX Sync Confirmation is user-approved state; stamping it
        // USER keeps tracking-mode changes from ever undoing it.
        claimSource: "USER",
      },
    });
    if (update.count !== 1) throw new Error("conflict_repreview_required");

    await transaction.benefitStatusSourceProvenance.upsert(
      provenanceUpsertArgs(attemptId, row, policy),
    );
    const successfulAudit = auditData(attemptId, row, "UPDATED", row.reason, policy.contractVersion);
    if (existingAudit) {
      await transaction.amexSyncRowAudit.update({
        where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
        data: successfulAudit,
      });
    } else {
      await transaction.amexSyncRowAudit.create({ data: successfulAudit });
    }
    return storedResultFromPlan(row, "UPDATED", row.reason);
  }, { isolationLevel: "Serializable" });
}

export async function applyAmexSyncGroup(input: {
  attemptId: string;
  userId: string;
  rows: AmexSyncPlanRow[];
  policy?: IssuerSyncPersistencePolicy;
}): Promise<StoredRowResult[]> {
  const { attemptId, userId, rows, policy = DEFAULT_AMEX_PERSISTENCE_POLICY } = input;
  if (rows.length < 2
    || new Set(rows.map((row) => row.atomicGroupIdentity)).size !== 1
    || rows.some((row) => (row.disposition !== "proposed"
      && !(row.disposition === "unchanged" && row.reason === "already_current"))
      || !row.destinationStatusId
      || !row.destinationCardId
      || !row.destinationPredefinedBenefitId
      || !row.destinationDefinitionFingerprint
      || row.destinationOccurrenceIndex === null
      || !row.before
      || !row.after
      || !row.periodKey
      || !row.sourcePeriodStartDate
      || !row.sourcePeriodEndDate)) {
    throw new Error("An applied sync group is incomplete.");
  }

  return client().$transaction(async (transaction) => {
    const existingAudits: Array<StoredRowResult | null> = [];
    for (const row of rows) {
      existingAudits.push(await transaction.amexSyncRowAudit.findUnique({
        where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
        select: storedRowResultSelect,
      }) as StoredRowResult | null);
    }
    const successfulExisting = existingAudits.filter((audit) => audit && audit.disposition !== "FAILED") as StoredRowResult[];
    if (successfulExisting.length) {
      if (successfulExisting.length === rows.length) return successfulExisting;
      throw new Error("conflict_repreview_required");
    }

    const currentStatuses: TransactionalDestinationStatus[] = [];
    for (const row of rows) {
      const currentStatus = await loadAuthorizedDestinationStatus(transaction, userId, row, policy);
      if (!currentStatus || !stateMatchesProjection(currentStatus, userId, row.before!)) {
        throw new Error("conflict_repreview_required");
      }
      currentStatuses.push(currentStatus);
      await assertAmexProvenanceCanAdvance(transaction, row, policy.source);
    }

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (row.disposition !== "proposed") continue;
      const before = row.before!;
      const after = row.after!;
      const currentStatus = currentStatuses[index];
      const update = await transaction.benefitStatus.updateMany({
        where: {
          id: row.destinationStatusId,
          userId,
          benefitId: row.destinationBenefitId,
          creditCardId: row.destinationCardId,
          predefinedBenefitId: row.destinationPredefinedBenefitId,
          cycleStartDate: currentStatus.cycleStartDate,
          cycleEndDate: currentStatus.cycleEndDate,
          occurrenceIndex: row.destinationOccurrenceIndex,
          usedAmount: before.usedAmount,
          isCompleted: before.isCompleted,
          completedAt: before.completedAt ? new Date(before.completedAt) : null,
          isNotUsable: before.isNotUsable,
        },
        data: {
          usedAmount: after.usedAmount,
          isCompleted: after.isCompleted,
          completedAt: after.completedAt ? new Date(after.completedAt) : null,
          // An applied AMEX Sync Confirmation is user-approved state; stamping
          // it USER keeps tracking-mode changes from ever undoing it.
          claimSource: "USER",
        },
      });
      if (update.count !== 1) throw new Error("conflict_repreview_required");
    }

    const results: StoredRowResult[] = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      await transaction.benefitStatusSourceProvenance.upsert(
        provenanceUpsertArgs(attemptId, row, policy),
      );
      const disposition = row.disposition === "proposed" ? "UPDATED" : "UNCHANGED";
      const data = auditData(attemptId, row, disposition, row.reason, policy.contractVersion);
      if (existingAudits[index]) {
        await transaction.amexSyncRowAudit.update({
          where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
          data,
        });
      } else {
        await transaction.amexSyncRowAudit.create({ data });
      }
      results.push(storedResultFromPlan(row, disposition, row.reason));
    }
    return results;
  }, { isolationLevel: "Serializable" });
}

export async function recordFailedAmexSyncRow(
  attemptId: string,
  row: AmexSyncPlanRow,
  reasonCode: "conflict_repreview_required" | "persistence_failed",
  policy: IssuerSyncPersistencePolicy = DEFAULT_AMEX_PERSISTENCE_POLICY,
): Promise<StoredRowResult> {
  return client().amexSyncRowAudit.upsert({
    where: { attemptId_sourceRowIdentity: { attemptId, sourceRowIdentity: row.sourceRowIdentity } },
    create: auditData(attemptId, row, "FAILED", reasonCode, policy.contractVersion),
    // Never downgrade a concurrently successful retry to FAILED.
    update: {},
    select: storedRowResultSelect,
  }) as Promise<StoredRowResult>;
}

export async function completeAmexSyncAttempt(
  attemptId: string,
  results: StoredRowResult[],
  now: Date,
  leaseConfirmedAt: Date = now,
): Promise<boolean> {
  const counts = { updatedCount: 0, unchangedCount: 0, skippedCount: 0, failedCount: 0 };
  results.forEach((result) => {
    if (result.disposition === "UPDATED") counts.updatedCount += 1;
    else if (result.disposition === "UNCHANGED") counts.unchangedCount += 1;
    else if (result.disposition === "SKIPPED") counts.skippedCount += 1;
    else counts.failedCount += 1;
  });
  const updated = await client().amexSyncAttempt.updateMany({
    where: {
      id: attemptId,
      state: "PROCESSING",
      confirmedAt: leaseConfirmedAt,
    },
    data: {
      ...counts,
      state: counts.failedCount ? "PARTIAL_FAILED" : "COMPLETED",
      completedAt: now,
    },
  });
  return updated.count === 1;
}

const AMEX_SYNC_AUDIT_RETENTION_DAYS = 90;
const AMEX_SYNC_AUDIT_RETENTION_BATCH_SIZE = 500;

export function amexSyncAuditRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - AMEX_SYNC_AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

export async function deleteExpiredAmexSyncRowAudits(cutoff: Date): Promise<number> {
  return client().$transaction(async (transaction) => {
    const expiredAudits = await transaction.amexSyncRowAudit.findMany({
      where: { createdAt: { lt: cutoff } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: AMEX_SYNC_AUDIT_RETENTION_BATCH_SIZE,
      select: { id: true },
    }) as Array<{ id: string }>;
    const auditResult = expiredAudits.length
      ? await transaction.amexSyncRowAudit.deleteMany({
        where: { id: { in: expiredAudits.map((audit) => audit.id) } },
      })
      : { count: 0 };

    const expiredEmptyAttempts = await transaction.amexSyncAttempt.findMany({
      where: {
        createdAt: { lt: cutoff },
        rowAudits: { none: {} },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: AMEX_SYNC_AUDIT_RETENTION_BATCH_SIZE,
      select: { id: true },
    }) as Array<{ id: string }>;
    if (expiredEmptyAttempts.length) {
      await transaction.amexSyncAttempt.deleteMany({
        where: { id: { in: expiredEmptyAttempts.map((attempt) => attempt.id) } },
      });
    }
    return auditResult.count;
  });
}
