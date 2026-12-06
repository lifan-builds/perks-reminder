// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { sha256Hex } from './sha256.js';
import type { StatementMetadata } from './types.js';

const MONTH_INDEX: Record<string, number> = {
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

const BILL_PAYMENT_OR_NOISE_PATTERNS: readonly RegExp[] = [
  /\b(?:online|mobile|automatic|electronic|web|direct\s+debit|ach|phone)\s+(?:payment|pymt)\b/i,
  /\bautopay\b/i,
  /\bpayment\s*[-–—]?\s*thank\s+you\b/i,
  /\bthank\s+you\s*[-–—]?\s*payment\b/i,
  /\bpayment\s+received\b/i,
  /\bepayment\b/i,
  /\bbalance\s+transfer\b/i,
  /\b(?:previous|opening|new|closing|ending|statement)\s+balance\b/i,
  /\bminimum\s+payment\s+due\b/i,
  /\btotal\s+(?:payments|credits|charges|fees|interest|new\s+charges)\b/i,
  /\b(?:annual|renewal)\s+membership\s+fee\b/i,
  /\binterest\s+charge\b/i,
  /\blate\s+payment\s+fee\b/i,
  /\bcash\s+advance\b/i,
  /\bcredit\s+limit\b/i,
  /\bavailable\s+credit\b/i,
];

const EXPLICIT_CREDIT_DESCRIPTION_RE =
  /\b(?:statement\s+credit|stmt\s+cr(?:edit)?|benefit\s+credit|fee\s+reimbursement|airline\s+fee|travel\s+credit|dining\s+credit|hotel\s+credit|resort\s+credit|flight\s+credit|rideshare\s+credit|saks\s+(?:fifth\s+ave(?:nue)?\s+)?credit|platinum\s+saks|digital\s+entertainment|resy\s+credit|platinum\s+resy|lululemon\s+credit|platinum\s+lululemon|dunkin['’]?\s+credit|amex\s+dunkin|walmart\+?\s+(?:plus\s+)?(?:membership\s+)?credit|clear\+?\s+(?:plus\s+)?(?:membership\s+)?credit|equinox\s+credit|oura\s+(?:ring\s+)?credit|uber\s+one\s+(?:membership\s+)?credit|dell\s+(?:technologies\s+)?(?:statement\s+)?credit|adobe\s+credit|indeed\s+credit|wireless\s+(?:bill\s+)?credit|flexible\s+business\s+credit|chatgpt\s+(?:business\s+)?credit|delta\s+stays\s+credit|hilton\s+(?:resort|property|quarterly)?\s*credit|doordash\s+(?:credit|promo)|lyft\s+credit|instacart\+?\s+credit|stubhub\s+credit|the\s+edit\s+credit|fine\s+dining\s+credit|splurge\s+credit|blacklane\s+credit|global\s+entry|tsa\s+precheck|nexus\s+(?:fee\s+)?credit|apple\s+subscriptions?\s+credit|peloton\s+credit|united\s+(?:hotels?|travel|purchase)\s+credit|renowned\s+hotels?\s+credit|jsx\s+credit|avis.*credit|budget.*credit|turo\s+credit|google\s+workspace\s+credit|ziprecruiter\s+credit|giftcards\.com\s+credit|vacations\s+credit|bilt\s+(?:travel|hotel|cash)\s+credit|amex\s+[a-z0-9+'&\s]{2,28}\s+credit|platinum\s+[a-z0-9+'&\s]{2,28}\s+credit|rebate|reimbursement)\b/i;

const ISSUER_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bamerican\s+express\b|\bamex\b/i, 'American Express'],
  [/\bchase\b|\bjpmorgan\b/i, 'Chase'],
  [/\bcapital\s+one\b/i, 'Capital One'],
  [/\bciti(?:bank|cards)?\b/i, 'Citi'],
  [/\bbank\s+of\s+america\b|\bbofa\b/i, 'Bank of America'],
  [/\bu\.?s\.?\s*bank\b/i, 'U.S. Bank'],
  [/\bwells\s+fargo\b/i, 'Wells Fargo'],
  [/\bbilt\b/i, 'Bilt'],
  [/\bhsbc\b/i, 'HSBC'],
];

const CARD_PRODUCT_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bbusiness\s+platinum\b/i, 'American Express Business Platinum Card'],
  [/\b(?:the\s+)?platinum\s+card\b|\bamex\s+platinum\b/i, 'American Express Platinum Card'],
  [/\bbusiness\s+gold\b/i, 'American Express Business Gold Card'],
  [/\b(?:american\s+express\s+)?gold\s+card\b|\bamex\s+gold\b/i, 'American Express Gold Card'],
  [/\bhilton\s+honors[\s®]*aspire\b|\bamex\s+aspire\b/i, 'Hilton Honors American Express Aspire Card'],
  [/\bhilton\s+honors[\s®]*surpass\b/i, 'Hilton Honors American Express Surpass Card'],
  [/\bmarriott\s+bonvoy\s+brilliant\b/i, 'Marriott Bonvoy Brilliant American Express Card'],
  [/\bdelta\s+skymiles[\s®]*reserve\b/i, 'Delta SkyMiles Reserve American Express Card'],
  [/\bdelta\s+skymiles[\s®]*platinum\b/i, 'Delta SkyMiles Platinum American Express Card'],
  [/\bdelta\s+skymiles[\s®]*gold\b/i, 'Delta SkyMiles Gold American Express Card'],
  [/\bsapphire\s+reserve\s+for\s+business\b/i, 'Chase Sapphire Reserve for Business'],
  [/\bsapphire\s+reserve\b|\bchase\s+csr\b/i, 'Chase Sapphire Reserve'],
  [/\bsapphire\s+preferred\b|\bchase\s+csp\b/i, 'Chase Sapphire Preferred'],
  [/\britz[- ]carlton\b/i, 'The Ritz-Carlton Credit Card'],
  [/\bventure\s+x\b/i, 'Capital One Venture X'],
  [/\bstrata\s+elite\b/i, 'Citi Strata Elite'],
  [/\bbilt\s+palladium\b/i, 'Bilt Palladium Card'],
  [/\bbilt\s+obsidian\b/i, 'Bilt Obsidian Card'],
  [/\bbilt\s+blue\b/i, 'Bilt Blue Card'],
];

