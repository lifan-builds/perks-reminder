// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { ChasePeriodKey } from "./catalog-registry";

export function normalizeChaseSelectionText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[®™℠]/g, " ")
    .replace(/&/g, " and ")
    .replace(/\+/g, " plus ")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLocaleLowerCase("en-US")
    .replace(/\s+/g, " ");
}

export const CHASE_PRODUCT_MATCH_MIN_SCORE = 0.85;
export const CHASE_PRODUCT_MATCH_MIN_MARGIN = 0.10;

export function evaluateChaseProductScores(
  bestScore: number,
  runnerUpScore: number,
): "accepted" | "low_confidence" | "ambiguous" {
  if (bestScore < CHASE_PRODUCT_MATCH_MIN_SCORE) return "low_confidence";
  if (bestScore - runnerUpScore + Number.EPSILON < CHASE_PRODUCT_MATCH_MIN_MARGIN) return "ambiguous";
  return "accepted";
}

const PRODUCT_NOISE = new Set(["chase", "credit", "card", "the", "for", "visa", "mastercard", "signature", "infinite"]);
const FAMILIES = ["sapphire", "freedom", "ink", "ritz", "united", "southwest", "ihg", "marriott"] as const;
const TIERS = ["preferred", "reserve", "flex", "unlimited", "explorer", "quest", "plus", "priority", "premier", "performance", "boundless"] as const;

function productTokenSet(value: string, noise: ReadonlySet<string> = PRODUCT_NOISE): Set<string> {
  return new Set(normalizeChaseSelectionText(value).split(" ").filter((token) => token && !noise.has(token)));
}

export function weightedChaseProductTokenScore(left: string, right: string): number {
  const a = productTokenSet(left);
  const b = productTokenSet(right);
  const union = new Set([...Array.from(a), ...Array.from(b)]);
  if (!union.size) return 0;
  let shared = 0;
  union.forEach((token) => { if (a.has(token) && b.has(token)) shared += 1; });
  return shared / union.size;
}

export function hasHardChaseProductConflict(source: string, candidate: string): boolean {
  const sourceTokens = productTokenSet(source, new Set());
  const candidateTokens = productTokenSet(candidate, new Set());
  if (sourceTokens.has("business") !== candidateTokens.has("business")) return true;
  const sourceFamily = FAMILIES.find((token) => sourceTokens.has(token));
  const candidateFamily = FAMILIES.find((token) => candidateTokens.has(token));
  if (sourceFamily !== candidateFamily) return true;
  const sourceTier = TIERS.find((token) => sourceTokens.has(token));
  const candidateTier = TIERS.find((token) => candidateTokens.has(token));
  return Boolean(sourceTier && candidateTier && sourceTier !== candidateTier);
}

export function chasePeriodKeysForRange(startDate: string, endDate: string): ChasePeriodKey[] {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start
    || start.toISOString().slice(0, 10) !== startDate || end.toISOString().slice(0, 10) !== endDate) return [];

  const keys: ChasePeriodKey[] = [];
  const endOfMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  if (start.getUTCDate() === 1 && end.getTime() === endOfMonth.getTime()) {
    keys.push("calendar-month");
  }

  const quarter = Math.floor(start.getUTCMonth() / 3);
  const quarterEnd = new Date(Date.UTC(start.getUTCFullYear(), quarter * 3 + 3, 0));
  if (start.getUTCMonth() === quarter * 3 && start.getUTCDate() === 1 && end.getTime() === quarterEnd.getTime()) {
    keys.push("calendar-quarter");
  }

  const half = start.getUTCMonth() < 6 ? 0 : 1;
  const halfEnd = new Date(Date.UTC(start.getUTCFullYear(), half ? 12 : 6, 0));
  if (start.getUTCMonth() === half * 6 && start.getUTCDate() === 1 && end.getTime() === halfEnd.getTime()) {
    keys.push(`calendar-half-h${half + 1}` as ChasePeriodKey);
  }

  const yearEnd = new Date(Date.UTC(start.getUTCFullYear(), 11, 31));
  if (start.getUTCMonth() === 0 && start.getUTCDate() === 1 && end.getTime() === yearEnd.getTime()) {
    keys.push("calendar-year", "card-anniversary-year");
  }

  const plusYear = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate()));
  plusYear.setUTCDate(plusYear.getUTCDate() - 1);
  const daySpan = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if ((plusYear.getTime() === end.getTime() || (daySpan >= 330 && daySpan <= 395)) && !keys.includes("card-anniversary-year")) {
    keys.push("card-anniversary-year");
  }

  const plusFourYears = new Date(Date.UTC(start.getUTCFullYear() + 4, start.getUTCMonth(), start.getUTCDate()));
  plusFourYears.setUTCDate(plusFourYears.getUTCDate() - 1);
  if (plusFourYears.getTime() === end.getTime() || (daySpan >= 1400 && daySpan <= 1500)) {
    keys.push("card-anniversary-quadrennial");
  }

  return keys;
}

