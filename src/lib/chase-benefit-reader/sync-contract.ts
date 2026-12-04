// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { z } from "zod";
import {
  CHASE_OBSERVATION_CONTRACT_VERSION_V1,
  CHASE_PARSER_VERSION,
  chaseProductKeySchema,
  creditFamilyKeySchema,
  sourcePeriodV2Schema,
  type NormalizedBenefitObservationV3,
  type StoreEnvelopeV1,
} from "@/lib/amex-benefit-reader/contract";
import {
  AMEX_SYNC_MAX_BYTES,
  AMEX_SYNC_MAX_ROWS,
  SYNC_COVERAGE_LABELS,
  assertNoSyncForbiddenFieldNames,
  canonicalJson,
  sha256Hex,
  transportQuantitySchema,
  type SyncCoverage,
  type SyncCoverageReason,
  type SyncEnvelopeProjection,
} from "@/lib/amex-benefit-reader/sync-contract";
import { createChaseBrowserCreditMatcher } from "./supported-card-credits";

export const CHASE_SYNC_ENVELOPE_VERSION = "chase-sync-envelope/1" as const;
export const CHASE_SYNC_MAX_BYTES = AMEX_SYNC_MAX_BYTES;
export const CHASE_SYNC_MAX_CARDS = 50;
export const CHASE_SYNC_MAX_ROWS = AMEX_SYNC_MAX_ROWS;
// Up to one multi-occurrence benefit (e.g., CSR The Edit x2 or United Hotels x2) per card can expand within the 350-row bound.
export const CHASE_SYNC_MAX_PLANNED_ROWS = CHASE_SYNC_MAX_ROWS + CHASE_SYNC_MAX_CARDS;

export const chaseSyncExclusionReasonSchema = z.enum([
  "v1_only",
  "older_scan",
  "stale",
  "partial",
  "failed",
  "not_attempted_successfully",
  "no_structured_period",
  "prerequisite_only",
  "status_unavailable",
  "source_mapping_ambiguous",
  "source_last_four_required",
  "local_offer_only",
]);
export type ChaseSyncExclusionReason = z.infer<typeof chaseSyncExclusionReasonSchema>;

const chaseSyncRowSchema = z.object({
  providerTitle: z.string().trim().min(1).max(200),
  providerCategory: z.literal("usage"),
  sourceCreditKey: creditFamilyKeySchema,
  creditFamilyKey: creditFamilyKeySchema,
  sourcePeriod: sourcePeriodV2Schema.nullable(),
  enrollmentState: z.enum(["enrolled", "required", "linking_required", "not_required"]).nullable(),
  completionState: z.enum(["complete", "incomplete"]).nullable(),
  earnedOrUsed: transportQuantitySchema.nullable(),
  targetOrLimit: transportQuantitySchema.nullable(),
}).strict();
export type ChaseSyncRow = z.infer<typeof chaseSyncRowSchema>;

const chaseSyncCardSchema = z.object({
  sourceLocalCardId: z.string().uuid(),
  providerProductName: z.string().trim().min(1).max(200),
  productKey: chaseProductKeySchema,
  endingDigits: z.string().regex(/^\d{4}$/),
  observedAt: z.string().datetime({ offset: true }),
  parserVersion: z.literal(CHASE_PARSER_VERSION),
  rows: z.array(chaseSyncRowSchema).max(CHASE_SYNC_MAX_ROWS),
}).strict();
export type ChaseSyncCard = z.infer<typeof chaseSyncCardSchema>;

export const chaseSyncEnvelopeSchema = z.object({
  envelopeVersion: z.literal(CHASE_SYNC_ENVELOPE_VERSION),
  observationContractVersion: z.literal(CHASE_OBSERVATION_CONTRACT_VERSION_V1),
  scanId: z.string().uuid(),
  scanFinishedAt: z.string().datetime({ offset: true }),
  cards: z.array(chaseSyncCardSchema).min(1).max(CHASE_SYNC_MAX_CARDS),
  exclusions: z.array(z.object({
    reason: chaseSyncExclusionReasonSchema,
    count: z.number().int().positive().max(CHASE_SYNC_MAX_ROWS),
  }).strict()).max(chaseSyncExclusionReasonSchema.options.length),
}).strict().superRefine((envelope, context) => {
  const rowCount = envelope.cards.reduce((count, card) => count + card.rows.length, 0);
  if (rowCount > CHASE_SYNC_MAX_ROWS) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["cards"], message: "The sync envelope has too many rows." });
  }
  const cardIds = new Set<string>();
  const scanFinishedAt = Date.parse(envelope.scanFinishedAt);
  envelope.cards.forEach((card, index) => {
    if (cardIds.has(card.sourceLocalCardId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["cards", index, "sourceLocalCardId"], message: "Source cards must be unique." });
    }
    cardIds.add(card.sourceLocalCardId);
    if (Date.parse(card.observedAt) > scanFinishedAt) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cards", index, "observedAt"],
        message: "A card observation cannot be newer than its completed scan.",
      });
    }
  });
});
export type ChaseSyncEnvelope = z.infer<typeof chaseSyncEnvelopeSchema>;

