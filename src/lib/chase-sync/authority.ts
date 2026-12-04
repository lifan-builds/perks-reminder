// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { createHash } from "node:crypto";
import { canonicalJson, isSyncEnvelopeFresh } from "@/lib/amex-benefit-reader/sync-contract";
import type {
  AmexDestinationLegacyAuthority,
  AmexSyncDestinationContext,
  AmexSyncPlan,
  AmexSyncPlanRow,
  AmexSyncReason,
  DestinationCardSnapshot,
  DestinationPredefinedBenefitSnapshot,
  DestinationPredefinedCardSnapshot,
  DestinationProvenanceSnapshot,
  DestinationStatusSnapshot,
  StatusStateProjection,
} from "@/lib/amex-sync/authority";
import type { IssuerSyncPersistencePolicy } from "@/lib/amex-sync/repository";
import type { ChaseSyncEnvelope, ChaseSyncRow } from "@/lib/chase-benefit-reader/sync-contract";
import {
  CHASE_CATALOG_IDENTITY_REGISTRY,
  CHASE_WRITABLE_DESTINATIONS,
  type ChaseCatalogBenefitIdentity,
  type ChaseCatalogProductIdentity,
} from "@/lib/chase-catalog/catalog-registry";
import { chasePeriodKeysForRange } from "@/lib/chase-catalog/source-credit-policy";
import {
  resolveServerChaseCredit,
  resolveServerChaseProduct,
  SERVER_CHASE_SOURCE_CREDITS,
} from "./server-evidence";

export type ChaseSyncReason =
  | AmexSyncReason
  | "source_last_four_required"
  | "destination_last_four_required";

const WRITABLE_CHASE_PRODUCT_KEYS = new Set(SERVER_CHASE_SOURCE_CREDITS.map((entry) => entry.productKey));
const WRITABLE_CHASE_CREDIT_FAMILIES = new Set(CHASE_WRITABLE_DESTINATIONS.map((entry) => entry.creditFamilyKey));
const WRITABLE_CHASE_SOURCE_CREDITS = new Set(SERVER_CHASE_SOURCE_CREDITS.map((entry) => `${entry.productKey}:${entry.sourceCreditKey}`));

const CHASE_PRODUCT_IDENTITIES = Object.values(CHASE_CATALOG_IDENTITY_REGISTRY) as ChaseCatalogProductIdentity[];

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function registryProductForChaseDefinition(
  definition: DestinationPredefinedCardSnapshot | null,
): ChaseCatalogProductIdentity | null {
  if (!definition || definition.issuer !== "Chase" || !definition.catalogKey) return null;
  const matches = CHASE_PRODUCT_IDENTITIES.filter((product) => product.catalogKey === definition.catalogKey);
  return matches.length === 1 ? matches[0] : null;
}

function registryBenefitForChaseDefinition(
  product: ChaseCatalogProductIdentity,
  predefinedCardId: string,
  definition: DestinationPredefinedBenefitSnapshot,
): ChaseCatalogBenefitIdentity | null {
  if (!definition.catalogKey || definition.predefinedCardId !== predefinedCardId) return null;
  const matches = product.benefits.filter((benefit) =>
    benefit.catalogKey === definition.catalogKey
    && benefit.parentCatalogKey === product.catalogKey);
  return matches.length === 1 ? matches[0] : null;
}

export function isGloballyAuthorizedChaseCard(card: DestinationCardSnapshot): boolean {
  const product = registryProductForChaseDefinition(card.predefinedCard);
  return card.issuer === "Chase"
    && card.lifecycleStatus === "ACTIVE"
    && product !== null
    && WRITABLE_CHASE_PRODUCT_KEYS.has(product.productKey);
}

export function resolveChaseGlobalDefinitionAuthority(input: {
  product: DestinationPredefinedCardSnapshot;
  benefit: DestinationPredefinedBenefitSnapshot;
  sourceCreditKey: string;
  expectedProductKey: string;
  expectedCreditFamilyKey: string;
  expectedPeriodKey: string;
}): ChaseCatalogBenefitIdentity | null {
  const productIdentity = registryProductForChaseDefinition(input.product);
  if (!productIdentity
    || productIdentity.productKey !== input.expectedProductKey
    || input.benefit.predefinedCardId !== input.product.id) {
    return null;
  }
  const sourceIdentity = registryBenefitForChaseDefinition(productIdentity, input.product.id, input.benefit);
  return sourceIdentity?.sourceSemantics === "usage"
    && sourceIdentity.sourceCreditKey === input.sourceCreditKey
    && sourceIdentity.creditFamilyKey === input.expectedCreditFamilyKey
    && sourceIdentity.periodKey === input.expectedPeriodKey
    ? sourceIdentity
    : null;
}

