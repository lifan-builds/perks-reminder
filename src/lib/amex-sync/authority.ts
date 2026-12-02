// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { createHash } from "node:crypto";
import { canonicalJson, isSyncEnvelopeFresh, type AmexSyncEnvelope, type AmexSyncRow } from "@/lib/amex-benefit-reader/sync-contract";

import {
  AMEX_CATALOG_IDENTITY_REGISTRY,
  AMEX_WRITABLE_DESTINATIONS,
  type AmexCatalogBenefitIdentity,
  type AmexCatalogProductIdentity,
} from "@/lib/amex-catalog/catalog-registry";
import {
  resolveServerAmexCredit,
  resolveServerAmexProduct,
  SERVER_AMEX_SOURCE_CREDITS,
} from "./server-evidence";
import { periodKeysForExactRange } from "@/lib/amex-catalog/source-credit-policy";

export { periodKeyForExactRange, periodKeysForExactRange } from "@/lib/amex-catalog/source-credit-policy";

// Destination tuples come from the reviewed catalog, while provider evidence
// authority is separately enumerated by the server and never trusts browser claims.
const WRITABLE_AMEX_PRODUCT_KEYS = new Set(SERVER_AMEX_SOURCE_CREDITS.map((entry) => entry.productKey));
const WRITABLE_AMEX_CREDIT_FAMILIES = new Set(AMEX_WRITABLE_DESTINATIONS.map((entry) => entry.creditFamilyKey));
const WRITABLE_AMEX_SOURCE_CREDITS = new Set(SERVER_AMEX_SOURCE_CREDITS.map((entry) => `${entry.productKey}:${entry.sourceCreditKey}`));

export type AmexSyncReason =
  | "proposed_update"
  | "already_current"
  | "unchanged_replay"
  | "stale_replay"
  | "source_conflict"
  | "scan_expired"
  | "product_not_allowlisted"
  | "credit_family_not_allowlisted"
  | "source_evidence_mismatch"
  | "source_mapping_ambiguous"
  | "source_last_five_required"
  | "destination_last_five_required"
  | "destination_card_missing"
  | "ambiguous_card"
  | "mapping_invalid"
  | "destination_key_missing"
  | "destination_benefit_missing"
  | "destination_benefit_ambiguous"
  | "destination_status_missing"
  | "destination_status_ambiguous"
  | "period_not_structured"
  | "period_not_current"
  | "period_key_mismatch"
  | "enrollment_required"
  | "linking_required"
  | "status_unavailable"
  | "amount_incompatible"
  | "completion_conflict"
  | "destination_not_usable"
  | "conflict_repreview_required"
  | "persistence_failed";

export interface DestinationProvenanceSnapshot {
  observedAt: Date;
  sourceObservationIdentity: string;
  sourceObservationDigest: string;
}

export type AmexDestinationLegacyAuthority =
  | { kind: 'STRICT_STANDARD'; legacyBenefitId: string | null }
  | {
      kind: 'ACTIVE_CATEGORY_REPAIR';
      repairId: string;
      repairEvidenceVersion: number;
      repairPostimageFingerprint: string;
      repairPlanFingerprint: string;
      targetCardCatalogKey: string;
      targetBenefitCatalogKey: string;
      legacyBenefitId: string;
    }
  | { kind: 'INVALID_RETAINED_BENEFIT' };

export interface DestinationStatusSnapshot {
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
  provenance: DestinationProvenanceSnapshot | null;
  legacyAuthority?: AmexDestinationLegacyAuthority;
}

export interface DestinationPredefinedBenefitSnapshot {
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
  statuses: DestinationStatusSnapshot[];
}

export interface DestinationPredefinedCardSnapshot {
  id: string;
  catalogKey: string | null;
  name: string;
  issuer: string;
  productKey: string | null;
  retiredAt: Date | null;
  benefits: DestinationPredefinedBenefitSnapshot[];
}

export interface DestinationCardSnapshot {
  id: string;
  userId: string;
  displayName?: string;
  issuer: string;
  lastFourDigits: string | null;
  lifecycleStatus: "ACTIVE" | "CLOSED" | "PRODUCT_CHANGED";
  predefinedCard: DestinationPredefinedCardSnapshot | null;
}

export interface AmexSyncDestinationContext {
  cards: DestinationCardSnapshot[];
}