export type DetectedHeaderMetadata = Pick<
  StatementMetadata,
  | 'detectedCardDigits'
  | 'detectedIssuer'
  | 'detectedCardProduct'
  | 'statementPeriodStart'
  | 'statementPeriodEnd'
>;

export interface ParsedAmountToken {
  signedAmount: number;
  magnitude: number;
  explicitSign: 'negative' | 'positive' | 'cr' | 'parens' | 'none';
}

export function isBillPaymentOrNoise(description: string): boolean {
  return BILL_PAYMENT_OR_NOISE_PATTERNS.some((pattern) => pattern.test(description));
}

export function hasExplicitCreditSignal(description: string): boolean {
  return EXPLICIT_CREDIT_DESCRIPTION_RE.test(description);
}

export function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  return toIsoDate(year, month, day) === value;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt.toISOString().slice(0, 10);
}

function normalizeTwoDigitYear(twoDigit: number): number {
  return twoDigit >= 70 ? 1900 + twoDigit : 2000 + twoDigit;
}

function inferYearForMonth(
  month: number,
  context: { closingDateIso?: string | null; referenceDate: Date }
): number {
  if (context.closingDateIso) {
    const closingYear = Number(context.closingDateIso.slice(0, 4));
    const closingMonth = Number(context.closingDateIso.slice(5, 7));
    if (closingMonth <= 2 && month >= 11) {
      return closingYear - 1;
    }
    return closingYear;
  }
  const refYear = context.referenceDate.getUTCFullYear();
  const refMonth = context.referenceDate.getUTCMonth() + 1;
  if (refMonth <= 2 && month >= 11) {
    return refYear - 1;
  }
  return refYear;
}

