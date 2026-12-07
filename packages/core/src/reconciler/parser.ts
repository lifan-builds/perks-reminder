// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { isValidIsoCalendarDate } from '../cycles/dateUtils.js';
import type {
  ParsedStatementCreditLine,
  StatementMetadata,
  StatementSourceFormat,
} from './types.js';
import {
  computeLineFingerprint,
  computeLineFingerprintBaseKey,
  detectCardProductFromText,
  detectHeaderMetadata,
  extractDigitsHintFromText,
  hasExplicitCreditSignal,
  isBillPaymentOrNoise,
  isMerchantReturnDescription,
  LEADING_DATE_TOKEN_SOURCE,
  parseCurrencyToken,
  parseFlexibleStatementDate,
  TRAILING_AMOUNT_RE,
  type DetectedHeaderMetadata,
} from './parsing-primitives.js';

export {
  extractDigitsHintFromText,
  hasExplicitCreditSignal,
  isBillPaymentOrNoise,
  parseFlexibleStatementDate,
};

const DATE_HEADER_CELL_RE =
  /^(?:post(?:ed|ing)?\s+date|trans(?:action)?\s+date|date|activity\s+date)$/;
const VALUE_OR_DESC_HEADER_CELL_RE =
  /^(?:description|desc|merchant(?:\s+name)?|payee|details|memo|amount|credit|credits|debit|debits|charge|charges|type|transaction\s+type|account(?:\s*#|\s+number)?|card\s*(?:#|no|number|member)|cardholder)$/;

/**
 * M5: RFC 4180 quote-aware record splitter so multiline quoted fields (such as Amex CSV
 * Extended Details / Address containing newlines) never fracture a CSV row across records.
 */
function splitDelimitedRecords(normalizedText: string): string[] {
  const records: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < normalizedText.length; i += 1) {
    const ch = normalizedText[i];
    if (ch === '"') {
      if (inQuotes && normalizedText[i + 1] === '"') {
        current += '""';
        i += 1;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
      continue;
    }
    if (ch === '\n' && !inQuotes) {
      records.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    records.push(current);
  }
  return records;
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
      fields.push(current.replace(/\s+/g, ' ').trim());
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current.replace(/\s+/g, ' ').trim());
  return fields;
}

function normalizeHeaderCell(cell: string): string {
  return cell
    .toLowerCase()
    .replace(/[^a-z0-9# ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Locates the true CSV/TSV column header row across up to 15 non-empty lines so
 * bank metadata preamble rows (e.g. "Card Account:", "Statement Date:") are skipped.
 */
function findDelimitedHeaderRow(lines: string[], delimiter: ',' | '\t'): number | null {
  const nonEmptyIndices: number[] = [];
  for (let idx = 0; idx < lines.length && nonEmptyIndices.length < 15; idx++) {
    if (lines[idx].trim().length > 0) {
      nonEmptyIndices.push(idx);
    }
  }
  if (nonEmptyIndices.length < 2) return null;

  for (let pos = 0; pos < nonEmptyIndices.length; pos++) {
    const lineIdx = nonEmptyIndices[pos];
    const cols = splitDelimitedRow(lines[lineIdx], delimiter);
    if (cols.length < 3) continue;

    const cleanCells = cols.map(normalizeHeaderCell);
    const hasDateHeader = cleanCells.some((c) => c.length <= 28 && DATE_HEADER_CELL_RE.test(c));
    const hasValueOrDescHeader = cleanCells.some(
      (c) => c.length <= 28 && VALUE_OR_DESC_HEADER_CELL_RE.test(c)
    );
    if (!hasDateHeader || !hasValueOrDescHeader) continue;

    if (pos + 1 < nonEmptyIndices.length) {
      const nextCols = splitDelimitedRow(lines[nonEmptyIndices[pos + 1]], delimiter);
      if (nextCols.length < 2 || Math.abs(cols.length - nextCols.length) > 2) {
        continue;
      }
    }
    return lineIdx;
  }

  return null;
}

function detectDelimiter(
  records: string[],
  sourceFormat?: StatementSourceFormat,
  fileName?: string | null
): ',' | '\t' | null {
  if (fileName && /\.tsv$/i.test(fileName)) {
    return '\t';
  }
  if (findDelimitedHeaderRow(records, '\t') !== null) {
    return '\t';
  }
  if (findDelimitedHeaderRow(records, ',') !== null) {
    return ',';
  }

  if (sourceFormat === 'csv' || (fileName && /\.csv$/i.test(fileName))) {
    const firstNonEmpty = records.find((l) => l.trim().length > 0) ?? '';
    const tabCols = splitDelimitedRow(firstNonEmpty, '\t').length;
    const commaCols = splitDelimitedRow(firstNonEmpty, ',').length;
    return tabCols >= 3 && tabCols >= commaCols ? '\t' : ',';
  }

  return null;
}

function extractAccountCellDigits(rawCell: string, issuerHint: string | null): string | null {
  const digitRun = rawCell.match(/(\d+)\s*$/);
  if (!digitRun) return null;
  const run = digitRun[1];
  if (run.length >= 6) {
    return run.slice(-4);
  }
  if (run.length === 5) {
    return issuerHint && issuerHint !== 'American Express' ? run.slice(-4) : run;
  }
  if (run.length === 4) {
    return run;
  }
  return null;
}

function parseDelimitedStatement(
  lines: string[],
  delimiter: ',' | '\t',
  headerMeta: DetectedHeaderMetadata,
  referenceDate: Date
): { rowsScanned: number; rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> } {
  const headerRowIdx =
    findDelimitedHeaderRow(lines, delimiter) ??
    Math.max(
      0,
      lines.findIndex((l) => l.trim().length > 0)
    );

  const headers = splitDelimitedRow(lines[headerRowIdx] ?? '', delimiter).map(normalizeHeaderCell);

  const postDateCol = headers.findIndex(
    (h) => h === 'post date' || h === 'posted date' || h === 'posting date'
  );
  const transDateCol = headers.findIndex(
    (h) => h === 'transaction date' || h === 'trans date' || h === 'date' || h === 'activity date'
  );
  const descCol = headers.findIndex(
    (h) =>
      h.includes('description') ||
      h === 'desc' ||
      h.includes('merchant') ||
      h.includes('payee') ||
      h === 'details'
  );
  const creditCol = headers.findIndex((h) => h === 'credit' || h === 'credits');
  const debitCol = headers.findIndex((h) => h === 'debit' || h === 'debits' || h === 'charge');
  const amountCol = headers.findIndex((h) => h === 'amount' || h.includes('amount'));
  const typeCol = headers.findIndex((h) => h === 'type' || h === 'transaction type');
  const accountCol = headers.findIndex(
    (h) =>
      h.includes('account') ||
      h.includes('card no') ||
      h.includes('card number') ||
      h === 'card #'
  );
  const memberCol = headers.findIndex(
    (h) => h.includes('card member') || h.includes('cardholder') || h === 'member'
  );

  const dataRows = lines
    .slice(headerRowIdx + 1)
    .map((raw) => ({ raw, cols: splitDelimitedRow(raw, delimiter) }))
    .filter((r) => r.raw.trim().length > 0 && r.cols.length >= 2);

  // C4: Enforce explicit issuer convention (Amex CSV always uses negative amounts for credits,
  // never let single positive debit charges flip the convention).
  const explicitAmexIssuer =
    headerMeta.detectedIssuer === 'American Express' || (memberCol >= 0 && accountCol >= 0);
  let negativeMeansCredit = explicitAmexIssuer;

  if (amountCol >= 0 && creditCol === -1 && !explicitAmexIssuer) {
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

    if (negCreditsSignals > posCreditsSignals && posRegularRows >= negRegularRows) {
      negativeMeansCredit = true;
    } else if (posCreditsSignals > negCreditsSignals && negRegularRows >= posRegularRows) {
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
    if (!description || isBillPaymentOrNoise(description) || isMerchantReturnDescription(description)) {
      continue;
    }

    const rawDate =
      (postDateCol >= 0 && cols[postDateCol]?.trim() ? cols[postDateCol] : null) ??
      (transDateCol >= 0 ? cols[transDateCol] : cols[0]) ??
      '';
    const postedDate = parseFlexibleStatementDate(rawDate, {
      closingDateIso: headerMeta.statementPeriodEnd,
      referenceDate,
    });

    const rawType = (typeCol >= 0 ? cols[typeCol] : '')?.trim().toLowerCase() ?? '';
    if (
      rawType &&
      /\b(?:sale|purchase|payment|fee|debit)\b/.test(rawType) &&
      !rawType.includes('credit') &&
      !rawType.includes('adjust')
    ) {
      continue;
    }

    // H9: Do NOT treat CSV `Type = Return | Refund` as a card perk credit unless
    // the description itself explicitly signals an issuer/benefit credit.
    const isReturnType = /\b(?:return|refund)\b/.test(rawType);
    if (isReturnType && !hasExplicitCreditSignal(description)) {
      continue;
    }

    let creditAmount: number | null = null;

    if (creditCol >= 0) {
      const parsedCredit = parseCurrencyToken(cols[creditCol] ?? '');
      const parsedDebit = debitCol >= 0 ? parseCurrencyToken(cols[debitCol] ?? '') : null;
      if (
        parsedCredit &&
        parsedCredit.magnitude > 0 &&
        (!parsedDebit || parsedDebit.magnitude === 0)
      ) {
        creditAmount = parsedCredit.magnitude;
      }
    } else if (amountCol >= 0) {
      const parsedAmount = parseCurrencyToken(cols[amountCol] ?? '');
      if (!parsedAmount) continue;

      const typeIndicatesCredit =
        Boolean(rawType) &&
        (/\b(?:adjustment|credit|rebate|reward)\b/.test(rawType) ||
          (isReturnType && hasExplicitCreditSignal(description)));

      // C4: Removed the `explicitSign === 'none' && hasExplicitCreditSignal` debit fallback
      // once table sign convention (`negativeMeansCredit`) is established.
      if (typeIndicatesCredit) {
        creditAmount = parsedAmount.magnitude;
      } else if (parsedAmount.explicitSign === 'cr' || parsedAmount.explicitSign === 'parens') {
        creditAmount = parsedAmount.magnitude;
      } else if (negativeMeansCredit && parsedAmount.signedAmount < 0) {
        creditAmount = parsedAmount.magnitude;
      } else if (!negativeMeansCredit && parsedAmount.signedAmount > 0) {
        creditAmount = parsedAmount.magnitude;
      }
    }

    if (creditAmount === null || creditAmount <= 0) continue;

    let rowDigits: string | null = headerMeta.detectedCardDigits;
    if (accountCol >= 0 && cols[accountCol]) {
      rowDigits = extractAccountCellDigits(cols[accountCol], headerMeta.detectedIssuer) ?? rowDigits;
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

function isLikelyHeaderlessAmountCell(raw: string): boolean {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return false;
  if (/^\d{4,5}$/.test(cleaned)) return false;
  return /[$+\-()]|\bCR\b|\.\d{2}$/i.test(cleaned);
}

function tryParseHeaderlessDelimitedLine(
  line: string,
  activeSectionDigits: string | null,
  activeSectionProduct: string | null,
  headerMeta: DetectedHeaderMetadata,
  referenceDate: Date
): Omit<ParsedStatementCreditLine, 'lineFingerprint'> | null {
  const delimiter: '\t' | ',' | null = line.includes('\t')
    ? '\t'
    : line.includes(',')
      ? ','
      : null;
  if (!delimiter) return null;

  const cols = splitDelimitedRow(line, delimiter);
  if (cols.length < 3) return null;

  let dateIdx = -1;
  let postedDate: string | null = null;
  for (let idx = 0; idx < cols.length; idx++) {
    const parsed = parseFlexibleStatementDate(cols[idx], {
      closingDateIso: headerMeta.statementPeriodEnd,
      referenceDate,
    });
    if (parsed) {
      dateIdx = idx;
      postedDate = parsed;
      break;
    }
  }
  if (dateIdx === -1 || !postedDate) return null;

  let amountIdx = -1;
  let parsedAmt: ReturnType<typeof parseCurrencyToken> = null;
  for (let idx = cols.length - 1; idx >= 0; idx--) {
    if (idx === dateIdx) continue;
    if (!isLikelyHeaderlessAmountCell(cols[idx])) continue;
    const candidate = parseCurrencyToken(cols[idx]);
    if (candidate) {
      amountIdx = idx;
      parsedAmt = candidate;
      break;
    }
  }
  if (amountIdx === -1 || !parsedAmt) return null;

  let rowDigits: string | null = null;
  const descCandidates: string[] = [];

  for (let idx = 0; idx < cols.length; idx++) {
    if (idx === dateIdx || idx === amountIdx) continue;
    const cell = cols[idx].trim();
    if (!cell) continue;

    if (
      parseFlexibleStatementDate(cell, {
        closingDateIso: headerMeta.statementPeriodEnd,
        referenceDate,
      })
    ) {
      continue;
    }

    const bareDigits = cell.match(/^(?:[-•*xX]+\s*)?(\d{4,5})$/);
    if (bareDigits) {
      rowDigits = rowDigits ?? bareDigits[1];
      continue;
    }

    const hintDigits = extractDigitsHintFromText(cell);
    if (hintDigits && !hasExplicitCreditSignal(cell) && cell.length <= 40) {
      rowDigits = rowDigits ?? hintDigits;
      continue;
    }

    descCandidates.push(cell);
  }

  const description = descCandidates
    .sort((a, b) => b.length - a.length)[0]
    ?.replace(/\s+/g, ' ')
    .trim();
  if (
    !description ||
    isBillPaymentOrNoise(description) ||
    isMerchantReturnDescription(description)
  ) {
    return null;
  }

  const isSignedCredit =
    parsedAmt.explicitSign === 'negative' ||
    parsedAmt.explicitSign === 'parens' ||
    parsedAmt.explicitSign === 'cr' ||
    (parsedAmt.explicitSign === 'positive' && hasExplicitCreditSignal(description)) ||
    (parsedAmt.explicitSign === 'none' && hasExplicitCreditSignal(description));

  if (!isSignedCredit) return null;

  const finalDigits =
    rowDigits ?? extractDigitsHintFromText(description) ?? activeSectionDigits;

  return {
    postedDate,
    description,
    amount: Math.round(parsedAmt.magnitude * 100) / 100,
    rawLine: line,
    cardDigitsHint: finalDigits,
    cardMemberHint: null,
    cardProductHint: activeSectionProduct,
  };
}

function parseFreeformStatementText(
  lines: string[],
  headerMeta: DetectedHeaderMetadata,
  referenceDate: Date
): { rowsScanned: number; rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> } {
  const rawCredits: Array<Omit<ParsedStatementCreditLine, 'lineFingerprint'>> = [];
  const trimmedLines = lines.map((l) => l.trim()).filter(Boolean);
  let activeSectionDigits: string | null = headerMeta.detectedCardDigits;
  let activeSectionProduct: string | null = headerMeta.detectedCardProduct;

  const leadingTwoDatesRe = new RegExp(
    `^(${LEADING_DATE_TOKEN_SOURCE})\\s+(${LEADING_DATE_TOKEN_SOURCE})\\s+(.+)$`,
    'i'
  );
  const leadingOneDateRe = new RegExp(`^(${LEADING_DATE_TOKEN_SOURCE})\\s+(.+)$`, 'i');
  const standaloneDateRe = new RegExp(`^(${LEADING_DATE_TOKEN_SOURCE})$`, 'i');

  let i = 0;
  while (i < trimmedLines.length) {
    const line = trimmedLines[i];

    // Reset/update section product & digits when encountering a standalone card header line (M5)
    if (!TRAILING_AMOUNT_RE.test(line)) {
      const sectionProduct = detectCardProductFromText(line);
      const sectionDigits = extractDigitsHintFromText(line);
      if (sectionProduct && sectionProduct !== activeSectionProduct) {
        activeSectionProduct = sectionProduct;
        activeSectionDigits = sectionDigits ?? null;
      } else if (sectionDigits) {
        activeSectionDigits = sectionDigits;
      }
    }

    // Case 0: Headerless TSV / CSV pasted rows
    const headerlessRow = tryParseHeaderlessDelimitedLine(
      line,
      activeSectionDigits,
      activeSectionProduct,
      headerMeta,
      referenceDate
    );
    if (headerlessRow) {
      rawCredits.push(headerlessRow);
      i++;
      continue;
    }

    // Case 1: Single line containing trailing amount
    const amountMatch = line.match(TRAILING_AMOUNT_RE);
    if (amountMatch && amountMatch.index !== undefined) {
      const prefix = line.slice(0, amountMatch.index).trim();
      const amountToken = amountMatch[0].trim();
      const parsedAmt = parseCurrencyToken(amountToken);

      if (parsedAmt && prefix.length >= 3) {
        let postedDate: string | null = null;
        let description = prefix;

        const twoDates = prefix.match(leadingTwoDatesRe);
        if (twoDates) {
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

        description = description.replace(/\s+/g, ' ').trim();

        if (
          description &&
          !isBillPaymentOrNoise(description) &&
          !isMerchantReturnDescription(description)
        ) {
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
              cardProductHint: activeSectionProduct,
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
        !isBillPaymentOrNoise(nextDesc) &&
        !isMerchantReturnDescription(nextDesc)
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
            cardProductHint: activeSectionProduct,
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
  const delimitedRecords = splitDelimitedRecords(normalizedText);

  const headerMeta = detectHeaderMetadata(normalizedText, fileName, referenceDate);
  const detectedDelimiter =
    input.sourceFormat === 'pdf'
      ? null
      : detectDelimiter(delimitedRecords, input.sourceFormat, fileName);

  const effectiveFormat: StatementSourceFormat =
    input.sourceFormat ?? (detectedDelimiter ? 'csv' : 'text');

  const { rowsScanned, rawCredits } = detectedDelimiter
    ? parseDelimitedStatement(delimitedRecords, detectedDelimiter, headerMeta, referenceDate)
    : parseFreeformStatementText(rawLines, headerMeta, referenceDate);

  const occurrenceCounter = new Map<string, number>();
  const creditLines: ParsedStatementCreditLine[] = rawCredits.map((credit) => {
    const baseKey = computeLineFingerprintBaseKey({
      postedDate: credit.postedDate,
      description: credit.description,
      amount: credit.amount,
      cardDigitsHint: credit.cardDigitsHint,
    });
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

  const distinctRowDigits = new Set(
    creditLines
      .map((line) => line.cardDigitsHint)
      .filter((digits): digits is string => Boolean(digits))
  );

  return {
    metadata: {
      sourceFormat: effectiveFormat,
      fileName,
      ...headerMeta,
      ...(distinctRowDigits.size > 1 ? { detectedCardDigits: null } : {}),
      totalRowsScanned: rowsScanned,
      creditLinesDetected: creditLines.length,
    },
    creditLines,
  };
}
