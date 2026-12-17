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

// C4: Every phrase MUST carry an explicit credit, rebate, reimbursement, promo, or benefit
// indicator — never match bare debit/program names like "GLOBAL ENTRY" or "AIRLINE FEE" alone.
const EXPLICIT_CREDIT_DESCRIPTION_RE =
  /\b(?:statement\s+credit|stmt\s+cr(?:edit)?|benefit\s+credit|fee\s+reimbursement|global\s+entry\s+(?:fee\s+)?(?:credit|rebate|reimb(?:ursement)?)|tsa\s+precheck\s+(?:fee\s+)?(?:credit|rebate|reimb(?:ursement)?)|nexus\s+(?:fee\s+)?(?:credit|rebate|reimb(?:ursement)?)|airline\s+(?:fee|incidental)?\s*(?:credit|rebate|reimb(?:ursement)?)|digital\s+entertainment\s+(?:credit|rebate|reimb(?:ursement)?)|doordash\s+(?:promo|credit)|amex\s+[a-z0-9+'&\s]{2,28}\s+credit|platinum\s+[a-z0-9+'&\s]{2,28}\s+credit|[a-z0-9+'&\s]{2,32}\s+(?:statement\s+)?(?:credit|rebate|reimbursement)|rebate|reimbursement)\b/i;

const MERCHANT_RETURN_OR_CLAWBACK_RE =
  /\b(?:return|returned|refund|refunded|cancel(?:l?ed|lation)?|void(?:ed)?|reversed|reversal|chargeback|clawback)\b/i;

const EXPLICIT_ISSUER_OR_CREDIT_TOKEN_RE =
  /\b(?:credit|stmt\s+cr\b|rebate|reimb(?:ursement)?|benefit|promo|reward\s+credit|bonus\s+credit|amex|platinum|sapphire|csr|csp|chase|citi|bilt\s+cash)\b/i;

const ISSUER_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bamerican\s+express\b|\bamex\b/i, 'American Express'],
  [/\bchase\b|\bjpmorgan\b/i, 'Chase'],
  [/\bcapital\s+one\b/i, 'Capital One'],
  [/\bciti(?:bank|cards)?\b/i, 'Citi'],
  [/\bbank\s+of\s+america\b|\bbofa\b/i, 'Bank of America'],
  [/\bu\.?s\.?\s*bank\b/i, 'U.S. Bank'],
  [/\bwells\s+fargo\b/i, 'Wells Fargo'],
  [/\bbarclays?\b/i, 'Barclays'],
  [/\brobinhood\b/i, 'Robinhood'],
  [/\bpenfed\b/i, 'PenFed'],
  [/\bbilt\b/i, 'Bilt'],
  [/\bhsbc\b/i, 'HSBC'],
  [/\bdiscover\b/i, 'Discover'],
];