export function chaseDestinationDefinitionFingerprint(input: {
  product: DestinationPredefinedCardSnapshot;
  benefit: DestinationPredefinedBenefitSnapshot;
  sourceIdentity: ChaseCatalogBenefitIdentity;
  productKey: string;
}): string {
  const { product, benefit, sourceIdentity, productKey } = input;
  return hash({
    fingerprintVersion: 1,
    issuer: "Chase",
    product: {
      catalogKey: product.catalogKey,
      issuer: product.issuer,
      productKey,
      retiredAt: product.retiredAt?.toISOString() ?? null,
    },
    benefit: {
      catalogKey: benefit.catalogKey,
      parentCatalogKey: product.catalogKey,
      category: benefit.category,
      description: benefit.description,
      percentage: benefit.percentage,
      maxAmount: benefit.maxAmount,
      frequency: benefit.frequency,
      cycleAlignment: benefit.cycleAlignment,
      fixedCycleDurationMonths: benefit.fixedCycleDurationMonths,
      fixedCycleStartMonth: benefit.fixedCycleStartMonth,
      occurrencesInCycle: benefit.occurrencesInCycle,
      creditFamilyKey: sourceIdentity.creditFamilyKey,
      periodKey: sourceIdentity.periodKey,
      retiredAt: benefit.retiredAt?.toISOString() ?? null,
    },
    sourceAuthority: {
      parentCatalogKey: sourceIdentity.parentCatalogKey,
      sourceSemantics: sourceIdentity.sourceSemantics,
      sourceCreditKey: sourceIdentity.sourceCreditKey,
    },
  });
}

export const CHASE_PERSISTENCE_POLICY: IssuerSyncPersistencePolicy = {
  source: "CHASE",
  contractVersion: "chase-benefits/1",
  issuerName: "Chase",
  endingDigitsPattern: /^\d{4}$/,
  // Anniversary-aligned Chase cycles bind exact destinationCycleStartInstant / EndInstant
  // rather than requiring sourcePeriod dates to equal cardOpenedDate month boundaries.
  requireExactSourcePeriodDates: false,
  // Chase PredefinedCard / PredefinedBenefit rows in Postgres carry catalogKey while
  // provider columns remain null; authority is verified via catalogKey + registry below.
  requireStoredProviderKeys: false,
  verifyDefinitionAuthority({ product, benefit, row }) {
    if (!row.periodKey) return false;
    const sourceIdentity = resolveChaseGlobalDefinitionAuthority({
      product,
      benefit,
      sourceCreditKey: row.sourceCreditKey,
      expectedProductKey: row.productKey,
      expectedCreditFamilyKey: row.creditFamilyKey,
      expectedPeriodKey: row.periodKey,
    });
    return Boolean(
      sourceIdentity
      && chaseDestinationDefinitionFingerprint({
        product,
        benefit,
        sourceIdentity,
        productKey: row.productKey,
      }) === row.destinationDefinitionFingerprint,
    );
  },
};

function provenanceSnapshot(provenance: DestinationProvenanceSnapshot | null): AmexSyncPlanRow["beforeProvenance"] {
  return provenance ? {
    observedAt: provenance.observedAt.toISOString(),
    sourceObservationIdentity: provenance.sourceObservationIdentity,
    sourceObservationDigest: provenance.sourceObservationDigest,
  } : null;
}

function statusHasLegacyAuthority(status: DestinationStatusSnapshot): boolean {
  const authority = status.legacyAuthority
    ?? (status.benefitId === null
      ? { kind: "STRICT_STANDARD" as const, legacyBenefitId: null }
      : { kind: "INVALID_RETAINED_BENEFIT" as const });
  return authority.kind === "STRICT_STANDARD" || authority.kind === "ACTIVE_CATEGORY_REPAIR";
}

function snapshot(status: DestinationStatusSnapshot): StatusStateProjection {
  return {
    usedAmount: status.usedAmount,
    isCompleted: status.isCompleted,
    completedAt: status.completedAt?.toISOString() ?? null,
    isNotUsable: status.isNotUsable,
  };
}

