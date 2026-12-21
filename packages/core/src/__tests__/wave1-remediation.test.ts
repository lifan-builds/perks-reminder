/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  addCards,
  applyBenefitUsageMutation,
  batchSetBenefitUsage,
  BenefitCycleAlignment,
  BenefitFrequency,
  BenefitTrackingMode,
  buildCardCalendarEvents,
  buildCycleLedger,
  calculateBenefitCycle,
  CardLifecycleStatus,
  createEmptyLedgerDocumentV2,
  deleteCard,
  deriveNextAnnualFeeDueDate,
  exportExpiringIcs,
  exportLedgerV2,
  getDefaultCatalogIndex,
  getWalletSummary,
  ingestBenefitStatus,
  InMemoryLedgerRepository,
  isStatementReimbursedBenefit,
  isValidIsoCalendarDate,
  LedgerDocumentV2Schema,
  manageCustomBenefit,
  matchesPlayerFilter,
  mergeLedgerDocumentsV2,
  parseBulkCardInput,
  parseStatementContent,
  PerksErrorCode,
  projectNextFixedWindow,
  reconcileStatementLines,
  resolveActiveCycleWindow,
  setBenefitUsage,
  setTrackingMode,
  transitionAddPartialCompletion,
  undoOrListAuditEntries,
  updateCard,
  type BenefitStatusRecord,
  type LedgerDocumentV2,
  type StatementClaimRecord,
} from '../index.js';

