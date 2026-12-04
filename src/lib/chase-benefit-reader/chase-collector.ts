// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { z } from "zod";
import {
  normalizedBenefitObservationV3Schema,
  sourcePeriodV2Schema,
  type ActivityKind,
  type IssueCode,
  type NormalizedBenefitObservationV3,
  type ObservedField,
  type QuantityV1,
  type SourcePeriodV2,
} from "@/lib/amex-benefit-reader/contract";
import { createBenefitKey } from "@/lib/amex-benefit-reader/identity";
import { resolveChaseBrowserProduct } from "./supported-card-credits";

const POSSIBLE_FULL_CARD_NUMBER = /(?:\d[ -]?){11,18}\d/;
const CHASE_HOST_PATTERN = /^(?:secure[0-9a-z-]*|www|ultimaterewardspoints|ur|cardbenefits|creditcards)\.chase\.com$/i;
const CHASE_AUTH_ROUTE_PATTERN = /(?:^|\/|#\/)(?:log-?in|logon|log-?out|sign-?in|sign-?out|enroll\/|auth\/login)(?:\/|$|\?)/i;
const CHASE_PRIMARY_ROUTE_PATTERN = /(?:card-?benefits|benefits|travel-and-lifestyle|chase-?offers|customer-?offers|merchant-?offers|quarterly-?bonus|5-?percent)/i;

export function isSupportedChaseOrigin(
  locationValue: Pick<Location, "protocol" | "hostname"> = window.location,
): boolean {
  return locationValue.protocol === "https:" && CHASE_HOST_PATTERN.test(locationValue.hostname);
}

export function isChaseAuthOrLoginRoute(
  locationValue: Pick<Location, "pathname" | "hash"> = window.location,
): boolean {
  return CHASE_AUTH_ROUTE_PATTERN.test(`${locationValue.pathname}${locationValue.hash}`);
}

export function isPrimaryChaseBenefitsOrOffersRoute(
  locationValue: Pick<Location, "pathname" | "hash"> = window.location,
): boolean {
  return CHASE_PRIMARY_ROUTE_PATTERN.test(`${locationValue.pathname}${locationValue.hash}`);
}

export interface TransientChaseCardObservation {
  rawAccountToken: string;
  productName: string;
  endingDigits: string;
  canceled?: true;
  benefits: NormalizedBenefitObservationV3[];
  issueCodes: IssueCode[];
}

export interface ChaseCollectionResult {
  cards: TransientChaseCardObservation[];
  unknownVariantCount: number;
  issueCodes: IssueCode[];
}

const MONTH_MAP: Readonly<Record<string, number>> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function cleanText(value: unknown, maxLength = 200): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length > maxLength || POSSIBLE_FULL_CARD_NUMBER.test(normalized)) {
    return null;
  }
  return normalized;
}