function destinationBinding(input: {
  card: DestinationCardSnapshot;
  productKey: string;
  benefit?: DestinationPredefinedBenefitSnapshot | null;
  status?: DestinationStatusSnapshot | null;
  sourceIdentity?: ChaseCatalogBenefitIdentity | null;
}): Pick<AmexSyncPlanRow,
  | "destinationCardId"
  | "destinationPredefinedCardId"
  | "destinationProductCatalogKey"
  | "destinationBenefitId"
  | "destinationLegacyAuthority"
  | "destinationPredefinedBenefitId"
  | "destinationBenefitCatalogKey"
  | "destinationDefinitionFingerprint"
  | "destinationStatusId"
  | "destinationOccurrenceIndex"
  | "destinationCycleStartInstant"
  | "destinationCycleEndInstant"
  | "beforeProvenance"> {
  const { card, productKey, benefit = null, status = null, sourceIdentity = null } = input;
  const product = card.predefinedCard;
  return {
    destinationCardId: card.id,
    destinationPredefinedCardId: product?.id ?? null,
    destinationProductCatalogKey: product?.catalogKey ?? null,
    destinationBenefitId: status?.benefitId ?? null,
    destinationLegacyAuthority: status?.legacyAuthority
      ?? (status ? (status.benefitId === null
        ? { kind: "STRICT_STANDARD", legacyBenefitId: null }
        : { kind: "INVALID_RETAINED_BENEFIT" }) : null),
    destinationPredefinedBenefitId: benefit?.id ?? null,
    destinationBenefitCatalogKey: benefit?.catalogKey ?? null,
    destinationDefinitionFingerprint: product && benefit && sourceIdentity
      ? chaseDestinationDefinitionFingerprint({ product, benefit, sourceIdentity, productKey })
      : null,
    destinationStatusId: status?.id ?? null,
    destinationOccurrenceIndex: status?.occurrenceIndex ?? null,
    destinationCycleStartInstant: status?.cycleStartDate.toISOString() ?? null,
    destinationCycleEndInstant: status?.cycleEndDate.toISOString() ?? null,
    beforeProvenance: provenanceSnapshot(status?.provenance ?? null),
  };
}

function skippedRow(input: {
  sourceRowIdentity: string;
  atomicGroupIdentity: string;
  sourceObservationIdentity: string;
  sourceObservationDigest: string;
  sourceLocalCardId: string;
  sourceEndingDigits: string;
  sourceCreditKey: string;
  productKey: string;
  creditFamilyKey: string;
  observedAt: string;
  parserVersion: string;
  sourcePeriodStartDate: string | null;
  sourcePeriodEndDate: string | null;
  periodKey?: string | null;
  reason: ChaseSyncReason;
  destinationCardId?: string | null;
  destinationPredefinedCardId?: string | null;
  destinationProductCatalogKey?: string | null;
  destinationBenefitId?: string | null;
  destinationLegacyAuthority?: AmexDestinationLegacyAuthority | null;
  destinationPredefinedBenefitId?: string | null;
  destinationBenefitCatalogKey?: string | null;
  destinationDefinitionFingerprint?: string | null;
  destinationStatusId?: string | null;
  destinationOccurrenceIndex?: number | null;
  destinationCycleStartInstant?: string | null;
  destinationCycleEndInstant?: string | null;
  beforeProvenance?: AmexSyncPlanRow["beforeProvenance"];
  before?: StatusStateProjection | null;
}): AmexSyncPlanRow {
  return {
    ...input,
    reason: input.reason as AmexSyncReason,
    periodKey: input.periodKey ?? null,
    disposition: "skipped",
    destinationCardId: input.destinationCardId ?? null,
    destinationPredefinedCardId: input.destinationPredefinedCardId ?? null,
    destinationProductCatalogKey: input.destinationProductCatalogKey ?? null,
    destinationBenefitId: input.destinationBenefitId ?? null,
    destinationLegacyAuthority: input.destinationLegacyAuthority ?? null,
    destinationPredefinedBenefitId: input.destinationPredefinedBenefitId ?? null,
    destinationBenefitCatalogKey: input.destinationBenefitCatalogKey ?? null,
    destinationDefinitionFingerprint: input.destinationDefinitionFingerprint ?? null,
    destinationStatusId: input.destinationStatusId ?? null,
    destinationOccurrenceIndex: input.destinationOccurrenceIndex ?? null,
    destinationCycleStartInstant: input.destinationCycleStartInstant ?? null,
    destinationCycleEndInstant: input.destinationCycleEndInstant ?? null,
    beforeProvenance: input.beforeProvenance ?? null,
    before: input.before ?? null,
    after: null,
    changes: { amountDecrease: false, amountIncrease: false, completionSet: false, completionCleared: false },
  };
}