export function parseChaseSyncEnvelope(value: unknown): ChaseSyncEnvelope {
  assertNoSyncForbiddenFieldNames(value);
  const envelope = chaseSyncEnvelopeSchema.parse(value);
  if (new TextEncoder().encode(canonicalJson(envelope)).byteLength > CHASE_SYNC_MAX_BYTES) {
    throw new Error("Sync input exceeds the byte limit.");
  }
  return envelope;
}

export async function digestChaseSyncEnvelope(envelope: ChaseSyncEnvelope): Promise<string> {
  return sha256Hex(canonicalJson(parseChaseSyncEnvelope(envelope)));
}

function observedValue<T>(field: { state: string; value?: T }): T | null {
  return field.state === "observed" && field.value !== undefined ? field.value : null;
}

function projectRow(
  benefit: NormalizedBenefitObservationV3,
  match: { creditFamilyKey: string; sourceCreditKey: string },
): ChaseSyncRow {
  return {
    providerTitle: benefit.title,
    providerCategory: "usage",
    sourceCreditKey: match.sourceCreditKey,
    creditFamilyKey: match.creditFamilyKey,
    sourcePeriod: observedValue(benefit.sourcePeriod),
    enrollmentState: observedValue(benefit.enrollmentState),
    completionState: observedValue(benefit.completionState),
    earnedOrUsed: observedValue(benefit.earnedOrUsed),
    targetOrLimit: observedValue(benefit.targetOrLimit),
  };
}

export type ChaseSyncCoverageReason = SyncCoverageReason | "source_last_four_required" | "local_offer_only";

export const CHASE_SYNC_COVERAGE_LABELS: Record<string, string> = {
  ...SYNC_COVERAGE_LABELS,
  no_structured_period: "Chase did not provide the benefit dates",
  status_unavailable: "Chase did not provide usage",
  source_last_four_required: "Card 4-digit ending is missing",
  local_offer_only: "Chase Offer kept in local browser reader",
};