describe('Wave 1 core engine remediation regressions (C1-C7, H1-H10, M1-M10, L1-L6, Audit 3)', () => {
  const catalog = getDefaultCatalogIndex('2026-12-15');

  it('C1: does not spawn overlapping multi-year (48/54-mo) cycles every Jan 1 when openedDate is null', async () => {
    const t2026 = new Date('2026-12-15T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => t2026 });
    const added = await addCards(repo, catalog, {
      cards: [
        { cardCatalogKey: 'card:csp' },
        { cardCatalogKey: 'card:hsbc-elite' },
      ],
      now: t2026,
    });

    await setBenefitUsage(repo, catalog, {
      cardId: added.cards[0].id,
      benefitQuery: 'Global Entry',
      markComplete: true,
      now: t2026,
    });
    await setBenefitUsage(repo, catalog, {
      cardId: added.cards[1].id,
      benefitQuery: 'Security Screening',
      markComplete: true,
      now: t2026,
    });

    for (const year of [2027, 2028, 2029]) {
      const janNow = new Date(`${year}-01-15T12:00:00.000Z`);
      const summary = await getWalletSummary(repo, catalog, { status: 'all', now: janNow });
      const cspGe = summary.benefitStatuses.filter(
        (s) => s.creditCardId === added.cards[0].id && s.benefitCatalogKey?.includes('global-entry')
      );
      const hsbcGe = summary.benefitStatuses.filter(
        (s) => s.creditCardId === added.cards[1].id && s.description.includes('Security Screening')
      );
      expect(cspGe).toHaveLength(1);
      expect(hsbcGe).toHaveLength(1);
      expect(cspGe[0].isCompleted).toBe(true);
      expect(hsbcGe[0].isCompleted).toBe(true);
    }
  });

  it('C2: stops pre-materializing future fixed-window cycles and respects sunsetAfter & mode revert', async () => {
    // 1. Direct cycle resolver returns null outside seasonal fixed window while projectNextFixedWindow projects next window
    const outOfWindow = resolveActiveCycleWindow(
      {
        frequency: BenefitFrequency.YEARLY,
        cycleAlignment: BenefitCycleAlignment.CALENDAR_FIXED,
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      new Date('2026-08-15T12:00:00.000Z')
    );
    expect(outOfWindow).toBeNull();
    expect(
      projectNextFixedWindow(1, 6, new Date('2026-08-15T12:00:00.000Z'))?.cycleStartDate
        .toISOString()
        .slice(0, 10)
    ).toBe('2027-01-01');

    // 2. CSR Business ZipRecruiter Jan-Jun (sunsetAfter 2027-12-31) added on 2027-07-15 must NOT materialize 2028-01-01
    const mid2027 = new Date('2027-07-15T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => mid2027 });
    await addCards(repo, catalog, {
      cards: [{ cardCatalogKey: 'card:sapphire-reserve-business' }],
      now: mid2027,
    });
    const docAfterAdd = await repo.exportLedgerV2();
    expect(
      docAfterAdd.benefitStatuses.some(
        (s) => s.benefitCatalogKey === 'benefit:sapphire-reserve-business:200-ziprecruiter-credit-jan-jun'
      )
    ).toBe(false);

    const feb2028 = new Date('2028-02-01T12:00:00.000Z');
    const open2028 = await getWalletSummary(repo, catalog, { status: 'open', now: feb2028 });
    expect(
      open2028.benefitStatuses.some((s) => s.description.toLowerCase().includes('ziprecruiter'))
    ).toBe(false);

    // 3. Reverting AUTO_CLAIM -> TRACK never leaves stale future AUTO rows
    const oct2026 = new Date('2026-10-15T12:00:00.000Z');
    const repo2 = new InMemoryLedgerRepository({ catalog, now: () => oct2026 });
    await addCards(repo2, catalog, { shorthand: 'plat', now: oct2026 });
    await setTrackingMode(repo2, catalog, {
      cardQuery: 'plat',
      benefitQuery: 'Lululemon',
      mode: BenefitTrackingMode.AUTO_CLAIM,
      now: oct2026,
    });
    await setTrackingMode(repo2, catalog, {
      cardQuery: 'plat',
      benefitQuery: 'Lululemon',
      mode: BenefitTrackingMode.TRACK,
      now: new Date('2027-01-10T12:00:00.000Z'),
    });
    const summaryJan2027 = await getWalletSummary(repo2, catalog, {
      status: 'all',
      now: new Date('2027-01-10T12:00:00.000Z'),
    });
    expect(
      summaryJan2027.benefitStatuses
        .filter((s) => s.description.toLowerCase().includes('lululemon'))
        .every((s) => s.claimSource !== 'AUTO')
    ).toBe(true);
  });

  it('C3: excludes CLOSED and PRODUCT_CHANGED cards from remainingUsd, expiringQueue, ICS, default selectors, and recurring calendar events while preserving claimed ROI', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const added = await addCards(repo, catalog, { shorthand: 'plat', now });
    const closedPlatId = added.cards[0].id;

    await setBenefitUsage(repo, catalog, {
      cardId: closedPlatId,
      benefitQuery: 'Resy',
      markComplete: true,
      now,
    });
    await updateCard(repo, catalog, {
      cardId: closedPlatId,
      lifecycleStatus: CardLifecycleStatus.CLOSED,
      closedDate: '2026-12-05',
      now,
    });

    const openSummary = await getWalletSummary(repo, catalog, { status: 'open', now });
    expect(openSummary.totals.claimedUsd).toBe(100);
    expect(openSummary.totals.remainingUsd).toBe(0);
    expect(openSummary.totals.annualFeesUsd).toBe(0);
    expect(openSummary.benefitStatuses).toHaveLength(0);
    expect(openSummary.expiringQueue).toHaveLength(0);

    const completedSummary = await getWalletSummary(repo, catalog, { status: 'completed', now });
    expect(completedSummary.benefitStatuses).toHaveLength(1);
    expect(completedSummary.benefitStatuses[0].usedAmount).toBe(100);

    const ics = await exportExpiringIcs(repo, catalog, { horizonDays: 60, now });
    expect(ics.eventCount).toBe(0);

    // Adding an active Platinum must resolve unambiguously without colliding with closedPlatId
    const second = await addCards(repo, catalog, { shorthand: 'plat', now });
    const activeUse = await setBenefitUsage(repo, catalog, {
      cardQuery: 'plat',
      benefitQuery: 'Resy',
      usedAmount: 25,
      now,
    });
    expect(activeUse.benefitStatus.creditCardId).toBe(second.cards[0].id);

    const calEvents = buildCardCalendarEvents(
      [
        {
          id: closedPlatId,
          displayName: 'Closed Plat',
          issuer: 'American Express',
          annualFeeAmount: 895,
          openedDate: '2024-06-01',
          annualFeeDueDate: '2027-06-01',
          lifecycleStatus: CardLifecycleStatus.CLOSED,
        },
      ],
      [],
      [],
      [],
      new Map(),
      now
    );
    expect(calEvents).toEqual([]);
  });

  it('C4 & M5: refuses to invert Amex CSV sign convention on Global Entry / purchase debits and handles RFC 4180 multiline quoted CSV + 16-digit Visa accounts', () => {
    const amexCsvWithDebit = [
      'Date,Description,Amount',
      '12/01/2026,CBP GLOBAL ENTRY FEE,120.00',
      '12/02/2026,WHOLE FOODS MARKET,85.00',
    ].join('\n');
    const parsedDebits = parseStatementContent({
      text: amexCsvWithDebit,
      sourceFormat: 'csv',
      referenceDate: new Date('2026-12-05T12:00:00.000Z'),
    });
    expect(parsedDebits.creditLines).toHaveLength(0);

    const amexMixed = [
      'Date,Description,Extended Details,Account #,Amount',
      '12/01/2026,CBP GLOBAL ENTRY FEE,"US CBP\nWASHINGTON DC",-71005,120.00',
      '12/03/2026,AMEX AIRLINE FEE CREDIT,"INCIDENTAL\nREIMBURSEMENT",-71005,-200.00',
    ].join('\n');
    const parsedMixed = parseStatementContent({
      text: amexMixed,
      sourceFormat: 'csv',
      referenceDate: new Date('2026-12-05T12:00:00.000Z'),
    });
    expect(parsedMixed.creditLines).toHaveLength(1);
    expect(parsedMixed.creditLines[0].description).toContain('AIRLINE FEE CREDIT');
    expect(parsedMixed.creditLines[0].amount).toBe(200);
    expect(parsedMixed.creditLines[0].cardDigitsHint).toBe('71005');

    // 16-digit Visa account should extract last 4 digits (not 5!)
    const chaseCsv = [
      'Transaction Date,Description,Account Number,Amount',
      '12/02/2026,CHASE TRAVEL CREDIT,4417123456789012,150.00',
    ].join('\n');
    const parsedChase = parseStatementContent({
      text: chaseCsv,
      sourceFormat: 'csv',
      referenceDate: new Date('2026-12-05T12:00:00.000Z'),
    });
    expect(parsedChase.creditLines[0]?.cardDigitsHint).toBe('9012');
  });

  it('C5 & Audit 3 H3: stores entity-delta audit entries, undoes disjoint older mutations without clobbering newer edits, rejects conflicting same-entity undo, and supports redo after card cascade', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const added = await addCards(repo, catalog, { shorthand: 'plat', now });
    const platId = added.cards[0].id;

    const a1 = await setBenefitUsage(repo, catalog, {
      cardId: platId,
      benefitQuery: 'Resy',
      markComplete: true,
      now,
    });
    const a2 = await setBenefitUsage(repo, catalog, {
      cardId: platId,
      benefitQuery: 'Lululemon',
      markComplete: true,
      now,
    });

    // Verify per-entity delta format rather than full collection arrays
    const auditEntries = await repo.listAuditLog(5);
    expect((auditEntries[0].after as { format?: string }).format).toBe('entity-deltas-v1');

    // Non-latest undo of a1 (Resy) must revert Resy ONLY and preserve a2 (Lululemon $75)
    await undoOrListAuditEntries(repo, { auditId: a1.auditId, now });
    const afterUndoA1 = await getWalletSummary(repo, catalog, { status: 'all', now });
    const resy = afterUndoA1.benefitStatuses.find((s) => s.description.includes('Resy'));
    const lulu = afterUndoA1.benefitStatuses.find((s) => s.description.toLowerCase().includes('lululemon'));
    expect(resy?.usedAmount).toBe(0);
    expect(lulu?.usedAmount).toBe(75);
    expect(lulu?.isCompleted).toBe(true);

    // Same-entity later modification must block non-latest undo with CONFLICT_REVISION
    const luluPartial = await setBenefitUsage(repo, catalog, {
      cardId: platId,
      benefitQuery: 'Lululemon',
      usedAmount: 25,
      now,
    });
    expect(luluPartial.benefitStatus.usedAmount).toBe(25);
    await expect(
      undoOrListAuditEntries(repo, { auditId: a2.auditId, now })
    ).rejects.toMatchObject({ code: PerksErrorCode.CONFLICT_REVISION });

    // Card-linked custom benefit cascade + undo of undo ("redo")
    await manageCustomBenefit(repo, catalog, {
      action: 'create',
      creditCardId: platId,
      description: 'Retention Bonus',
      category: 'Other',
      maxAmount: 100,
      frequency: 'ONE_TIME',
      startDate: '2026-12-01',
      now,
    });
    const del = await deleteCard(repo, { cardId: platId, now });
    expect((await exportLedgerV2(repo)).customBenefits).toHaveLength(0);
    await undoOrListAuditEntries(repo, { auditId: del.auditId, now });
    expect((await exportLedgerV2(repo)).cards).toHaveLength(1);
    expect((await exportLedgerV2(repo)).customBenefits).toHaveLength(1);
  });

  it('C6 & H4: reconciles multiple occurrences (2x $250 The Edit) cleanly, prevents CSV->text duplicate spill, supports batch accumulation, and targets occurrenceIndex', async () => {
    const now = new Date('2026-07-20T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const added = await addCards(repo, catalog, {
      cards: [{ cardCatalogKey: 'card:csr', openedDate: '2025-01-01', lastFourDigits: '4321' }],
      now,
    });
    const csrId = added.cards[0].id;

    // C6: Two $250 The Edit credits on one statement fill occ 0 and occ 1
    const rec = await reconcileStatementLines(repo, catalog, {
      lines: [
        { postedDate: '2026-07-10', description: 'THE EDIT CHASE TRAVEL CREDIT', amount: 250, cardDigitsHint: '4321' },
        { postedDate: '2026-07-18', description: 'THE EDIT CHASE TRAVEL CREDIT', amount: 250, cardDigitsHint: '4321' },
      ],
      now,
    });
    expect(rec.applied).toHaveLength(2);
    expect(rec.summary.totalRecordedAmount).toBe(500);

    // M5: Re-reconciling via freeform text without digits skips both cleanly
    const retryText = await reconcileStatementLines(repo, catalog, {
      lines: [
        { postedDate: '2026-07-10', description: 'THE EDIT CHASE TRAVEL CREDIT', amount: 250 },
        { postedDate: '2026-07-18', description: 'THE EDIT CHASE TRAVEL CREDIT', amount: 250 },
      ],
      now,
    });
    expect(retryText.applied).toHaveLength(0);
    expect(retryText.alreadyClaimedBenefits).toHaveLength(2);

    // H4: markUnused prefers a claimed occurrence when occurrenceIndex is omitted, and explicit occurrenceIndex targets slot
    await setBenefitUsage(repo, catalog, {
      cardId: csrId,
      benefitQuery: 'The Edit',
      occurrenceIndex: 0,
      markUnused: true,
      now,
    });
    // Now occ 0 is open and occ 1 is completed. Calling markUnused WITHOUT occurrenceIndex must reset occ 1 (the claimed slot!)
    const resetSecond = await setBenefitUsage(repo, catalog, {
      cardId: csrId,
      benefitQuery: 'The Edit',
      markUnused: true,
      now,
    });
    expect(resetSecond.benefitStatus.occurrenceIndex).toBe(1);
    expect(resetSecond.benefitStatus.isCompleted).toBe(false);

    // H4: batchSetBenefitUsage accumulates addAmount sequentially and assigns consecutive markComplete slots
    const batch = await batchSetBenefitUsage(repo, catalog, {
      updates: [
        { cardId: csrId, benefitQuery: 'Annual Travel Credit', addAmount: 100 },
        { cardId: csrId, benefitQuery: 'Annual Travel Credit', addAmount: 75 },
        { cardId: csrId, benefitQuery: 'The Edit', markComplete: true },
        { cardId: csrId, benefitQuery: 'The Edit', markComplete: true },
      ],
      now,
    });
    expect(batch.updated[1].usedAmount).toBe(175);
    expect(batch.updated[2].occurrenceIndex).toBe(0);
    expect(batch.updated[3].occurrenceIndex).toBe(1);
  });

  it('C7: attributes multi-year (48-mo), ONE_TIME, cross-year anniversary, and retired benefits to a single YTD calendar year', async () => {
    const feb2024 = new Date('2024-03-05T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => feb2024 });
    const added = await addCards(repo, catalog, {
      cards: [{ cardCatalogKey: 'card:csp', openedDate: '2024-02-29' }],
      now: feb2024,
    });
    const cspId = added.cards[0].id;

    await setBenefitUsage(repo, catalog, {
      cardId: cspId,
      benefitQuery: 'Global Entry',
      markComplete: true,
      now: feb2024,
    });

    expect((await getWalletSummary(repo, catalog, { now: new Date('2024-12-01T00:00:00Z') })).totals.claimedUsd).toBe(120);
    for (const yr of [2025, 2026, 2027, 2028]) {
      const ytd = await getWalletSummary(repo, catalog, {
        now: new Date(`${yr}-01-15T12:00:00.000Z`),
      });
      expect(ytd.totals.claimedUsd).toBe(0);
    }

    // Cross-year anniversary benefit: 2025-07-01..2026-06-30 completed in Jul 2025 + 2026-07-01..2027-06-30 completed in Jul 2026 -> only $300 in 2026!
    const repo2 = new InMemoryLedgerRepository({ catalog, now: () => new Date('2026-08-01T12:00:00.000Z') });
    const csr = await addCards(repo2, catalog, {
      cards: [{ cardCatalogKey: 'card:csr', openedDate: '2024-07-01' }],
      now: new Date('2025-07-15T12:00:00.000Z'),
    });
    await setBenefitUsage(repo2, catalog, {
      cardId: csr.cards[0].id,
      benefitQuery: 'Annual Travel Credit',
      markComplete: true,
      now: new Date('2025-07-15T12:00:00.000Z'),
    });
    await setBenefitUsage(repo2, catalog, {
      cardId: csr.cards[0].id,
      benefitQuery: 'Annual Travel Credit',
      markComplete: true,
      now: new Date('2026-07-15T12:00:00.000Z'),
    });
    const summary2026 = await getWalletSummary(repo2, catalog, {
      now: new Date('2026-08-01T12:00:00.000Z'),
    });
    expect(summary2026.totals.claimedUsd).toBe(300);

    // ONE_TIME benefit claimed in 2025 counts in 2025 only (never 2026+), and retired Saks H1 2026 retains $50 YTD ROI in 2026
    const customOneTime = await manageCustomBenefit(repo2, catalog, {
      action: 'create',
      description: 'Signup Retention Bonus',
      category: 'Other',
      maxAmount: 150,
      frequency: 'ONE_TIME',
      startDate: '2025-02-01',
      now: new Date('2025-07-15T12:00:00.000Z'),
    });
    if ('benefit' in customOneTime) {
      await setBenefitUsage(repo2, catalog, {
        customBenefitId: customOneTime.benefit.id,
        markComplete: true,
        now: new Date('2025-08-01T12:00:00.000Z'),
      });
    }
    const ytd2025 = await getWalletSummary(repo2, catalog, {
      now: new Date('2025-09-01T12:00:00.000Z'),
    });
    expect(ytd2025.totals.claimedUsd).toBe(450); // $300 CSR + $150 ONE_TIME
    expect(
      (await getWalletSummary(repo2, catalog, { now: new Date('2026-08-01T12:00:00.000Z') })).totals.claimedUsd
    ).toBe(300);

    // Retired benefit lookup preserves historical claimed ROI even after sunsetAfter
    const jan2026PlatRepo = new InMemoryLedgerRepository({
      catalog,
      now: () => new Date('2026-03-01T12:00:00.000Z'),
    });
    await addCards(jan2026PlatRepo, catalog, { shorthand: 'plat', now: new Date('2026-03-01T12:00:00.000Z') });
    const rawDoc = await jan2026PlatRepo.exportLedgerV2();
    const retiredDoc = LedgerDocumentV2Schema.parse({
      ...rawDoc,
      benefitStatuses: [
        ...rawDoc.benefitStatuses,
        {
          id: 'bst_retired_saks_h1',
          creditCardId: rawDoc.cards[0].id,
          benefitCatalogKey: 'benefit:american-express-platinum-card:50-semi-annual-shop-saks-credit-jan-jun',
          customBenefitId: null,
          cycleStartDate: '2026-01-01T00:00:00.000Z',
          cycleEndDate: '2026-06-30T23:59:59.999Z',
          occurrenceIndex: 0,
          isCompleted: true,
          isNotUsable: false,
          usedAmount: 50,
          completedAt: '2026-03-10T12:00:00.000Z',
          claimSource: 'USER',
        },
      ],
    });
    const reimported = new InMemoryLedgerRepository({
      catalog,
      initialDocument: retiredDoc,
      now: () => new Date('2026-10-15T12:00:00.000Z'),
    });
    const octSummary = await getWalletSummary(reimported, catalog, {
      now: new Date('2026-10-15T12:00:00.000Z'),
    });
    expect(octSummary.totals.claimedUsd).toBeGreaterThanOrEqual(50);
  });

  it('H1, H2, M1, L1-L5: enforces card/benefit lifecycle bounds, CARD_ANNIVERSARY quarterly/day preservation, pre-2000 openedDate, and custom alignment', async () => {
    // M1: Pre-2000 openedDate succeeds
    expect(isValidIsoCalendarDate('1998-05-15')).toBe(true);

    // H1: Card-level effectiveFrom ('2026-10-01' on card:ihg-premier) blocks earlier materialization
    const preLaunch = new Date('2026-08-01T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => preLaunch });
    const ihg = await addCards(repo, catalog, {
      cards: [{ cardCatalogKey: 'card:ihg-premier', openedDate: '1998-05-15' }],
      now: preLaunch,
    });
    expect((await exportLedgerV2(repo)).benefitStatuses.filter((s) => s.creditCardId === ihg.cards[0].id)).toHaveLength(0);

    // H1: sunsetAfter clamps cycleEndDate (benefit:csr:20-83-monthly-apple-subscriptions-tv-and-music ends 2027-06-22)
    const may2027 = new Date('2027-05-01T12:00:00.000Z');
    const jun2027 = new Date('2027-06-05T12:00:00.000Z');
    const repo2 = new InMemoryLedgerRepository({ catalog, now: () => jun2027 });
    await addCards(repo2, catalog, {
      cards: [{ cardCatalogKey: 'card:csr', openedDate: '2025-01-01' }],
      now: jun2027,
    });
    const summaryJun2027 = await getWalletSummary(repo2, catalog, { now: jun2027 });
    const appleJun = summaryJun2027.benefitStatuses.find((s) =>
      s.benefitCatalogKey === 'benefit:csr:20-83-monthly-apple-subscriptions-tv-and-music'
    );
    expect(appleJun?.cycleEndDate.slice(0, 10)).toBe('2027-06-22');
    const summaryJul2027 = await getWalletSummary(repo2, catalog, {
      status: 'open',
      now: new Date('2027-07-05T12:00:00.000Z'),
    });
    expect(
      summaryJul2027.benefitStatuses.some(
        (s) => s.benefitCatalogKey === 'benefit:csr:20-83-monthly-apple-subscriptions-tv-and-music'
      )
    ).toBe(false);

    // H2: CARD_ANNIVERSARY QUARTERLY honors openedDate exact day; YEARLY preserves day; ref < openedDate returns null
    const qtr = calculateBenefitCycle(
      BenefitFrequency.QUARTERLY,
      new Date('2026-03-15T12:00:00.000Z'),
      new Date('2025-02-15T00:00:00.000Z'),
      BenefitCycleAlignment.CARD_ANNIVERSARY
    );
    expect(qtr?.cycleStartDate.toISOString().slice(0, 10)).toBe('2026-02-15');
    expect(qtr?.cycleEndDate.toISOString().slice(0, 10)).toBe('2026-05-14');

    const preOpen = calculateBenefitCycle(
      BenefitFrequency.YEARLY,
      new Date('2026-06-01T12:00:00.000Z'),
      new Date('2026-08-15T00:00:00.000Z'),
      BenefitCycleAlignment.CARD_ANNIVERSARY
    );
    expect(preOpen).toBeNull();

    // H2: Custom benefit future startDate ignored? No: must skip before startDate even if card has openedDate!
    await manageCustomBenefit(repo2, catalog, {
      action: 'create',
      creditCardId: summaryJun2027.cards[0].id,
      description: 'Future Retention Bonus',
      category: 'Other',
      maxAmount: 100,
      frequency: 'MONTHLY',
      startDate: '2027-09-01',
      now: may2027,
    });
    const withCustom = await getWalletSummary(repo2, catalog, { status: 'all', now: may2027 });
    expect(withCustom.benefitStatuses.some((s) => s.description === 'Future Retention Bonus')).toBe(false);

    // L2, L3, L4 checks: deriveNextAnnualFeeDueDate skips pre-opening years & 0th anniversary
    expect(deriveNextAnnualFeeDueDate('2026-12-06', new Date('2026-12-06T12:00:00.000Z'))?.toISOString().slice(0, 10)).toBe('2027-12-06');
    expect(deriveNextAnnualFeeDueDate('2028-03-01', new Date('2026-12-06T12:00:00.000Z'))?.toISOString().slice(0, 10)).toBe('2029-03-01');
    expect(matchesPlayerFilter({ playerLabel: 'P1' }, 'all')).toBe(true);
    expect(matchesPlayerFilter({ playerLabel: null }, 'unassigned')).toBe(true);
    const bulkCatalog = catalog.cards.map((c) => ({ id: c.catalogKey, name: c.name, issuer: c.issuer }));
    const vx2 = parseBulkCardInput('Venture X x2', bulkCatalog);
    expect(vx2).toHaveLength(2);
    expect(parseBulkCardInput('Venture X 2', bulkCatalog)[0].copyIndex).toBe(1);
    expect(parseBulkCardInput('plat x0', bulkCatalog)[0].error).toMatch(/Invalid copy count/i);
  });

  it('H3, H5, H6, H7, H10, M2, M3, Audit 3 C3/C4/C5/H7: updateCard cleanup/reanchor, scoped idempotency, schema guards, cents precision, merge & claim prune', async () => {
    const now = new Date('2026-08-15T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const csr = await addCards(repo, catalog, { shorthand: 'csr', now });
    const csrId = csr.cards[0].id;

    // H3: AUTO_CLAIM fallback row is replaced cleanly when openedDate is later set (no duplicate overlapping row!)
    await setTrackingMode(repo, catalog, {
      cardId: csrId,
      benefitQuery: 'Annual Travel Credit',
      mode: BenefitTrackingMode.AUTO_CLAIM,
      now,
    });
    await updateCard(repo, catalog, { cardId: csrId, openedDate: '2025-07-01', now });
    const postOpened = await getWalletSummary(repo, catalog, { cardId: csrId, status: 'all', now });
    const atcRows = postOpened.benefitStatuses.filter((s) =>
      s.benefitCatalogKey === 'benefit:csr:300-annual-travel-credit'
    );
    expect(atcRows).toHaveLength(1);
    expect(atcRows[0].cycleStartDate.slice(0, 10)).toBe('2026-07-01');

    // H3: Active USER-claimed fallback row is re-anchored in place when openedDate is added
    const repoUser = new InMemoryLedgerRepository({ catalog, now: () => now });
    const csr2 = await addCards(repoUser, catalog, { shorthand: 'csr', now });
    await setBenefitUsage(repoUser, catalog, {
      cardId: csr2.cards[0].id,
      benefitQuery: 'Annual Travel Credit',
      usedAmount: 120,
      now,
    });
    await updateCard(repoUser, catalog, { cardId: csr2.cards[0].id, openedDate: '2025-07-01', now });
    const postUserOpened = await getWalletSummary(repoUser, catalog, { status: 'all', now });
    const atcUserRows = postUserOpened.benefitStatuses.filter((s) =>
      s.benefitCatalogKey === 'benefit:csr:300-annual-travel-credit'
    );
    expect(atcUserRows).toHaveLength(1);
    expect(atcUserRows[0].usedAmount).toBe(120);
    expect(atcUserRows[0].cycleStartDate.slice(0, 10)).toBe('2026-07-01');

    // H5: Same idempotencyKey used across setBenefitUsage, reconcileStatementLines, ingestBenefitStatus never corrupts return shapes
    await setBenefitUsage(repoUser, catalog, {
      cardId: csr2.cards[0].id,
      benefitQuery: 'Apple TV',
      markComplete: true,
      idempotencyKey: 'shared-cross-tool-key',
      now,
    });
    const recSameKey = await reconcileStatementLines(repoUser, catalog, {
      lines: [{ postedDate: '2026-08-10', description: 'LYFT CREDIT', amount: 10 }],
      idempotencyKey: 'shared-cross-tool-key',
      now,
    });
    expect(recSameKey.mode).toBe('apply');
    expect(recSameKey.summary.appliedCount).toBe(1);

    // H6: Invalid custom benefit rejects cleanly BEFORE committing (does not brick wallet!)
    await expect(
      manageCustomBenefit(repoUser, catalog, {
        action: 'create',
        description: 'Broken Occ',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        startDate: '2026-01-01',
        occurrencesInCycle: 99,
        now,
      })
    ).rejects.toMatchObject({ code: PerksErrorCode.VALIDATION_ERROR });
    expect((await exportLedgerV2(repoUser)).customBenefits).toHaveLength(0);

    // H7: markUnused prunes statementClaims immediately so subsequent manual edit + re-reconcile still works
    await setBenefitUsage(repoUser, catalog, {
      cardId: csr2.cards[0].id,
      benefitQuery: 'Lyft',
      markUnused: true,
      now,
    });
    expect((await exportLedgerV2(repoUser)).statementClaims).toHaveLength(0);
    await setBenefitUsage(repoUser, catalog, {
      cardId: csr2.cards[0].id,
      benefitQuery: 'Lyft',
      usedAmount: 2,
      now,
    });
    const reReconcile = await reconcileStatementLines(repoUser, catalog, {
      lines: [{ postedDate: '2026-08-10', description: 'LYFT CREDIT', amount: 8 }],
      now,
    });
    expect(reReconcile.applied[0]?.usedAmount).toBe(10);

    // H10 & M2: integer-cents math avoids 2.8 + 1.4 = 4.199999999999999 -> isCompleted: false
    const centsNext = transitionAddPartialCompletion(
      { isCompleted: false, usedAmount: 2.8, benefit: { maxAmount: 4.2 } },
      1.4,
      now
    );
    expect(centsNext.usedAmount).toBe(4.2);
    expect(centsNext.isCompleted).toBe(true);

    expect(() =>
      applyBenefitUsageMutation(
        { usedAmount: 0, isCompleted: false, maxAmount: 50 },
        { markUnused: true, usedAmount: 50 },
        now
      )
    ).toThrow(/Conflicting usage mutations/i);

    // Audit 3 C3/C4/H7: mergeLedgerDocumentsV2 matches CUID cards without duplicating, preserves claimed progress, and remaps statementClaims.benefitStatusId
    const baseDoc = await exportLedgerV2(repoUser);
    const localLyft = baseDoc.benefitStatuses.find(
      (s) => s.benefitCatalogKey === 'benefit:csr:10-monthly-lyft-credit'
    )!;
    const remoteClaim: StatementClaimRecord = {
      id: 'st_rem_claim_1',
      creditCardId: 'cm_remote_cuid_1',
      benefitStatusId: `cm_rem_${localLyft.id}`,
      lineFingerprint: 'fp_lyft_remote_1',
      postedDate: '2026-08-12',
      description: 'LYFT RIDE CREDIT',
      amount: 5,
      createdAt: '2026-08-12T12:00:00.000Z',
    };
    const clonedDoc: LedgerDocumentV2 = LedgerDocumentV2Schema.parse({
      ...createEmptyLedgerDocumentV2({ now }),
      cards: [
        {
          ...baseDoc.cards[0],
          id: 'cm_remote_cuid_1',
        },
      ],
      benefitStatuses: baseDoc.benefitStatuses.map((s: BenefitStatusRecord) => ({
        ...s,
        id: `cm_rem_${s.id}`,
        creditCardId: 'cm_remote_cuid_1',
        usedAmount: 0,
        isCompleted: false,
        completedAt: null,
        claimSource: null,
        updatedAt: '2026-08-01T00:00:00.000Z',
      })),
      statementClaims: [remoteClaim],
    });
    const merged = mergeLedgerDocumentsV2(baseDoc, clonedDoc, { now });
    expect(merged.document.cards).toHaveLength(1);
    const lyftMerged = merged.document.benefitStatuses.find((s) =>
      s.benefitCatalogKey === 'benefit:csr:10-monthly-lyft-credit'
    );
    expect(lyftMerged?.usedAmount).toBe(10);
    expect(lyftMerged?.isCompleted).toBe(true);
    expect(merged.document.statementClaims).toHaveLength(2);
    const remappedRemoteClaim = merged.document.statementClaims.find((c) => c.id === 'st_rem_claim_1');
    expect(remappedRemoteClaim?.benefitStatusId).toBe(localLyft.id);
    expect(remappedRemoteClaim?.creditCardId).toBe(baseDoc.cards[0].id);

    // Audit 3 C5: Future startDate custom benefit in AUTO_CLAIM activates ONLY when window enters
    const futureRepo = new InMemoryLedgerRepository({ catalog, now: () => new Date('2026-11-15T12:00:00.000Z') });
    const fut = await manageCustomBenefit(futureRepo, catalog, {
      action: 'create',
      description: 'Dec Auto Gift',
      category: 'Other',
      maxAmount: 25,
      frequency: 'ONE_TIME',
      startDate: '2026-12-01',
      now: new Date('2026-11-15T12:00:00.000Z'),
    });
    if ('benefit' in fut) {
      await setTrackingMode(futureRepo, catalog, {
        customBenefitId: fut.benefit.id,
        mode: BenefitTrackingMode.AUTO_CLAIM,
        now: new Date('2026-11-15T12:00:00.000Z'),
      });
      const entered = await getWalletSummary(futureRepo, catalog, {
        status: 'all',
        now: new Date('2026-12-05T12:00:00.000Z'),
      });
      expect(entered.benefitStatuses[0]?.claimSource).toBe('AUTO');
      expect(entered.benefitStatuses[0]?.usedAmount).toBe(25);
    }
  });

  it('H8, H9, M4, M7, M8, M10: ingest embedded digits/dedupe, returns rejected, Bilt Cash/Hotel & CSR Business split, ICS clamp, strict selector checks', async () => {
    const now = new Date('2026-12-27T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });

    // H8: Enrich existing digitless plat instead of creating duplicate; parse embedded digits cleanly; never treat CSR 2026 year as digits
    await addCards(repo, catalog, { shorthand: 'plat', now });
    const enriched = await ingestBenefitStatus(repo, catalog, {
      cards: [
        { card: 'Amex Plat 10001', benefits: [{ benefit: 'Lululemon', status: 'completed' }] },
        { card: 'Bilt Palladium', openedDate: '2026-02-07', benefits: [{ benefit: 'Bilt Cash', usedAmount: 100 }] },
        { card: 'Sapphire Reserve for Business', openedDate: '2026-01-01' },
      ],
      now,
    });
    expect(enriched.cardsCreated).toHaveLength(2); // Bilt Palladium + CSR Biz (Plat was matched & enriched!)
    expect(enriched.cardsMatched).toHaveLength(1);
    const platSummary = await getWalletSummary(repo, catalog, { now });
    const plats = platSummary.cards.filter((c) => c.cardCatalogKey === 'card:american-express-platinum-card');
    expect(plats).toHaveLength(1);
    expect(plats[0].lastFourDigits).toBe('10001');

    // H8: "CSR 2026" must not assign lastFourDigits: "2026"
    const csrYearRes = await ingestBenefitStatus(repo, catalog, {
      cards: [{ card: 'CSR 2026' }],
      now,
    });
    const yearCreated = csrYearRes.cardsCreated[0];
    if (yearCreated) {
      expect(yearCreated.lastFourDigits).not.toBe('2026');
    }

    // H9: Reject bare merchant returns & differentiate Bilt Cash vs Hotel & CSR Travel vs Hotel
    const returnRec = await reconcileStatementLines(repo, catalog, {
      mode: 'preview',
      text: [
        'Date,Description,Type,Amount',
        '12/15/2026,HILTON HOTELS,Return,180.00',
        '12/16/2026,BUDGET BLINDS REFUND,Return,50.00',
        '12/17/2026,BILT CASH CREDIT,Adjustment,200.00',
        '12/18/2026,HOTEL CREDIT CHASE TRAVEL,Adjustment,250.00',
      ].join('\n'),
      now,
    });
    expect(returnRec.matchedBenefits.some((m) => m.benefitDescription.includes('Bilt Cash'))).toBe(true);
    expect(
      returnRec.matchedBenefits.some((m) => m.benefitDescription.includes('Select Chase Travel Hotel Credit'))
    ).toBe(true);
    expect(
      returnRec.matchedBenefits.some((m) => m.benefitDescription.includes('Annual Travel Credit'))
    ).toBe(false);
    expect(
      returnRec.matchedBenefits.some((m) => /hilton|budget/i.test(m.benefitDescription))
    ).toBe(false);

    // H9 matcher layer: structured lines containing merchant refund/return also land in unmatchedLines without matching Budget
    const directReturnRec = await reconcileStatementLines(repo, catalog, {
      mode: 'preview',
      lines: [{ postedDate: '2026-12-16', description: 'BUDGET BLINDS REFUND', amount: 50 }],
      now,
    });
    expect(directReturnRec.matchedBenefits).toHaveLength(0);
    expect(directReturnRec.unmatchedLines.some((l) => l.description.includes('BUDGET BLINDS'))).toBe(true);

    // Regression: CSP "$100 Annual Hotel Credit (Booked through Chase Travel)" matches chase-travel-hotel cleanly
    const cspRepo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await addCards(cspRepo, catalog, {
      cards: [{ cardCatalogKey: 'card:csp', openedDate: '2026-01-01' }],
      now,
    });
    const cspHotelRec = await reconcileStatementLines(cspRepo, catalog, {
      mode: 'preview',
      lines: [{ postedDate: '2026-12-18', description: 'HOTEL CREDIT CHASE TRAVEL', amount: 100 }],
      now,
    });
    expect(
      cspHotelRec.matchedBenefits.some((m) =>
        m.benefitDescription.includes('Annual Hotel Credit (Booked through Chase Travel)')
      )
    ).toBe(true);

    // M4: App promo / passes are not statement-reimbursed missing credits
    expect(
      isStatementReimbursedBenefit({
        description: '$25 Monthly DoorDash Promos',
        category: 'Food Delivery',
        maxAmount: 25,
      })
    ).toBe(false);

    // M7: Dec 27 ICS export never emits past DTSTART (e.g. 20261224 for slow-posting Dec 31 credits)
    const icsRes = await exportExpiringIcs(repo, catalog, { horizonDays: 10, now });
    expect(icsRes.ics).not.toContain('DTSTART;VALUE=DATE:20261224');
    expect(icsRes.ics).toContain('DTSTART;VALUE=DATE:20261227');

    // M8: selector validates card ownership when benefitStatusId+cardId are both supplied AND never falls back to expired cycles for queries
    const allSummary = await getWalletSummary(repo, catalog, { status: 'all', now });
    const platResyId = allSummary.benefitStatuses.find(
      (s) => s.creditCardId === plats[0].id && s.description.includes('Resy')
    )!.id;
    const biltCard = allSummary.cards.find((c) => c.cardCatalogKey === 'card:bilt-palladium')!;
    await expect(
      setBenefitUsage(repo, catalog, {
        cardId: biltCard.id,
        benefitStatusId: platResyId,
        markComplete: true,
        now,
      })
    ).rejects.toMatchObject({ code: PerksErrorCode.NOT_FOUND });

    const dec10 = new Date('2026-12-10T12:00:00.000Z');
    const expRepo = new InMemoryLedgerRepository({ catalog, now: () => dec10 });
    const shortCustom = await manageCustomBenefit(expRepo, catalog, {
      action: 'create',
      description: 'Short Dec Promo',
      category: 'Other',
      maxAmount: 30,
      frequency: 'ONE_TIME',
      startDate: '2026-12-01',
      endDate: '2026-12-20',
      now: dec10,
    });
    const expDocDec10 = await expRepo.exportLedgerV2();
    const expiredStatusId = expDocDec10.benefitStatuses[0]?.id;
    expect(expiredStatusId).toBeDefined();
    if ('benefit' in shortCustom && expiredStatusId) {
      await expect(
        setBenefitUsage(expRepo, catalog, {
          benefitQuery: 'Short Dec Promo',
          markComplete: true,
          now,
        })
      ).rejects.toMatchObject({ code: PerksErrorCode.NOT_FOUND });

      const historicalEdit = await setBenefitUsage(expRepo, catalog, {
        benefitStatusId: expiredStatusId,
        markComplete: true,
        now,
      });
      expect(historicalEdit.benefitStatus.isCompleted).toBe(true);
    }

    // M10: buildCycleLedger respects referenceDate lifecycle bounds
    const ihgCard = catalog.getCardByKey('card:ihg-premier')!;
    const preIhgLedger = buildCycleLedger(
      ihgCard,
      6,
      new Date('2026-08-01T12:00:00.000Z')
    );
    expect(preIhgLedger).toHaveLength(0);
    const activeIhgLedger = buildCycleLedger(
      ihgCard,
      6,
      new Date('2026-10-15T12:00:00.000Z')
    );
    expect(activeIhgLedger.length).toBeGreaterThan(0);
  });

  it('does not treat hyphenated Account Ending card digits as freeform trailing dollar amounts', () => {
    const freeform = [
      'Account Ending 4-71005',
      'Account Ending -82009',
      '12/04/2026  PLATINUM LULULEMON CREDIT  -$75',
      '12/06/2026  PLATINUM DIGITAL ENTERTAINMENT CREDIT  ($25)',
      '12/09/2026  AMEX AIRLINE FEE REIMBURSEMENT  $100 CR',
      '12/11/2026  AMEX DINING STATEMENT CREDIT  $10',
    ].join('\n');

    const { creditLines } = parseStatementContent({
      text: freeform,
      referenceDate: new Date('2026-12-15T12:00:00.000Z'),
    });

    expect(creditLines.map((l) => [l.postedDate, l.description, l.amount, l.cardDigitsHint])).toEqual([
      ['2026-12-04', 'PLATINUM LULULEMON CREDIT', 75, '71005'],
      ['2026-12-06', 'PLATINUM DIGITAL ENTERTAINMENT CREDIT', 25, '71005'],
      ['2026-12-09', 'AMEX AIRLINE FEE REIMBURSEMENT', 100, '71005'],
      ['2026-12-11', 'AMEX DINING STATEMENT CREDIT', 10, '71005'],
    ]);
  });
});