function parseUsdMinorUnits(quantity: ChaseSyncRow["earnedOrUsed"]): number | null {
  if (!quantity || quantity.unit !== "USD" || quantity.currency !== "USD") return null;
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(quantity.value);
  if (!match) return null;
  const whole = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(whole) || whole > 10_000_000) return null;
  return whole * 100 + cents;
}

function resolveUsedMinorForRow(
  row: ChaseSyncRow,
  benefitMaxAmount: number | null,
): { usedMinor: number | null; incompatible: boolean } {
  if (!row.earnedOrUsed) {
    if (row.targetOrLimit && row.targetOrLimit.unit === "USD" && parseUsdMinorUnits(row.targetOrLimit) === null) {
      return { usedMinor: null, incompatible: true };
    }
    return { usedMinor: null, incompatible: false };
  }

  if (row.earnedOrUsed.unit === "USD") {
    const usedMinor = parseUsdMinorUnits(row.earnedOrUsed);
    if (usedMinor === null) return { usedMinor: null, incompatible: true };
    if (row.targetOrLimit && row.targetOrLimit.unit === "USD" && parseUsdMinorUnits(row.targetOrLimit) === null) {
      return { usedMinor: null, incompatible: true };
    }
    return { usedMinor, incompatible: false };
  }

  // Count-based Chase credits (e.g., 2 of 4 Upgraded Boardings, 1 of 2 EarlyBird Check-Ins)
  if (
    row.earnedOrUsed.unit === "count"
    && row.targetOrLimit?.unit === "count"
    && benefitMaxAmount !== null
    && benefitMaxAmount > 0
  ) {
    const usedCount = Number(row.earnedOrUsed.value);
    const targetCount = Number(row.targetOrLimit.value);
    if (
      Number.isInteger(usedCount)
      && Number.isInteger(targetCount)
      && usedCount >= 0
      && targetCount > 0
      && usedCount <= targetCount
    ) {
      const minor = Math.round((usedCount / targetCount) * benefitMaxAmount * 100);
      return { usedMinor: minor, incompatible: false };
    }
  }

  return { usedMinor: null, incompatible: true };
}

function resolveTransition(
  row: ChaseSyncRow,
  status: DestinationStatusSnapshot,
  benefitMaxAmount: number | null,
  transitionTime: Date,
  maxUsedMinor?: number,
): { after: StatusStateProjection; changes: AmexSyncPlanRow["changes"] } | AmexSyncReason {
  if (status.isNotUsable) return "destination_not_usable";
  if (row.enrollmentState === "required") return "enrollment_required";
  if (row.enrollmentState === "linking_required") return "linking_required";

  const { usedMinor, incompatible } = resolveUsedMinorForRow(row, benefitMaxAmount);
  if (incompatible || (usedMinor !== null && maxUsedMinor !== undefined && usedMinor > maxUsedMinor)) {
    return "amount_incompatible";
  }

  const explicitCompletion = row.completionState === "complete"
    ? true
    : row.completionState === "incomplete"
      ? false
      : null;
  if (usedMinor === null && explicitCompletion === null) return "status_unavailable";

  const usedAmount = usedMinor === null ? status.usedAmount : usedMinor / 100;
  const maxUnits = benefitMaxAmount ?? 0;
  const impliedComplete = maxUnits > 0 && usedAmount >= maxUnits - 0.005;
  const completion = explicitCompletion ?? (usedMinor !== null ? impliedComplete : status.isCompleted);
  const completedAt = completion
    ? status.isCompleted && status.completedAt
      ? status.completedAt.toISOString()
      : transitionTime.toISOString()
    : null;

  const after: StatusStateProjection = {
    usedAmount,
    isCompleted: completion,
    completedAt,
    isNotUsable: status.isNotUsable,
  };
  return {
    after,
    changes: {
      amountDecrease: usedAmount < status.usedAmount,
      amountIncrease: usedAmount > status.usedAmount,
      completionSet: !status.isCompleted && completion,
      completionCleared: status.isCompleted && !completion,
    },
  };
}