export interface StatusStateProjection {
  usedAmount: number;
  isCompleted: boolean;
  completedAt: string | null;
  isNotUsable: boolean;
}

export interface AmexSyncPlanRow {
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
  periodKey: string | null;
  sourcePeriodStartDate: string | null;
  sourcePeriodEndDate: string | null;
  disposition: "proposed" | "unchanged" | "skipped";
  reason: AmexSyncReason;
  destinationCardId: string | null;
  destinationPredefinedCardId: string | null;
  destinationProductCatalogKey: string | null;
  /** Legacy bridge metadata only. Never destination authority. */
  destinationBenefitId: string | null;
  destinationLegacyAuthority?: AmexDestinationLegacyAuthority | null;
  destinationPredefinedBenefitId: string | null;
  destinationBenefitCatalogKey: string | null;
  destinationDefinitionFingerprint: string | null;
  destinationStatusId: string | null;
  destinationOccurrenceIndex: number | null;
  destinationCycleStartInstant: string | null;
  destinationCycleEndInstant: string | null;
  beforeProvenance: {
    observedAt: string;
    sourceObservationIdentity: string;
    sourceObservationDigest: string;
  } | null;
  before: StatusStateProjection | null;
  after: StatusStateProjection | null;
  changes: {
    amountDecrease: boolean;
    amountIncrease: boolean;
    completionSet: boolean;
    completionCleared: boolean;
  };
}

export interface AmexSyncPlan {
  rows: AmexSyncPlanRow[];
  envelopeDigest: string;
  /** Ordered physical/global/status/cycle/provenance and transition binding. */
  destinationAuthorityDigest: string;
  beforeStateDigest: string;
}

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

/**
 * Binds one row independently so a partial attempt can replay already-durable
 * rows while still requiring every failed or missing row to match its original
 * signed authority graph before retrying.
 */
