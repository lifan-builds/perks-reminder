/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  addCards,
  BenefitCycleAlignment,
  BenefitFrequency,
  calculateBenefitCycle,
  calculateOneTimeBenefitLifetime,
  createEmptyLedgerDocumentV2,
  deriveNextAnnualFeeDueDate,
  exportLedgerV2,
  getDefaultCatalogIndex,
  getWalletSummary,
  importLedgerV2,
  InMemoryLedgerRepository,
  LedgerDocumentV2Schema,
  PerksCoreError,
  PerksErrorCode,
  setBenefitUsage,
  setTrackingMode,
  updateCard,
} from '../index.js';

describe('@perks-reminder/core cycle edge cases, CAS, tracking modes, and ledger v2.0 portability', () => {
  const catalog = getDefaultCatalogIndex('2026-12-15');

  it('handles Feb 29 leap-day card opening for 12-month, 48-month, ONE_TIME, and annual fee due dates', () => {
    const leapOpened = new Date('2024-02-29T00:00:00.000Z');

    // H2: 48-month Global Entry cycle preserves exact leap-day day-of-month
    const cycle0 = calculateBenefitCycle(
      BenefitFrequency.YEARLY,
      new Date('2026-12-05T12:00:00.000Z'),
      leapOpened,
      BenefitCycleAlignment.CARD_ANNIVERSARY,
      null,
      48
    );
    expect(cycle0?.cycleStartDate.toISOString()).toBe('2024-02-29T00:00:00.000Z');
    expect(cycle0?.cycleEndDate.toISOString()).toBe('2028-02-28T23:59:59.999Z');

    // Second 48-month window starts cleanly on Feb 29, 2028
    const cycle1 = calculateBenefitCycle(
      BenefitFrequency.YEARLY,
      new Date('2028-03-01T00:00:00.000Z'),
      leapOpened,
      BenefitCycleAlignment.CARD_ANNIVERSARY,
      null,
      48
    );
    expect(cycle1?.cycleStartDate.toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(cycle1?.cycleEndDate.toISOString()).toBe('2032-02-28T23:59:59.999Z');

    // ONE_TIME 10-year lifetime clamps Feb 29 -> Feb 28 in non-leap year 2034
    const lifetime = calculateOneTimeBenefitLifetime(leapOpened);
    expect(lifetime.cycleStartDate.toISOString()).toBe('2024-02-29T00:00:00.000Z');
    expect(lifetime.cycleEndDate.toISOString()).toBe('2034-02-28T23:59:59.999Z');

    // Annual fee due date clamps Feb 29 -> Feb 28 in 2027
    const nextFee = deriveNextAnnualFeeDueDate(leapOpened, new Date('2026-03-01T00:00:00.000Z'));
    expect(nextFee?.toISOString().slice(0, 10)).toBe('2027-02-28');
  });

  it('re-aligns untouched anniversary cycles when openedDate is set via updateCard', async () => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });

    const added = await addCards(repo, catalog, {
      shorthand: 'csp',
      now,
    });
    const cspCardId = added.cards[0].id;

    // Before openedDate is known, 48-mo Global Entry falls back to Jan 1 of ref year
    const beforeSummary = await getWalletSummary(repo, catalog, { cardId: cspCardId, now });
    const geBefore = beforeSummary.benefitStatuses.find((s) =>
      s.benefitCatalogKey?.includes('global-entry')
    );
    expect(geBefore).toBeDefined();
    expect(geBefore?.cycleStartDate.slice(0, 10)).toBe('2026-01-01');

    // Setting openedDate to Feb 29, 2024 re-materializes exact 48-month anniversary window
    await updateCard(repo, catalog, {
      cardId: cspCardId,
      openedDate: '2024-02-29',
      now,
    });

    const afterSummary = await getWalletSummary(repo, catalog, { cardId: cspCardId, now });
    const geAfter = afterSummary.benefitStatuses.find((s) =>
      s.benefitCatalogKey?.includes('global-entry')
    );
    expect(geAfter?.cycleStartDate.slice(0, 10)).toBe('2024-02-29');
    expect(geAfter?.cycleEndDate.slice(0, 10)).toBe('2028-02-28');
  });

  it('enforces CAS expectedRevision with structured CONFLICT_REVISION error', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await addCards(repo, catalog, { shorthand: 'plat', now });

    const rev = await repo.getRevision();
    await expect(
      setBenefitUsage(repo, catalog, {
        cardQuery: 'plat',
        benefitQuery: 'Lululemon',
        usedAmount: 25,
        expectedRevision: rev + 5,
        now,
      })
    ).rejects.toMatchObject({
      code: PerksErrorCode.CONFLICT_REVISION,
      expectedRevision: rev + 5,
      actualRevision: rev,
    });

    // In December, Amex Platinum has both $15 monthly + $20 December bonus Uber Cash -> AMBIGUOUS_BENEFIT
    await expect(
      setBenefitUsage(repo, catalog, {
        cardQuery: 'plat',
        benefitQuery: 'Uber Cash',
        usedAmount: 15,
        now,
      })
    ).rejects.toMatchObject({
      code: PerksErrorCode.AMBIGUOUS_BENEFIT,
    });
  });

  it('handles AUTO_CLAIM auto-claiming and preserves USER edits when leaving AUTO_CLAIM', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await addCards(repo, catalog, { shorthand: 'gold', now });

    // Switch Dunkin credit to AUTO_CLAIM -> auto-claims untouched open cycle
    const auto = await setTrackingMode(repo, catalog, {
      cardQuery: 'gold',
      benefitQuery: 'Dunkin',
      mode: 'AUTO_CLAIM',
      now,
    });
    expect(auto.trackingPreference.mode).toBe('AUTO_CLAIM');
    expect(auto.updatedOpenStatus?.isCompleted).toBe(true);
    expect(auto.updatedOpenStatus?.usedAmount).toBe(7);
    expect(auto.updatedOpenStatus?.claimSource).toBe('AUTO');

    // Switching back to TRACK reverts the AUTO row to $0 unused
    const backToTrack = await setTrackingMode(repo, catalog, {
      cardQuery: 'gold',
      benefitQuery: 'Dunkin',
      mode: 'TRACK',
      now,
    });
    expect(backToTrack.updatedOpenStatus?.isCompleted).toBe(false);
    expect(backToTrack.updatedOpenStatus?.usedAmount).toBe(0);
    expect(backToTrack.updatedOpenStatus?.claimSource).toBeNull();

    // Now log a USER edit ($5), switch to AUTO_CLAIM, then back to TRACK -> USER edit stays intact!
    await setBenefitUsage(repo, catalog, {
      cardQuery: 'gold',
      benefitQuery: 'Dunkin',
      usedAmount: 5,
      now,
    });
    await setTrackingMode(repo, catalog, {
      cardQuery: 'gold',
      benefitQuery: 'Dunkin',
      mode: 'AUTO_CLAIM',
      now,
    });
    await setTrackingMode(repo, catalog, {
      cardQuery: 'gold',
      benefitQuery: 'Dunkin',
      mode: 'TRACK',
      now,
    });

    const summary = await getWalletSummary(repo, catalog, { status: 'all', now });
    const dunkin = summary.benefitStatuses.find((s) => s.description.includes('Dunkin'));
    expect(dunkin?.usedAmount).toBe(5);
    expect(dunkin?.claimSource).toBe('USER');
  });

  it('validates LedgerDocumentV2 schema strictly and round-trips export/import losslessly', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const sourceRepo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await addCards(sourceRepo, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          openedDate: '2024-06-01',
          lastFourDigits: '1008',
          playerLabel: 'P1',
        },
      ],
      now,
    });
    await setBenefitUsage(sourceRepo, catalog, {
      cardQuery: 'plat',
      benefitQuery: 'Lululemon',
      markComplete: true,
      now,
    });
    await setTrackingMode(sourceRepo, catalog, {
      cardQuery: 'plat',
      benefitQuery: 'Equinox',
      mode: 'IGNORE',
      now,
    });

    const exported = await exportLedgerV2(sourceRepo);
    expect(exported.schemaVersion).toBe('2.0');
    expect(exported.cards[0].cardCatalogKey).toBe('card:american-express-platinum-card');
    expect(exported.benefitStatuses.every((s) => s.benefitCatalogKey?.startsWith('benefit:'))).toBe(true);

    // Reject malformed v2 payloads
    const badDoc = { ...createEmptyLedgerDocumentV2({ now }), schemaVersion: '1.0' };
    expect(LedgerDocumentV2Schema.safeParse(badDoc).success).toBe(false);

    // Replace import into a fresh repository
    const targetRepo = new InMemoryLedgerRepository({ catalog, now: () => now });
    await importLedgerV2(targetRepo, exported, 'replace');
    const targetSummary = await getWalletSummary(targetRepo, catalog, { status: 'all', now });
    const lululemon = targetSummary.benefitStatuses.find((s) =>
      s.description.toLowerCase().includes('lululemon')
    );
    const equinox = targetSummary.benefitStatuses.find((s) => s.description.includes('Equinox'));
    expect(lululemon?.isCompleted).toBe(true);
    expect(lululemon?.usedAmount).toBe(75);
    expect(equinox?.trackingMode).toBe('IGNORE');

    // Merge import does not duplicate existing cards or statuses
    const mergeResult = await importLedgerV2(targetRepo, exported, 'merge');
    expect(mergeResult.counts.cards).toBe(1);
    expect(mergeResult.counts.benefitStatuses).toBe(exported.benefitStatuses.length);

    // Invalid payload throws structured VALIDATION_ERROR
    await expect(importLedgerV2(targetRepo, badDoc, 'merge')).rejects.toBeInstanceOf(PerksCoreError);
  });

  it('rejects empty/invalid appendEvent fields in updateCard without corrupting ledger v2.0, and prunes orphaned trackingPreferences on add_cards undo', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
    const added = await addCards(repo, catalog, { shorthand: 'plat', now });
    const cardId = added.cards[0].id;

    await expect(
      updateCard(repo, catalog, {
        cardId,
        appendEvent: {
          eventType: 'NOTE',
          eventDate: '',
          description: 'Empty date should fail',
        },
        now,
      })
    ).rejects.toMatchObject({ code: PerksErrorCode.VALIDATION_ERROR });

    await expect(
      updateCard(repo, catalog, {
        cardId,
        appendEvent: {
          eventType: 'NOTE',
          eventDate: '2026-12-05',
          description: '   ',
        },
        now,
      })
    ).rejects.toMatchObject({ code: PerksErrorCode.VALIDATION_ERROR });

    // Ledger remains 100% valid against LedgerDocumentV2Schema
    expect(LedgerDocumentV2Schema.safeParse(await exportLedgerV2(repo)).success).toBe(true);

    // Add a tracking preference, then undo addCards -> orphaned trackingPreferences & statuses pruned
    await setTrackingMode(repo, catalog, {
      cardId,
      benefitQuery: 'Equinox',
      mode: 'IGNORE',
      now,
    });
    expect((await exportLedgerV2(repo)).trackingPreferences).toHaveLength(1);

    await repo.undoAuditEntry(added.auditId, { actor: 'agent', toolName: 'undo_audit_entry' });
    const afterUndo = await exportLedgerV2(repo);
    expect(afterUndo.cards).toHaveLength(0);
    expect(afterUndo.benefitStatuses).toHaveLength(0);
    expect(afterUndo.trackingPreferences).toHaveLength(0);
    expect(LedgerDocumentV2Schema.safeParse(afterUndo).success).toBe(true);
  });
});