function pad2(num: number): string {
  return String(num).padStart(2, "0");
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function makeSourcePeriod(startDate: string, endDate: string): SourcePeriodV2 | null {
  const parsed = sourcePeriodV2Schema.safeParse({
    kind: "calendar_date_range",
    startDate,
    endDate,
    timeZone: "UTC",
  });
  return parsed.success ? parsed.data : null;
}

function parseSingleCalendarDate(raw: string, fallbackYear: number): string | null {
  const trimmed = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(trimmed);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    const rawYear = slash[3] ? Number(slash[3]) : fallbackYear;
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  const named = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/.exec(trimmed);
  if (named) {
    const month = MONTH_MAP[named[1].toLowerCase()];
    if (!month) return null;
    const day = Number(named[2]);
    const year = named[3] ? Number(named[3]) : fallbackYear;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }
  return null;
}

export function resolveChaseSourcePeriod(
  input: {
    startDate?: string | null;
    endDate?: string | null;
    periodText?: string | null;
    title?: string | null;
  },
  referenceDate: Date,
): ObservedField<SourcePeriodV2> {
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;

  if (input.startDate && input.endDate) {
    const s = parseSingleCalendarDate(input.startDate, refYear);
    const e = parseSingleCalendarDate(input.endDate, refYear);
    if (s && e) {
      const period = makeSourcePeriod(s, e);
      if (period) return { state: "observed", value: period };
    }
  }

  const combined = `${input.periodText ?? ""} ${input.title ?? ""}`.trim();
  if (!combined) return { state: "not_exposed" };

  // Explicit ISO range: YYYY-MM-DD to/- YYYY-MM-DD
  const isoRange = /(\d{4}-\d{2}-\d{2})\s*(?:to|through|–|—|-)\s*(\d{4}-\d{2}-\d{2})/i.exec(combined);
  if (isoRange) {
    const period = makeSourcePeriod(isoRange[1], isoRange[2]);
    if (period) return { state: "observed", value: period };
  }

  // Explicit US slash range: MM/DD/YYYY - MM/DD/YYYY
  const slashRange = /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:to|through|–|—|-)\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(combined);
  if (slashRange) {
    const s = parseSingleCalendarDate(slashRange[1], refYear);
    const e = parseSingleCalendarDate(slashRange[2], refYear);
    if (s && e) {
      const period = makeSourcePeriod(s, e);
      if (period) return { state: "observed", value: period };
    }
  }

  // Named month day range: Jan 1[, 2026] - Jun 30, 2026
  const namedDayRange = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,\s*(\d{4}))?\s*(?:to|through|–|—|-)\s*([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,\s*(\d{4}))?\b/i.exec(combined);
  if (namedDayRange) {
    const m1 = MONTH_MAP[namedDayRange[1].toLowerCase()];
    const d1 = Number(namedDayRange[2]);
    const m2 = MONTH_MAP[namedDayRange[4].toLowerCase()];
    const d2 = Number(namedDayRange[5]);
    const y2 = namedDayRange[6] ? Number(namedDayRange[6]) : refYear;
    const y1 = namedDayRange[3] ? Number(namedDayRange[3]) : (m1 && m2 && m1 > m2 ? y2 - 1 : y2);
    if (m1 && m2) {
      const period = makeSourcePeriod(`${y1}-${pad2(m1)}-${pad2(d1)}`, `${y2}-${pad2(m2)}-${pad2(d2)}`);
      if (period) return { state: "observed", value: period };
    }
  }

  // Named month-only range: Jan-Jun [2026], Jul – Dec [2026], Oct-Dec [2026]
  const monthSpan = /\b([A-Za-z]{3,9})\.?\s*(?:to|through|–|—|-)\s*([A-Za-z]{3,9})\.?(?:\s+(\d{4}))?\b/i.exec(combined);
  if (monthSpan) {
    const m1 = MONTH_MAP[monthSpan[1].toLowerCase()];
    const m2 = MONTH_MAP[monthSpan[2].toLowerCase()];
    const year = monthSpan[3] ? Number(monthSpan[3]) : refYear;
    if (m1 && m2 && m1 <= m2) {
      const period = makeSourcePeriod(
        `${year}-${pad2(m1)}-01`,
        `${year}-${pad2(m2)}-${pad2(lastDayOfMonth(year, m2))}`,
      );
      if (period) return { state: "observed", value: period };
    }
  }

  // Quarter label: Q1..Q4 [2026]
  const quarterMatch = /\bQ([1-4])(?:\s+(\d{4}))?\b/i.exec(combined);
  if (quarterMatch) {
    const q = Number(quarterMatch[1]);
    const year = quarterMatch[2] ? Number(quarterMatch[2]) : refYear;
    const startM = (q - 1) * 3 + 1;
    const endM = startM + 2;
    const period = makeSourcePeriod(
      `${year}-${pad2(startM)}-01`,
      `${year}-${pad2(endM)}-${pad2(lastDayOfMonth(year, endM))}`,
    );
    if (period) return { state: "observed", value: period };
  }

  // Single month + year: Dec 2026 / December 2026
  const singleMonthYear = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{4})\b/i.exec(combined);
  if (singleMonthYear) {
    const m = MONTH_MAP[singleMonthYear[1].toLowerCase()];
    const year = Number(singleMonthYear[2]);
    if (m) {
      const period = makeSourcePeriod(`${year}-${pad2(m)}-01`, `${year}-${pad2(m)}-${pad2(lastDayOfMonth(year, m))}`);
      if (period) return { state: "observed", value: period };
    }
  }

  // Cadence-derived current windows
  if (/\bevery\s+4\s+years\b|\bquadrennial\b|\bglobal\s+entry\b|\btsa\s+precheck\b/i.test(combined)) {
    const period = makeSourcePeriod(`${refYear}-01-01`, `${refYear + 3}-12-31`);
    if (period) return { state: "observed", value: period };
  }
  if (/\bmonthly\b|\beach\s+month\b|\bper\s+month\b/i.test(combined)) {
    const period = makeSourcePeriod(
      `${refYear}-${pad2(refMonth)}-01`,
      `${refYear}-${pad2(refMonth)}-${pad2(lastDayOfMonth(refYear, refMonth))}`,
    );
    if (period) return { state: "observed", value: period };
  }
  if (/\bquarterly\b|\b5%\s+categories\b/i.test(combined)) {
    const startM = Math.floor((refMonth - 1) / 3) * 3 + 1;
    const endM = startM + 2;
    const period = makeSourcePeriod(
      `${refYear}-${pad2(startM)}-01`,
      `${refYear}-${pad2(endM)}-${pad2(lastDayOfMonth(refYear, endM))}`,
    );
    if (period) return { state: "observed", value: period };
  }
  if (/\bsemi-?annual(?:ly)?\b|\btwice\s+a\s+year\b/i.test(combined)) {
    const h1 = refMonth <= 6;
    const period = makeSourcePeriod(
      h1 ? `${refYear}-01-01` : `${refYear}-07-01`,
      h1 ? `${refYear}-06-30` : `${refYear}-12-31`,
    );
    if (period) return { state: "observed", value: period };
  }
  if (/\bannual(?:ly)?\b|\bcardmember\s+year\b|\bstatement\s+year\b|\bcalendar\s+year\b|\bper\s+year\b|\bthrough\s+12\/31\/(\d{4})\b/i.test(combined)) {
    const throughYear = /\bthrough\s+12\/31\/(\d{4})\b/i.exec(combined);
    const year = throughYear && Number(throughYear[1]) === refYear ? Number(throughYear[1]) : refYear;
    const period = makeSourcePeriod(`${year}-01-01`, `${year}-12-31`);
    if (period) return { state: "observed", value: period };
  }

  return { state: "not_exposed" };
}

function usdQuantity(amount: number): QuantityV1 {
  const rounded = Math.round(amount * 100) / 100;
  const formatted = Number.isInteger(rounded) ? `${rounded}.00` : rounded.toFixed(2);
  return { value: formatted, unit: "USD", currency: "USD" };
}

function percentQuantity(percent: number): QuantityV1 {
  const rounded = Math.round(percent * 100) / 100;
  return { value: String(rounded), unit: "percent", currency: null };
}

function countQuantity(count: number): QuantityV1 {
  return { value: String(Math.max(0, Math.round(count))), unit: "count", currency: null };
}

function normalizeFivePercentQuarterlyAmounts(
  title: string,
  used: number | null,
  target: number | null,
): { used: number | null; target: number | null } {
  // Freedom Flex 5% quarterly category trackers sometimes report $X of $1,500 spend
  // instead of $Y of $75 cash back. Normalize spend -> 5% cash back ($75 max).
  if (/(?:^|\D)5\s*%/i.test(title) && /\b(?:quarterly|categories|bonus)\b/i.test(title) && target === 1500) {
    return {
      used: used === null ? null : Math.round(used * 0.05 * 100) / 100,
      target: 75,
    };
  }
  return { used, target };
}

