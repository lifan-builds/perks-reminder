// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { createHash } from 'node:crypto';
import type {
  ParsedStatementCreditLine,
  StatementMetadata,
  StatementSourceFormat,
} from './types';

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

export function isBillPaymentOrNoise(description: string): boolean {
  return BILL_PAYMENT_OR_NOISE_PATTERNS.some((pattern) => pattern.test(description));
}

export function hasExplicitCreditSignal(description: string): boolean {
  return EXPLICIT_CREDIT_DESCRIPTION_RE.test(description);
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

export function parseFlexibleStatementDate(
  raw: string,
  context: { closingDateIso?: string | null; referenceDate: Date }
): string | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // MM/DD/YYYY or MM/DD/YY or MM-DD-YYYY
  const mdyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (mdyMatch) {
    const rawYear = Number(mdyMatch[3]);
    const year = mdyMatch[3].length === 2 ? normalizeTwoDigitYear(rawYear) : rawYear;
    return toIsoDate(year, Number(mdyMatch[1]), Number(mdyMatch[2]));
  }

  // Month name: "Dec 5, 2026" or "December 05 2026" or "Dec 5"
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

  // Day first: "05 Dec 2026" or "5 Dec"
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

  // Short MM/DD without year (common in monthly PDF statements)
  const shortMd = trimmed.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (shortMd) {
    const month = Number(shortMd[1]);
    const day = Number(shortMd[2]);
    return toIsoDate(inferYearForMonth(month, context), month, day);
  }

  return null;
}