function resolveChaseCard(
  sourceCard: ChaseSyncEnvelope["cards"][number],
  context: AmexSyncDestinationContext,
  userId: string,
): DestinationCardSnapshot | ChaseSyncReason {
  if (!/^\d{4}$/.test(sourceCard.endingDigits)) return "source_last_four_required";
  const productCards = context.cards.filter((card) => {
    const product = registryProductForChaseDefinition(card.predefinedCard);
    return card.userId === userId
      && card.issuer === "Chase"
      && card.lifecycleStatus === "ACTIVE"
      && product?.productKey === sourceCard.productKey;
  });
  if (productCards.some((card) => !/^\d{4}$/.test(card.lastFourDigits ?? ""))
    && !productCards.some((card) => card.lastFourDigits === sourceCard.endingDigits)) {
    return "destination_last_four_required";
  }
  const exact = productCards.filter((card) =>
    /^\d{4}$/.test(card.lastFourDigits ?? "")
    && card.lastFourDigits === sourceCard.endingDigits);
  if (exact.length === 1) return exact[0];
  return exact.length > 1 ? "ambiguous_card" : "destination_card_missing";
}

function rowIdentityParts(
  envelope: ChaseSyncEnvelope,
  card: ChaseSyncEnvelope["cards"][number],
  row: ChaseSyncRow,
  rowIndex: number,
) {
  const observation = {
    scanId: envelope.scanId,
    sourceLocalCardId: card.sourceLocalCardId,
    productKey: card.productKey,
    observedAt: card.observedAt,
    parserVersion: card.parserVersion,
    row,
  };
  const sourceRowIdentity = hash({ ...observation, rowIndex });
  return {
    sourceRowIdentity,
    atomicGroupIdentity: hash({ sourceRowIdentity, groupVersion: 1 }),
    sourceObservationIdentity: hash({ ...observation, identityVersion: 1 }),
    sourceObservationDigest: hash({ ...observation, digestVersion: 1 }),
  };
}

function statusMatchesChasePeriod(
  status: DestinationStatusSnapshot,
  periodKey: string,
  sourcePeriod: NonNullable<ChaseSyncRow["sourcePeriod"]>,
  today: string,
): boolean {
  const cycleStart = dateOnly(status.cycleStartDate);
  const cycleEnd = dateOnly(status.cycleEndDate);
  if (periodKey === "card-anniversary-year" || periodKey === "card-anniversary-quadrennial") {
    return cycleStart <= today && today <= cycleEnd;
  }
  return cycleStart === sourcePeriod.startDate && cycleEnd === sourcePeriod.endDate;
}