function buildUsageObservation(input: {
  title: string;
  category: "usage" | "offer";
  usedUsd: number | null;
  targetUsd: number | null;
  remainingUsd?: number | null;
  percentBack?: number | null;
  countUsed?: number | null;
  countTarget?: number | null;
  enrollmentState?: "enrolled" | "required" | "linking_required" | "not_required" | null;
  explicitComplete?: boolean | null;
  periodText?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  discriminator?: string;
  referenceDate: Date;
}): NormalizedBenefitObservationV3 | null {
  const title = cleanText(input.title, 200);
  if (!title) return null;

  const adjusted = normalizeFivePercentQuarterlyAmounts(title, input.usedUsd, input.targetUsd);
  let used = adjusted.used;
  const target = adjusted.target;
  if (used === null && target !== null && input.remainingUsd != null && input.remainingUsd <= target) {
    used = Math.max(0, Math.round((target - input.remainingUsd) * 100) / 100);
  }

  let earnedOrUsed: ObservedField<QuantityV1> = { state: "not_exposed" };
  let targetOrLimit: ObservedField<QuantityV1> = { state: "not_exposed" };
  let remaining: ObservedField<QuantityV1> = { state: "not_exposed" };

  if (used !== null && Number.isFinite(used) && used >= 0) {
    earnedOrUsed = { state: "observed", value: usdQuantity(used) };
  } else if (input.countUsed != null && Number.isFinite(input.countUsed) && input.countUsed >= 0) {
    earnedOrUsed = { state: "observed", value: countQuantity(input.countUsed) };
  }

  if (target !== null && Number.isFinite(target) && target > 0) {
    targetOrLimit = { state: "observed", value: usdQuantity(target) };
  } else if (input.countTarget != null && Number.isFinite(input.countTarget) && input.countTarget > 0) {
    targetOrLimit = { state: "observed", value: countQuantity(input.countTarget) };
  } else if (input.percentBack != null && Number.isFinite(input.percentBack) && input.percentBack > 0) {
    targetOrLimit = { state: "observed", value: percentQuantity(input.percentBack) };
  }

  if (input.remainingUsd != null && Number.isFinite(input.remainingUsd) && input.remainingUsd >= 0) {
    remaining = { state: "observed", value: usdQuantity(input.remainingUsd) };
  } else if (used !== null && target !== null && target >= used) {
    remaining = { state: "observed", value: usdQuantity(Math.max(0, target - used)) };
  }

  const isComplete = input.explicitComplete === true
    || (used !== null && target !== null && target > 0 && used >= target - 0.005)
    || (input.countUsed != null && input.countTarget != null && input.countTarget > 0 && input.countUsed >= input.countTarget);

  const activityKind: ActivityKind = isComplete
    ? "completed"
    : input.enrollmentState === "required" && used === null
      ? "enrollment_candidate"
      : "credit_usage";

  const trackerState: ObservedField<"not_started" | "in_progress" | "earned" | "completed"> = isComplete
    ? { state: "observed", value: "completed" }
    : (used !== null && used > 0) || (input.countUsed != null && input.countUsed > 0)
      ? { state: "observed", value: "in_progress" }
      : (used === 0 || input.countUsed === 0 || input.enrollmentState === "enrolled" || input.category === "offer")
        ? { state: "observed", value: "not_started" }
        : { state: "not_exposed" };

  const completionState: ObservedField<"complete" | "incomplete"> = isComplete
    ? { state: "observed", value: "complete" }
    : (used !== null || input.countUsed != null || input.explicitComplete === false || input.category === "offer")
      ? { state: "observed", value: "incomplete" }
      : { state: "not_exposed" };

  const enrollmentState: ObservedField<"enrolled" | "required" | "linking_required" | "not_required"> =
    input.enrollmentState
      ? { state: "observed", value: input.enrollmentState }
      : { state: "not_exposed" };

  const sourcePeriod = input.category === "usage"
    ? resolveChaseSourcePeriod(
      {
        startDate: input.startDate,
        endDate: input.endDate,
        periodText: input.periodText,
        title,
      },
      input.referenceDate,
    )
    : { state: "not_exposed" as const };

  const cleanedPeriodText = cleanText(input.periodText, 160);
  const period: ObservedField<string> = cleanedPeriodText
    ? { state: "observed", value: cleanedPeriodText }
    : { state: "not_exposed" };

  const keyBasis = sourcePeriod.state === "observed"
    ? `${title} ${sourcePeriod.value.startDate} ${sourcePeriod.value.endDate}`
    : `${title} ${cleanedPeriodText ?? ""} ${input.discriminator ?? ""}`.trim();

  const parsed = normalizedBenefitObservationV3Schema.safeParse({
    benefitKey: createBenefitKey({
      title: keyBasis,
      category: input.category,
      activityKind: "credit_usage",
    }),
    title,
    category: { state: "observed", value: input.category },
    activityKind,
    enrollmentState,
    trackerState,
    completionState,
    earnedOrUsed,
    targetOrLimit,
    remaining,
    period,
    sourcePeriod,
    confidence: "high",
    issueCodes: [],
  });
  return parsed.success ? parsed.data : null;
}

// Structured JSON payload schemas (embedded state or same-origin Chase session JSON)
const jsonBenefitItemSchema = z.object({
  id: z.string().max(200).optional(),
  title: z.string().max(240).optional(),
  name: z.string().max(240).optional(),
  benefitName: z.string().max(240).optional(),
  category: z.string().max(80).optional(),
  usedAmount: z.union([z.number(), z.string()]).optional().nullable(),
  earnedAmount: z.union([z.number(), z.string()]).optional().nullable(),
  spentAmount: z.union([z.number(), z.string()]).optional().nullable(),
  maxAmount: z.union([z.number(), z.string()]).optional().nullable(),
  targetAmount: z.union([z.number(), z.string()]).optional().nullable(),
  limitAmount: z.union([z.number(), z.string()]).optional().nullable(),
  remainingAmount: z.union([z.number(), z.string()]).optional().nullable(),
  status: z.string().max(80).optional().nullable(),
  enrollmentStatus: z.string().max(80).optional().nullable(),
  enrolled: z.boolean().optional().nullable(),
  activationRequired: z.boolean().optional().nullable(),
  completed: z.boolean().optional().nullable(),
  startDate: z.string().max(40).optional().nullable(),
  endDate: z.string().max(40).optional().nullable(),
  periodStartDate: z.string().max(40).optional().nullable(),
  periodEndDate: z.string().max(40).optional().nullable(),
  period: z.string().max(160).optional().nullable(),
  frequency: z.string().max(80).optional().nullable(),
}).passthrough();