function inferYearForMonth(
  month: number,
  context: { closingDateIso?: string | null; referenceDate: Date }
): number {
  if (context.closingDateIso) {
    const closingYear = Number(context.closingDateIso.slice(0, 4));
    const closingMonth = Number(context.closingDateIso.slice(5, 7));
    // Handle Jan statement containing Dec transactions from prior year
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

export function extractDigitsHintFromText(text: string): string | null {
  const patterns: readonly RegExp[] = [
    // Amex format: "Account Ending 4-71005" or "XXXX-XXXXXX-71005"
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

function detectHeaderMetadata(
  text: string,
  fileName: string | null,
  referenceDate: Date
): Pick<
  StatementMetadata,
  | 'detectedCardDigits'
  | 'detectedIssuer'
  | 'detectedCardProduct'
  | 'statementPeriodStart'
  | 'statementPeriodEnd'
> {
  const headerSample = text.slice(0, 5000);
  const combinedSource = `${fileName ?? ''}\n${headerSample}`;

  const detectedCardDigits =
    extractDigitsHintFromText(headerSample) ??
    (fileName ? extractDigitsHintFromText(fileName) : null);

  let detectedIssuer: string | null = null;
  for (const [pattern, issuer] of ISSUER_PATTERNS) {
    if (pattern.test(combinedSource)) {
      detectedIssuer = issuer;
      break;
    }
  }

  let detectedCardProduct: string | null = null;
  for (const [pattern, product] of CARD_PRODUCT_PATTERNS) {
    if (pattern.test(combinedSource)) {
      detectedCardProduct = product;
      break;
    }
  }

  let statementPeriodStart: string | null = null;
  let statementPeriodEnd: string | null = null;

  // Match e.g. "11/29/2026 - 12/28/2026" or "11/29/26 through 12/28/26"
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

function computeLineFingerprint(input: {
  postedDate: string | null;
  description: string;
  amount: number;
  cardDigitsHint: string | null;
  duplicateIndex: number;
}): string {
  const normalizedDesc = input.description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const cents = Math.round(input.amount * 100);
  const canonical = `${input.postedDate ?? 'undated'}|${normalizedDesc}|${cents}|${input.cardDigitsHint ?? ''}|#${input.duplicateIndex}`;
  return createHash('sha256').update(canonical).digest('hex').slice(0, 32);
}

interface ParsedAmountToken {
  signedAmount: number;
  magnitude: number;
  explicitSign: 'negative' | 'positive' | 'cr' | 'parens' | 'none';
}

function parseCurrencyToken(raw: string): ParsedAmountToken | null {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return null;

  // Parenthesized e.g. ($50.00) or (50.00)
  const parensMatch = cleaned.match(/^\(\s*\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*\)$/);
  if (parensMatch) {
    const value = parseFloat(parensMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) return null;
    return { signedAmount: -value, magnitude: value, explicitSign: 'parens' };
  }

  // Trailing CR e.g. $50.00 CR or 50.00CR
  const crMatch = cleaned.match(/^[+-]?\s*\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*CR$/i);
  if (crMatch) {
    const value = parseFloat(crMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) return null;
    return { signedAmount: -value, magnitude: value, explicitSign: 'cr' };
  }

  // Signed or unsigned e.g. -$50.00, $-50.00, - $50.00, +$50.00, 50.00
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

function splitDelimitedRow(line: string, delimiter: ',' | '\t'): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current.trim());
  return fields;
}

function looksLikeDelimitedTable(lines: string[]): ',' | '\t' | null {
  const nonEmpty = lines.filter((l) => l.trim().length > 0).slice(0, 12);
  if (nonEmpty.length < 2) return null;

  for (const delimiter of ['\t', ','] as const) {
    const firstCols = splitDelimitedRow(nonEmpty[0], delimiter);
    if (firstCols.length < 3) continue;
    const headerJoined = firstCols.join(' ').toLowerCase();
    const hasHeaderSignal =
      /\b(?:date|description|merchant|amount|credit|debit|category|type|account|card)\b/.test(
        headerJoined
      );
    const secondCols = splitDelimitedRow(nonEmpty[1], delimiter);
    if (hasHeaderSignal && Math.abs(firstCols.length - secondCols.length) <= 2) {
      return delimiter;
    }
  }
  return null;
}

function parseDelimitedStatement(
  lines: string[],
  delimiter: ',' | '\t',
  headerMeta: ReturnType<typeof detectHeaderMetadata>,
  referenceDate: Date
): { rowsScanned: number; rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> } {
  // Locate the header row within the first 10 non-empty rows (some banks put 2-3 metadata rows above CSV header)
  let headerRowIdx = 0;
  for (let idx = 0; idx < Math.min(lines.length, 10); idx++) {
    const cols = splitDelimitedRow(lines[idx], delimiter).map((c) => c.toLowerCase());
    if (
      cols.some((c) => c.includes('date')) &&
      cols.some((c) => c.includes('desc') || c.includes('merchant') || c.includes('amount') || c.includes('credit'))
    ) {
      headerRowIdx = idx;
      break;
    }
  }

  const headers = splitDelimitedRow(lines[headerRowIdx], delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9# ]+/g, '').trim()
  );

  const postDateCol = headers.findIndex((h) => h === 'post date' || h === 'posted date' || h === 'posting date');
  const transDateCol = headers.findIndex((h) => h === 'transaction date' || h === 'trans date' || h === 'date');
  const descCol = headers.findIndex((h) => h.includes('description') || h.includes('merchant') || h.includes('payee') || h === 'details');
  const creditCol = headers.findIndex((h) => h === 'credit' || h === 'credits');
  const debitCol = headers.findIndex((h) => h === 'debit' || h === 'debits' || h === 'charge');
  const amountCol = headers.findIndex((h) => h === 'amount' || h.includes('amount'));
  const typeCol = headers.findIndex((h) => h === 'type' || h === 'transaction type');
  const accountCol = headers.findIndex(
    (h) => h.includes('account') || h.includes('card no') || h.includes('card number') || h === 'card #'
  );
  const memberCol = headers.findIndex((h) => h.includes('card member') || h.includes('cardholder') || h === 'member');

  const dataRows = lines
    .slice(headerRowIdx + 1)
    .map((raw) => ({ raw, cols: splitDelimitedRow(raw, delimiter) }))
    .filter((r) => r.raw.trim().length > 0 && r.cols.length >= 2);

  // Infer sign convention when there is a single `Amount` column and no `Type` column:
  // Amex CSV: purchases > 0, credits/payments < 0.
  // Chase/Citi CSV: purchases < 0, credits/payments > 0.
  let negativeMeansCredit = headerMeta.detectedIssuer === 'American Express' || (memberCol >= 0 && accountCol >= 0);
  if (amountCol >= 0 && creditCol === -1) {
    let negCreditsSignals = 0;
    let posCreditsSignals = 0;
    let posRegularRows = 0;
    let negRegularRows = 0;

    for (const { cols } of dataRows) {
      const desc = (descCol >= 0 ? cols[descCol] : cols.join(' ')) ?? '';
      const amt = parseCurrencyToken(cols[amountCol] ?? '');
      if (!amt) continue;
      if (hasExplicitCreditSignal(desc) || isBillPaymentOrNoise(desc)) {
        if (amt.signedAmount < 0) negCreditsSignals += 1;
        else if (amt.signedAmount > 0) posCreditsSignals += 1;
      } else {
        if (amt.signedAmount > 0) posRegularRows += 1;
        else if (amt.signedAmount < 0) negRegularRows += 1;
      }
    }

    if (negCreditsSignals > posCreditsSignals) {
      negativeMeansCredit = true;
    } else if (posCreditsSignals > negCreditsSignals) {
      negativeMeansCredit = false;
    } else if (posRegularRows > negRegularRows) {
      negativeMeansCredit = true;
    } else if (negRegularRows > posRegularRows) {
      negativeMeansCredit = false;
    }
  }

  const rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> = [];

  for (const { raw, cols } of dataRows) {
    const description = (descCol >= 0 ? cols[descCol] : cols[1] ?? '').replace(/\s+/g, ' ').trim();
    if (!description || isBillPaymentOrNoise(description)) continue;

    const rawDate =
      (postDateCol >= 0 && cols[postDateCol]?.trim() ? cols[postDateCol] : null) ??
      (transDateCol >= 0 ? cols[transDateCol] : cols[0]) ??
      '';
    const postedDate = parseFlexibleStatementDate(rawDate, {
      closingDateIso: headerMeta.statementPeriodEnd,
      referenceDate,
    });

    const rawType = (typeCol >= 0 ? cols[typeCol] : '')?.trim().toLowerCase() ?? '';
    if (rawType && /\b(?:sale|purchase|payment|fee|debit)\b/.test(rawType) && !rawType.includes('credit') && !rawType.includes('adjust')) {
      continue;
    }

    let creditAmount: number | null = null;

    if (creditCol >= 0) {
      const parsedCredit = parseCurrencyToken(cols[creditCol] ?? '');
      const parsedDebit = debitCol >= 0 ? parseCurrencyToken(cols[debitCol] ?? '') : null;
      if (parsedCredit && parsedCredit.magnitude > 0 && (!parsedDebit || parsedDebit.magnitude === 0)) {
        creditAmount = parsedCredit.magnitude;
      }
    } else if (amountCol >= 0) {
      const parsedAmount = parseCurrencyToken(cols[amountCol] ?? '');
      if (!parsedAmount) continue;

      const typeIndicatesCredit =
        Boolean(rawType) && /\b(?:adjustment|credit|rebate|reward|refund|return)\b/.test(rawType);

      if (typeIndicatesCredit) {
        creditAmount = parsedAmount.magnitude;
      } else if (
        parsedAmount.explicitSign === 'cr' ||
        parsedAmount.explicitSign === 'parens'
      ) {
        creditAmount = parsedAmount.magnitude;
      } else if (negativeMeansCredit && parsedAmount.signedAmount < 0) {
        creditAmount = parsedAmount.magnitude;
      } else if (!negativeMeansCredit && parsedAmount.signedAmount > 0) {
        creditAmount = parsedAmount.magnitude;
      } else if (parsedAmount.explicitSign === 'none' && hasExplicitCreditSignal(description)) {
        creditAmount = parsedAmount.magnitude;
      }
    }

    if (creditAmount === null || creditAmount <= 0) continue;

    let rowDigits: string | null = headerMeta.detectedCardDigits;
    if (accountCol >= 0 && cols[accountCol]) {
      const acctMatch = cols[accountCol].match(/(\d{4,5})\s*$/);
      if (acctMatch) rowDigits = acctMatch[1];
    }

    const cardMemberHint =
      memberCol >= 0 && cols[memberCol]?.trim() ? cols[memberCol].trim() : null;

    rawCredits.push({
      postedDate,
      description,
      amount: Math.round(creditAmount * 100) / 100,
      rawLine: raw.trim(),
      cardDigitsHint: rowDigits,
      cardMemberHint,
      cardProductHint: headerMeta.detectedCardProduct,
    });
  }

  return { rowsScanned: dataRows.length, rawCredits };
}

const LEADING_DATE_TOKEN_SOURCE =
  '(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}(?:[-/]\\d{2,4})?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{1,2}(?:,?\\s*\\d{2,4})?)';

const TRAILING_AMOUNT_RE =
  /(?:([+-])\s*\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})|\$\s*([+-])\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})|\(\s*\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\s*\)|\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\s*(CR)|(?:\$\s*)(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2}))\s*$/i;