export function amexDestinationAuthorityRowDigest(row: AmexSyncPlanRow): string {
  return hash(row);
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const AMEX_PRODUCT_IDENTITIES = Object.values(AMEX_CATALOG_IDENTITY_REGISTRY) as AmexCatalogProductIdentity[];

function registryProductForDefinition(
  definition: DestinationPredefinedCardSnapshot | null,
): AmexCatalogProductIdentity | null {
  if (!definition || definition.issuer !== "American Express" || !definition.catalogKey || !definition.productKey) return null;
  const matches = AMEX_PRODUCT_IDENTITIES.filter((product) => product.catalogKey === definition.catalogKey
    && product.productKey === definition.productKey);
  return matches.length === 1 ? matches[0] : null;
}

function registryBenefitForDefinition(
  product: AmexCatalogProductIdentity,
  predefinedCardId: string,
  definition: DestinationPredefinedBenefitSnapshot,
): AmexCatalogBenefitIdentity | null {
  if (!definition.catalogKey || definition.predefinedCardId !== predefinedCardId) return null;
  const matches = product.benefits.filter((benefit) => benefit.catalogKey === definition.catalogKey
    && benefit.parentCatalogKey === product.catalogKey
    && definition.productKey === product.productKey
    && definition.creditFamilyKey === benefit.creditFamilyKey
    && definition.periodKey === benefit.periodKey);
  return matches.length === 1 ? matches[0] : null;
}

export function isGloballyAuthorizedAmexCard(card: DestinationCardSnapshot): boolean {
  return card.issuer === "American Express"
    && card.lifecycleStatus === "ACTIVE"
    && registryProductForDefinition(card.predefinedCard) !== null;
}

export function resolveAmexGlobalDefinitionAuthority(input: {
  product: DestinationPredefinedCardSnapshot;
  benefit: DestinationPredefinedBenefitSnapshot;
  sourceCreditKey: string;
}): AmexCatalogBenefitIdentity | null {
  const productIdentity = registryProductForDefinition(input.product);
  if (!productIdentity || input.benefit.predefinedCardId !== input.product.id) return null;
  const sourceIdentity = registryBenefitForDefinition(productIdentity, input.product.id, input.benefit);
  return sourceIdentity?.sourceSemantics === "usage"
    && sourceIdentity.sourceCreditKey === input.sourceCreditKey
    ? sourceIdentity
    : null;
}

export function amexDestinationDefinitionFingerprint(input: {
  product: DestinationPredefinedCardSnapshot;
  benefit: DestinationPredefinedBenefitSnapshot;
  sourceIdentity: AmexCatalogBenefitIdentity;
}): string {
  const { product, benefit, sourceIdentity } = input;
  return hash({
    fingerprintVersion: 1,
    product: {
      catalogKey: product.catalogKey,
      issuer: product.issuer,
      productKey: product.productKey,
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
      productKey: benefit.productKey,
      creditFamilyKey: benefit.creditFamilyKey,
      periodKey: benefit.periodKey,
      retiredAt: benefit.retiredAt?.toISOString() ?? null,
    },
    sourceAuthority: {
      parentCatalogKey: sourceIdentity.parentCatalogKey,
      sourceSemantics: sourceIdentity.sourceSemantics,
      sourceCreditKey: sourceIdentity.sourceCreditKey,
    },
  });
}

function provenanceSnapshot(provenance: DestinationProvenanceSnapshot | null): AmexSyncPlanRow["beforeProvenance"] {
  return provenance ? {
    observedAt: provenance.observedAt.toISOString(),
    sourceObservationIdentity: provenance.sourceObservationIdentity,
    sourceObservationDigest: provenance.sourceObservationDigest,
  } : null;
}

function destinationBinding(input: {
  card: DestinationCardSnapshot;
  benefit?: DestinationPredefinedBenefitSnapshot | null;
  status?: DestinationStatusSnapshot | null;
  sourceIdentity?: AmexCatalogBenefitIdentity | null;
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
  const { card, benefit = null, status = null, sourceIdentity = null } = input;
  const product = card.predefinedCard;
  return {
    destinationCardId: card.id,
    destinationPredefinedCardId: product?.id ?? null,
    destinationProductCatalogKey: product?.catalogKey ?? null,
    destinationBenefitId: status?.benefitId ?? null,
    destinationLegacyAuthority: status?.legacyAuthority
      ?? (status ? (status.benefitId === null
        ? { kind: 'STRICT_STANDARD', legacyBenefitId: null }
        : { kind: 'INVALID_RETAINED_BENEFIT' }) : null),
    destinationPredefinedBenefitId: benefit?.id ?? null,
    destinationBenefitCatalogKey: benefit?.catalogKey ?? null,
    destinationDefinitionFingerprint: product && benefit && sourceIdentity
      ? amexDestinationDefinitionFingerprint({ product, benefit, sourceIdentity })
      : null,
    destinationStatusId: status?.id ?? null,
    destinationOccurrenceIndex: status?.occurrenceIndex ?? null,
    destinationCycleStartInstant: status?.cycleStartDate.toISOString() ?? null,
    destinationCycleEndInstant: status?.cycleEndDate.toISOString() ?? null,
    beforeProvenance: provenanceSnapshot(status?.provenance ?? null),
  };
}

function statusHasAmexLegacyAuthority(status: DestinationStatusSnapshot): boolean {
  const authority = status.legacyAuthority
    ?? (status.benefitId === null
      ? { kind: 'STRICT_STANDARD' as const, legacyBenefitId: null }
      : { kind: 'INVALID_RETAINED_BENEFIT' as const });
  return authority.kind === 'STRICT_STANDARD' || authority.kind === 'ACTIVE_CATEGORY_REPAIR';
}

function snapshot(status: DestinationStatusSnapshot): StatusStateProjection {
  return {
    usedAmount: status.usedAmount,
    isCompleted: status.isCompleted,
    completedAt: status.completedAt?.toISOString() ?? null,
    isNotUsable: status.isNotUsable,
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
  reason: AmexSyncReason;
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

function parseUsdMinorUnits(quantity: AmexSyncRow["earnedOrUsed"]): number | null {
  if (!quantity || quantity.unit !== "USD" || quantity.currency !== "USD") return null;
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(quantity.value);
  if (!match) return null;
  const whole = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(whole) || whole > 10_000_000) return null;
  return whole * 100 + cents;
}

function resolveTransition(
  row: AmexSyncRow,
  status: DestinationStatusSnapshot,
  transitionTime: Date,
  maxUsedMinor?: number,
): { after: StatusStateProjection; changes: AmexSyncPlanRow["changes"] } | AmexSyncReason {
  if (status.isNotUsable) return "destination_not_usable";
  if (row.enrollmentState === "required") return "enrollment_required";
  if (row.enrollmentState === "linking_required") return "linking_required";

  const usedMinor = parseUsdMinorUnits(row.earnedOrUsed);
  if (row.earnedOrUsed && (usedMinor === null || (maxUsedMinor !== undefined && usedMinor > maxUsedMinor))) {
    return "amount_incompatible";
  }
  if (row.targetOrLimit && parseUsdMinorUnits(row.targetOrLimit) === null) return "amount_incompatible";

  const explicitCompletion = row.completionState === "complete"
    ? true
    : row.completionState === "incomplete" ? false : null;
  if (usedMinor === null && explicitCompletion === null) return "status_unavailable";

  const usedAmount = usedMinor === null ? status.usedAmount : usedMinor / 100;
  const completion = explicitCompletion ?? status.isCompleted;
  const completedAt = explicitCompletion === null
    ? status.completedAt?.toISOString() ?? null
    : completion
      ? status.isCompleted && status.completedAt ? status.completedAt.toISOString() : transitionTime.toISOString()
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

function resolveCard(
  sourceCard: AmexSyncEnvelope["cards"][number],
  context: AmexSyncDestinationContext,
  userId: string,
): DestinationCardSnapshot | AmexSyncReason {
  if (!/^\d{5}$/.test(sourceCard.endingDigits)) return "source_last_five_required";
  const productCards = context.cards.filter((card) => {
    const product = registryProductForDefinition(card.predefinedCard);
    return card.userId === userId
      && card.issuer === "American Express"
      && card.lifecycleStatus === "ACTIVE"
      && product?.productKey === sourceCard.productKey;
  });
  if (productCards.some((card) => !/^\d{5}$/.test(card.lastFourDigits ?? ""))
    && !productCards.some((card) => card.lastFourDigits === sourceCard.endingDigits)) {
    return "destination_last_five_required";
  }
  const exact = productCards.filter((card) =>
    /^\d{5}$/.test(card.lastFourDigits ?? "")
    && card.lastFourDigits === sourceCard.endingDigits);
  if (exact.length === 1) return exact[0];
  return exact.length > 1 ? "ambiguous_card" : "destination_card_missing";
}

function rowIdentityParts(
  envelope: AmexSyncEnvelope,
  card: AmexSyncEnvelope["cards"][number],
  row: AmexSyncRow,
  rowIndex: number,
): {
  sourceRowIdentity: string;
  atomicGroupIdentity: string;
  sourceObservationIdentity: string;
  sourceObservationDigest: string;
} {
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

const PLATINUM_PRODUCT_KEY = "american-express-platinum-card";
const PLATINUM_UBER_FAMILY = `${PLATINUM_PRODUCT_KEY}:uber-cash`;
const PLATINUM_UBER_DECEMBER_BONUS_FAMILY = `${PLATINUM_PRODUCT_KEY}:uber-cash-december-bonus`;
const PLATINUM_UBER_MONTHLY_MAX_MINOR = 1_500;
const PLATINUM_UBER_DECEMBER_BONUS_MAX_MINOR = 2_000;
const PLATINUM_UBER_DECEMBER_MAX_MINOR = PLATINUM_UBER_MONTHLY_MAX_MINOR + PLATINUM_UBER_DECEMBER_BONUS_MAX_MINOR;

function isPlatinumDecemberUberPeriod(sourcePeriod: AmexSyncRow["sourcePeriod"]): boolean {
  return sourcePeriod?.startDate.slice(5) === "12-01"
    && periodKeysForExactRange(sourcePeriod.startDate, sourcePeriod.endDate)
      .includes("calendar-month-december");
}

function expandPlatinumDecemberUber(input: {
  sourceCard: AmexSyncEnvelope["cards"][number];
  sourceRow: AmexSyncRow;
  baseRow: AmexSyncPlanRow;
  context: AmexSyncDestinationContext;
  userId: string;
  transitionTime: Date;
}): AmexSyncPlanRow[] {
  const { sourceCard, sourceRow, baseRow, context, userId, transitionTime } = input;
  if (sourceCard.productKey !== PLATINUM_PRODUCT_KEY
    || sourceRow.sourceCreditKey !== PLATINUM_UBER_FAMILY
    || sourceRow.creditFamilyKey !== PLATINUM_UBER_FAMILY
    || !isPlatinumDecemberUberPeriod(sourceRow.sourcePeriod)
    || !baseRow.destinationCardId) return [baseRow];

  const groupIdentity = hash({
    splitVersion: 1,
    sourceObservationIdentity: baseRow.sourceObservationIdentity,
    destinationFamilies: [PLATINUM_UBER_FAMILY, PLATINUM_UBER_DECEMBER_BONUS_FAMILY],
  });
  const aggregateMinor = parseUsdMinorUnits(sourceRow.earnedOrUsed);
  const variants = [
    {
      creditFamilyKey: PLATINUM_UBER_FAMILY,
      periodKey: "calendar-month",
      targetMinor: PLATINUM_UBER_MONTHLY_MAX_MINOR,
      usedMinor: aggregateMinor === null ? null : Math.min(aggregateMinor, PLATINUM_UBER_MONTHLY_MAX_MINOR),
    },
    {
      creditFamilyKey: PLATINUM_UBER_DECEMBER_BONUS_FAMILY,
      periodKey: "calendar-month-december",
      targetMinor: PLATINUM_UBER_DECEMBER_BONUS_MAX_MINOR,
      usedMinor: aggregateMinor === null
        ? null
        : Math.min(Math.max(aggregateMinor - PLATINUM_UBER_MONTHLY_MAX_MINOR, 0), PLATINUM_UBER_DECEMBER_BONUS_MAX_MINOR),
    },
  ] as const;
  const splitBase = (variant: typeof variants[number]) => ({
    ...baseRow,
    sourceRowIdentity: hash({
      splitVersion: 1,
      sourceRowIdentity: baseRow.sourceRowIdentity,
      creditFamilyKey: variant.creditFamilyKey,
      periodKey: variant.periodKey,
    }),
    atomicGroupIdentity: groupIdentity,
    creditFamilyKey: variant.creditFamilyKey,
    periodKey: variant.periodKey,
    destinationBenefitId: null,
    destinationLegacyAuthority: null,
    destinationPredefinedBenefitId: null,
    destinationBenefitCatalogKey: null,
    destinationDefinitionFingerprint: null,
    destinationStatusId: null,
    destinationOccurrenceIndex: null,
    destinationCycleStartInstant: null,
    destinationCycleEndInstant: null,
    beforeProvenance: null,
    before: null,
    after: null,
    changes: { amountDecrease: false, amountIncrease: false, completionSet: false, completionCleared: false },
  });
  const skippedVariants = (reason: AmexSyncReason): AmexSyncPlanRow[] => variants.map((variant) => ({
    ...splitBase(variant),
    disposition: "skipped" as const,
    reason,
  }));

  if (baseRow.disposition === "skipped") return skippedVariants(baseRow.reason);

  // The provider row is an aggregate for two fixed destinations. Truncating an
  // out-of-range or omitted value would silently lose authority, so fail closed.
  if (aggregateMinor === null || aggregateMinor > PLATINUM_UBER_DECEMBER_MAX_MINOR) {
    return skippedVariants("amount_incompatible");
  }

  const card = context.cards.find((candidate) => candidate.id === baseRow.destinationCardId);
  if (!card || card.userId !== userId) return skippedVariants("destination_card_missing");

  const product = card.predefinedCard;
  const productIdentity = registryProductForDefinition(product);
  if (!product || !productIdentity || productIdentity.productKey !== PLATINUM_PRODUCT_KEY) {
    return skippedVariants("destination_benefit_missing");
  }
  const resolved: Array<{
    variant: typeof variants[number];
    benefit: DestinationPredefinedBenefitSnapshot;
    sourceIdentity: AmexCatalogBenefitIdentity;
    status: DestinationStatusSnapshot;
  }> = [];
  for (const variant of variants) {
    const benefits = product.benefits.flatMap((benefit) => {
      const sourceIdentity = registryBenefitForDefinition(productIdentity, product.id, benefit);
      return sourceIdentity
        && sourceIdentity.sourceSemantics === "usage"
        && sourceIdentity.sourceCreditKey === sourceRow.sourceCreditKey
        && benefit.creditFamilyKey === variant.creditFamilyKey
        && benefit.periodKey === variant.periodKey
        ? [{ benefit, sourceIdentity }]
        : [];
    });
    if (benefits.length !== 1) {
      return skippedVariants(benefits.length ? "destination_benefit_ambiguous" : "destination_benefit_missing");
    }
    const { benefit, sourceIdentity } = benefits[0];
    const statuses = benefit.statuses.filter((status) => status.userId === userId
      && status.creditCardId === card.id
      && status.predefinedBenefitId === benefit.id
      && statusHasAmexLegacyAuthority(status)
      && status.occurrenceIndex === 0
      && dateOnly(status.cycleStartDate) === sourceRow.sourcePeriod!.startDate
      && dateOnly(status.cycleEndDate) === sourceRow.sourcePeriod!.endDate);
    if (statuses.length !== 1) {
      return skippedVariants(statuses.length ? "destination_status_ambiguous" : "destination_status_missing");
    }
    resolved.push({ variant, benefit, sourceIdentity, status: statuses[0] });
  }

  let exactReplayCount = 0;
  for (const { status } of resolved) {
    if (!status.provenance) continue;
    const observedAt = Date.parse(sourceCard.observedAt);
    const previousAt = status.provenance.observedAt.getTime();
    if (observedAt < previousAt) return skippedVariants("stale_replay");
    if (observedAt === previousAt
      && status.provenance.sourceObservationDigest !== baseRow.sourceObservationDigest) {
      return skippedVariants("source_conflict");
    }
    if (observedAt === previousAt) exactReplayCount += 1;
  }
  if (exactReplayCount && exactReplayCount !== resolved.length) {
    return skippedVariants("source_conflict");
  }
  if (exactReplayCount === resolved.length) {
    return resolved.map(({ variant, benefit, sourceIdentity, status }) => {
      const before = snapshot(status);
      return {
        ...splitBase(variant),
        ...destinationBinding({ card, benefit, status, sourceIdentity }),
        disposition: "unchanged",
        reason: "unchanged_replay",
        before,
        after: before,
      };
    });
  }

  const transitions: Array<{
    variant: typeof variants[number];
    benefit: DestinationPredefinedBenefitSnapshot;
    sourceIdentity: AmexCatalogBenefitIdentity;
    status: DestinationStatusSnapshot;
    before: StatusStateProjection;
    transition: Exclude<ReturnType<typeof resolveTransition>, AmexSyncReason>;
  }> = [];
  for (const { variant, benefit, sourceIdentity, status } of resolved) {
    const before = snapshot(status);
    const usedMinor = variant.usedMinor!;
    const splitSourceRow: AmexSyncRow = {
      ...sourceRow,
      creditFamilyKey: variant.creditFamilyKey,
      earnedOrUsed: { value: (usedMinor / 100).toFixed(2), unit: "USD", currency: "USD" },
      targetOrLimit: { value: (variant.targetMinor / 100).toFixed(2), unit: "USD", currency: "USD" },
      completionState: usedMinor >= variant.targetMinor ? "complete" : "incomplete",
    };
    const transition = resolveTransition(splitSourceRow, status, transitionTime);
    if (typeof transition === "string") return skippedVariants(transition);
    transitions.push({ variant, benefit, sourceIdentity, status, before, transition });
  }

  return transitions.map(({ variant, benefit, sourceIdentity, status, before, transition }) => {
    const unchanged = canonicalJson(before) === canonicalJson(transition.after);
    return {
      ...splitBase(variant),
      ...destinationBinding({ card, benefit, status, sourceIdentity }),
      disposition: unchanged ? "unchanged" : "proposed",
      reason: unchanged ? "already_current" : "proposed_update",
      before,
      after: transition.after,
      changes: transition.changes,
    };
  });
}

export function planAmexSync(input: {
  envelope: AmexSyncEnvelope;
  context: AmexSyncDestinationContext;
  userId: string;
  now: Date;
  transitionTime: Date;
}): AmexSyncPlan {
  const { envelope, context, userId, now, transitionTime } = input;
  const envelopeDigest = hash(envelope);
  const rows: AmexSyncPlanRow[] = [];
  const sourceByRowIdentity = new Map<string, {
    sourceCard: AmexSyncEnvelope["cards"][number];
    sourceRow: AmexSyncRow;
  }>();

  const resolvedCards = envelope.cards.map((sourceCard) => ({
    sourceCard,
    cardResolution: resolveCard(sourceCard, context, userId),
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
    const cardResolution: DestinationCardSnapshot | AmexSyncReason = isDuplicateSourceCard
      ? "ambiguous_card"
      : rawCardResolution;
    const sourceMappingKey = (row: AmexSyncRow): string => {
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
      if (!isDuplicateSourceCard) {
        sourceByRowIdentity.set(identities.sourceRowIdentity, { sourceCard, sourceRow: row });
      }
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
      if (!WRITABLE_AMEX_PRODUCT_KEYS.has(sourceCard.productKey)) {
        rows.push(skippedRow({ ...base, reason: "product_not_allowlisted" }));
        return;
      }
      if (!WRITABLE_AMEX_CREDIT_FAMILIES.has(row.creditFamilyKey)
        || !WRITABLE_AMEX_SOURCE_CREDITS.has(`${sourceCard.productKey}:${row.sourceCreditKey}`)) {
        rows.push(skippedRow({ ...base, reason: "credit_family_not_allowlisted" }));
        return;
      }
      const resolvedProduct = resolveServerAmexProduct(sourceCard.providerProductName);
      const resolvedBenefit = resolvedProduct
        ? resolveServerAmexCredit(resolvedProduct, row.providerTitle, {
          sourcePeriod: row.sourcePeriod,
          // Platinum Uber ceilings ($15 Jan-Nov, $35 split in December) are
          // validated after period resolution so out-of-range values fail closed
          // with amount_incompatible.
          earnedOrUsed: row.sourceCreditKey === PLATINUM_UBER_FAMILY
            ? null
            : row.earnedOrUsed,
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
      const productIdentity = registryProductForDefinition(product);
      if (!product || !productIdentity || productIdentity.productKey !== sourceCard.productKey) {
        rows.push(skippedRow({ ...base, reason: "destination_benefit_missing" }));
        return;
      }
      const cardBinding = destinationBinding({ card: cardResolution });
      if (!row.sourcePeriod) {
        rows.push(skippedRow({ ...base, ...cardBinding, reason: "period_not_structured" }));
        return;
      }
      const periodKeys = periodKeysForExactRange(row.sourcePeriod.startDate, row.sourcePeriod.endDate);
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
        const sourceIdentity = registryBenefitForDefinition(productIdentity, product.id, benefit);
        return sourceIdentity
          && sourceIdentity.sourceSemantics === "usage"
          && sourceIdentity.sourceCreditKey === row.sourceCreditKey
          && benefit.creditFamilyKey === row.creditFamilyKey
          && benefit.periodKey !== null
          && periodKeys.some((periodKey) => periodKey === benefit.periodKey)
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
      const periodKey = benefit.periodKey!;
      const benefitBinding = destinationBinding({ card: cardResolution, benefit, sourceIdentity });
      const statuses = benefit.statuses.filter((status) =>
        status.userId === userId
        && status.creditCardId === cardResolution.id
        && status.predefinedBenefitId === benefit.id
        && statusHasAmexLegacyAuthority(status)
        && status.occurrenceIndex === 0
        && dateOnly(status.cycleStartDate) === row.sourcePeriod!.startDate
        && dateOnly(status.cycleEndDate) === row.sourcePeriod!.endDate);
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
      const binding = destinationBinding({ card: cardResolution, benefit, status, sourceIdentity });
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
      const maxUsedMinor = sourceCard.productKey === PLATINUM_PRODUCT_KEY
        && row.sourceCreditKey === PLATINUM_UBER_FAMILY
        && !isPlatinumDecemberUberPeriod(row.sourcePeriod)
        ? PLATINUM_UBER_MONTHLY_MAX_MINOR
        : undefined;
      const transition = resolveTransition(row, status, transitionTime, maxUsedMinor);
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

  const plannedRows = rows.flatMap((row) => {
    const source = sourceByRowIdentity.get(row.sourceRowIdentity);
    return source ? expandPlatinumDecemberUber({
      ...source,
      baseRow: row,
      context,
      userId,
      transitionTime,
    }) : [row];
  });
  // This ordered digest is the proposal's closed destination-authority binding.
  // It includes physical/global identity, exact cycle instants, definition terms,
  // before state, provenance, source period, and the derived transition.
  const destinationAuthorityDigest = hash(plannedRows);
  const beforeStateDigest = hash(plannedRows.map((row) => ({
    sourceRowIdentity: row.sourceRowIdentity,
    atomicGroupIdentity: row.atomicGroupIdentity,
    destinationStatusId: row.destinationStatusId,
    disposition: row.disposition,
    reason: row.reason,
    before: row.before,
    after: row.after,
  })));
  return { rows: plannedRows, envelopeDigest, destinationAuthorityDigest, beforeStateDigest };
}

export function syncIdempotencyKey(userId: string, plan: AmexSyncPlan): string {
  return hash({ userId, envelopeDigest: plan.envelopeDigest });
}