const jsonOfferItemSchema = z.object({
  offerId: z.string().max(200).optional(),
  merchantName: z.string().max(160).optional(),
  title: z.string().max(200).optional(),
  headline: z.string().max(200).optional(),
  offerText: z.string().max(200).optional(),
  rewardDescription: z.string().max(200).optional(),
  percentBack: z.union([z.number(), z.string()]).optional().nullable(),
  cashBackAmount: z.union([z.number(), z.string()]).optional().nullable(),
  maxRewardAmount: z.union([z.number(), z.string()]).optional().nullable(),
  redeemedAmount: z.union([z.number(), z.string()]).optional().nullable(),
  status: z.string().max(80).optional().nullable(),
  added: z.boolean().optional().nullable(),
  redeemed: z.boolean().optional().nullable(),
  expirationDate: z.string().max(80).optional().nullable(),
  daysLeft: z.number().int().nonnegative().optional().nullable(),
}).passthrough();

const jsonAccountSchema = z.object({
  accountId: z.union([z.string(), z.number()]).optional(),
  cardIdentifier: z.string().max(256).optional(),
  productName: z.string().max(200).optional(),
  cardName: z.string().max(200).optional(),
  displayName: z.string().max(200).optional(),
  endingDigits: z.string().max(20).optional(),
  lastFour: z.string().max(20).optional(),
  mask: z.string().max(20).optional(),
  accountNumberDisplay: z.string().max(32).optional(),
  status: z.string().max(80).optional(),
  closed: z.boolean().optional(),
  relationship: z.string().max(80).optional(),
  authorizedUser: z.boolean().optional(),
  benefits: z.array(jsonBenefitItemSchema).max(300).optional(),
  trackers: z.array(jsonBenefitItemSchema).max(300).optional(),
  offers: z.array(jsonOfferItemSchema).max(300).optional(),
  chaseOffers: z.array(jsonOfferItemSchema).max(300).optional(),
}).passthrough();

const jsonPayloadSchema = z.object({
  accounts: z.array(jsonAccountSchema).max(100).optional(),
  cards: z.array(jsonAccountSchema).max(100).optional(),
}).passthrough();

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const cleaned = value.replace(/[$,%\s,]/g, "");
    if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function extractFourDigits(candidates: Array<string | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate || POSSIBLE_FULL_CARD_NUMBER.test(candidate)) continue;
    const digits = candidate.match(/\d+/g)?.join("") ?? "";
    if (digits.length === 4) return digits;
    const tailMatch = /(?:••••|\.\.\.|ending\s+in\s+|[-•*xX])(\d{4})\b/.exec(candidate);
    if (tailMatch) return tailMatch[1];
  }
  return null;
}

function resolveEnrollmentState(input: {
  enrolled?: boolean | null;
  activationRequired?: boolean | null;
  statusText?: string | null;
}): "enrolled" | "required" | "linking_required" | "not_required" | null {
  if (input.activationRequired === true) return "required";
  if (input.enrolled === true) return "enrolled";
  const text = (input.statusText ?? "").toLowerCase();
  if (!text) return null;
  if (/\b(?:link\s+account|linking\s+required|connect\s+account)\b/.test(text)) return "linking_required";
  if (/\b(?:activation\s+required|activate\s+now|not\s+activated|not\s+enrolled|enroll\s+now|available\s+to\s+add|add\s+to\s+card)\b/.test(text)) {
    return "required";
  }
  if (/\b(?:activated|enrolled|added\s+to\s+card|added)\b/.test(text)) return "enrolled";
  if (/\b(?:no\s+enrollment|automatic)\b/.test(text)) return "not_required";
  return null;
}