function planMultiOccurrenceBenefit(input: {
  base: Omit<Parameters<typeof skippedRow>[0], "reason">;
  sourceCard: ChaseSyncEnvelope["cards"][number];
  sourceRow: ChaseSyncRow;
  card: DestinationCardSnapshot;
  benefit: DestinationPredefinedBenefitSnapshot;
  sourceIdentity: ChaseCatalogBenefitIdentity;
  today: string;
  transitionTime: Date;
}): AmexSyncPlanRow[] {
  const { base, sourceCard, sourceRow, card, benefit, sourceIdentity, today, transitionTime } = input;
  const occurrences = sourceIdentity.occurrencesInCycle ?? 1;
  const unitMaxMinor = sourceIdentity.unitMaxMinor ?? Math.round((benefit.maxAmount ?? 0) * 100);
  const totalMaxMinor = unitMaxMinor * occurrences;
  const periodKey = sourceIdentity.periodKey;

  const groupIdentity = hash({
    splitVersion: 1,
    sourceObservationIdentity: base.sourceObservationIdentity,
    benefitCatalogKey: sourceIdentity.catalogKey,
    occurrences,
  });

  const makeSplitBase = (occurrenceIndex: number) => ({
    ...base,
    sourceRowIdentity: hash({
      splitVersion: 1,
      sourceRowIdentity: base.sourceRowIdentity,
      occurrenceIndex,
    }),
    atomicGroupIdentity: groupIdentity,
    periodKey,
  });

  const skippedAll = (reason: ChaseSyncReason): AmexSyncPlanRow[] =>
    Array.from({ length: occurrences }, (_, idx) =>
      skippedRow({
        ...makeSplitBase(idx),
        ...destinationBinding({ card, productKey: sourceCard.productKey, benefit, sourceIdentity }),
        reason,
      }));

  const aggregateMinor = parseUsdMinorUnits(sourceRow.earnedOrUsed);
  if (aggregateMinor === null || aggregateMinor > totalMaxMinor) {
    return skippedAll("amount_incompatible");
  }

  const resolvedStatuses: DestinationStatusSnapshot[] = [];
  for (let idx = 0; idx < occurrences; idx += 1) {
    const matches = benefit.statuses.filter((status) =>
      status.userId === card.userId
      && status.creditCardId === card.id
      && status.predefinedBenefitId === benefit.id
      && statusHasLegacyAuthority(status)
      && status.occurrenceIndex === idx
      && statusMatchesChasePeriod(status, periodKey, sourceRow.sourcePeriod!, today));
    if (matches.length !== 1) {
      return skippedAll(matches.length ? "destination_status_ambiguous" : "destination_status_missing");
    }
    resolvedStatuses.push(matches[0]);
  }

  let exactReplayCount = 0;
  for (const status of resolvedStatuses) {
    if (!status.provenance) continue;
    const observedAt = Date.parse(sourceCard.observedAt);
    const previousAt = status.provenance.observedAt.getTime();
    if (observedAt < previousAt) return skippedAll("stale_replay");
    if (observedAt === previousAt && status.provenance.sourceObservationDigest !== base.sourceObservationDigest) {
      return skippedAll("source_conflict");
    }
    if (observedAt === previousAt) exactReplayCount += 1;
  }
  if (exactReplayCount && exactReplayCount !== resolvedStatuses.length) {
    return skippedAll("source_conflict");
  }
  if (exactReplayCount === resolvedStatuses.length) {
    return resolvedStatuses.map((status, idx) => {
      const before = snapshot(status);
      return {
        ...skippedRow({
          ...makeSplitBase(idx),
          ...destinationBinding({ card, productKey: sourceCard.productKey, benefit, status, sourceIdentity }),
          reason: "unchanged_replay",
          before,
        }),
        disposition: "unchanged",
        after: before,
      };
    });
  }

  const planned: AmexSyncPlanRow[] = [];
  for (let idx = 0; idx < occurrences; idx += 1) {
    const status = resolvedStatuses[idx];
    const before = snapshot(status);
    const sliceMinor = Math.min(Math.max(aggregateMinor - idx * unitMaxMinor, 0), unitMaxMinor);
    const sliceRow: ChaseSyncRow = {
      ...sourceRow,
      earnedOrUsed: { value: (sliceMinor / 100).toFixed(2), unit: "USD", currency: "USD" },
      targetOrLimit: { value: (unitMaxMinor / 100).toFixed(2), unit: "USD", currency: "USD" },
      completionState: sliceMinor >= unitMaxMinor ? "complete" : "incomplete",
    };
    const transition = resolveTransition(sliceRow, status, unitMaxMinor / 100, transitionTime, unitMaxMinor);
    if (typeof transition === "string") return skippedAll(transition);
    const unchanged = canonicalJson(before) === canonicalJson(transition.after);
    planned.push({
      ...makeSplitBase(idx),
      ...destinationBinding({ card, productKey: sourceCard.productKey, benefit, status, sourceIdentity }),
      disposition: unchanged ? "unchanged" : "proposed",
      reason: unchanged ? "already_current" : "proposed_update",
      before,
      after: transition.after,
      changes: transition.changes,
    });
  }
  return planned;
}