export function projectLatestChaseSyncEnvelope(
  store: StoreEnvelopeV1,
): SyncEnvelopeProjection<ChaseSyncEnvelope> {
  const summary = store.lastScan;
  const coverage: SyncCoverage = {
    totalBenefits: 0,
    readyBenefits: 0,
    excludedBenefits: 0,
    canceledCards: 0,
    unavailableCards: 0,
    issues: [],
  };
  const needsRefresh = !summary?.scanId || summary.status === "interrupted" || summary.status === "failed";
  const successfulCardIds = new Set(
    (summary?.cards ?? [])
      .filter((card) => card.result === "complete" && card.localCardId)
      .map((card) => card.localCardId as string),
  );
  const exclusions = new Map<ChaseSyncExclusionReason, number>();
  const exclude = (reason: ChaseSyncExclusionReason, count = 1): void => {
    if (!count) return;
    exclusions.set(reason, Math.min(CHASE_SYNC_MAX_ROWS, (exclusions.get(reason) ?? 0) + count));
  };

  const cards: ChaseSyncCard[] = [];
  for (const record of Object.values(store.cards)) {
    if (record.error?.code === "account_canceled") {
      coverage.canceledCards++;
      continue;
    }
    const latest = record.latest;
    if (!latest) {
      coverage.unavailableCards++;
      continue;
    }
    coverage.totalBenefits += latest.benefits.length;
    const report = (reason: ChaseSyncCoverageReason, benefits = latest.benefits): void => {
      coverage.excludedBenefits += benefits.length;
      for (const benefit of benefits) {
        coverage.issues.push({
          cardLabel: `${record.identity.productName} •••• ${record.identity.endingDigits}`,
          benefitTitle: benefit.title,
          reason: reason as SyncCoverageReason,
        });
      }
      if (reason === "unmapped") exclude("source_mapping_ambiguous", benefits.length);
      else if (reason === "not_usage") exclude("status_unavailable", benefits.length);
      else if (reason === "source_last_five_required") exclude("source_last_four_required", benefits.length);
      else exclude(reason, benefits.length);
    };

    if (needsRefresh) {
      report("not_attempted_successfully");
      coverage.unavailableCards++;
      continue;
    }
    if (latest.contractVersion !== CHASE_OBSERVATION_CONTRACT_VERSION_V1 || latest.parserVersion !== CHASE_PARSER_VERSION) {
      report("v1_only");
      coverage.unavailableCards++;
      continue;
    }
    if (latest.scanId !== summary?.scanId) {
      report("older_scan");
      coverage.unavailableCards++;
      continue;
    }
    if (record.freshness !== "current") {
      report(record.freshness === "stale_error" ? "stale" : "failed");
      coverage.unavailableCards++;
      continue;
    }
    if (record.completeness !== "complete" || latest.completeness !== "complete") {
      report("partial");
      coverage.unavailableCards++;
      continue;
    }
    if (!successfulCardIds.has(record.localCardId)) {
      report("not_attempted_successfully");
      coverage.unavailableCards++;
      continue;
    }
    if (!/^\d{4}$/.test(latest.endingDigits)) {
      report("source_last_four_required");
      continue;
    }

    const matchCredit = createChaseBrowserCreditMatcher(latest.productName);
    const mapped = latest.benefits.flatMap((benefit) => {
      if (benefit.category.state === "observed" && benefit.category.value === "offer") {
        report("local_offer_only", [benefit]);
        return [];
      }
      if (benefit.category.state !== "observed" || benefit.category.value !== "usage") {
        report("not_usage", [benefit]);
        return [];
      }
      const match = matchCredit(benefit.title, {
        sourcePeriod: benefit.sourcePeriod.state === "observed" ? benefit.sourcePeriod.value : null,
        earnedOrUsed: benefit.earnedOrUsed.state === "observed" ? benefit.earnedOrUsed.value : null,
      });
      if (!match) report("unmapped", [benefit]);
      return match ? [{ benefit, match }] : [];
    });

    const sourceMappingKey = ({ benefit, match }: typeof mapped[number]): string => {
      const period = benefit.sourcePeriod.state === "observed"
        ? `${benefit.sourcePeriod.value.startDate}|${benefit.sourcePeriod.value.endDate}`
        : "unstructured";
      return `${match.sourceCreditKey}|${period}`;
    };
    const sourceCounts = new Map<string, number>();
    mapped.forEach((candidate) => {
      const key = sourceMappingKey(candidate);
      sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
    });
    const unambiguous = mapped.filter((candidate) => sourceCounts.get(sourceMappingKey(candidate)) === 1);
    const ambiguous = mapped.filter((candidate) => sourceCounts.get(sourceMappingKey(candidate)) !== 1);
    if (ambiguous.length) report("source_mapping_ambiguous", ambiguous.map(({ benefit }) => benefit));
    coverage.readyBenefits += unambiguous.length;
    if (!unambiguous.length) continue;

    cards.push({
      sourceLocalCardId: latest.localCardId,
      providerProductName: latest.productName,
      productKey: chaseProductKeySchema.parse(unambiguous[0].match.productKey),
      endingDigits: latest.endingDigits,
      observedAt: latest.observedAt,
      parserVersion: latest.parserVersion,
      rows: unambiguous.map(({ benefit, match }) => projectRow(benefit, match)),
    });
  }

  if (needsRefresh || !summary?.scanId) return { envelope: null, reason: "fresh_v3_scan_required", coverage };
  if (!cards.length) return { envelope: null, reason: "no_complete_cards", coverage };
  return {
    reason: "ready",
    coverage,
    envelope: parseChaseSyncEnvelope({
      envelopeVersion: CHASE_SYNC_ENVELOPE_VERSION,
      observationContractVersion: CHASE_OBSERVATION_CONTRACT_VERSION_V1,
      scanId: summary.scanId,
      scanFinishedAt: summary.finishedAt,
      cards,
      exclusions: Array.from(exclusions, ([reason, count]) => ({ reason, count })),
    }),
  };
}
