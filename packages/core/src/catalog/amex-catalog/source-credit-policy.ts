// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { AmexPeriodKey } from "./catalog-registry.js";

export function normalizeAmexSelectionText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/\+/g, " plus ")
    .replace(/\bamex\b/gi, " american express ")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLocaleLowerCase("en-US")
    .replace(/\s+/g, " ");
}

export const AMEX_PRODUCT_MATCH_MIN_SCORE = 0.88;
export const AMEX_PRODUCT_MATCH_MIN_MARGIN = 0.10;

export function evaluateAmexProductScores(
  bestScore: number,
  runnerUpScore: number,
): "accepted" | "low_confidence" | "ambiguous" {
  if (bestScore < AMEX_PRODUCT_MATCH_MIN_SCORE) return "low_confidence";
  if (bestScore - runnerUpScore + Number.EPSILON < AMEX_PRODUCT_MATCH_MIN_MARGIN) return "ambiguous";
  return "accepted";
}

const PRODUCT_NOISE = new Set(["american", "express", "card", "the", "from"]);
const COBRANDS = ["hilton", "delta", "marriott"] as const;
const TIERS = ["gold", "platinum", "reserve", "aspire", "surpass", "brilliant"] as const;

function productTokenSet(value: string, noise: ReadonlySet<string> = PRODUCT_NOISE): Set<string> {
  return new Set(normalizeAmexSelectionText(value).split(" ").filter((token) => token && !noise.has(token)));
}

export function weightedAmexProductTokenScore(left: string, right: string): number {
  const a = productTokenSet(left);
  const b = productTokenSet(right);
  const union = new Set([...Array.from(a), ...Array.from(b)]);
  if (!union.size) return 0;
  let shared = 0;
  union.forEach((token) => { if (a.has(token) && b.has(token)) shared += 1; });
  return shared / union.size;
}

export function hasHardAmexProductConflict(source: string, candidate: string): boolean {
  const sourceTokens = productTokenSet(source, new Set());
  const candidateTokens = productTokenSet(candidate, new Set());
  if (sourceTokens.has("business") !== candidateTokens.has("business")) return true;
  const sourceCobrand = COBRANDS.find((token) => sourceTokens.has(token));
  const candidateCobrand = COBRANDS.find((token) => candidateTokens.has(token));
  if (sourceCobrand !== candidateCobrand) return true;
  const sourceTier = TIERS.find((token) => sourceTokens.has(token));
  const candidateTier = TIERS.find((token) => candidateTokens.has(token));
  return Boolean(sourceTier && candidateTier && sourceTier !== candidateTier);
}

export function periodKeysForExactRange(startDate: string, endDate: string): AmexPeriodKey[] {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start
    || start.toISOString().slice(0, 10) !== startDate || end.toISOString().slice(0, 10) !== endDate) return [];
  const endOfMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  const keys: AmexPeriodKey[] = [];
  if (start.getUTCDate() === 1 && end.getTime() === endOfMonth.getTime()) {
    keys.push("calendar-month");
    if (start.getUTCMonth() === 11) keys.push("calendar-month-december");
  }
  const quarter = Math.floor(start.getUTCMonth() / 3);
  const quarterEnd = new Date(Date.UTC(start.getUTCFullYear(), quarter * 3 + 3, 0));
  if (start.getUTCMonth() === quarter * 3 && start.getUTCDate() === 1 && end.getTime() === quarterEnd.getTime()) {
    keys.push("calendar-quarter", `calendar-quarter-q${quarter + 1}` as AmexPeriodKey, "card-anniversary-quarter");
  }
  const half = start.getUTCMonth() < 6 ? 0 : 1;
  const halfEnd = new Date(Date.UTC(start.getUTCFullYear(), half ? 12 : 6, 0));
  if (start.getUTCMonth() === half * 6 && start.getUTCDate() === 1 && end.getTime() === halfEnd.getTime()) {
    keys.push(`calendar-half-h${half + 1}` as AmexPeriodKey);
  }
  const yearEnd = new Date(Date.UTC(start.getUTCFullYear(), 11, 31));
  if (start.getUTCMonth() === 0 && start.getUTCDate() === 1 && end.getTime() === yearEnd.getTime()) {
    keys.push("calendar-year", "card-anniversary-year");
  }
  const plusThreeMonths = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, start.getUTCDate()));
  plusThreeMonths.setUTCDate(plusThreeMonths.getUTCDate() - 1);
  if (plusThreeMonths.getTime() === end.getTime() && !keys.includes("card-anniversary-quarter")) keys.push("card-anniversary-quarter");
  const plusYear = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate()));
  plusYear.setUTCDate(plusYear.getUTCDate() - 1);
  if (plusYear.getTime() === end.getTime() && !keys.includes("card-anniversary-year")) keys.push("card-anniversary-year");
  return keys;
}

