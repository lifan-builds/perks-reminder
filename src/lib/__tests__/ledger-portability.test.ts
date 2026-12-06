/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  exportUserLedgerV2,
  importUserLedgerV2,
  LedgerPortabilityValidationError,
} from '../ledger-portability';
import type { PrismaClient } from '@/generated/prisma';
import { LedgerDocumentV2Schema } from '@perks-reminder/core';

function createMockPrisma() {
  const tx = {
    globalBenefitCategoryRepairOccurrence: { deleteMany: jest.fn() },
    globalBenefitCategoryRepair: { deleteMany: jest.fn() },
    catalogMigrationLedger: { deleteMany: jest.fn() },
    statementCreditClaim: { deleteMany: jest.fn(), upsert: jest.fn() },
    benefitTrackingPreference: {
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(),
      update: jest.fn(),
    },
    benefitStatus: {
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(),
      update: jest.fn(),
    },
    creditCardEvent: { deleteMany: jest.fn(), createMany: jest.fn() },
    benefit: {
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    creditCard: {
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const prisma = {
    creditCard: { findMany: jest.fn() },
    benefitStatus: { findMany: jest.fn() },
    benefitTrackingPreference: { findMany: jest.fn() },
    statementCreditClaim: { findMany: jest.fn() },
    benefit: { findMany: jest.fn() },
    catalogMigrationLedger: { findMany: jest.fn() },
    globalBenefitCategoryRepair: { findMany: jest.fn() },
    predefinedCard: { findMany: jest.fn() },
    predefinedBenefit: { findMany: jest.fn() },
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };

  return { prisma: prisma as unknown as PrismaClient, raw: prisma, tx };
}

describe('ledger-portability v2.0', () => {
  it('losslessly exports 5-digit Amex cards, bridged canonical statuses, tracking prefs, claims, and excludes legacy migrated/repaired benefits', async () => {
    const { prisma, raw } = createMockPrisma();

    raw.creditCard.findMany.mockResolvedValue([
      {
        id: 'card_plat_20002',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        nickname: null,
        playerLabel: 'P1',
        lastFourDigits: '20002',
        openedDate: new Date('2025-01-01T00:00:00.000Z'),
        lifecycleStatus: 'ACTIVE',
        closedDate: null,
        annualFeeAmount: 895,
        annualFeeDueDate: null,
        signupBonusDeadline: null,
        spendDeadline: null,
        productChangedFrom: null,
        productChangedTo: null,
        lifecycleNotes: null,
        predefinedCard: {
          id: 'pc_plat',
          catalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
        },
        events: [
          {
            id: 'ev_1',
            eventType: 'OPENED',
            eventDate: new Date('2025-01-01T00:00:00.000Z'),
            description: 'Opened Amex Plat',
            metadata: null,
          },
        ],
      },
    ]);

    // Dual-populated bridged BenefitStatus (both predefinedBenefitId and legacy benefitId present!)
    raw.benefitStatus.findMany.mockResolvedValue([
      {
        id: 'st_saks_1',
        creditCardId: 'card_plat_20002',
        predefinedBenefitId: 'pb_saks',
        benefitId: 'legacy_ben_1',
        cycleStartDate: new Date('2026-07-01T00:00:00.000Z'),
        cycleEndDate: new Date('2026-12-31T23:59:59.999Z'),
        occurrenceIndex: 0,
        usedAmount: 50,
        isCompleted: true,
        completedAt: new Date('2026-10-01T00:00:00.000Z'),
        isNotUsable: false,
        claimSource: 'USER',
        predefinedBenefit: {
          id: 'pb_saks',
          catalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
        },
      },
      {
        id: 'st_custom_1',
        creditCardId: null,
        predefinedBenefitId: null,
        benefitId: 'true_custom_1',
        cycleStartDate: new Date('2026-01-01T00:00:00.000Z'),
        cycleEndDate: new Date('2026-12-31T23:59:59.999Z'),
        occurrenceIndex: 0,
        usedAmount: 100,
        isCompleted: false,
        completedAt: null,
        isNotUsable: false,
        claimSource: 'USER',
        predefinedBenefit: null,
      },
    ]);

    raw.benefitTrackingPreference.findMany.mockResolvedValue([
      {
        id: 'pref_1',
        creditCardId: 'card_plat_20002',
        predefinedBenefitId: 'pb_uber',
        benefitId: null,
        mode: 'AUTO_CLAIM',
        predefinedBenefit: {
          id: 'pb_uber',
          catalogKey: 'benefit:american-express-platinum-card:uber-cash:calendar-month',
        },
      },
    ]);

    raw.statementCreditClaim.findMany.mockResolvedValue([
      {
        id: 'clm_1',
        benefitStatusId: 'st_saks_1',
        creditCardId: 'card_plat_20002',
        lineFingerprint: 'sha256_abc',
        postedDate: new Date('2026-10-01T00:00:00.000Z'),
        description: 'SAKS FIFTH AVENUE CREDIT',
        amount: 50,
        createdAt: new Date('2026-10-02T00:00:00.000Z'),
      },
    ]);

    // 3 Benefit rows: 1 legacy bridged STANDARD, 1 legacy APPLIED category repair, 1 true custom
    raw.benefit.findMany.mockResolvedValue([
      {
        id: 'legacy_ben_1',
        creditCardId: 'card_plat_20002',
        description: '$50 Saks Fifth Avenue Credit',
        category: 'Shopping',
        maxAmount: 50,
        frequency: 'YEARLY',
        startDate: new Date('2025-01-01T00:00:00.000Z'),
        endDate: null,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
        occurrencesInCycle: 1,
      },
      {
        id: 'repaired_ben_2',
        creditCardId: 'card_plat_20002',
        description: 'Legacy Repaired Travel Credit',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        startDate: new Date('2025-01-01T00:00:00.000Z'),
        endDate: null,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleStartMonth: null,
        fixedCycleDurationMonths: null,
        occurrencesInCycle: 1,
      },
      {
        id: 'true_custom_1',
        creditCardId: null,
        description: 'Retention Statement Credit',
        category: 'Retention',
        maxAmount: 250,
        frequency: 'ONE_TIME',
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleStartMonth: null,
        fixedCycleDurationMonths: null,
        occurrencesInCycle: 1,
      },
    ]);

    raw.catalogMigrationLedger.findMany.mockResolvedValue([{ legacyBenefitId: 'legacy_ben_1' }]);
    raw.globalBenefitCategoryRepair.findMany.mockResolvedValue([{ legacyBenefitId: 'repaired_ben_2' }]);

    const doc = await exportUserLedgerV2(prisma, 'user_1', {
      now: new Date('2026-12-05T12:00:00.000Z'),
    });

    expect(() => LedgerDocumentV2Schema.parse(doc)).not.toThrow();
    expect(doc.cards).toHaveLength(1);
    expect(doc.cards[0].lastFourDigits).toBe('20002');
    expect(doc.cards[0].events).toHaveLength(1);
    // Only the true custom benefit is exported (zero phantom legacy rows!)
    expect(doc.customBenefits.map((b) => b.id)).toEqual(['true_custom_1']);
    expect(doc.benefitStatuses).toHaveLength(2);
    expect(doc.benefitStatuses[0]).toMatchObject({
      id: 'st_saks_1',
      benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
      customBenefitId: null,
      usedAmount: 50,
      isCompleted: true,
    });
    expect(doc.trackingPreferences).toHaveLength(1);
    expect(doc.statementClaims).toHaveLength(1);
  });

  it('imports ledger v2.0 in replace and merge modes using batched createMany and validates 5-digit Amex vs 4-digit non-Amex', async () => {
    const { prisma, raw, tx } = createMockPrisma();

    raw.predefinedCard.findMany.mockResolvedValue([
      {
        id: 'pc_plat',
        catalogKey: 'card:american-express-platinum-card',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        annualFee: 895,
        productKey: 'amex-platinum',
      },
      {
        id: 'pc_csp',
        catalogKey: 'card:csp',
        name: 'Chase Sapphire Preferred',
        issuer: 'Chase',
        annualFee: 95,
        productKey: 'csp',
      },
    ]);
    raw.predefinedBenefit.findMany.mockResolvedValue([
      {
        id: 'pb_saks',
        catalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
        predefinedCardId: 'pc_plat',
      },
    ]);

    tx.creditCard.create.mockResolvedValue({ id: 'db_card_1' });

    const validDoc = {
      schemaVersion: '2.0',
      revision: 3,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-11-22',
      cards: [
        {
          id: 'crd_local_1',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: 'Schwab',
          playerLabel: 'P1',
          lastFourDigits: '40004',
          openedDate: '2026-01-01',
          lifecycleStatus: 'ACTIVE',
          closedDate: null,
          annualFeeAmount: 895,
          annualFeeDueDate: null,
          signupBonusDeadline: null,
          spendDeadline: null,
          productChangedFrom: null,
          productChangedTo: null,
          lifecycleNotes: null,
          events: [
            {
              id: 'ev_local_1',
              eventType: 'OPENED',
              eventDate: '2026-01-01',
              description: 'Opened',
              metadata: null,
            },
          ],
        },
      ],
      customBenefits: [],
      benefitStatuses: [
        {
          id: 'bst_local_1',
          creditCardId: 'crd_local_1',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          cycleStartDate: '2026-07-01T00:00:00.000Z',
          cycleEndDate: '2026-12-31T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 50,
          isCompleted: true,
          completedAt: '2026-11-01T00:00:00.000Z',
          isNotUsable: false,
          claimSource: 'USER',
        },
      ],
      trackingPreferences: [
        {
          id: 'pref_local_1',
          creditCardId: 'crd_local_1',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          mode: 'IGNORE',
        },
      ],
      statementClaims: [],
      auditLog: [],
    };

    const result = await importUserLedgerV2(prisma, 'user_1', validDoc, 'replace');
    expect(result).toEqual({
      mode: 'replace',
      cardsCreated: 1,
      cardsUpdated: 0,
      eventsCreated: 1,
      customBenefitsUpserted: 0,
      benefitStatusesUpserted: 1,
      trackingPreferencesUpserted: 1,
      statementClaimsUpserted: 0,
      skippedUnknownCatalogKeys: [],
    });
    // Event with metadata: null must NOT forward raw null into Prisma createMany
    const eventCreateArg = tx.creditCardEvent.createMany.mock.calls[0][0];
    expect(eventCreateArg.data[0]).not.toHaveProperty('metadata');

    expect(tx.benefitStatus.createMany).toHaveBeenCalledTimes(1);
    expect(tx.benefitTrackingPreference.createMany).toHaveBeenCalledTimes(1);
    expect(raw.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 10_000,
      timeout: 30_000,
    });

    // Rejects 5 digits on Chase card before mutating DB
    const invalidChaseDoc = {
      ...validDoc,
      cards: [
        {
          ...validDoc.cards[0],
          cardCatalogKey: 'card:csp',
          name: 'Chase Sapphire Preferred',
          issuer: 'Chase',
          lastFourDigits: '12345',
        },
      ],
    };
    await expect(
      importUserLedgerV2(prisma, 'user_1', invalidChaseDoc, 'merge')
    ).rejects.toBeInstanceOf(LedgerPortabilityValidationError);
  });

  it('deduplicates conflicting duplicate tracking prefs and duplicate benefit statuses safely in merge mode', async () => {
    const { prisma, raw, tx } = createMockPrisma();

    raw.predefinedCard.findMany.mockResolvedValue([
      {
        id: 'pc_plat',
        catalogKey: 'card:american-express-platinum-card',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        annualFee: 895,
        productKey: 'amex-platinum',
      },
    ]);
    raw.predefinedBenefit.findMany.mockResolvedValue([
      {
        id: 'pb_saks',
        catalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
        predefinedCardId: 'pc_plat',
      },
    ]);

    tx.creditCard.findMany.mockResolvedValue([
      { id: 'db_card_1', events: [] },
    ]);
    tx.benefitStatus.findMany.mockResolvedValue([
      {
        id: 'db_st_1',
        creditCardId: 'db_card_1',
        predefinedBenefitId: 'pb_saks',
        benefitId: null,
        cycleStartDate: new Date('2026-07-01T00:00:00.000Z'),
        cycleEndDate: new Date('2026-12-31T23:59:59.999Z'),
        occurrenceIndex: 0,
        usedAmount: 0,
        isCompleted: false,
        completedAt: null,
        isNotUsable: false,
        claimSource: null,
      },
    ]);
    tx.benefitTrackingPreference.findMany.mockResolvedValue([
      {
        id: 'db_pref_1',
        creditCardId: 'db_card_1',
        predefinedBenefitId: 'pb_saks',
        benefitId: null,
        mode: 'AUTO_CLAIM',
      },
    ]);

    const doc = {
      schemaVersion: '2.0',
      revision: 4,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-11-22',
      cards: [
        {
          id: 'db_card_1',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: null,
          lastFourDigits: '20002',
          openedDate: '2026-01-01',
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
      // Two duplicate status rows for the same natural key -> only 1 update with last value ($50)
      benefitStatuses: [
        {
          id: 'dup_st_a',
          creditCardId: 'db_card_1',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          cycleStartDate: '2026-07-01T00:00:00.000Z',
          cycleEndDate: '2026-12-31T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 25,
          isCompleted: false,
          completedAt: null,
          isNotUsable: false,
          claimSource: 'USER',
        },
        {
          id: 'dup_st_b',
          creditCardId: 'db_card_1',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          cycleStartDate: '2026-07-01T00:00:00.000Z',
          cycleEndDate: '2026-12-31T23:59:59.999Z',
          occurrenceIndex: 0,
          usedAmount: 50,
          isCompleted: true,
          completedAt: '2026-11-10T00:00:00.000Z',
          isNotUsable: false,
          claimSource: 'USER',
        },
      ],
      // Conflicting duplicate prefs (IGNORE then TRACK for same existing AUTO_CLAIM row) -> delete ONLY, no update!
      trackingPreferences: [
        {
          id: 'dup_pref_a',
          creditCardId: 'db_card_1',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          mode: 'IGNORE',
        },
        {
          id: 'dup_pref_b',
          creditCardId: 'db_card_1',
          benefitCatalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
          customBenefitId: null,
          mode: 'TRACK',
        },
      ],
      statementClaims: [],
      auditLog: [],
    };

    const res = await importUserLedgerV2(prisma, 'user_1', doc, 'merge');
    expect(res.benefitStatusesUpserted).toBe(1);
    expect(res.trackingPreferencesUpserted).toBe(0);
    expect(tx.benefitStatus.update).toHaveBeenCalledTimes(1);
    expect(tx.benefitStatus.update).toHaveBeenCalledWith({
      where: { id: 'db_st_1' },
      data: expect.objectContaining({ usedAmount: 50, isCompleted: true }),
    });
    expect(tx.benefitTrackingPreference.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user_1', id: { in: ['db_pref_1'] } },
    });
    expect(tx.benefitTrackingPreference.update).not.toHaveBeenCalled();
  });

  it('matches local-first cards by natural key (digits / unique copy) on repeated merge push without duplicating', async () => {
    const { prisma, raw, tx } = createMockPrisma();

    raw.predefinedCard.findMany.mockResolvedValue([
      {
        id: 'pc_plat',
        catalogKey: 'card:american-express-platinum-card',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        annualFee: 895,
        productKey: 'amex-platinum',
      },
      {
        id: 'pc_csr',
        catalogKey: 'card:csr',
        name: 'Chase Sapphire Reserve',
        issuer: 'Chase',
        annualFee: 795,
        productKey: 'csr',
      },
    ]);
    raw.predefinedBenefit.findMany.mockResolvedValue([]);

    tx.creditCard.findMany.mockResolvedValue([
      {
        id: 'cm_web_plat_1',
        predefinedCardId: 'pc_plat',
        lastFourDigits: '10001',
        nickname: null,
        playerLabel: 'P1',
        events: [],
      },
      {
        id: 'cm_web_csr_1',
        predefinedCardId: 'pc_csr',
        lastFourDigits: null,
        nickname: null,
        playerLabel: 'P1',
        events: [],
      },
    ]);
    tx.creditCard.create.mockResolvedValue({ id: 'cm_web_plat_2' });

    const doc = {
      schemaVersion: '2.0',
      revision: 2,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-11-22',
      cards: [
        {
          id: 'crd_local_plat_10001',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: 'P1',
          lastFourDigits: '10001',
          openedDate: '2024-03-15',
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
        {
          id: 'crd_local_plat_20002',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: 'P2',
          lastFourDigits: '20002',
          openedDate: '2024-06-01',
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
        {
          id: 'crd_local_csr',
          cardCatalogKey: 'card:csr',
          name: 'Chase Sapphire Reserve',
          issuer: 'Chase',
          nickname: null,
          playerLabel: 'P1',
          lastFourDigits: null,
          openedDate: null,
          lifecycleStatus: 'ACTIVE',
          closedDate: null,
          annualFeeAmount: 795,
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
      benefitStatuses: [],
      trackingPreferences: [],
      statementClaims: [],
      auditLog: [],
    };

    const res = await importUserLedgerV2(prisma, 'user_1', doc, 'merge');
    expect(res.cardsUpdated).toBe(2);
    expect(res.cardsCreated).toBe(1);
    expect(tx.creditCard.update).toHaveBeenCalledTimes(2);
    expect(tx.creditCard.create).toHaveBeenCalledTimes(1);
  });

  it('never mis-merges shared-digits P1/P2 AU cards, shared-nickname cross-player cards, or duplicate unresolved incoming keys', async () => {
    const { prisma, raw, tx } = createMockPrisma();

    raw.predefinedCard.findMany.mockResolvedValue([
      {
        id: 'pc_csr',
        catalogKey: 'card:csr',
        name: 'Chase Sapphire Reserve',
        issuer: 'Chase',
        annualFee: 795,
        productKey: 'csr',
      },
      {
        id: 'pc_plat',
        catalogKey: 'card:american-express-platinum-card',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        annualFee: 895,
        productKey: 'amex-platinum',
      },
    ]);
    raw.predefinedBenefit.findMany.mockResolvedValue([]);

    // Existing Web wallet: CSR ••4455 [P1], Amex Plat nickname:"Travel" [P1], Amex Plat ••10001 [P1]
    tx.creditCard.findMany.mockResolvedValue([
      {
        id: 'cm_web_csr_p1',
        predefinedCardId: 'pc_csr',
        lastFourDigits: '4455',
        nickname: null,
        playerLabel: 'P1',
        events: [],
      },
      {
        id: 'cm_web_plat_travel_p1',
        predefinedCardId: 'pc_plat',
        lastFourDigits: null,
        nickname: 'Travel',
        playerLabel: 'P1',
        events: [],
      },
      {
        id: 'cm_web_plat_10001_p1',
        predefinedCardId: 'pc_plat',
        lastFourDigits: '10001',
        nickname: null,
        playerLabel: 'P1',
        events: [],
      },
    ]);
    let createdIdx = 0;
    tx.creditCard.create.mockImplementation(async () => ({ id: `cm_new_${++createdIdx}` }));

    const baseCard = {
      openedDate: null,
      lifecycleStatus: 'ACTIVE' as const,
      closedDate: null,
      annualFeeDueDate: null,
      signupBonusDeadline: null,
      spendDeadline: null,
      productChangedFrom: null,
      productChangedTo: null,
      lifecycleNotes: null,
      events: [],
    };

    const doc = {
      schemaVersion: '2.0',
      revision: 3,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-11-22',
      cards: [
        // 1. Shared-digits AU card: CSR ••4455 [P2] must NOT overwrite CSR ••4455 [P1]
        {
          ...baseCard,
          id: 'crd_au_csr_p2',
          cardCatalogKey: 'card:csr',
          name: 'Chase Sapphire Reserve',
          issuer: 'Chase',
          nickname: null,
          playerLabel: 'P2',
          lastFourDigits: '4455',
          annualFeeAmount: 795,
        },
        // 2. Shared nickname across players: Travel [P2] must NOT overwrite Travel [P1]
        {
          ...baseCard,
          id: 'crd_plat_travel_p2',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: 'Travel',
          playerLabel: 'P2',
          lastFourDigits: null,
          annualFeeAmount: 895,
        },
        // 3. Duplicate unresolved incoming natural keys: two incoming cards with identical (pc_plat, 10001, P1)
        // must refuse order-dependent natural-key claiming and create cleanly instead of overwriting arbitrarily.
        {
          ...baseCard,
          id: 'crd_dup_10001_a',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: 'P1',
          lastFourDigits: '10001',
          annualFeeAmount: 895,
        },
        {
          ...baseCard,
          id: 'crd_dup_10001_b',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: 'P1',
          lastFourDigits: '10001',
          annualFeeAmount: 895,
        },
      ],
      customBenefits: [],
      benefitStatuses: [],
      trackingPreferences: [],
      statementClaims: [],
      auditLog: [],
    };

    const res = await importUserLedgerV2(prisma, 'user_1', doc, 'merge');
    expect(res.cardsUpdated).toBe(0);
    expect(res.cardsCreated).toBe(4);
    expect(tx.creditCard.update).not.toHaveBeenCalled();
    expect(tx.creditCard.create).toHaveBeenCalledTimes(4);
  });

  it('preserves userId on card-linked custom benefits and deduplicates local-first custom benefits by natural key on merge push', async () => {
    const { prisma, raw, tx } = createMockPrisma();

    raw.predefinedCard.findMany.mockResolvedValue([
      {
        id: 'pc_plat',
        catalogKey: 'card:american-express-platinum-card',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        annualFee: 895,
        productKey: 'amex-platinum',
      },
    ]);
    raw.predefinedBenefit.findMany.mockResolvedValue([]);

    tx.creditCard.findMany.mockResolvedValue([
      {
        id: 'cm_web_plat_1',
        predefinedCardId: 'pc_plat',
        lastFourDigits: '10001',
        nickname: null,
        playerLabel: 'P1',
        events: [],
      },
    ]);
    tx.benefit.findMany.mockResolvedValue([
      {
        id: 'cm_web_cb_1',
        creditCardId: 'cm_web_plat_1',
        userId: 'user_1',
        description: 'Retention $100 Credit',
        category: 'Other',
        frequency: 'YEARLY',
        startDate: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    tx.benefit.create.mockResolvedValue({ id: 'cm_web_cb_new' });

    const doc = {
      schemaVersion: '2.0',
      revision: 3,
      updatedAt: '2026-12-05T12:00:00.000Z',
      catalogVersion: '2026-11-22',
      cards: [
        {
          id: 'crd_local_plat_10001',
          cardCatalogKey: 'card:american-express-platinum-card',
          name: 'American Express Platinum Card',
          issuer: 'American Express',
          nickname: null,
          playerLabel: 'P1',
          lastFourDigits: '10001',
          openedDate: null,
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
      customBenefits: [
        {
          id: 'ben_local_existing',
          creditCardId: 'crd_local_plat_10001',
          description: 'Retention $100 Credit',
          category: 'Other',
          maxAmount: 100,
          frequency: 'YEARLY',
          startDate: '2026-01-01',
          endDate: null,
          cycleAlignment: 'CALENDAR_FIXED',
          fixedCycleStartMonth: null,
          fixedCycleDurationMonths: null,
          occurrencesInCycle: 1,
        },
        {
          id: 'ben_local_new',
          creditCardId: 'crd_local_plat_10001',
          description: 'Bonus Companion Pass',
          category: 'Travel',
          maxAmount: null,
          frequency: 'YEARLY',
          startDate: '2026-01-01',
          endDate: null,
          cycleAlignment: 'CALENDAR_FIXED',
          fixedCycleStartMonth: null,
          fixedCycleDurationMonths: null,
          occurrencesInCycle: 1,
        },
      ],
      benefitStatuses: [],
      trackingPreferences: [],
      statementClaims: [],
      auditLog: [],
    };

    const res = await importUserLedgerV2(prisma, 'user_1', doc, 'merge');
    expect(res.customBenefitsUpserted).toBe(2);
    expect(tx.benefit.update).toHaveBeenCalledWith({
      where: { id: 'cm_web_cb_1' },
      data: expect.objectContaining({
        creditCardId: 'cm_web_plat_1',
        userId: 'user_1',
        description: 'Retention $100 Credit',
      }),
    });
    expect(tx.benefit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        creditCardId: 'cm_web_plat_1',
        userId: 'user_1',
        description: 'Bonus Companion Pass',
      }),
    });
  });
});
