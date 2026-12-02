// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { deflateSync } from 'node:zlib';
import { extractTextFromPdfBuffer } from '../pdf-text';
import { parseStatementContent } from '../parser';

function buildSyntheticPdf(streamBodies: Array<{ content: string; compress?: boolean }>): Buffer {
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];

  streamBodies.forEach((entry, index) => {
    const rawBytes = Buffer.from(entry.content, 'latin1');
    const payload = entry.compress !== false ? deflateSync(rawBytes) : rawBytes;
    const filterPart = entry.compress !== false ? '/Filter /FlateDecode ' : '';
    const objHeader = Buffer.from(
      `${index + 1} 0 obj\n<< ${filterPart}/Length ${payload.length} >>\nstream\n`,
      'latin1'
    );
    const objFooter = Buffer.from('\nendstream\nendobj\n', 'latin1');
    chunks.push(objHeader, payload, objFooter);
  });

  chunks.push(Buffer.from('%%EOF\n', 'latin1'));
  return Buffer.concat(chunks);
}

describe('extractTextFromPdfBuffer', () => {
  it('decompresses FlateDecode PDF streams, resolves ToUnicode CMaps, and reconstructs lines by coordinates', () => {
    const cmapStream = `
/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
1 begincodespacerange
<00> <FF>
endcodespacerange
2 beginbfchar
<01> <0024>
<02> <002D>
endbfchar
endcmap
`;
    const pageStream = `
BT
1 0 0 1 48 740 Tm
(American Express Platinum Card) Tj
0 -18 TD
(Account Ending 4-71005) Tj
0 -18 TD
(Statement Period: 12/01/2026 - 12/31/2026) Tj
1 0 0 1 48 670 Tm
[(12/05/2026) -240 (PLATINUM SAKS CREDIT)] TJ
1 0 0 1 420 670 Tm
<020135302E3030> Tj
1 0 0 1 48 652 Tm
(12/11/2026  AMEX AIRLINE FEE REIMBURSEMENT  -$100.00) Tj
ET
`;
    const pdf = buildSyntheticPdf([
      { content: cmapStream, compress: true },
      { content: pageStream, compress: true },
    ]);

    const extracted = extractTextFromPdfBuffer(pdf);
    expect(extracted).toContain('Account Ending 4-71005');
    expect(extracted).toContain('12/05/2026 PLATINUM SAKS CREDIT -$50.00');
    expect(extracted).toContain('12/11/2026 AMEX AIRLINE FEE REIMBURSEMENT -$100.00');

    const parsed = parseStatementContent({
      text: extracted,
      sourceFormat: 'pdf',
      fileName: 'Amex-Dec-2026.pdf',
      referenceDate: new Date('2026-12-20T00:00:00Z'),
    });

    expect(parsed.metadata.detectedCardDigits).toBe('71005');
    expect(parsed.metadata.detectedIssuer).toBe('American Express');
    expect(parsed.creditLines).toHaveLength(2);
    expect(parsed.creditLines[0]).toMatchObject({
      postedDate: '2026-12-05',
      description: 'PLATINUM SAKS CREDIT',
      amount: 50,
      cardDigitsHint: '71005',
    });
    expect(parsed.creditLines[1]).toMatchObject({
      postedDate: '2026-12-11',
      description: 'AMEX AIRLINE FEE REIMBURSEMENT',
      amount: 100,
    });
  });

  it('rejects non-PDF binary inputs cleanly', () => {
    expect(() => extractTextFromPdfBuffer(Buffer.from('not a pdf file'))).toThrow(
      /not a valid PDF/i
    );
  });
});