export function parseFlexibleStatementDate(
  raw: string,
  context: { closingDateIso?: string | null; referenceDate: Date }
): string | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const mdyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (mdyMatch) {
    const rawYear = Number(mdyMatch[3]);
    const year = mdyMatch[3].length === 2 ? normalizeTwoDigitYear(rawYear) : rawYear;
    return toIsoDate(year, Number(mdyMatch[1]), Number(mdyMatch[2]));
  }

  const namedMonthFirst = trimmed.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s*(\d{2,4}))?$/);
  if (namedMonthFirst) {
    const month = MONTH_INDEX[namedMonthFirst[1].toLowerCase()];
    if (month) {
      const day = Number(namedMonthFirst[2]);
      const year = namedMonthFirst[3]
        ? namedMonthFirst[3].length === 2
          ? normalizeTwoDigitYear(Number(namedMonthFirst[3]))
          : Number(namedMonthFirst[3])
        : inferYearForMonth(month, context);
      return toIsoDate(year, month, day);
    }
  }

  const dayFirst = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?(?:,?\s*(\d{2,4}))?$/);
  if (dayFirst) {
    const month = MONTH_INDEX[dayFirst[2].toLowerCase()];
    if (month) {
      const day = Number(dayFirst[1]);
      const year = dayFirst[3]
        ? dayFirst[3].length === 2
          ? normalizeTwoDigitYear(Number(dayFirst[3]))
          : Number(dayFirst[3])
        : inferYearForMonth(month, context);
      return toIsoDate(year, month, day);
    }
  }

  const shortMd = trimmed.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (shortMd) {
    const month = Number(shortMd[1]);
    const day = Number(shortMd[2]);
    return toIsoDate(inferYearForMonth(month, context), month, day);
  }

  return null;
}

export function extractDigitsHintFromText(text: string): string | null {
  const patterns: readonly RegExp[] = [
    /\b(?:account\s+ending(?:\s+in)?|ending(?:\s+in)?)\s*(?:\d-)?(\d{4,5})\b/i,
    /\bX{3,4}[- ]X{4,6}[- ](\d{5})\b/i,
    /\b(?:\*{3,4}|•{3,4}|x{3,4})[- ]?(\d{4,5})\b/i,
    /(?:^|[\s_-])(?:chase|amex|citi|card|acct|ending)[-_]?(\d{4,5})(?:\b|_|\.)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function detectIssuerFromText(text: string): string | null {
  for (const [pattern, issuer] of ISSUER_PATTERNS) {
    if (pattern.test(text)) {
      return issuer;
    }
  }
  return null;
}

export function detectCardProductFromText(text: string): string | null {
  for (const [pattern, product] of CARD_PRODUCT_PATTERNS) {
    if (pattern.test(text)) {
      return product;
    }
  }
  return null;
}

export function detectHeaderMetadata(
  text: string,
  fileName: string | null,
  referenceDate: Date
): DetectedHeaderMetadata {
  const headerSample = text.slice(0, 5000);
  const combinedSource = `${fileName ?? ''}\n${headerSample}`;

  const detectedCardDigits =
    extractDigitsHintFromText(headerSample) ??
    (fileName ? extractDigitsHintFromText(fileName) : null);

  const detectedIssuer = detectIssuerFromText(combinedSource);
  const detectedCardProduct = detectCardProductFromText(combinedSource);

  let statementPeriodStart: string | null = null;
  let statementPeriodEnd: string | null = null;

  const periodRangeMatch = headerSample.match(
    /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})\s*(?:[-–—]|to|through|thru)\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i
  );
  if (periodRangeMatch) {
    statementPeriodEnd = parseFlexibleStatementDate(periodRangeMatch[2], { referenceDate });
    statementPeriodStart = parseFlexibleStatementDate(periodRangeMatch[1], {
      closingDateIso: statementPeriodEnd,
      referenceDate,
    });
  } else {
    const closingMatch = headerSample.match(
      /(?:closing\s+date|statement\s+date)\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i
    );
    if (closingMatch) {
      statementPeriodEnd = parseFlexibleStatementDate(closingMatch[1], { referenceDate });
    }
  }

  return {
    detectedCardDigits,
    detectedIssuer,
    detectedCardProduct,
    statementPeriodStart,
    statementPeriodEnd,
  };
}