export function periodKeyForExactRange(startDate: string, endDate: string): string | null {
  return periodKeysForExactRange(startDate, endDate).find((key) => key.startsWith("calendar-quarter-q")) ?? null;
}

export interface AmexPolicyQuantity {
  value: string;
  unit: string;
  currency?: string | null;
}

export interface AmexSourceCreditEvidence {
  sourcePeriod?: {
    kind: "calendar_date_range";
    startDate: string;
    endDate: string;
    timeZone: "UTC";
  } | null;
  earnedOrUsed?: AmexPolicyQuantity | null;
}

export interface AmexAmountConstraint {
  currency: "USD";
  minimumUsd: number;
  maximumUsd?: number;
}

export interface AmexSourceCreditPolicy {
  productKey: string;
  sourceCreditKey: string;
  creditFamilyKey: string;
  exactAliases: readonly string[];
  requiredTokenGroups: readonly (readonly string[])[];
  forbiddenTokenGroups: readonly (readonly string[])[];
  compatiblePeriodKeys: readonly AmexPeriodKey[];
  amountConstraint?: AmexAmountConstraint;
}

export const GENERIC_FORBIDDEN_AMEX_CREDIT_TOKEN_GROUPS = [
  ["spend"],
  ["free", "night"],
  ["certificate"],
  ["elite"],
  ["access"],
  ["status"],
  ["insurance"],
  ["protection"],
  ["loan"],
  ["link", "profile"],
] as const;

function normalizedTokens(value: string): Set<string> {
  return new Set(normalizeAmexSelectionText(value).split(" ").filter(Boolean));
}

export function titleSatisfiesAmexPolicy(policy: AmexSourceCreditPolicy, title: string): boolean {
  const normalized = normalizeAmexSelectionText(title);
  const tokens = normalizedTokens(title);
  if (policy.forbiddenTokenGroups.some((group) => group.every((token) => tokens.has(token)))) return false;
  if (policy.exactAliases.some((alias) => normalizeAmexSelectionText(alias) === normalized)) return true;
  return policy.requiredTokenGroups.every((group) => group.some((token) => tokens.has(token)));
}

function parseUsd(quantity: AmexPolicyQuantity): number | null {
  if (quantity.unit !== "USD" || quantity.currency !== "USD") return null;
  if (!/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(quantity.value)) return null;
  const value = Number(quantity.value);
  return Number.isFinite(value) ? value : null;
}

export function evidenceSatisfiesAmexPolicy(
  policy: AmexSourceCreditPolicy,
  evidence: AmexSourceCreditEvidence = {},
): boolean {
  if (evidence.sourcePeriod) {
    const sourceKeys = periodKeysForExactRange(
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

export function selectMatchingAmexPolicy<T extends AmexSourceCreditPolicy>(
  policies: readonly T[],
  title: string,
  evidence: AmexSourceCreditEvidence = {},
): T | null {
  const candidates = policies.filter(
    (policy) => titleSatisfiesAmexPolicy(policy, title) && evidenceSatisfiesAmexPolicy(policy, evidence),
  );
  const normalizedTitle = normalizeAmexSelectionText(title);
  const exact = candidates.filter((policy) =>
    policy.exactAliases.some((alias) => normalizeAmexSelectionText(alias) === normalizedTitle),
  );
  if (exact.length === 1) return exact[0];
  return exact.length > 1 || candidates.length !== 1 ? null : candidates[0];
}