describe('parseStatementContent — CSV, PDF text, and web activity formats', () => {
  const refDate = new Date('2026-12-20T12:00:00Z');

  it('parses Amex CSV where charges are positive, credits are negative, and excludes Autopay', () => {
    const amexCsv = [
      'Date,Description,Card Member,Account #,Amount',
      '12/02/2026,SAKS FIFTH AVENUE NEW YORK,SAM PARK,-82009,64.12',
      '12/05/2026,PLATINUM SAKS CREDIT,SAM PARK,-82009,-50.00',
      '12/08/2026,PLATINUM DIGITAL ENTERTAINMENT CREDIT,SAM PARK,-82009,-25.00',
      '12/15/2026,AUTOPAY PAYMENT - THANK YOU,SAM PARK,-82009,-1420.55',
    ].join('\n');

    const { metadata, creditLines } = parseStatementContent({
      text: amexCsv,
      fileName: 'activity.csv',
      referenceDate: refDate,
    });

    expect(metadata.sourceFormat).toBe('csv');
    expect(creditLines).toHaveLength(2);
    expect(creditLines[0]).toMatchObject({
      postedDate: '2026-12-05',
      description: 'PLATINUM SAKS CREDIT',
      amount: 50,
      cardDigitsHint: '82009',
      cardMemberHint: 'SAM PARK',
    });
    expect(creditLines[1]).toMatchObject({
      postedDate: '2026-12-08',
      description: 'PLATINUM DIGITAL ENTERTAINMENT CREDIT',
      amount: 25,
      cardDigitsHint: '82009',
    });
  });

  it('parses Chase CSV preferring Post Date over Transaction Date and extracting filename digits', () => {
    const chaseCsv = [
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      '12/28/2026,12/30/2026,STUBHUB INC,Entertainment,Sale,-180.00,',
      '12/29/2026,12/31/2026,CSR STUBHUB CREDIT,Entertainment,Adjustment,150.00,',
      '12/15/2026,12/15/2026,AUTOMATIC PAYMENT - THANK YOU,,Payment,850.00,',
    ].join('\n');

    const { metadata, creditLines } = parseStatementContent({
      text: chaseCsv,
      fileName: 'Chase4421_Activity_20261231.CSV',
      referenceDate: refDate,
    });

    expect(metadata.detectedCardDigits).toBe('4421');
    expect(creditLines).toHaveLength(1);
    expect(creditLines[0]).toMatchObject({
      postedDate: '2026-12-31',
      description: 'CSR STUBHUB CREDIT',
      amount: 150,
      cardDigitsHint: '4421',
    });
  });

  it('parses split Debit/Credit CSV columns (Capital One / Citi style)', () => {
    const splitCsv = [
      'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit',
      '2026-12-03,2026-12-04,9912,CAPITAL ONE TRAVEL HOTEL,Travel,340.00,',
      '2026-12-04,2026-12-06,9912,CAPITAL ONE TRAVEL CREDIT,Travel,,300.00',
    ].join('\n');

    const { creditLines } = parseStatementContent({
      text: splitCsv,
      fileName: 'cap1.csv',
      referenceDate: refDate,
    });

    expect(creditLines).toHaveLength(1);
    expect(creditLines[0]).toMatchObject({
      postedDate: '2026-12-06',
      description: 'CAPITAL ONE TRAVEL CREDIT',
      amount: 300,
      cardDigitsHint: '9912',
    });
  });

  it('handles January year-wrap statements so 12/28 resolves to prior December instead of next December', () => {
    const statementText = [
      'Chase Sapphire Reserve',
      'Opening/Closing Date 12/05/26 - 01/04/27',
      'Account Number: XXXX XXXX XXXX 4421',
      '12/27 12/29 ANNUAL TRAVEL CREDIT -$300.00',
      '12/10 ONLINE PAYMENT THANK YOU -$500.00',
    ].join('\n');

    const { metadata, creditLines } = parseStatementContent({
      text: statementText,
      referenceDate: new Date('2027-01-06T00:00:00Z'),
    });

    expect(metadata.statementPeriodStart).toBe('2026-12-05');
    expect(metadata.statementPeriodEnd).toBe('2027-01-04');
    expect(creditLines).toHaveLength(1);
    // Uses second date (Post Date 12/29) and resolves year to 2026!
    expect(creditLines[0]).toMatchObject({
      postedDate: '2026-12-29',
      description: 'ANNUAL TRAVEL CREDIT',
      amount: 300,
      cardDigitsHint: '4421',
    });
  });

  it('parses multi-line web copy-paste blocks and assigns distinct deterministic fingerprints to same-day partial credits', () => {
    const pasted = [
      'Dec 5, 2026',
      'AMEX AIRLINE FEE REIMBURSEMENT',
      '-$50.00',
      'Dec 5, 2026',
      'AMEX AIRLINE FEE REIMBURSEMENT',
      '-$50.00',
    ].join('\n');

    const firstRun = parseStatementContent({ text: pasted, referenceDate: refDate });
    const secondRun = parseStatementContent({ text: pasted, referenceDate: refDate });

    expect(firstRun.creditLines).toHaveLength(2);
    expect(firstRun.creditLines[0].lineFingerprint).not.toBe(
      firstRun.creditLines[1].lineFingerprint
    );
    expect(firstRun.creditLines.map((l) => l.lineFingerprint)).toEqual(
      secondRun.creditLines.map((l) => l.lineFingerprint)
    );
  });
});