export function normalizeFingerprintDescription(description: string): string {
  return description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function computeLineFingerprintBaseKey(input: {
  postedDate: string | null;
  description: string;
  amount: number;
  cardDigitsHint: string | null;
}): string {
  const normalizedDesc = normalizeFingerprintDescription(input.description);
  const cents = Math.round(input.amount * 100);
  return `${input.postedDate ?? 'undated'}|${normalizedDesc}|${cents}|${input.cardDigitsHint ?? ''}`;
}

export function computeLineFingerprint(input: {
  postedDate: string | null;
  description: string;
  amount: number;
  cardDigitsHint: string | null;
  duplicateIndex: number;
}): string {
  const canonical = `${computeLineFingerprintBaseKey(input)}|#${input.duplicateIndex}`;
  return sha256Hex(canonical).slice(0, 32);
}

export function parseCurrencyToken(raw: string): ParsedAmountToken | null {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return null;

  const parensMatch = cleaned.match(
    /^\(\s*\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*\)$/
  );
  if (parensMatch) {
    const value = parseFloat(parensMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) return null;
    return { signedAmount: -value, magnitude: value, explicitSign: 'parens' };
  }

  const crMatch = cleaned.match(
    /^[+-]?\s*\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*CR$/i
  );
  if (crMatch) {
    const value = parseFloat(crMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) return null;
    return { signedAmount: -value, magnitude: value, explicitSign: 'cr' };
  }

  const standardMatch = cleaned.match(
    /^([+-])?\s*\$?\s*([+-])?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)$/
  );
  if (standardMatch) {
    const signChar = standardMatch[1] || standardMatch[2] || '';
    const value = parseFloat(standardMatch[3].replace(/,/g, ''));
    if (!Number.isFinite(value) || value === 0) return null;
    const isNeg = signChar === '-';
    return {
      signedAmount: isNeg ? -value : value,
      magnitude: value,
      explicitSign: isNeg ? 'negative' : signChar === '+' ? 'positive' : 'none',
    };
  }

  return null;
}

export const LEADING_DATE_TOKEN_SOURCE =
  '(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}(?:[-/]\\d{2,4})?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{1,2}(?:,?\\s*\\d{2,4})?)';

const DECIMAL_DOLLARS_SOURCE = '(?:\\d{1,3}(?:,\\d{3})*|\\d+)\\.\\d{2}';
const WHOLE_OR_DECIMAL_DOLLARS_SOURCE = '(?:\\d{1,3}(?:,\\d{3})*|\\d+)(?:\\.\\d{1,2})?';

/**
 * Matches trailing currency tokens at the end of a freeform statement line,
 * supporting both cents (`-$50.00`, `-50.00`, `(50.00)`) and whole-dollar
 * tokens with currency/credit markers (`-$50`, `+$50`, `$-50`, `($50)`, `$50 CR`, `50 CR`, `$50`)
 * without false-matching card ending digits or date ranges.
 */
export const TRAILING_AMOUNT_RE = new RegExp(
  `(?<=\\s)(?:[+-]\\s*\\$\\s*${WHOLE_OR_DECIMAL_DOLLARS_SOURCE}|\\$\\s*[+-]?\\s*${WHOLE_OR_DECIMAL_DOLLARS_SOURCE}|\\(\\s*(?:\\$\\s*${WHOLE_OR_DECIMAL_DOLLARS_SOURCE}|${DECIMAL_DOLLARS_SOURCE})\\s*\\)|[+-]?\\s*\\$?\\s*${WHOLE_OR_DECIMAL_DOLLARS_SOURCE}\\s*CR|[+-]\\s*${DECIMAL_DOLLARS_SOURCE})\\s*$`,
  'i'
);