function parseFreeformStatementText(
  lines: string[],
  headerMeta: ReturnType<typeof detectHeaderMetadata>,
  referenceDate: Date
): { rowsScanned: number; rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> } {
  const rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> = [];
  const trimmedLines = lines.map((l) => l.trim()).filter(Boolean);
  let activeSectionDigits: string | null = headerMeta.detectedCardDigits;

  const leadingTwoDatesRe = new RegExp(
    `^(${LEADING_DATE_TOKEN_SOURCE})\\s+(${LEADING_DATE_TOKEN_SOURCE})\\s+(.+)$`,
    'i'
  );
  const leadingOneDateRe = new RegExp(
    `^(${LEADING_DATE_TOKEN_SOURCE})\\s+(.+)$`,
    'i'
  );
  const standaloneDateRe = new RegExp(`^(${LEADING_DATE_TOKEN_SOURCE})$`, 'i');

  let i = 0;
  while (i < trimmedLines.length) {
    const line = trimmedLines[i];

    // Update section-level card ending if a statement subheader switches card/authorized user
    const sectionDigits = extractDigitsHintFromText(line);
    if (sectionDigits && !TRAILING_AMOUNT_RE.test(line)) {
      activeSectionDigits = sectionDigits;
    }

    // Case 1: Single line containing trailing amount
    const amountMatch = line.match(TRAILING_AMOUNT_RE);
    if (amountMatch) {
      const prefix = line.slice(0, amountMatch.index).trim();
      const amountToken = amountMatch[0].trim();
      const parsedAmt = parseCurrencyToken(amountToken);

      if (parsedAmt && prefix.length >= 3) {
        let postedDate: string | null = null;
        let description = prefix;

        const twoDates = prefix.match(leadingTwoDatesRe);
        if (twoDates) {
          // Second date on two-date PDF rows is the Post Date
          postedDate =
            parseFlexibleStatementDate(twoDates[2], {
              closingDateIso: headerMeta.statementPeriodEnd,
              referenceDate,
            }) ??
            parseFlexibleStatementDate(twoDates[1], {
              closingDateIso: headerMeta.statementPeriodEnd,
              referenceDate,
            });
          description = twoDates[3].trim();
        } else {
          const oneDate = prefix.match(leadingOneDateRe);
          if (oneDate) {
            postedDate = parseFlexibleStatementDate(oneDate[1], {
              closingDateIso: headerMeta.statementPeriodEnd,
              referenceDate,
            });
            description = oneDate[2].trim();
          }
        }

        // Remove any trailing asterisk or reference code clutter while preserving merchant text
        description = description.replace(/\s+/g, ' ').trim();

        if (description && !isBillPaymentOrNoise(description)) {
          const isSignedCredit =
            parsedAmt.explicitSign === 'negative' ||
            parsedAmt.explicitSign === 'parens' ||
            parsedAmt.explicitSign === 'cr' ||
            (parsedAmt.explicitSign === 'positive' && hasExplicitCreditSignal(description)) ||
            (parsedAmt.explicitSign === 'none' && hasExplicitCreditSignal(description));

          if (isSignedCredit) {
            const inlineDigits = extractDigitsHintFromText(description) ?? activeSectionDigits;
            rawCredits.push({
              postedDate,
              description,
              amount: Math.round(parsedAmt.magnitude * 100) / 100,
              rawLine: line,
              cardDigitsHint: inlineDigits,
              cardMemberHint: null,
              cardProductHint: headerMeta.detectedCardProduct,
            });
            i++;
            continue;
          }
        }
      }
    }

    // Case 2: Multi-line pasted web activity block (Date line -> Description line -> Amount line)
    if (standaloneDateRe.test(line) && i + 2 < trimmedLines.length) {
      const candidateDate = parseFlexibleStatementDate(line, {
        closingDateIso: headerMeta.statementPeriodEnd,
        referenceDate,
      });
      const nextDesc = trimmedLines[i + 1];
      const nextAmtRaw = trimmedLines[i + 2];
      const parsedNextAmt = parseCurrencyToken(nextAmtRaw);

      if (
        candidateDate &&
        parsedNextAmt &&
        nextDesc &&
        !standaloneDateRe.test(nextDesc) &&
        !isBillPaymentOrNoise(nextDesc)
      ) {
        const isBlockCredit =
          parsedNextAmt.explicitSign === 'negative' ||
          parsedNextAmt.explicitSign === 'parens' ||
          parsedNextAmt.explicitSign === 'cr' ||
          (parsedNextAmt.explicitSign === 'positive' && hasExplicitCreditSignal(nextDesc)) ||
          (parsedNextAmt.explicitSign === 'none' && hasExplicitCreditSignal(nextDesc));

        if (isBlockCredit) {
          rawCredits.push({
            postedDate: candidateDate,
            description: nextDesc.replace(/\s+/g, ' ').trim(),
            amount: Math.round(parsedNextAmt.magnitude * 100) / 100,
            rawLine: `${line} · ${nextDesc} · ${nextAmtRaw}`,
            cardDigitsHint: activeSectionDigits,
            cardMemberHint: null,
            cardProductHint: headerMeta.detectedCardProduct,
          });
          i += 3;
          continue;
        }
      }
    }

    i++;
  }

  return { rowsScanned: trimmedLines.length, rawCredits };
}

