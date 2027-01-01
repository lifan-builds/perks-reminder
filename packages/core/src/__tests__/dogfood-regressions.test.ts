/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  addCards,
  getDefaultCatalogIndex,
  getWalletSummary,
  inferBenefitUsageWaySlug,
  InMemoryLedgerRepository,
  LedgerDocumentV2Schema,
  PerksErrorCode,
  reconcileStatementLines,
  setBenefitUsage,
  validateCardDigits,
  updateCard,
  type LedgerDocumentV2,
} from '../index.js';

describe('dogfood regressions: shorthands, 5-digit Amex, duplicate selectors, YTD ROI, and guides', () => {
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const now = new Date('2026-12-05T12:00:00.000Z');

  it.each([true, false])('rebases only independent card updates (same target %s)', async (same) => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const { cards: [target, other] } = await addCards(repo, catalog, { shorthand: 'plat, csr', now });
    const original = repo.updateCard.bind(repo);
    const write = jest.spyOn(repo, 'updateCard').mockImplementationOnce(async (...args) => {
      await original((same ? target : other).id, { nickname: 'Concurrent' },
        { actor: 'agent', toolName: 'update_card' }, { now, catalog });
      return original(...args);
    });
    const action = updateCard(repo, catalog, { cardId: target.id, nickname: 'Requested', now });
    if (same) {
      await expect(action).rejects.toMatchObject({ code: PerksErrorCode.CONFLICT_REVISION });
    } else {
      await expect(action).resolves.toMatchObject({ card: { nickname: 'Requested' } });
    }
    expect(write).toHaveBeenCalledTimes(same ? 1 : 2);
    const { cards } = await repo.loadWalletState(now);
    expect(cards.find(c => c.id === (same ? target : other).id)?.nickname).toBe('Concurrent');
  });

  it('adds realistic multi-issuer shorthand mixes cleanly in one call', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const added = await addCards(repo, catalog, {
      shorthand: 'plat x2, biz plat, vx, csp, aspire, brilliant, ritz, atmos, delta gold',
      now,
    });

    expect(added.cards.map((c) => c.cardCatalogKey)).toEqual([
      'card:american-express-platinum-card',
      'card:american-express-platinum-card',
      'card:american-express-business-platinum-card',
      'card:venture-x',
      'card:csp',
      'card:hilton-honors-american-express-aspire-card',
      'card:marriott-bonvoy-brilliant-american-express-card',
      'card:ritz-carlton',
      'card:atmos-summit',
      'card:delta-skymiles-gold-american-express-card',
    ]);
    expect(added.materializedCycleCount).toBeGreaterThan(50);

    // Additional power-user shorthands
    const extras = await addCards(repo, catalog, {
      shorthand: 'amex biz plat, atmos summit, delta plat, delta reserve, hilton biz, marriott biz, csr biz, cip, cff',
      now,
    });
    expect(extras.cards.map((c) => c.cardCatalogKey)).toEqual([
      'card:american-express-business-platinum-card',
      'card:atmos-summit',
      'card:delta-skymiles-platinum-american-express-card',
      'card:delta-skymiles-reserve-american-express-card',
      'card:hilton-honors-american-express-business-card',
      'card:marriott-bonvoy-business-american-express-card',
      'card:sapphire-reserve-business',
      'card:ink-business-preferred',
      'card:freedom-flex',
    ]);

    // Genuinely ambiguous family names still refuse to guess
    await expect(
      addCards(repo, catalog, { shorthand: 'hilton', now })
    ).rejects.toMatchObject({ code: PerksErrorCode.AMBIGUOUS_CARD });
    await expect(
      addCards(repo, catalog, { shorthand: 'sapphire', now })
    ).rejects.toMatchObject({ code: PerksErrorCode.AMBIGUOUS_CARD });
  });

  it('accepts 5-digit Amex codes everywhere and rejects 5 digits on non-Amex issuers', () => {
    for (const digits of ['10001', '20002', '30003', '40004', '50005', '1008']) {
      expect(validateCardDigits(digits, 'American Express')).toEqual({ valid: true });
      expect(validateCardDigits(digits, 'amex')).toEqual({ valid: true });
    }
    expect(validateCardDigits('20002', 'Chase').valid).toBe(false);
    expect(validateCardDigits('4242', 'Chase')).toEqual({ valid: true });
  });

  it('disambiguates 3x Amex Plat + 3x Amex Biz Plat + Hotel-A by nickname, 5-digit code, cardId, displayName, and benefitStatusId', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const added = await addCards(repo, catalog, {
      cards: [
        { cardCatalogKey: 'card:american-express-platinum-card', lastFourDigits: '10001', openedDate: '2025-01-01' },
        { cardCatalogKey: 'card:american-express-platinum-card', lastFourDigits: '20002', openedDate: '2025-01-01' },
        { cardCatalogKey: 'card:american-express-platinum-card', nickname: 'Schwab', lastFourDigits: '40004', openedDate: '2026-01-01' },
        { cardCatalogKey: 'card:american-express-business-platinum-card', openedDate: '2025-01-01' },
        { cardCatalogKey: 'card:american-express-business-platinum-card', nickname: 'Biz-B', openedDate: '2026-01-01' },
        { cardCatalogKey: 'card:american-express-business-platinum-card', nickname: 'Biz-C', lastFourDigits: '50005', openedDate: '2026-01-01' },
        { cardCatalogKey: 'card:hilton-honors-american-express-aspire-card', nickname: 'Hotel-A', lastFourDigits: '30003', openedDate: '2026-01-01' },
      ],
      now,
    });

    const [plat10001, plat20002, platSchwab, biz1, bizB, bizC, hotelA] = added.cards;

    // Ambiguous queries return all 3 copies cleanly
    await expect(
      setBenefitUsage(repo, catalog, { cardQuery: 'Amex Platinum', benefitQuery: 'Lululemon', markComplete: true, now })
    ).rejects.toMatchObject({
      code: PerksErrorCode.AMBIGUOUS_CARD,
      candidates: expect.arrayContaining([
        expect.objectContaining({ id: plat10001.id, lastFourDigits: '10001' }),
        expect.objectContaining({ id: plat20002.id, lastFourDigits: '20002' }),
        expect.objectContaining({ id: platSchwab.id, nickname: 'Schwab', lastFourDigits: '40004' }),
      ]),
    });

    await expect(
      setBenefitUsage(repo, catalog, { cardQuery: 'Amex Business Platinum', benefitQuery: 'Wireless', markComplete: true, now })
    ).rejects.toMatchObject({
      code: PerksErrorCode.AMBIGUOUS_CARD,
      candidates: expect.arrayContaining([
        expect.objectContaining({ id: biz1.id, nickname: null, lastFourDigits: null }),
        expect.objectContaining({ id: bizB.id, nickname: 'Biz-B' }),
        expect.objectContaining({ id: bizC.id, nickname: 'Biz-C', lastFourDigits: '50005' }),
      ]),
    });

    // Exact 5-digit & nickname selectors resolve in one call
    const r20002 = await setBenefitUsage(repo, catalog, { lastFourDigits: '20002', benefitQuery: 'Lululemon', usedAmount: 25, now });
    expect(r20002.benefitStatus.creditCardId).toBe(plat20002.id);

    const rSchwab = await setBenefitUsage(repo, catalog, { cardQuery: 'Schwab', benefitQuery: 'Lululemon', usedAmount: 20, now });
    expect(rSchwab.benefitStatus.creditCardId).toBe(platSchwab.id);

    const rPlat40004 = await setBenefitUsage(repo, catalog, { cardQuery: 'plat 40004', benefitQuery: 'Resy', usedAmount: 30, now });
    expect(rPlat40004.benefitStatus.creditCardId).toBe(platSchwab.id);

    const rBizB = await setBenefitUsage(repo, catalog, { cardQuery: 'Biz-B', benefitQuery: 'Wireless', usedAmount: 10, now });
    expect(rBizB.benefitStatus.creditCardId).toBe(bizB.id);

    const rBizC = await setBenefitUsage(repo, catalog, { cardQuery: 'Biz-C', benefitQuery: 'Wireless', usedAmount: 10, now });
    expect(rBizC.benefitStatus.creditCardId).toBe(bizC.id);

    const rHotelA = await setBenefitUsage(repo, catalog, { cardQuery: 'Hotel-A', benefitQuery: 'Hilton Resort', usedAmount: 50, now });
    expect(rHotelA.benefitStatus.creditCardId).toBe(hotelA.id);

    // Untitled 1st Biz Plat (nickname: null, last4: null) resolves via cardId, displayName, and benefitStatusId
    const rBiz1CardId = await setBenefitUsage(repo, catalog, { cardId: biz1.id, benefitQuery: 'Airline Fee', usedAmount: 50, now });
    expect(rBiz1CardId.benefitStatus.creditCardId).toBe(biz1.id);

    const rBiz1Display = await setBenefitUsage(repo, catalog, {
      cardQuery: 'American Express Business Platinum Card #1',
      benefitQuery: 'Airline Fee',
      usedAmount: 75,
      now,
    });
    expect(rBiz1Display.benefitStatus.id).toBe(rBiz1CardId.benefitStatus.id);
    expect(rBiz1Display.benefitStatus.usedAmount).toBe(75);

    const rBiz1StatusId = await setBenefitUsage(repo, catalog, {
      benefitStatusId: rBiz1CardId.benefitStatus.id,
      usedAmount: 100,
      now,
    });
    expect(rBiz1StatusId.benefitStatus.usedAmount).toBe(100);

    // Statement reconciler matches 5-digit Amex cardDigitsHint cleanly and flags ambiguous duplicate Plat lines
    const rec = await reconcileStatementLines(repo, catalog, {
      mode: 'preview',
      lines: [
        { postedDate: '2026-12-03', description: 'AMEX LULULEMON CREDIT', amount: 25, cardDigitsHint: '20002' },
        { postedDate: '2026-12-03', description: 'RESY STATEMENT CREDIT', amount: 100 },
      ],
      now,
    });
    expect(rec.matchedBenefits).toHaveLength(1);
    expect(rec.matchedBenefits[0].card?.lastFourDigits).toBe('20002');
    expect(rec.ambiguousCredits).toHaveLength(1);
    expect(rec.ambiguousCredits[0].candidates).toHaveLength(3);
  });

  it('computes YTD claimedUsd/netRoiUsd across full calendar year (excluding prior year and IGNORE) and keeps expiringQueue compact', async () => {
    const doc: LedgerDocumentV2 = LedgerDocumentV2Schema.parse({
      schemaVersion: '2.0',
      revision: 1,
      updatedAt: now.toISOString(),
      catalogVersion: catalog.version,
      cards: [
        {
          id: 'crd_plat_20002',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: null,
          lastFourDigits: '20002',
          openedDate: '2025-01-01',
          lifecycleStatus: 'ACTIVE',
          closedDate: null,
          annualFeeAmount: 895,
          annualFeeDueDate: null,
          signupBonusDeadline: null,
          spendDeadline: null,
          productChangedFrom: null,
          productChangedTo: null,
          lifecycleNotes: null,
          events: [],
        },
      ],
      customBenefits: [],
      benefitStatuses: [
        // Prior year (2025) — must NOT count toward 2026 claimedUsd
        {
          id: 'bst_2025_saks',
          creditCardId: 'crd_plat_20002',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          cycleStartDate: '2025-07-01T00:00:00.000Z',
          cycleEndDate: '2025-12-31T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 50,
          isCompleted: true,
          completedAt: '2025-10-01T00:00:00.000Z',
          isNotUsable: false,
          claimSource: 'USER',
        },
        // Earlier 2026 closed cycle (H1 Saks) — MUST count toward 2026 YTD claimedUsd
        {
          id: 'bst_2026_h1_saks',
          creditCardId: 'crd_plat_20002',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h1',
          customBenefitId: null,
          cycleStartDate: '2026-01-01T00:00:00.000Z',
          cycleEndDate: '2026-06-30T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 50,
          isCompleted: true,
          completedAt: '2026-03-10T00:00:00.000Z',
          isNotUsable: false,
          claimSource: 'USER',
        },
        // Earlier 2026 closed cycle (Jan Digital Entertainment — IGNORED, must NOT count)
        {
          id: 'bst_2026_jan_ent',
          creditCardId: 'crd_plat_20002',
          benefitCatalogKey: 'benefit:american-express-platinum-card:digital-entertainment:calendar-month',
          customBenefitId: null,
          cycleStartDate: '2026-01-01T00:00:00.000Z',
          cycleEndDate: '2026-01-31T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 25,
          isCompleted: true,
          completedAt: '2026-01-15T00:00:00.000Z',
          isNotUsable: false,
          claimSource: 'USER',
        },
        // Active Dec 2026 cycle (H2 Saks) — MUST count toward 2026 YTD claimedUsd
        {
          id: 'bst_2026_h2_saks',
          creditCardId: 'crd_plat_20002',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          cycleStartDate: '2026-07-01T00:00:00.000Z',
          cycleEndDate: '2026-12-31T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 50,
          isCompleted: true,
          completedAt: '2026-11-15T00:00:00.000Z',
          isNotUsable: false,
          claimSource: 'USER',
        },
      ],
      trackingPreferences: [
        {
          id: 'pref_ign_ent',
          creditCardId: 'crd_plat_20002',
          benefitCatalogKey: 'benefit:american-express-platinum-card:digital-entertainment:calendar-month',
          customBenefitId: null,
          mode: 'IGNORE',
        },
      ],
      statementClaims: [],
      auditLog: [],
    });

    const repo = new InMemoryLedgerRepository({ initialDocument: doc, catalog, now: () => now });
    const summary = await getWalletSummary(repo, catalog, { status: 'open', now });

    // H1 Saks ($50) + H2 Saks ($50) = $100 (excludes 2025 $50 and ignored Jan Entertainment $25)
    expect(summary.totals.claimedUsd).toBe(100);
    expect(summary.totals.annualFeesUsd).toBe(895);
    expect(summary.totals.netRoiUsd).toBe(-795);

    // Compact expiringQueue omits duplicated card metadata fields
    expect(summary.expiringQueue.length).toBeGreaterThan(0);
    expect(Object.keys(summary.expiringQueue[0])).not.toContain('cardName');
    expect(Object.keys(summary.expiringQueue[0])).not.toContain('issuer');
    expect(summary.expiringQueue[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        description: expect.any(String),
        safeByDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      })
    );
  });

  it('maps ChatGPT Business Credit to business-service-credits and ranks dollar guides ahead of benefit-checklist', () => {
    expect(
      inferBenefitUsageWaySlug({
        category: 'Business Services',
        description: '$300 Annual ChatGPT Business Credit',
        cardName: 'American Express Business Platinum Card',
      })
    ).toBe('business-service-credits');

    const ritzGuides = catalog.findUsageGuides({ query: 'Ritz-Carlton' });
    expect(ritzGuides.length).toBeGreaterThan(0);
    expect(ritzGuides[0].usageWay.slug).not.toBe('benefit-checklist');

    const vxGuides = catalog.findUsageGuides({ query: 'Venture X' });
    expect(vxGuides.length).toBeGreaterThan(0);
    expect(vxGuides[0].usageWay.slug).not.toBe('benefit-checklist');
  });

  it('parses headerless CSV and TSV rows with trailing card digits without cross-card bleeding', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await addCards(repo, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          playerLabel: 'P1',
          lastFourDigits: '10001',
        },
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          playerLabel: 'P2',
          lastFourDigits: '20002',
        },
      ],
      now,
    });

    const headerlessCsv = [
      '12/03/2026,AMEX RESY CREDIT,-$75.00,Card ending 10001',
      '12/04/2026,AMEX DIGITAL ENTERTAINMENT CREDIT,-$25.00,Card ending 20002',
    ].join('\n');

    const csvRes = await reconcileStatementLines(repo, catalog, {
      text: headerlessCsv,
      mode: 'apply',
      now,
    });
    expect(csvRes.metadata.creditLinesDetected).toBe(2);
    expect(csvRes.metadata.detectedCardDigits).toBeNull();
    expect(csvRes.applied).toHaveLength(2);
    expect(csvRes.ambiguousCredits).toHaveLength(0);

    const headerlessTsv = '2026-12-04\tAMEX LULULEMON CREDIT\t-$50.00\t20002';
    const tsvRes = await reconcileStatementLines(repo, catalog, {
      text: headerlessTsv,
      mode: 'preview',
      now,
    });
    expect(tsvRes.metadata.creditLinesDetected).toBe(1);
    expect(tsvRes.matchedBenefits).toHaveLength(1);
    expect(tsvRes.matchedBenefits[0].card?.lastFourDigits).toBe('20002');
    expect(tsvRes.matchedBenefits[0].claimableDeltaAmount).toBe(50);
  });

  it('uses explicit line-level issuer and product hints in mixed-issuer CSV pastes so Chase Sapphire Travel Credit matches CSR over Venture X', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await addCards(repo, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          playerLabel: 'P1',
          lastFourDigits: '10001',
        },
        { cardCatalogKey: 'card:csr', playerLabel: 'P1' },
        { cardCatalogKey: 'card:venture-x', playerLabel: 'P1' },
      ],
      now,
    });

    const mixedCsv = [
      'Date,Description,Amount',
      '12/02/2026,AMEX RESY CREDIT,-75.00',
      '12/03/2026,CHASE SAPPHIRE TRAVEL CREDIT,-150.00',
    ].join('\n');

    const rec = await reconcileStatementLines(repo, catalog, {
      text: mixedCsv,
      mode: 'apply',
      now,
    });
    expect(rec.metadata.creditLinesDetected).toBe(2);
    expect(rec.ambiguousCredits).toHaveLength(0);
    expect(rec.applied).toHaveLength(2);
    expect(rec.matchedBenefits.map((m) => m.card?.name).sort()).toEqual([
      'American Express Platinum Card',
      'Chase Sapphire Reserve',
    ]);
  });
});