export function parseChaseJsonPayload(
  rawPayload: unknown,
  referenceDate: Date = new Date(),
): ChaseCollectionResult {
  const parsed = jsonPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return { cards: [], unknownVariantCount: 0, issueCodes: ["response_schema_invalid"] };
  }

  const rawAccounts = parsed.data.accounts ?? parsed.data.cards ?? [];
  const cards: TransientChaseCardObservation[] = [];
  const seenTokens = new Set<string>();
  let unknownVariantCount = 0;

  for (const account of rawAccounts) {
    const relationship = (account.relationship ?? "").toUpperCase();
    if (account.authorizedUser === true
      || relationship === "AU"
      || relationship === "AUTHORIZED_USER"
      || relationship === "SUPPLEMENTARY"
      || relationship === "SUPP") {
      continue;
    }

    const productName = cleanText(account.productName ?? account.cardName ?? account.displayName, 160);
    const endingDigits = extractFourDigits([
      account.endingDigits,
      account.lastFour,
      account.mask,
      account.accountNumberDisplay,
    ]);
    if (!productName || !endingDigits) {
      unknownVariantCount += 1;
      continue;
    }

    const rawId = account.cardIdentifier ?? (account.accountId != null ? String(account.accountId) : null);
    const rawAccountToken = rawId && !POSSIBLE_FULL_CARD_NUMBER.test(rawId)
      ? `chase-acct:${rawId}`
      : `chase-card:${productName.toLowerCase()}:${endingDigits}`;
    if (seenTokens.has(rawAccountToken)) continue;
    seenTokens.add(rawAccountToken);

    const statusUpper = (account.status ?? "").toUpperCase();
    const canceled = account.closed === true || statusUpper.includes("CLOSED") || statusUpper.includes("CANCELED");
    if (canceled) {
      cards.push({
        rawAccountToken,
        productName,
        endingDigits,
        canceled: true,
        benefits: [],
        issueCodes: [],
      });
      continue;
    }

    const benefitMap = new Map<string, NormalizedBenefitObservationV3>();
    const rawBenefits = [...(account.benefits ?? []), ...(account.trackers ?? [])];
    for (const item of rawBenefits) {
      const itemCategory = (item.category ?? "usage").toLowerCase();
      if (itemCategory !== "usage" && itemCategory !== "credit" && itemCategory !== "statement_credit") {
        continue;
      }
      const title = cleanText(item.title ?? item.benefitName ?? item.name, 200);
      if (!title) continue;
      const statusStr = `${item.status ?? ""} ${item.enrollmentStatus ?? ""}`.trim();
      const explicitComplete = item.completed === true
        || /\b(?:completed|achieved|earned\s+in\s+full|fully\s+used|redeemed)\b/i.test(statusStr)
        ? true
        : item.completed === false
          ? false
          : null;

      const usedUsd = toFiniteNumber(item.usedAmount ?? item.earnedAmount ?? item.spentAmount);
      const targetUsd = toFiniteNumber(item.maxAmount ?? item.targetAmount ?? item.limitAmount);
      const countMatch = usedUsd === null
        ? /\b(\d{1,2})\s+of\s+(\d{1,2})\s+(?:[a-z0-9-]+\s+){0,4}(?:credits?|boardings?|passes?|check-?ins?)\b/i.exec(`${title} ${statusStr}`)
        : null;

      const obs = buildUsageObservation({
        title,
        category: "usage",
        usedUsd,
        targetUsd,
        remainingUsd: toFiniteNumber(item.remainingAmount),
        countUsed: countMatch ? Number(countMatch[1]) : null,
        countTarget: countMatch ? Number(countMatch[2]) : null,
        enrollmentState: resolveEnrollmentState({
          enrolled: item.enrolled,
          activationRequired: item.activationRequired,
          statusText: statusStr,
        }),
        explicitComplete,
        periodText: item.period ?? item.frequency ?? null,
        startDate: item.startDate ?? item.periodStartDate ?? null,
        endDate: item.endDate ?? item.periodEndDate ?? null,
        discriminator: item.id,
        referenceDate,
      });
      if (obs && !benefitMap.has(obs.benefitKey)) {
        benefitMap.set(obs.benefitKey, obs);
      }
    }

    const rawOffers = [...(account.offers ?? []), ...(account.chaseOffers ?? [])];
    for (const offer of rawOffers) {
      const statusUpperOffer = (offer.status ?? "").toUpperCase();
      if (statusUpperOffer === "EXPIRED") continue;
      const merchant = cleanText(offer.merchantName ?? offer.title, 120);
      const reward = cleanText(offer.headline ?? offer.offerText ?? offer.rewardDescription, 120);
      const combinedTitle = merchant && reward && !reward.toLowerCase().includes(merchant.toLowerCase())
        ? `${merchant} — ${reward}`
        : merchant ?? reward;
      if (!combinedTitle) continue;

      const isRedeemed = offer.redeemed === true || statusUpperOffer === "REDEEMED";
      const isAdded = offer.added === true || statusUpperOffer === "ADDED" || statusUpperOffer === "ACTIVATED";
      const redeemedUsd = toFiniteNumber(offer.redeemedAmount);
      const maxUsd = toFiniteNumber(offer.maxRewardAmount ?? offer.cashBackAmount);
      const percentBack = toFiniteNumber(offer.percentBack);
      const periodLabel = offer.expirationDate
        ? `Expires ${offer.expirationDate}`
        : offer.daysLeft != null
          ? `${offer.daysLeft}d left`
          : null;

      const obs = buildUsageObservation({
        title: `Chase Offer: ${combinedTitle}`,
        category: "offer",
        usedUsd: isRedeemed ? (redeemedUsd ?? maxUsd ?? 0) : (redeemedUsd ?? 0),
        targetUsd: maxUsd,
        percentBack,
        enrollmentState: isRedeemed || isAdded ? "enrolled" : "required",
        explicitComplete: isRedeemed,
        periodText: periodLabel,
        discriminator: offer.offerId,
        referenceDate,
      });
      if (obs && !benefitMap.has(obs.benefitKey)) {
        benefitMap.set(obs.benefitKey, obs);
      }
    }

    cards.push({
      rawAccountToken,
      productName,
      endingDigits,
      benefits: Array.from(benefitMap.values()).sort(
        (a, b) => a.title.localeCompare(b.title) || a.benefitKey.localeCompare(b.benefitKey),
      ),
      issueCodes: [],
    });
  }

  return {
    cards,
    unknownVariantCount,
    issueCodes: unknownVariantCount > 0 ? ["unknown_account_variant"] : [],
  };
}

// Live authenticated DOM extraction on Chase benefits & Chase Offers pages
const CARD_HEADER_REGEX = /^(.{4,110}?)(?:\s*(?:\(\.\.\.(\d{4})\)|••••\s*(\d{4})|•{3,4}\s*(\d{4})|\.\.\.(\d{4})|ending\s+in\s+(\d{4})|-\s*(\d{4})))\s*$/i;