export function parseStatementContent(input: {
  text: string;
  sourceFormat?: StatementSourceFormat;
  fileName?: string | null;
  referenceDate?: Date;
}): {
  metadata: StatementMetadata;
  creditLines: ParsedStatementCreditLine[];
} {
  const referenceDate = input.referenceDate ?? new Date();
  const fileName = input.fileName ?? null;
  const normalizedText = input.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalizedText.split('\n');

  const headerMeta = detectHeaderMetadata(normalizedText, fileName, referenceDate);
  const detectedDelimiter =
    input.sourceFormat === 'csv' ||
    (fileName && /\.(?:csv|tsv)$/i.test(fileName))
      ? normalizedText.includes('\t') && !normalizedText.includes(',')
        ? '\t'
        : ','
      : looksLikeDelimitedTable(rawLines);

  const effectiveFormat: StatementSourceFormat =
    input.sourceFormat ?? (detectedDelimiter ? 'csv' : 'text');

  const { rowsScanned, rawCredits } = detectedDelimiter
    ? parseDelimitedStatement(rawLines, detectedDelimiter, headerMeta, referenceDate)
    : parseFreeformStatementText(rawLines, headerMeta, referenceDate);

  const occurrenceCounter = new Map<string, number>();
  const creditLines: ParsedStatementCreditLine[] = rawCredits.map((credit) => {
    const baseKey = `${credit.postedDate ?? 'undated'}|${credit.description.toLowerCase()}|${Math.round(credit.amount * 100)}|${credit.cardDigitsHint ?? ''}`;
    const duplicateIndex = occurrenceCounter.get(baseKey) ?? 0;
    occurrenceCounter.set(baseKey, duplicateIndex + 1);

    return {
      ...credit,
      lineFingerprint: computeLineFingerprint({
        postedDate: credit.postedDate,
        description: credit.description,
        amount: credit.amount,
        cardDigitsHint: credit.cardDigitsHint,
        duplicateIndex,
      }),
    };
  });

  return {
    metadata: {
      sourceFormat: effectiveFormat,
      fileName,
      ...headerMeta,
      totalRowsScanned: rowsScanned,
      creditLinesDetected: creditLines.length,
    },
    creditLines,
  };
}