const CARD_PRODUCT_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bplatinum\s+card\s+for\s+charles\s+schwab\b|\bschwab\s+platinum\b/i, 'American Express Platinum Card for Charles Schwab'],
  [/\bbusiness\s+platinum\b/i, 'American Express Business Platinum Card'],
  [/\b(?:the\s+)?platinum\s+card\b|\bamex\s+platinum\b/i, 'American Express Platinum Card'],
  [/\bbusiness\s+gold\b/i, 'American Express Business Gold Card'],
  [/\b(?:american\s+express\s+)?gold\s+card\b|\bamex\s+gold\b/i, 'American Express Gold Card'],
  [/\b(?:american\s+express\s+)?green\s+card\b|\bamex\s+green\b/i, 'American Express Green Card'],
  [/\bgraphite\s+business\b/i, 'American Express Graphite Business Cash Unlimited Card'],
  [/\bblue\s+cash\s+preferred\b/i, 'Blue Cash Preferred Card from American Express'],
  [/\bblue\s+cash\s+everyday\b/i, 'Blue Cash Everyday Card from American Express'],
  [/\bhilton\s+honors[\s®]*aspire\b|\bamex\s+aspire\b/i, 'Hilton Honors American Express Aspire Card'],
  [/\bhilton\s+honors[\s®]*surpass\b/i, 'Hilton Honors American Express Surpass Card'],
  [/\bhilton\s+honors[\s®]*(?:american\s+express\s+)?business\b/i, 'Hilton Honors American Express Business Card'],
  [/\bmarriott\s+bonvoy\s+brilliant\b/i, 'Marriott Bonvoy Brilliant American Express Card'],
  [/\bmarriott\s+bonvoy\s+bevy\b/i, 'Marriott Bonvoy Bevy American Express Card'],
  [/\bmarriott\s+bonvoy\s+business\b/i, 'Marriott Bonvoy Business American Express Card'],
  [/\bdelta\s+skymiles[\s®]*reserve\s+business\b/i, 'Delta SkyMiles Reserve Business American Express Card'],
  [/\bdelta\s+skymiles[\s®]*platinum\s+business\b/i, 'Delta SkyMiles Platinum Business American Express Card'],
  [/\bdelta\s+skymiles[\s®]*gold\s+business\b/i, 'Delta SkyMiles Gold Business American Express Card'],
  [/\bdelta\s+skymiles[\s®]*reserve\b/i, 'Delta SkyMiles Reserve American Express Card'],
  [/\bdelta\s+skymiles[\s®]*platinum\b/i, 'Delta SkyMiles Platinum American Express Card'],
  [/\bdelta\s+skymiles[\s®]*gold\b/i, 'Delta SkyMiles Gold American Express Card'],
  [/\bsapphire\s+reserve\s+for\s+business\b/i, 'Sapphire Reserve for Business'],
  [/\bsapphire\s+reserve\b|\bchase\s+csr\b/i, 'Chase Sapphire Reserve'],
  [/\bsapphire\s+preferred\b|\bchase\s+csp\b/i, 'Chase Sapphire Preferred'],
  [/\bink\s+business\s+preferred\b/i, 'Chase Ink Business Preferred'],
  [/\bfreedom\s+flex\b/i, 'Chase Freedom Flex'],
  [/\britz[- ]carlton\b/i, 'The Ritz-Carlton Credit Card'],
  [/\bworld\s+of\s+hyatt\s+business\b/i, 'World of Hyatt Business Credit Card'],
  [/\bworld\s+of\s+hyatt\b/i, 'The World of Hyatt Credit Card'],
  [/\bunited\s+club\s+business\b/i, 'Chase United Club Business Card'],
  [/\bunited\s+club\b/i, 'Chase United Club Card'],
  [/\bunited\s+explorer\b/i, 'Chase United Explorer Card'],
  [/\bunited\s+quest\b/i, 'Chase United Quest Card'],
  [/\bunited\s+business\b/i, 'Chase United Business Card'],
  [/\bihg[\s®]*one\s+rewards\s+(?:premier\s+)?business\b|\bihg\s+business\b/i, 'IHG One Rewards Business Credit Card'],
  [/\bihg[\s®]*one\s+rewards\s+premier\s+select\b/i, 'IHG One Rewards Premier Select Credit Card'],
  [/\bihg[\s®]*one\s+rewards\s+premier\b/i, 'IHG One Rewards Premier Credit Card'],
  [/\bsouthwest[\s®]*rapid\s+rewards[\s®]*performance\s+business\b/i, 'Southwest Rapid Rewards Performance Business Card'],
  [/\bsouthwest[\s®]*rapid\s+rewards[\s®]*premier\s+business\b/i, 'Southwest Rapid Rewards Premier Business Credit Card'],
  [/\bsouthwest[\s®]*rapid\s+rewards[\s®]*priority\b/i, 'Southwest Rapid Rewards Priority Credit Card'],
  [/\bsouthwest[\s®]*rapid\s+rewards[\s®]*premier\b/i, 'Southwest Rapid Rewards Premier Credit Card'],
  [/\bsouthwest[\s®]*rapid\s+rewards[\s®]*plus\b/i, 'Chase Southwest Rapid Rewards Plus Card'],
  [/\bair\s+canada\s+aeroplan\b|\baeroplan\b/i, 'Aeroplan Credit Card'],
  [/\bbritish\s+airways\b/i, 'British Airways Visa Signature Card'],
  [/\bmarriott\s+bonvoy\s+boundless\b/i, 'Marriott Bonvoy Boundless Credit Card'],
  [/\bmarriott\s+bonvoy\s+bountiful\b/i, 'Marriott Bonvoy Bountiful Credit Card'],
  [/\bventure\s+x\s+business\b/i, 'Capital One Venture X Business'],
  [/\bventure\s+x\b/i, 'Capital One Venture X'],
  [/\bventure\s+business\b/i, 'Capital One Venture Business'],
  [/\bventure\s+rewards\b/i, 'Capital One Venture Rewards'],
  [/\bspark\s+cash\s+plus\b/i, 'Capital One Spark Cash Plus'],
  [/\bstrata\s+elite\b/i, 'Citi Strata Elite'],
  [/\bstrata\s+premier\b/i, 'Citi Strata Premier'],
  [/\bciti\s+strata\b/i, 'Citi Strata Card'],
  [/\bciti\s+custom\s+cash\b/i, 'Citi Custom Cash Card'],
  [/\bcostco\s+anywhere\b/i, 'Costco Anywhere Visa Card by Citi'],
  [/\baadvantage\s+executive\b/i, 'Citi / AAdvantage Executive World Legend Mastercard'],
  [/\baadvantage\s+globe\b/i, 'Citi / AAdvantage Globe Mastercard'],
  [/\baadvantage\s+platinum\s+select\b/i, 'Citi / AAdvantage Platinum Select World Elite Mastercard'],
  [/\baadvantage\s+business\b/i, 'Citi / AAdvantage Business World Elite Mastercard'],
  [/\baadvantage\s+mileup\b/i, 'American Airlines AAdvantage MileUp Card'],
  [/\batmos[\s®]*rewards\s+summit\b/i, 'Atmos Rewards Summit Visa Infinite Card'],
  [/\batmos[\s®]*rewards\s+ascent\b/i, 'Atmos Rewards Ascent Visa Signature Card'],
  [/\batmos[\s®]*rewards\s+business\b|\batmos[\s®]*rewards\s+visa\s+business\b/i, 'Atmos Rewards Visa Business Card'],
  [/\balaska\s+airlines\s+visa\b/i, 'Alaska Airlines Visa Signature® credit card'],
  [/\bpremium\s+rewards\s+elite\b/i, 'Bank of America Premium Rewards Elite Credit Card'],
  [/\bpremium\s+rewards\b/i, 'Bank of America Premium Rewards Credit Card'],
  [/\bair\s+france\s+klm\b/i, 'Air France KLM World Elite Mastercard'],
  [/\baltitude\s+reserve\b/i, 'U.S. Bank Altitude Reserve Visa Infinite Card'],
  [/\baltitude\s+connect\b/i, 'U.S. Bank Altitude Connect Visa Signature Card'],
  [/\bshopper\s+cash\s+rewards\b/i, 'U.S. Bank Shopper Cash Rewards Visa Signature Card'],
  [/\bautograph\s+journey\b/i, 'Wells Fargo Autograph Journey Card'],
  [/\bone\s+key\+?\b/i, 'Wells Fargo One Key+ Card'],
  [/\bchoice\s+privileges\s+select\b/i, 'Wells Fargo Choice Privileges Select Mastercard'],
  [/\bwyndham\s+rewards\s+earner\s+business\b/i, 'Wyndham Rewards Earner Business Card'],
  [/\bwyndham\s+rewards\s+earner\s+premier\b/i, 'Wyndham Rewards Earner Premier Card'],
  [/\bwyndham\s+rewards\s+earner\s+plus\b/i, 'Wyndham Rewards Earner Plus Card'],
  [/\bjetblue\s+premier\b/i, 'JetBlue Premier Card'],
  [/\bjetblue\s+plus\b/i, 'JetBlue Plus Card'],
  [/\brobinhood\s+platinum\b/i, 'Robinhood Platinum Card'],
  [/\bpenfed\s+pathfinder\b/i, 'PenFed Pathfinder Rewards Visa Signature Card'],
  [/\bbilt\s+palladium\b/i, 'Bilt Palladium Card'],
  [/\bbilt\s+obsidian\b/i, 'Bilt Obsidian Card'],
  [/\bbilt\s+blue\b/i, 'Bilt Blue Card'],
  [/\bhsbc\s+elite\b/i, 'HSBC Elite Credit Card'],
  [/\bdiscover\s+it\b/i, 'Discover it Cash Back'],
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