function parseCardHeaderLabel(rawText: string): { productName: string; endingDigits: string } | null {
  const cleaned = cleanText(rawText, 180);
  if (!cleaned) return null;
  const match = CARD_HEADER_REGEX.exec(cleaned);
  if (!match) return null;
  const productCandidate = cleanText(match[1].replace(/[-–—•|(]+$/, ""), 140);
  const digits = match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? match[7];
  if (!productCandidate || !digits) return null;
  // Require either a known Chase product match or explicit Chase/Sapphire/Freedom/Ink/Ritz/United/Southwest/IHG/Marriott naming
  const resolved = resolveChaseBrowserProduct(productCandidate);
  if (resolved.disposition !== "matched"
    && !/\b(?:chase|sapphire|freedom|ink|ritz-?carlton|united|southwest|ihg|marriott|aeroplan|hyatt)\b/i.test(productCandidate)) {
    return null;
  }
  return { productName: productCandidate, endingDigits: digits };
}

function parseAmountsFromText(text: string): {
  usedUsd: number | null;
  targetUsd: number | null;
  remainingUsd: number | null;
  percentBack: number | null;
  countUsed: number | null;
  countTarget: number | null;
  explicitComplete: boolean | null;
} {
  let usedUsd: number | null = null;
  let targetUsd: number | null = null;
  let remainingUsd: number | null = null;
  let percentBack: number | null = null;
  let countUsed: number | null = null;
  let countTarget: number | null = null;
  let explicitComplete: boolean | null = null;

  // "$185.00 of $300.00 earned/used/spent" or "$185 / $300"
  const usedOfTarget = /\$([0-9,]+(?:\.\d{1,2})?)\s*(?:of|\/)\s*\$([0-9,]+(?:\.\d{1,2})?)\s*(?:earned|used|spent|redeemed|claimed)?/i.exec(text);
  if (usedOfTarget) {
    const first = toFiniteNumber(usedOfTarget[1]);
    const second = toFiniteNumber(usedOfTarget[2]);
    if (/\b(?:remaining|left)\b/i.test(text) && !/\b(?:earned|used|spent)\b/i.test(usedOfTarget[0])) {
      remainingUsd = first;
      targetUsd = second;
    } else {
      usedUsd = first;
      targetUsd = second;
    }
  }

  // "$115.00 remaining of $300.00"
  if (usedUsd === null) {
    const remOfTarget = /\$([0-9,]+(?:\.\d{1,2})?)\s*(?:remaining|left)\s*(?:of|out\s+of)\s*\$([0-9,]+(?:\.\d{1,2})?)/i.exec(text);
    if (remOfTarget) {
      remainingUsd = toFiniteNumber(remOfTarget[1]);
      targetUsd = toFiniteNumber(remOfTarget[2]);
    }
  }

  // "Earned $300" / "Redeemed $15.00"
  if (usedUsd === null) {
    const earnedOnly = /\b(?:earned|used|redeemed)\s*\$([0-9,]+(?:\.\d{1,2})?)/i.exec(text);
    if (earnedOnly) {
      usedUsd = toFiniteNumber(earnedOnly[1]);
    }
  }

  // "Up to $150" or "$300 Annual Travel Credit" fallback target
  if (targetUsd === null) {
    const upTo = /\bup\s+to\s+\$([0-9,]+(?:\.\d{1,2})?)/i.exec(text)
      ?? /\$([0-9,]+(?:\.\d{1,2})?)\s+(?:annual|monthly|semi-?annual|quarterly|select|chase|hotel|travel|dining|stubhub|doordash|lyft|apple|peloton|global\s+entry)/i.exec(text);
    if (upTo) targetUsd = toFiniteNumber(upTo[1]);
  }

  // Count-based trackers: "2 of 4 upgraded boardings used" or "2 of 2 United Club One-Time Passes"
  const countMatch = /\b(\d{1,2})\s+of\s+(\d{1,2})\s+(?:[a-z0-9-]+\s+){0,4}(?:credits?|boardings?|passes?|check-?ins?)\s*(?:used|redeemed)?\b/i.exec(text);
  if (countMatch && usedUsd === null) {
    countUsed = Number(countMatch[1]);
    countTarget = Number(countMatch[2]);
  }

  const pctMatch = /\b(\d{1,2}(?:\.\d+)?)\s*%\s*(?:cash\s*back|back)\b/i.exec(text);
  if (pctMatch) {
    percentBack = Number(pctMatch[1]);
  }

  if (/\b(?:completed|all\s+set|fully\s+earned|redeemed|100%\s+used)\b/i.test(text)) {
    explicitComplete = true;
  } else if (/\b(?:not\s+started|0%\s+used)\b/i.test(text)) {
    explicitComplete = false;
  }

  return { usedUsd, targetUsd, remainingUsd, percentBack, countUsed, countTarget, explicitComplete };
}

function extractBenefitsAndOffersFromScope(
  scope: ParentNode,
  referenceDate: Date,
): NormalizedBenefitObservationV3[] {
  const results = new Map<string, NormalizedBenefitObservationV3>();

  // 1. Explicit or semantic benefit tracker items
  const benefitNodes = Array.from(
    scope.querySelectorAll<HTMLElement>(
      '[data-chase-benefit], [data-testid*="benefit-card"], [data-testid*="benefit-tracker"], [data-testid*="credit-tracker"], .chase-benefit-card',
    ),
  );
  for (const node of benefitNodes) {
    const rawTitle = node.getAttribute("data-benefit-title")
      ?? node.querySelector("h3, h4, [data-testid*='title'], .benefit-title")?.textContent
      ?? null;
    const title = cleanText(rawTitle, 200);
    if (!title) continue;
    const fullText = cleanText(node.textContent ?? "", 800) ?? "";
    const parsedAmounts = parseAmountsFromText(fullText);
    const dataUsed = toFiniteNumber(node.getAttribute("data-used-amount"));
    const dataTarget = toFiniteNumber(node.getAttribute("data-max-amount") ?? node.getAttribute("data-target-amount"));
    const periodAttr = node.getAttribute("data-period")
      ?? node.querySelector("[data-testid*='period'], .benefit-period, time")?.textContent
      ?? null;
    const startAttr = node.getAttribute("data-start-date");
    const endAttr = node.getAttribute("data-end-date");
    const statusAttr = node.getAttribute("data-enrollment-state") ?? fullText;

    const obs = buildUsageObservation({
      title,
      category: "usage",
      usedUsd: dataUsed ?? parsedAmounts.usedUsd ?? (parsedAmounts.targetUsd !== null ? 0 : null),
      targetUsd: dataTarget ?? parsedAmounts.targetUsd,
      remainingUsd: parsedAmounts.remainingUsd,
      countUsed: parsedAmounts.countUsed,
      countTarget: parsedAmounts.countTarget,
      enrollmentState: resolveEnrollmentState({ statusText: statusAttr }),
      explicitComplete: parsedAmounts.explicitComplete,
      periodText: periodAttr ?? fullText,
      startDate: startAttr,
      endDate: endAttr,
      referenceDate,
    });
    if (obs && !results.has(obs.benefitKey)) {
      results.set(obs.benefitKey, obs);
    }
  }

  // 2. Explicit or semantic Chase Offers tiles
  const offerNodes = Array.from(
    scope.querySelectorAll<HTMLElement>(
      '[data-chase-offer], [data-testid*="offer-tile"], [data-testid*="merchant-offer"], [data-offer-id], .chase-offer-tile',
    ),
  );
  for (const node of offerNodes) {
    const merchant = cleanText(
      node.getAttribute("data-merchant-name")
        ?? node.querySelector("h3, h4, [data-testid*='merchant'], .offer-merchant")?.textContent,
      120,
    );
    const reward = cleanText(
      node.getAttribute("data-offer-reward")
        ?? node.querySelector("[data-testid*='reward'], .offer-reward, p")?.textContent,
      120,
    );
    if (!merchant && !reward) continue;
    const fullText = cleanText(node.textContent ?? "", 600) ?? "";
    if (/\bexpired\b/i.test(fullText)) continue;
    const amounts = parseAmountsFromText(fullText);
    const isRedeemed = /\bredeemed\b/i.test(fullText) || node.getAttribute("data-offer-status")?.toLowerCase() === "redeemed";
    const isAdded = /\badded(?:\s+to\s+card)?\b/i.test(fullText) || node.getAttribute("data-offer-status")?.toLowerCase() === "added";
    const expiryMatch = /\b(?:expires?\s+[A-Za-z0-9,/\s]+|\d+\s*d(?:ays?)?\s+left)\b/i.exec(fullText);
    const label = merchant && reward && !reward.toLowerCase().includes(merchant.toLowerCase())
      ? `${merchant} — ${reward}`
      : merchant ?? reward!;

    const obs = buildUsageObservation({
      title: `Chase Offer: ${label}`,
      category: "offer",
      usedUsd: isRedeemed ? (amounts.usedUsd ?? amounts.targetUsd ?? 0) : (amounts.usedUsd ?? 0),
      targetUsd: toFiniteNumber(node.getAttribute("data-max-amount")) ?? amounts.targetUsd,
      percentBack: amounts.percentBack,
      enrollmentState: isRedeemed || isAdded ? "enrolled" : "required",
      explicitComplete: isRedeemed,
      periodText: node.getAttribute("data-expiration") ?? expiryMatch?.[0] ?? null,
      discriminator: node.getAttribute("data-offer-id") ?? undefined,
      referenceDate,
    });
    if (obs && !results.has(obs.benefitKey)) {
      results.set(obs.benefitKey, obs);
    }
  }

  return Array.from(results.values()).sort(
    (a, b) => a.title.localeCompare(b.title) || a.benefitKey.localeCompare(b.benefitKey),
  );
}

export function extractChaseDomObservations(
  root: Document = document,
  referenceDate: Date = new Date(),
): ChaseCollectionResult {
  const mergedByToken = new Map<string, TransientChaseCardObservation>();
  let unknownVariantCount = 0;

  // 1. Parse any embedded structured JSON state scripts rendered by the Chase SPA
  const stateScripts = Array.from(
    root.querySelectorAll<HTMLScriptElement>(
      'script[type="application/json"][data-chase-benefits-state], script#__CHASE_BENEFITS_STATE__[type="application/json"]',
    ),
  );
  for (const script of stateScripts) {
    const raw = script.textContent?.trim();
    if (!raw) continue;
    try {
      const parsed = parseChaseJsonPayload(JSON.parse(raw), referenceDate);
      unknownVariantCount += parsed.unknownVariantCount;
      for (const card of parsed.cards) {
        mergedByToken.set(card.rawAccountToken, card);
      }
    } catch {
      // Malformed script tags are ignored safely in favor of DOM extraction.
    }
  }

  // 2. Parse explicit card sections in the live DOM
  const cardElements = Array.from(
    root.querySelectorAll<HTMLElement>(
      '[data-chase-card], [data-testid*="card-benefits-section"], [data-testid*="account-benefits-card"]',
    ),
  );
  for (const cardEl of cardElements) {
    const rel = (cardEl.getAttribute("data-relationship") ?? "").toUpperCase();
    if (rel === "AU" || rel === "AUTHORIZED_USER" || rel === "SUPP") continue;

    const attrProduct = cleanText(
      cardEl.getAttribute("data-card-product")
        ?? cardEl.getAttribute("data-product-name")
        ?? cardEl.getAttribute("data-card-name"),
      160,
    );
    const attrEnding = extractFourDigits([
      cardEl.getAttribute("data-card-ending")
        ?? cardEl.getAttribute("data-last-four")
        ?? cardEl.getAttribute("data-ending-digits")
        ?? undefined,
    ]);
    const headingText = cardEl.querySelector("h1, h2, h3, [data-testid*='card-name']")?.textContent ?? "";
    const parsedHeader = parseCardHeaderLabel(headingText);

    const productName = attrProduct ?? parsedHeader?.productName ?? null;
    const endingDigits = attrEnding ?? parsedHeader?.endingDigits ?? null;
    if (!productName || !endingDigits) {
      unknownVariantCount += 1;
      continue;
    }

    const rawId = cardEl.getAttribute("data-account-id");
    const rawAccountToken = rawId && !POSSIBLE_FULL_CARD_NUMBER.test(rawId)
      ? `chase-acct:${rawId}`
      : `chase-card:${productName.toLowerCase()}:${endingDigits}`;
    const canceled = cardEl.getAttribute("data-card-status")?.toLowerCase() === "closed"
      || cardEl.getAttribute("data-card-status")?.toLowerCase() === "canceled";

    const domBenefits = canceled ? [] : extractBenefitsAndOffersFromScope(cardEl, referenceDate);
    const existing = mergedByToken.get(rawAccountToken);
    if (existing) {
      const combined = new Map(existing.benefits.map((b) => [b.benefitKey, b]));
      for (const b of domBenefits) {
        if (!combined.has(b.benefitKey)) combined.set(b.benefitKey, b);
      }
      existing.benefits = Array.from(combined.values()).sort(
        (a, b) => a.title.localeCompare(b.title) || a.benefitKey.localeCompare(b.benefitKey),
      );
    } else {
      mergedByToken.set(rawAccountToken, {
        rawAccountToken,
        productName,
        endingDigits,
        ...(canceled ? { canceled: true as const } : {}),
        benefits: domBenefits,
        issueCodes: [],
      });
    }
  }

  // 3. Single-card page switcher fallback (e.g., active card header + page-level trackers/offers)
  if (mergedByToken.size === 0) {
    const switcherCandidates = Array.from(
      root.querySelectorAll<HTMLElement>(
        '[data-testid*="account-selector"], [data-testid*="card-selector"], [data-testid*="selected-card"], h1, h2',
      ),
    );
    let activeCard: { productName: string; endingDigits: string } | null = null;
    for (const candidate of switcherCandidates) {
      const parsed = parseCardHeaderLabel(candidate.textContent ?? "");
      if (parsed) {
        activeCard = parsed;
        break;
      }
    }
    if (activeCard) {
      const rawAccountToken = `chase-card:${activeCard.productName.toLowerCase()}:${activeCard.endingDigits}`;
      const benefits = extractBenefitsAndOffersFromScope(root, referenceDate);
      mergedByToken.set(rawAccountToken, {
        rawAccountToken,
        productName: activeCard.productName,
        endingDigits: activeCard.endingDigits,
        benefits,
        issueCodes: [],
      });
    }
  }

  const cards = Array.from(mergedByToken.values());
  return {
    cards,
    unknownVariantCount,
    issueCodes: unknownVariantCount > 0 ? ["unknown_account_variant"] : [],
  };
}

export type ChaseFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ChaseReadClientOptions {
  root?: Document;
  location?: Pick<Location, "origin" | "protocol" | "hostname" | "pathname" | "hash">;
  fetch?: ChaseFetch;
  sameOriginEndpointPath?: string | null;
  timeoutMs?: number;
}

export class ChaseReadError extends Error {
  constructor(public readonly issueCode: IssueCode) {
    super(issueCode);
    this.name = "ChaseReadError";
  }
}

export class ChaseBenefitCollector {
  private readonly root: Document;
  private readonly getLocation: () => Pick<Location, "origin" | "protocol" | "hostname" | "pathname" | "hash">;
  private readonly fetchImpl: ChaseFetch;
  private readonly sameOriginEndpointPath: string | null;
  private readonly timeoutMs: number;

  constructor(options: ChaseReadClientOptions = {}) {
    this.root = options.root ?? document;
    this.getLocation = () => options.location ?? window.location;
    this.fetchImpl = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
    this.sameOriginEndpointPath = options.sameOriginEndpointPath ?? null;
    this.timeoutMs = options.timeoutMs ?? 8_000;
  }

  async collect(signal: AbortSignal, referenceDate: Date = new Date()): Promise<ChaseCollectionResult> {
    if (signal.aborted) throw new ChaseReadError("scan_cancelled");
    const loc = this.getLocation();
    if (!isSupportedChaseOrigin(loc) || isChaseAuthOrLoginRoute(loc)) {
      throw new ChaseReadError("signed_out");
    }

    let apiResult: ChaseCollectionResult | null = null;
    if (this.sameOriginEndpointPath && this.sameOriginEndpointPath.startsWith("/")) {
      apiResult = await this.readSameOriginJson(`${loc.origin}${this.sameOriginEndpointPath}`, signal, referenceDate);
    }

    if (signal.aborted) throw new ChaseReadError("scan_cancelled");
    const domResult = extractChaseDomObservations(this.root, referenceDate);

    if (!apiResult) return domResult;

    const merged = new Map<string, TransientChaseCardObservation>();
    for (const card of apiResult.cards) {
      merged.set(card.rawAccountToken, card);
    }
    for (const domCard of domResult.cards) {
      const existing = Array.from(merged.values()).find(
        (c) => c.endingDigits === domCard.endingDigits
          && c.productName.toLowerCase() === domCard.productName.toLowerCase(),
      );
      if (existing) {
        const byKey = new Map(existing.benefits.map((b) => [b.benefitKey, b]));
        for (const b of domCard.benefits) {
          if (!byKey.has(b.benefitKey)) byKey.set(b.benefitKey, b);
        }
        existing.benefits = Array.from(byKey.values()).sort(
          (a, b) => a.title.localeCompare(b.title) || a.benefitKey.localeCompare(b.benefitKey),
        );
      } else {
        merged.set(domCard.rawAccountToken, domCard);
      }
    }

    const unknownVariantCount = apiResult.unknownVariantCount + domResult.unknownVariantCount;
    const issueCodes = Array.from(new Set([...apiResult.issueCodes, ...domResult.issueCodes]));
    return {
      cards: Array.from(merged.values()),
      unknownVariantCount,
      issueCodes,
    };
  }

  private async readSameOriginJson(
    exactUrl: string,
    signal: AbortSignal,
    referenceDate: Date,
  ): Promise<ChaseCollectionResult | null> {
    const timeoutController = new AbortController();
    let timedOut = false;
    const forwardAbort = () => timeoutController.abort(signal.reason);
    signal.addEventListener("abort", forwardAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchImpl(exactUrl, {
        method: "GET",
        headers: { accept: "application/json" },
        credentials: "include",
        redirect: "manual",
        signal: timeoutController.signal,
      });
      if (response.type === "opaqueredirect" || response.redirected || response.url !== exactUrl) {
        throw new ChaseReadError("redirect_rejected");
      }
      if (response.status === 401 || response.status === 403) {
        throw new ChaseReadError("signed_out");
      }
      if (response.status === 404) return null;
      if (!response.ok) throw new ChaseReadError("http_error");
      const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
      if (!/^application\/json(?:\s*;|$)/.test(contentType)) return null;
      const rawJson: unknown = await response.json();
      return parseChaseJsonPayload(rawJson, referenceDate);
    } catch (error) {
      if (signal.aborted) throw new ChaseReadError("scan_cancelled");
      if (timedOut) throw new ChaseReadError("request_timeout");
      if (error instanceof ChaseReadError) throw error;
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", forwardAbort);
    }
  }
}
