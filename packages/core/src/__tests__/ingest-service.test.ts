/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  addCards,
  getDefaultCatalogIndex,
  getWalletSummary,
  ingestBenefitStatus,
  InMemoryLedgerRepository,
  manageCustomBenefit,
  PerksErrorCode,
  undoOrListAuditEntries,
  type LedgerRepository,
} from '../index.js';

describe('ingest_benefit_status structured ingestion service', () => {
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const now = new Date('2026-12-05T12:00:00.000Z');

  it('onboards a brand-new 0-card wallet in one call (shorthands, 5-digit Amex, IGNORE, AUTO_CLAIM, partial, full, non-monetary) and undoes everything under one auditId', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });

    const receipt = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Amex Plat',
          lastFourDigits: '50005',
          openedDate: '2024-06-15',
          playerLabel: 'P1',
          benefits: [
            { benefit: 'Monthly Uber Cash', trackingMode: 'AUTO_CLAIM' },
            { benefit: 'Equinox', trackingMode: 'IGNORE' },
            { benefit: 'Lululemon', status: 'completed' },
            { benefit: 'Resy', usedAmount: 40 },
          ],
        },
        {
          card: 'vx',
          lastFourDigits: '4242',
          openedDate: '2025-01-10',
          benefits: [{ benefit: 'Travel Credit', usedAmount: 300 }],
        },
        {
          card: 'Hilton Aspire',
          nickname: 'Hotel-A',
          lastFourDigits: '30003',
          openedDate: '2025-03-01',
          benefits: [
            { benefit: 'Annual Free Night Reward', status: 'completed' },
            { benefit: 'Hilton Resort', status: 'not_usable' },
          ],
        },
      ],
      idempotencyKey: 'onboard-zero-wallet-2026-12-05',
      now,
    });

    expect(receipt.applied).toBe(true);
    expect(receipt.replayed).toBe(false);
    expect(receipt.auditId).toMatch(/^aud_/);
    expect(receipt.revision).toBe(1);

    expect(receipt.cardsCreated).toHaveLength(3);
    expect(receipt.cardsCreated.map((c) => c.cardCatalogKey)).toEqual([
      'card:american-express-platinum-card',
      'card:venture-x',
      'card:hilton-honors-american-express-aspire-card',
    ]);
    expect(receipt.cardsCreated[0]).toMatchObject({
      lastFourDigits: '50005',
      playerLabel: 'P1',
    });
    expect(receipt.cardsCreated[0].cyclesMaterialized).toBeGreaterThan(5);
    expect(receipt.cardsMatched).toEqual([]);

    expect(receipt.trackingModesUpdated).toEqual([
      expect.objectContaining({
        benefitDescription: '$15 Monthly Uber Cash ($35 in December)',
        mode: 'AUTO_CLAIM',
      }),
      expect.objectContaining({
        benefitDescription: '$300 Annual Equinox Credit',
        mode: 'IGNORE',
      }),
    ]);

    expect(receipt.benefitsUpdated).toHaveLength(5);
    const luluDiff = receipt.benefitsUpdated.find((b) =>
      b.benefitDescription.toLowerCase().includes('lululemon')
    );
    expect(luluDiff).toMatchObject({
      before: { usedAmount: 0, isCompleted: false, isNotUsable: false },
      after: { usedAmount: 75, isCompleted: true, isNotUsable: false },
      maxAmount: 75,
      cycleEndDate: '2026-12-31',
    });

    const resyDiff = receipt.benefitsUpdated.find((b) =>
      b.benefitDescription.includes('Resy')
    );
    expect(resyDiff).toMatchObject({
      before: { usedAmount: 0, isCompleted: false, isNotUsable: false },
      after: { usedAmount: 40, isCompleted: false, isNotUsable: false },
      maxAmount: 100,
    });

    const fnaDiff = receipt.benefitsUpdated.find((b) =>
      b.benefitDescription.includes('Annual Free Night Reward')
    );
    expect(fnaDiff).toMatchObject({
      before: { usedAmount: 0, isCompleted: false, isNotUsable: false },
      after: { usedAmount: 0, isCompleted: true, isNotUsable: false },
      maxAmount: null,
    });

    const resortDiff = receipt.benefitsUpdated.find((b) =>
      b.benefitDescription.includes('Hilton Resort')
    );
    expect(resortDiff).toMatchObject({
      before: { usedAmount: 0, isCompleted: false, isNotUsable: false },
      after: { usedAmount: 0, isCompleted: false, isNotUsable: true },
      maxAmount: 200,
    });

    expect(receipt.needsDisambiguation).toEqual([]);
    expect(receipt.unresolved).toEqual([]);
    // $15 Monthly Uber Cash (AUTO_CLAIM) + $75 Lululemon + $40 Resy + $300 VX Travel = $430
    expect(receipt.walletTotals.cardCount).toBe(3);
    expect(receipt.walletTotals.claimedUsd).toBe(430);
    expect(receipt.walletTotals.remainingUsd).toBeGreaterThan(0);
    expect(receipt.walletTotals.expiringWithin30DaysCount).toBeGreaterThan(0);

    // Non-monetary transitions: completed -> not_usable -> unused
    const fnaNotUsable = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Hotel-A',
          benefits: [{ benefit: 'Annual Free Night Reward', status: 'not_usable' }],
        },
      ],
      now,
    });
    expect(fnaNotUsable.benefitsUpdated[0]).toMatchObject({
      before: { usedAmount: 0, isCompleted: true, isNotUsable: false },
      after: { usedAmount: 0, isCompleted: false, isNotUsable: true },
      maxAmount: null,
    });

    const fnaUnused = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Hotel-A',
          benefits: [{ benefit: 'Annual Free Night Reward', status: 'unused' }],
        },
      ],
      now,
    });
    expect(fnaUnused.benefitsUpdated[0]).toMatchObject({
      before: { usedAmount: 0, isCompleted: false, isNotUsable: true },
      after: { usedAmount: 0, isCompleted: false, isNotUsable: false },
      maxAmount: null,
    });

    // Undo the two later edits before reverting the original batch.
    await expect(
      undoOrListAuditEntries(repo, { auditId: receipt.auditId! })
    ).rejects.toMatchObject({ code: PerksErrorCode.CONFLICT_REVISION });

    await undoOrListAuditEntries(repo, { auditId: fnaUnused.auditId! });
    await undoOrListAuditEntries(repo, { auditId: fnaNotUsable.auditId! });
    const undoRes = await undoOrListAuditEntries(repo, { auditId: receipt.auditId! });
    expect('undoneAuditId' in undoRes && undoRes.undoneAuditId).toBe(receipt.auditId);

    const exported = await repo.exportLedgerV2();
    expect(exported.cards).toEqual([]);
    expect(exported.benefitStatuses).toEqual([]);
    expect(exported.trackingPreferences).toEqual([]);
    expect(exported.statementClaims).toEqual([]);
  });

  it('handles custom non-monetary perks with maxAmount === null cleanly across completed/unused/not_usable', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const created = await manageCustomBenefit(repo, catalog, {
      action: 'create',
      description: 'Annual Companion Certificate',
      category: 'Travel',
      maxAmount: null,
      frequency: 'YEARLY',
      startDate: '2026-01-01',
      now,
    });
    expect('benefit' in created).toBe(true);
    const summary = await getWalletSummary(repo, catalog, { status: 'all', now });
    const statusId = summary.benefitStatuses[0].id;

    const r1 = await ingestBenefitStatus(repo, catalog, {
      cards: [{ benefits: [{ benefitStatusId: statusId, status: 'completed' }] }],
      now,
    });
    expect(r1.applied).toBe(true);
    expect(r1.benefitsUpdated[0]).toMatchObject({
      benefitStatusId: statusId,
      before: { usedAmount: 0, isCompleted: false, isNotUsable: false },
      after: { usedAmount: 0, isCompleted: true, isNotUsable: false },
      maxAmount: null,
    });

    const r2 = await ingestBenefitStatus(repo, catalog, {
      cards: [{ benefits: [{ benefitStatusId: statusId, status: 'unused' }] }],
      now,
    });
    expect(r2.benefitsUpdated[0].after).toEqual({
      usedAmount: 0,
      isCompleted: false,
      isNotUsable: false,
    });
  });

  it('updates an existing multi-copy wallet without duplicating cards, flags ambiguous cards/benefits cleanly, and still applies valid updates', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const initial = await addCards(repo, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          lastFourDigits: '10001',
          playerLabel: 'P1',
          openedDate: '2025-01-01',
        },
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          lastFourDigits: '20002',
          playerLabel: 'P2',
          openedDate: '2025-01-01',
        },
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          nickname: 'Schwab',
          lastFourDigits: '40004',
          openedDate: '2026-01-01',
        },
        {
          cardCatalogKey: 'card:american-express-business-platinum-card',
          nickname: 'Biz2',
          lastFourDigits: '50005',
          openedDate: '2026-01-01',
        },
        {
          cardCatalogKey: 'card:venture-x',
          lastFourDigits: '4242',
          openedDate: '2025-02-01',
        },
      ],
      now,
    });
    expect(initial.cards).toHaveLength(5);

    const receipt = await ingestBenefitStatus(repo, catalog, {
      cards: [
        // Ambiguous: 3 Amex Plats exist — must NOT create a 4th copy or abort the batch!
        {
          card: 'Amex Platinum',
          benefits: [{ benefit: 'Lululemon', status: 'completed' }],
        },
        // Exact nickname match via `card` field
        {
          card: 'Schwab',
          benefits: [
            { benefit: 'Lululemon', status: 'completed' },
            // Ambiguous benefit in Dec ($15 Monthly Uber Cash + $20 Additional Uber Cash)
            { benefit: 'Uber Cash', status: 'completed' },
            // Unresolved benefit on matched card
            { benefit: 'Martian Lounge Pass', status: 'completed' },
          ],
        },
        // Direct 5-digit Amex code match via `card` field
        {
          card: '50005',
          benefits: [{ benefit: 'Wireless', usedAmount: 10 }],
        },
        // Single copy of Venture X -> reuses existing card without creating a duplicate!
        {
          card: 'vx',
          benefits: [{ benefit: 'Travel Credit', usedAmount: 150 }],
        },
        // Exact (card + lastFourDigits) match
        {
          card: 'Amex Plat',
          lastFourDigits: '10001',
          benefits: [{ benefit: 'Resy', usedAmount: 100 }],
        },
        // Unrecognized card -> lands in unresolved[] without aborting batch
        {
          card: 'Nonexistent Galactic Reserve',
          benefits: [{ benefit: 'Space Credit', status: 'completed' }],
        },
      ],
      now,
    });

    expect(receipt.applied).toBe(true);
    expect(receipt.cardsCreated).toEqual([]);
    expect(receipt.cardsMatched).toHaveLength(4);
    expect(receipt.benefitsUpdated).toHaveLength(4);
    expect(receipt.walletTotals.cardCount).toBe(5);

    // Ambiguous Amex Platinum flagged with all 3 physical card candidates
    const cardAmbig = receipt.needsDisambiguation.find((d) => d.kind === 'card');
    expect(cardAmbig).toBeDefined();
    expect(cardAmbig?.kind === 'card' && cardAmbig.candidates).toHaveLength(3);
    if (cardAmbig?.kind === 'card') {
      expect(cardAmbig.candidates.map((c) => c.lastFourDigits).sort()).toEqual([
        '10001',
        '20002',
        '40004',
      ]);
      expect(cardAmbig.candidates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            nickname: 'Schwab',
            lastFourDigits: '40004',
          }),
          expect.objectContaining({
            playerLabel: 'P1',
            lastFourDigits: '10001',
          }),
        ])
      );
    }

    // Ambiguous Dec Uber Cash flagged with both candidates
    const benefitAmbig = receipt.needsDisambiguation.find((d) => d.kind === 'benefit');
    expect(benefitAmbig).toBeDefined();
    if (benefitAmbig?.kind === 'benefit') {
      expect(benefitAmbig.candidates).toHaveLength(2);
    }

    // Unresolved card + unresolved benefit reported cleanly with suggestions
    const unresolvedCard = receipt.unresolved.find((u) => u.kind === 'card');
    expect(unresolvedCard).toMatchObject({
      kind: 'card',
      query: 'Nonexistent Galactic Reserve',
    });
    expect(unresolvedCard!.suggestions.length).toBeGreaterThan(0);

    const unresolvedBenefit = receipt.unresolved.find((u) => u.kind === 'benefit');
    expect(unresolvedBenefit).toMatchObject({
      kind: 'benefit',
      cardDisplayName: 'Schwab',
      query: 'Martian Lounge Pass',
    });
    expect(unresolvedBenefit!.suggestions.length).toBeGreaterThan(0);
    expect(unresolvedBenefit!.suggestions[0]).toEqual({
      key: expect.stringMatching(/^benefit:/),
      label: expect.any(String),
    });

    // Explicitly passing a NEW lastFourDigits creates a new copy without clobbering existing Plats
    const newCopy = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Amex Plat',
          lastFourDigits: '90009',
          nickname: 'MS Plat',
          benefits: [{ benefit: 'Lululemon', usedAmount: 25 }],
        },
      ],
      now,
    });
    expect(newCopy.cardsCreated).toHaveLength(1);
    expect(newCopy.cardsCreated[0]).toMatchObject({
      lastFourDigits: '90009',
      nickname: 'MS Plat',
    });
    expect(newCopy.walletTotals.cardCount).toBe(6);

    // createMissingCards: false refuses to create a missing card and returns catalog suggestion
    const noCreate = await ingestBenefitStatus(repo, catalog, {
      cards: [{ card: 'csr', benefits: [{ benefit: 'Travel', status: 'completed' }] }],
      createMissingCards: false,
      now,
    });
    expect(noCreate.applied).toBe(false);
    expect(noCreate.auditId).toBeNull();
    expect(noCreate.cardsCreated).toEqual([]);
    expect(noCreate.unresolved).toEqual([
      expect.objectContaining({
        kind: 'card',
        query: 'csr',
        suggestions: [{ key: 'card:csr', label: 'Chase Sapphire Reserve' }],
      }),
    ]);
  });

  it('combines card/benefit ingestion with statementLines & statementText reconciliation, replays idempotently, and reverts all changes in one undo', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    // Pre-seed one existing card so undo verifies preservation of pre-existing state
    const seeded = await addCards(repo, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          lastFourDigits: '10001',
          playerLabel: 'P1',
          openedDate: '2025-01-01',
        },
      ],
      now,
    });
    const beforeDoc = await repo.exportLedgerV2();

    const csvText = [
      'Date,Description,Amount',
      '12/04/2026,AMEX LULULEMON CREDIT,-75.00',
    ].join('\n');

    const receipt = await ingestBenefitStatus(repo, catalog, {
      cards: [
        // Match existing Plat 10001 and update Equinox tracking + Resy usage
        {
          cardId: seeded.cards[0].id,
          benefits: [
            { benefit: 'Equinox', trackingMode: 'IGNORE' },
            { benefit: 'Resy', usedAmount: 60 },
          ],
        },
        // Create new Amex Gold 20002 in the same call
        {
          card: 'Amex Gold',
          lastFourDigits: '20002',
          playerLabel: 'P1',
          benefits: [{ benefit: 'Uber Cash', trackingMode: 'AUTO_CLAIM' }],
        },
      ],
      statementLines: [
        {
          postedDate: '2026-12-03',
          description: 'AMEX AIRLINE FEE CREDIT',
          amount: 200,
          cardDigitsHint: '10001',
        },
        {
          description: 'RANDOM MERCHANT PROMO',
          amount: 12.34,
          cardDigitsHint: '10001',
        },
      ],
      statementText: csvText,
      idempotencyKey: 'ingest-combo-2026-12-05',
      now,
    });

    expect(receipt.applied).toBe(true);
    expect(receipt.replayed).toBe(false);
    expect(receipt.auditId).toMatch(/^aud_/);
    expect(receipt.cardsCreated).toHaveLength(1);
    expect(receipt.cardsMatched).toHaveLength(1);
    expect(receipt.trackingModesUpdated).toHaveLength(2);
    expect(receipt.benefitsUpdated).toHaveLength(1);
    expect(receipt.statementReconciliation).toMatchObject({
      appliedCount: 2, // $200 Airline Fee (statementLines) + $75 Lululemon (statementText)
      alreadyClaimedCount: 0,
      totalRecordedAmount: 275,
      unmatchedCount: 1,
      ambiguousCredits: [],
    });
    // $60 Resy + $10 Gold Uber Cash (AUTO) + $200 Airline Fee + $75 Lululemon = $345
    expect(receipt.walletTotals.cardCount).toBe(2);
    expect(receipt.walletTotals.claimedUsd).toBe(345);

    // Retry with same idempotencyKey replays without mutating
    const replay = await ingestBenefitStatus(repo, catalog, {
      cards: [{ card: 'Amex Gold', lastFourDigits: '20002' }],
      idempotencyKey: 'ingest-combo-2026-12-05',
      now,
    });
    expect(replay.replayed).toBe(true);
    expect(replay.applied).toBe(true);
    expect(replay.auditId).toBe(receipt.auditId);
    expect(replay.revision).toBe(receipt.revision);
    expect(replay.walletTotals.claimedUsd).toBe(345);

    // Single undo_audit_entry reverts created Gold card, Equinox IGNORE, Resy $60, AND both statement claims!
    await undoOrListAuditEntries(repo, { auditId: receipt.auditId! });
    const afterUndoDoc = await repo.exportLedgerV2();
    expect(afterUndoDoc.cards).toEqual(beforeDoc.cards);
    expect(afterUndoDoc.benefitStatuses).toEqual(beforeDoc.benefitStatuses);
    expect(afterUndoDoc.trackingPreferences).toEqual(beforeDoc.trackingPreferences);
    expect(afterUndoDoc.statementClaims).toEqual(beforeDoc.statementClaims);
  });

  it('supports dryRun previews without mutating state and validates invalid inputs', async () => {
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });

    const preview = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Amex Plat',
          lastFourDigits: '50005',
          benefits: [{ benefit: 'Lululemon', status: 'completed' }],
        },
      ],
      dryRun: true,
      idempotencyKey: 'dry-then-apply-key',
      now,
    });

    expect(preview.applied).toBe(false);
    expect(preview.replayed).toBe(false);
    expect(preview.auditId).toBeNull();
    expect(preview.revision).toBe(0);
    expect(preview.cardsCreated).toHaveLength(1);
    expect(preview.benefitsUpdated).toHaveLength(1);
    expect(preview.walletTotals.claimedUsd).toBe(75);

    // Ledger is still completely untouched
    const summaryAfterDryRun = await getWalletSummary(repo, catalog, { now });
    expect(summaryAfterDryRun.isEmpty).toBe(true);
    expect(summaryAfterDryRun.revision).toBe(0);

    // Now committing with the same idempotencyKey applies cleanly
    const committed = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Amex Plat',
          lastFourDigits: '50005',
          benefits: [{ benefit: 'Lululemon', status: 'completed' }],
        },
      ],
      dryRun: false,
      idempotencyKey: 'dry-then-apply-key',
      now,
    });
    expect(committed.applied).toBe(true);
    expect(committed.replayed).toBe(false);
    expect(committed.auditId).toMatch(/^aud_/);
    expect(committed.revision).toBe(1);

    // Validation errors: empty payload, bad date, 5 digits on Chase
    await expect(ingestBenefitStatus(repo, catalog, { now })).rejects.toMatchObject({
      code: PerksErrorCode.VALIDATION_ERROR,
    });
    await expect(
      ingestBenefitStatus(repo, catalog, {
        cards: [{ card: 'csr', openedDate: '2026-02-30' }],
        now,
      })
    ).rejects.toMatchObject({ code: PerksErrorCode.VALIDATION_ERROR });
    await expect(
      ingestBenefitStatus(repo, catalog, {
        cards: [{ card: 'csr', lastFourDigits: '12345' }],
        now,
      })
    ).rejects.toMatchObject({ code: PerksErrorCode.VALIDATION_ERROR });
  });

  it('works identically via export/import fallback on LedgerRepository implementations without runAtomicBatch', async () => {
    const inner = new InMemoryLedgerRepository({ catalog, now: () => now });
    // Thin adapter omitting optional runAtomicBatch
    const fallbackOnlyRepo: LedgerRepository = {
      getRevision: () => inner.getRevision(),
      ensureCyclesMaterialized: (d, c) => inner.ensureCyclesMaterialized(d, c),
      loadWalletState: (d) => inner.loadWalletState(d),
      createCards: (items, audit) => inner.createCards(items, audit),
      updateCard: (id, patch, audit) => inner.updateCard(id, patch, audit),
      deleteCard: (id, audit) => inner.deleteCard(id, audit),
      createCustomBenefit: (i, audit) => inner.createCustomBenefit(i, audit),
      deleteCustomBenefit: (id, audit) => inner.deleteCustomBenefit(id, audit),
      applyBenefitUsageUpdates: (u, o) => inner.applyBenefitUsageUpdates(u, o),
      setTrackingMode: (t, m, d, a, c) => inner.setTrackingMode(t, m, d, a, c),
      applyReconciledClaims: (cl, o) => inner.applyReconciledClaims(cl, o),
      listAuditLog: (l) => inner.listAuditLog(l),
      undoAuditEntry: (id, a) => inner.undoAuditEntry(id, a),
      exportLedgerV2: () => inner.exportLedgerV2(),
      importLedgerV2: (doc, mode, audit) => inner.importLedgerV2(doc, mode, audit),
    };

    const first = await ingestBenefitStatus(fallbackOnlyRepo, catalog, {
      cards: [
        {
          card: 'Amex Plat',
          lastFourDigits: '50005',
          benefits: [{ benefit: 'Lululemon', status: 'completed' }],
        },
      ],
      idempotencyKey: 'fallback-ingest-1',
      now,
    });
    expect(first.applied).toBe(true);
    expect(first.replayed).toBe(false);
    expect(first.auditId).toMatch(/^aud_/);
    expect(first.revision).toBe(1);

    const replayed = await ingestBenefitStatus(fallbackOnlyRepo, catalog, {
      cards: [{ card: 'Amex Plat', lastFourDigits: '50005' }],
      idempotencyKey: 'fallback-ingest-1',
      now,
    });
    expect(replayed.replayed).toBe(true);
    expect(replayed.auditId).toBe(first.auditId);
    expect(replayed.revision).toBe(1);

    await undoOrListAuditEntries(fallbackOnlyRepo, { auditId: first.auditId! });
    const postUndo = await fallbackOnlyRepo.exportLedgerV2();
    expect(postUndo.cards).toEqual([]);
    expect(postUndo.benefitStatuses).toEqual([]);
  });
});