export function planChaseSync(input: {
  envelope: ChaseSyncEnvelope;
  context: AmexSyncDestinationContext;
  userId: string;
  now: Date;
  transitionTime: Date;
}): AmexSyncPlan {
  const { envelope, context, userId, now, transitionTime } = input;
  const envelopeDigest = hash(envelope);
  const rows: AmexSyncPlanRow[] = [];

  const resolvedCards = envelope.cards.map((sourceCard) => ({
    sourceCard,
    cardResolution: resolveChaseCard(sourceCard, context, userId),
  }));
  const sourceLocalCardIdCounts = new Map<string, number>();
  const destinationCardClaimCounts = new Map<string, number>();
  resolvedCards.forEach(({ sourceCard, cardResolution }) => {
    sourceLocalCardIdCounts.set(
      sourceCard.sourceLocalCardId,
      (sourceLocalCardIdCounts.get(sourceCard.sourceLocalCardId) ?? 0) + 1,
    );
    if (typeof cardResolution !== "string") {
      destinationCardClaimCounts.set(
        cardResolution.id,
        (destinationCardClaimCounts.get(cardResolution.id) ?? 0) + 1,
      );
    }
  });

  resolvedCards.forEach(({ sourceCard, cardResolution: rawCardResolution }) => {
    const isDuplicateSourceCard =
      (sourceLocalCardIdCounts.get(sourceCard.sourceLocalCardId) ?? 0) > 1
      || (typeof rawCardResolution !== "string"
        && (destinationCardClaimCounts.get(rawCardResolution.id) ?? 0) > 1);
    const cardResolution: DestinationCardSnapshot | ChaseSyncReason = isDuplicateSourceCard
      ? "ambiguous_card"
      : rawCardResolution;

    const sourceMappingKey = (row: ChaseSyncRow): string => {
      const period = row.sourcePeriod
        ? `${row.sourcePeriod.startDate}|${row.sourcePeriod.endDate}`
        : "unstructured";
      return `${row.sourceCreditKey}|${period}`;
    };
    const sourceCreditCounts = new Map<string, number>();
    sourceCard.rows.forEach((row) => {
      const key = sourceMappingKey(row);
      sourceCreditCounts.set(key, (sourceCreditCounts.get(key) ?? 0) + 1);
    });

    sourceCard.rows.forEach((row, rowIndex) => {
      const identities = rowIdentityParts(envelope, sourceCard, row, rowIndex);
      const base = {
        ...identities,
        sourceLocalCardId: sourceCard.sourceLocalCardId,
        sourceEndingDigits: sourceCard.endingDigits,
        sourceCreditKey: row.sourceCreditKey,
        productKey: sourceCard.productKey,
        creditFamilyKey: row.creditFamilyKey,
        observedAt: sourceCard.observedAt,
        parserVersion: sourceCard.parserVersion,
        sourcePeriodStartDate: row.sourcePeriod?.startDate ?? null,
        sourcePeriodEndDate: row.sourcePeriod?.endDate ?? null,
      };

      if (!isSyncEnvelopeFresh(envelope, now)) {
        rows.push(skippedRow({ ...base, reason: "scan_expired" }));
        return;
      }
      if ((sourceCreditCounts.get(sourceMappingKey(row)) ?? 0) > 1) {
        rows.push(skippedRow({ ...base, reason: "source_mapping_ambiguous" }));
        return;
      }
      if (!WRITABLE_CHASE_PRODUCT_KEYS.has(sourceCard.productKey)) {
        rows.push(skippedRow({ ...base, reason: "product_not_allowlisted" }));
        return;
      }
      if (!WRITABLE_CHASE_CREDIT_FAMILIES.has(row.creditFamilyKey)
        || !WRITABLE_CHASE_SOURCE_CREDITS.has(`${sourceCard.productKey}:${row.sourceCreditKey}`)) {
        rows.push(skippedRow({ ...base, reason: "credit_family_not_allowlisted" }));
        return;
      }

      const resolvedProduct = resolveServerChaseProduct(sourceCard.providerProductName);
      const resolvedBenefit = resolvedProduct
        ? resolveServerChaseCredit(resolvedProduct, row.providerTitle, {
          sourcePeriod: row.sourcePeriod,
          earnedOrUsed: row.earnedOrUsed?.unit === "USD" ? row.earnedOrUsed : null,
        })
        : null;
      if (row.providerCategory !== "usage"
        || resolvedProduct !== sourceCard.productKey
        || !resolvedBenefit
        || resolvedBenefit.productKey !== sourceCard.productKey
        || resolvedBenefit.sourceCreditKey !== row.sourceCreditKey
        || resolvedBenefit.creditFamilyKey !== row.creditFamilyKey) {
        rows.push(skippedRow({ ...base, reason: "source_evidence_mismatch" }));
        return;
      }

      if (typeof cardResolution === "string") {
        rows.push(skippedRow({ ...base, reason: cardResolution }));
        return;
      }
      if (cardResolution.userId !== userId) {
        rows.push(skippedRow({ ...base, reason: "mapping_invalid" }));
        return;
      }

      const product = cardResolution.predefinedCard;
      const productIdentity = registryProductForChaseDefinition(product);
      if (!product || !productIdentity || productIdentity.productKey !== sourceCard.productKey) {
        rows.push(skippedRow({ ...base, reason: "destination_benefit_missing" }));
        return;
      }

      const cardBinding = destinationBinding({ card: cardResolution, productKey: sourceCard.productKey });
      if (!row.sourcePeriod) {
        rows.push(skippedRow({ ...base, ...cardBinding, reason: "period_not_structured" }));
        return;
      }
      const periodKeys = chasePeriodKeysForRange(row.sourcePeriod.startDate, row.sourcePeriod.endDate);
      if (!periodKeys.length) {
        rows.push(skippedRow({ ...base, ...cardBinding, reason: "period_key_mismatch" }));
        return;
      }
      const today = dateOnly(now);
      if (today < row.sourcePeriod.startDate || today > row.sourcePeriod.endDate) {
        rows.push(skippedRow({ ...base, ...cardBinding, reason: "period_not_current" }));
        return;
      }

      const benefits = product.benefits.flatMap((benefit) => {
        const sourceIdentity = registryBenefitForChaseDefinition(productIdentity, product.id, benefit);
        return sourceIdentity
          && sourceIdentity.sourceSemantics === "usage"
          && sourceIdentity.sourceCreditKey === row.sourceCreditKey
          && sourceIdentity.creditFamilyKey === row.creditFamilyKey
          && periodKeys.some((pk) => pk === sourceIdentity.periodKey)
          ? [{ benefit, sourceIdentity }]
          : [];
      });
      if (benefits.length !== 1) {
        rows.push(skippedRow({
          ...base,
          ...cardBinding,
          reason: benefits.length ? "destination_benefit_ambiguous" : "destination_benefit_missing",
        }));
        return;
      }

      const { benefit, sourceIdentity } = benefits[0];
      if ((sourceIdentity.occurrencesInCycle ?? 1) > 1) {
        rows.push(...planMultiOccurrenceBenefit({
          base,
          sourceCard,
          sourceRow: row,
          card: cardResolution,
          benefit,
          sourceIdentity,
          today,
          transitionTime,
        }));
        return;
      }

      const periodKey = sourceIdentity.periodKey;
      const benefitBinding = destinationBinding({
        card: cardResolution,
        productKey: sourceCard.productKey,
        benefit,
        sourceIdentity,
      });
      const statuses = benefit.statuses.filter((status) =>
        status.userId === userId
        && status.creditCardId === cardResolution.id
        && status.predefinedBenefitId === benefit.id
        && statusHasLegacyAuthority(status)
        && status.occurrenceIndex === 0
        && statusMatchesChasePeriod(status, periodKey, row.sourcePeriod!, today));
      if (statuses.length !== 1) {
        rows.push(skippedRow({
          ...base,
          ...benefitBinding,
          periodKey,
          reason: statuses.length ? "destination_status_ambiguous" : "destination_status_missing",
        }));
        return;
      }

      const status = statuses[0];
      const binding = destinationBinding({
        card: cardResolution,
        productKey: sourceCard.productKey,
        benefit,
        status,
        sourceIdentity,
      });
      const before = snapshot(status);
      const observedAt = Date.parse(sourceCard.observedAt);
      if (status.provenance) {
        const previousAt = status.provenance.observedAt.getTime();
        if (observedAt < previousAt) {
          rows.push(skippedRow({ ...base, periodKey, reason: "stale_replay", ...binding, before }));
          return;
        }
        if (observedAt === previousAt && status.provenance.sourceObservationDigest === identities.sourceObservationDigest) {
          rows.push({
            ...skippedRow({ ...base, periodKey, reason: "unchanged_replay", ...binding, before }),
            disposition: "unchanged",
            after: before,
          });
          return;
        }
        if (observedAt === previousAt) {
          rows.push(skippedRow({ ...base, periodKey, reason: "source_conflict", ...binding, before }));
          return;
        }
      }

      const maxUsedMinor = benefit.maxAmount !== null ? Math.round(benefit.maxAmount * 100) : undefined;
      const transition = resolveTransition(row, status, benefit.maxAmount, transitionTime, maxUsedMinor);
      if (typeof transition === "string") {
        rows.push(skippedRow({ ...base, periodKey, reason: transition, ...binding, before }));
        return;
      }
      const unchanged = canonicalJson(before) === canonicalJson(transition.after);
      rows.push({
        ...base,
        periodKey,
        disposition: unchanged ? "unchanged" : "proposed",
        reason: unchanged ? "already_current" : "proposed_update",
        ...binding,
        before,
        after: transition.after,
        changes: transition.changes,
      });
    });
  });

  const destinationAuthorityDigest = hash(rows);
  const beforeStateDigest = hash(rows.map((row) => ({
    sourceRowIdentity: row.sourceRowIdentity,
    atomicGroupIdentity: row.atomicGroupIdentity,
    destinationStatusId: row.destinationStatusId,
    disposition: row.disposition,
    reason: row.reason,
    before: row.before,
    after: row.after,
  })));
  return { rows, envelopeDigest, destinationAuthorityDigest, beforeStateDigest };
}