/**
 * H9: Returns true when a description looks like a merchant return/refund/reversal
 * rather than an issuer benefit statement credit.
 */
export function isMerchantReturnDescription(description: string): boolean {
  if (!MERCHANT_RETURN_OR_CLAWBACK_RE.test(description)) return false;
  return !/\b(?:statement\s+credit|benefit\s+credit|fee\s+reimbursement|rebate)\b/i.test(
    description
  );
}

/**
 * H9: Checks whether a line has an explicit issuer or credit qualifier (rather than
 * being a bare merchant name like "SAKS FIFTH AVENUE" or "HILTON HOTELS").
 */
export function hasExplicitIssuerOrCreditQualifier(description: string): boolean {
  return (
    hasExplicitCreditSignal(description) || EXPLICIT_ISSUER_OR_CREDIT_TOKEN_RE.test(description)
  );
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

/**
 * M5: Infers missing year for month-day dates using a 12-month lookback window
 * relative to statement closing date (or referenceDate), so prior-year months pasted
 * in March+ resolve backward rather than jumping into future months.
 */
function inferYearForMonth(
  month: number,
  context: { closingDateIso?: string | null; referenceDate: Date }
): number {
  const anchorYear = context.closingDateIso
    ? Number(context.closingDateIso.slice(0, 4))
    : context.referenceDate.getUTCFullYear();
  const anchorMonth = context.closingDateIso
    ? Number(context.closingDateIso.slice(5, 7))
    : context.referenceDate.getUTCMonth() + 1;

  if (month > anchorMonth) {
    return anchorYear - 1;
  }
  return anchorYear;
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

interface FingerprintFields {
  postedDate: string | null;
  description: string;
  amount: number;
  cardDigitsHint: string | null;
}

export function computeLineFingerprintBaseKey(input: FingerprintFields): string {
  const normalizedDesc = normalizeFingerprintDescription(input.description);
  const cents = Math.round(input.amount * 100);
  return `${input.postedDate ?? 'undated'}|${normalizedDesc}|${cents}|${input.cardDigitsHint ?? ''}`;
}

function fingerprintDigest(baseKey: string, duplicateIndex: number): string {
  return sha256Hex(`${baseKey}|#${duplicateIndex}`).slice(0, 32);
}

export function computeLineFingerprint(input: FingerprintFields & { duplicateIndex: number }): string {
  return fingerprintDigest(computeLineFingerprintBaseKey(input), input.duplicateIndex);
}

/** Count duplicate occurrences within a single statement, in source order. */
export function createStatementFingerprinter() {
  const counts = new Map<string, number>();
  return (line: FingerprintFields): string => {
    const key = computeLineFingerprintBaseKey(line);
    const index = counts.get(key) ?? 0;
    counts.set(key, index + 1);
    return fingerprintDigest(key, index);
  };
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
  '(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}(?:[-/]\\d{2,4})?|[A-Za-z]{3,9}\\.?\\s+\\d{1,2}(?:,?\\s*\\d{2,4})?|\\d{1,2}\\s+[A-Za-z]{3,9}\\.?(?:,?\\s*\\d{2,4})?)';

export const TRAILING_AMOUNT_RE =
  /(?:[+-]?\s*\$\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\(\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*\)|[+-]?\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*CR|\s[+-]\s*\d+(?:,\d{3})*\.\d{2}|\s\d+(?:,\d{3})*\.\d{2})\s*$/i;