export interface ChasePolicyQuantity {
  value: string;
  unit: string;
  currency?: string | null;
}

export interface ChaseSourceCreditEvidence {
  sourcePeriod?: {
    kind: "calendar_date_range";
    startDate: string;
    endDate: string;
    timeZone: "UTC";
  } | null;
  earnedOrUsed?: ChasePolicyQuantity | null;
}

export interface ChaseAmountConstraint {
  currency: "USD";
  minimumUsd: number;
  maximumUsd?: number;
}

export interface ChaseSourceCreditPolicy {
  productKey: string;
  sourceCreditKey: string;
  creditFamilyKey: string;
  exactAliases: readonly string[];
  requiredTokenGroups: readonly (readonly string[])[];
  forbiddenTokenGroups: readonly (readonly string[])[];
  compatiblePeriodKeys: readonly ChasePeriodKey[];
  amountConstraint?: ChaseAmountConstraint;
}

export const GENERIC_FORBIDDEN_CHASE_CREDIT_TOKEN_GROUPS = [
  ["free", "night"],
  ["certificate"],
  ["priority", "pass"],
  ["lounge"],
  ["insurance"],
  ["protection"],
  ["points", "boost"],
  ["companion", "pass"],
  ["anniversary", "bonus"],
  ["anniversary", "points"],
] as const;

function normalizedTokens(value: string): Set<string> {
  return new Set(normalizeChaseSelectionText(value).split(" ").filter(Boolean));
}

export function titleSatisfiesChasePolicy(policy: ChaseSourceCreditPolicy, title: string): boolean {
  const normalized = normalizeChaseSelectionText(title);
  const tokens = normalizedTokens(title);
  if (policy.forbiddenTokenGroups.some((group) => group.every((token) => tokens.has(token)))) return false;
  if (policy.exactAliases.some((alias) => normalizeChaseSelectionText(alias) === normalized)) return true;
  return policy.requiredTokenGroups.every((group) => group.some((token) => tokens.has(token)));
}

function parseUsd(quantity: ChasePolicyQuantity): number | null {
  if (quantity.unit !== "USD" || quantity.currency !== "USD") return null;
  if (!/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(quantity.value)) return null;
  const value = Number(quantity.value);
  return Number.isFinite(value) ? value : null;
}

export function evidenceSatisfiesChasePolicy(
  policy: ChaseSourceCreditPolicy,
  evidence: ChaseSourceCreditEvidence = {},
): boolean {
  if (evidence.sourcePeriod) {
    const sourceKeys = chasePeriodKeysForRange(
      evidence.sourcePeriod.startDate,
      evidence.sourcePeriod.endDate,
    );
    if (!sourceKeys.some((key) => policy.compatiblePeriodKeys.includes(key))) return false;
  }
  if (evidence.earnedOrUsed && policy.amountConstraint) {
    const amount = parseUsd(evidence.earnedOrUsed);
    if (amount === null
      || amount < policy.amountConstraint.minimumUsd
      || (policy.amountConstraint.maximumUsd !== undefined
        && amount > policy.amountConstraint.maximumUsd)) return false;
  }
  return true;
}

export function selectMatchingChasePolicy<T extends ChaseSourceCreditPolicy>(
  policies: readonly T[],
  title: string,
  evidence: ChaseSourceCreditEvidence = {},
): T | null {
  const candidates = policies.filter(
    (policy) => titleSatisfiesChasePolicy(policy, title) && evidenceSatisfiesChasePolicy(policy, evidence),
  );
  const normalizedTitle = normalizeChaseSelectionText(title);
  const exact = candidates.filter((policy) =>
    policy.exactAliases.some((alias) => normalizeChaseSelectionText(alias) === normalizedTitle),
  );
  if (exact.length === 1) return exact[0];
  return exact.length > 1 || candidates.length !== 1 ? null : candidates[0];
}
