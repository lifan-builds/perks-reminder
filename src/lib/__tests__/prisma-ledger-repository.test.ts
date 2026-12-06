/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { PrismaClient } from '@/generated/prisma';
import {
  getDefaultCatalogIndex,
  ingestBenefitStatus,
  PerksCoreError,
  PerksErrorCode,
} from '@perks-reminder/core';
import { PrismaLedgerRepository } from '../prisma-ledger-repository';

interface MockPredefinedCard {
  id: string;
  catalogKey: string;
  name: string;
  issuer: string;
  annualFee: number;
  productKey: string;
}

interface MockPredefinedBenefit {
  id: string;
  catalogKey: string;
  predefinedCardId: string;
}

interface MockCardRow {
  id: string;
  userId: string;
  name: string;
  issuer: string;
  predefinedCardId: string | null;
  productKey: string | null;
  nickname: string | null;
  playerLabel: string | null;
  lastFourDigits: string | null;
  openedDate: Date | null;
  lifecycleStatus: 'ACTIVE' | 'CLOSED' | 'PRODUCT_CHANGED';
  closedDate: Date | null;
  annualFeeAmount: number | null;
  annualFeeDueDate: Date | null;
  signupBonusDeadline: Date | null;
  spendDeadline: Date | null;
  productChangedFrom: string | null;
  productChangedTo: string | null;
  lifecycleNotes: string | null;
  createdAt: Date;
}

interface MockCardEventRow {
  id: string;
  creditCardId: string;
  userId: string;
  eventType: string;
  eventDate: Date;
  description: string;
  metadata: unknown;
}

interface MockBenefitRow {
  id: string;
  userId: string | null;
  creditCardId: string | null;
  description: string;
  category: string;
  percentage: number;
  maxAmount: number | null;
  frequency: string;
  startDate: Date;
  endDate: Date | null;
  cycleAlignment: string | null;
  fixedCycleStartMonth: number | null;
  fixedCycleDurationMonths: number | null;
  occurrencesInCycle: number;
  createdAt: Date;
}

interface MockBenefitStatusRow {
  id: string;
  userId: string;
  creditCardId: string | null;
  predefinedBenefitId: string | null;
  benefitId: string | null;
  cycleStartDate: Date;
  cycleEndDate: Date;
  occurrenceIndex: number;
  usedAmount: number;
  isCompleted: boolean;
  completedAt: Date | null;
  isNotUsable: boolean;
  claimSource: 'AUTO' | 'USER' | null;
  orderIndex: number | null;
}

interface MockTrackingPrefRow {
  id: string;
  userId: string;
  creditCardId: string | null;
  predefinedBenefitId: string | null;
  benefitId: string | null;
  mode: 'TRACK' | 'AUTO_CLAIM' | 'IGNORE';
  createdAt: Date;
}

interface MockClaimRow {
  id: string;
  userId: string;
  benefitStatusId: string;
  creditCardId: string | null;
  lineFingerprint: string;
  postedDate: Date | null;
  description: string;
  amount: number;
  createdAt: Date;
}

interface MockLedgerStateRow {
  userId: string;
  revision: number;
  auditLog: unknown;
}

function buildCatalogTablesFromCore(): {
  predefinedCards: MockPredefinedCard[];
  predefinedBenefits: MockPredefinedBenefit[];
} {
  const catalog = getDefaultCatalogIndex();
  const predefinedCards: MockPredefinedCard[] = [];
  const predefinedBenefits: MockPredefinedBenefit[] = [];

  for (const card of catalog.cards) {
    const pcId = `pc_${card.catalogKey}`;
    predefinedCards.push({
      id: pcId,
      catalogKey: card.catalogKey,
      name: card.name,
      issuer: card.issuer,
      annualFee: card.annualFee,
      productKey: card.catalogKey,
    });
    for (const benefit of card.benefits) {
      predefinedBenefits.push({
        id: `pb_${benefit.catalogKey}`,
        catalogKey: benefit.catalogKey,
        predefinedCardId: pcId,
      });
    }
  }

  return { predefinedCards, predefinedBenefits };
}

function createStatefulMockPrisma(seed?: {
  userLedgerStates?: MockLedgerStateRow[];
  cards?: MockCardRow[];
  events?: MockCardEventRow[];
  benefits?: MockBenefitRow[];
  statuses?: MockBenefitStatusRow[];
  prefs?: MockTrackingPrefRow[];
  claims?: MockClaimRow[];
}) {
  const { predefinedCards, predefinedBenefits } = buildCatalogTablesFromCore();
  const pcById = new Map(predefinedCards.map((c) => [c.id, c]));
  const pbById = new Map(predefinedBenefits.map((b) => [b.id, b]));

  const store = {
    userLedgerStates: [...(seed?.userLedgerStates ?? [])],
    cards: [...(seed?.cards ?? [])],
    events: [...(seed?.events ?? [])],
    benefits: [...(seed?.benefits ?? [])],
    statuses: [...(seed?.statuses ?? [])],
    prefs: [...(seed?.prefs ?? [])],
    claims: [...(seed?.claims ?? [])],
  };

  const tx = {
    userLedgerState: {
      create: jest.fn(async ({ data }: { data: MockLedgerStateRow }) => {
        if (store.userLedgerStates.some((s) => s.userId === data.userId)) {
          const err = new Error('Unique constraint failed') as Error & { code: string };
          err.code = 'P2002';
          throw err;
        }
        const row = { ...data };
        store.userLedgerStates.push(row);
        return row;
      }),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { userId: string; revision: number };
          data: { revision: number; auditLog: unknown };
        }) => {
          const idx = store.userLedgerStates.findIndex(
            (s) => s.userId === where.userId && s.revision === where.revision
          );
          if (idx === -1) return { count: 0 };
          store.userLedgerStates[idx] = {
            ...store.userLedgerStates[idx],
            revision: data.revision,
            auditLog: data.auditLog,
          };
          return { count: 1 };
        }
      ),
    },
    globalBenefitCategoryRepairOccurrence: {
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    globalBenefitCategoryRepair: {
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    catalogMigrationLedger: {
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    creditCard: {
      create: jest.fn(async ({ data }: { data: Omit<MockCardRow, 'createdAt'> }) => {
        const row: MockCardRow = { ...data, createdAt: new Date() };
        store.cards.push(row);
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<MockCardRow> }) => {
          const idx = store.cards.findIndex((c) => c.id === where.id);
          if (idx === -1) throw new Error(`Card not found: ${where.id}`);
          store.cards[idx] = { ...store.cards[idx], ...data };
          return store.cards[idx];
        }
      ),
      deleteMany: jest.fn(
        async ({ where }: { where: { userId: string; id: { in: string[] } } }) => {
          const before = store.cards.length;
          store.cards = store.cards.filter(
            (c) => !(c.userId === where.userId && where.id.in.includes(c.id))
          );
          return { count: before - store.cards.length };
        }
      ),
    },
    creditCardEvent: {
      createMany: jest.fn(
        async ({ data }: { data: MockCardEventRow[]; skipDuplicates?: boolean }) => {
          let count = 0;
          for (const row of data) {
            if (!store.events.some((e) => e.id === row.id)) {
              store.events.push({ ...row });
              count += 1;
            }
          }
          return { count };
        }
      ),
      deleteMany: jest.fn(
        async ({
          where,
        }: {
          where: { userId: string; id?: { in: string[] }; creditCardId?: { in: string[] } };
        }) => {
          const before = store.events.length;
          store.events = store.events.filter((e) => {
            if (e.userId !== where.userId) return true;
            if (where.id && where.id.in.includes(e.id)) return false;
            if (where.creditCardId && where.creditCardId.in.includes(e.creditCardId)) return false;
            return true;
          });
          return { count: before - store.events.length };
        }
      ),
    },
    benefit: {
      create: jest.fn(async ({ data }: { data: Omit<MockBenefitRow, 'createdAt'> }) => {
        const row: MockBenefitRow = { ...data, createdAt: new Date() };
        store.benefits.push(row);
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<MockBenefitRow> }) => {
          const idx = store.benefits.findIndex((b) => b.id === where.id);
          if (idx === -1) throw new Error(`Benefit not found: ${where.id}`);
          store.benefits[idx] = { ...store.benefits[idx], ...data };
          return store.benefits[idx];
        }
      ),
      deleteMany: jest.fn(
        async ({
          where,
        }: {
          where: { id?: { in: string[] }; creditCardId?: { in: string[] } };
        }) => {
          const before = store.benefits.length;
          store.benefits = store.benefits.filter((b) => {
            if (where.id && where.id.in.includes(b.id)) return false;
            if (where.creditCardId && b.creditCardId && where.creditCardId.in.includes(b.creditCardId)) {
              return false;
            }
            return true;
          });
          return { count: before - store.benefits.length };
        }
      ),
    },
    benefitStatus: {
      createMany: jest.fn(
        async ({ data }: { data: Omit<MockBenefitStatusRow, 'orderIndex'>[]; skipDuplicates?: boolean }) => {
          let count = 0;
          for (const row of data) {
            if (!store.statuses.some((s) => s.id === row.id)) {
              store.statuses.push({ ...row, orderIndex: null });
              count += 1;
            }
          }
          return { count };
        }
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<MockBenefitStatusRow> }) => {
          const idx = store.statuses.findIndex((s) => s.id === where.id);
          if (idx === -1) throw new Error(`BenefitStatus not found: ${where.id}`);
          store.statuses[idx] = { ...store.statuses[idx], ...data };
          return store.statuses[idx];
        }
      ),
      deleteMany: jest.fn(
        async ({
          where,
        }: {
          where: {
            userId: string;
            id?: { in: string[] };
            creditCardId?: { in: string[] };
            benefitId?: { in: string[] };
          };
        }) => {
          const before = store.statuses.length;
          store.statuses = store.statuses.filter((s) => {
            if (s.userId !== where.userId) return true;
            if (where.id && where.id.in.includes(s.id)) return false;
            if (where.creditCardId && s.creditCardId && where.creditCardId.in.includes(s.creditCardId)) {
              return false;
            }
            if (where.benefitId && s.benefitId && where.benefitId.in.includes(s.benefitId)) {
              return false;
            }
            return true;
          });
          return { count: before - store.statuses.length };
        }
      ),
    },
    benefitTrackingPreference: {
      createMany: jest.fn(
        async ({ data }: { data: Omit<MockTrackingPrefRow, 'createdAt'>[]; skipDuplicates?: boolean }) => {
          let count = 0;
          for (const row of data) {
            if (!store.prefs.some((p) => p.id === row.id)) {
              store.prefs.push({ ...row, createdAt: new Date() });
              count += 1;
            }
          }
          return { count };
        }
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<MockTrackingPrefRow> }) => {
          const idx = store.prefs.findIndex((p) => p.id === where.id);
          if (idx === -1) throw new Error(`Pref not found: ${where.id}`);
          store.prefs[idx] = { ...store.prefs[idx], ...data };
          return store.prefs[idx];
        }
      ),
      deleteMany: jest.fn(
        async ({
          where,
        }: {
          where: {
            userId: string;
            id?: { in: string[] };
            creditCardId?: { in: string[] };
            benefitId?: { in: string[] };
          };
        }) => {
          const before = store.prefs.length;
          store.prefs = store.prefs.filter((p) => {
            if (p.userId !== where.userId) return true;
            if (where.id && where.id.in.includes(p.id)) return false;
            if (where.creditCardId && p.creditCardId && where.creditCardId.in.includes(p.creditCardId)) {
              return false;
            }
            if (where.benefitId && p.benefitId && where.benefitId.in.includes(p.benefitId)) {
              return false;
            }
            return true;
          });
          return { count: before - store.prefs.length };
        }
      ),
    },
    statementCreditClaim: {
      createMany: jest.fn(async ({ data }: { data: MockClaimRow[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const row of data) {
          if (!store.claims.some((c) => c.id === row.id)) {
            store.claims.push({ ...row });
            count += 1;
          }
        }
        return { count };
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<MockClaimRow> }) => {
          const idx = store.claims.findIndex((c) => c.id === where.id);
          if (idx === -1) throw new Error(`Claim not found: ${where.id}`);
          store.claims[idx] = { ...store.claims[idx], ...data };
          return store.claims[idx];
        }
      ),
      deleteMany: jest.fn(
        async ({
          where,
        }: {
          where: {
            userId: string;
            id?: { in: string[] };
            creditCardId?: { in: string[] };
            benefitStatus?: { benefitId: { in: string[] } };
          };
        }) => {
          const before = store.claims.length;
          store.claims = store.claims.filter((c) => {
            if (c.userId !== where.userId) return true;
            if (where.id && where.id.in.includes(c.id)) return false;
            if (where.creditCardId && c.creditCardId && where.creditCardId.in.includes(c.creditCardId)) {
              return false;
            }
            return true;
          });
          return { count: before - store.claims.length };
        }
      ),
    },
  };

  const prisma = {
    userLedgerState: {
      findUnique: jest.fn(async ({ where }: { where: { userId: string } }) => {
        const found = store.userLedgerStates.find((s) => s.userId === where.userId);
        return found ? structuredClone(found) : null;
      }),
    },
    creditCard: {
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        store.cards
          .filter((c) => c.userId === where.userId)
          .map((c) => ({
            ...c,
            predefinedCard: c.predefinedCardId ? (pcById.get(c.predefinedCardId) ?? null) : null,
            events: store.events.filter((e) => e.creditCardId === c.id),
          }))
      ),
    },
    benefitStatus: {
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        store.statuses
          .filter((s) => s.userId === where.userId)
          .map((s) => ({
            ...s,
            predefinedBenefit: s.predefinedBenefitId
              ? (pbById.get(s.predefinedBenefitId) ?? null)
              : null,
          }))
      ),
    },
    benefitTrackingPreference: {
      findMany: jest.fn(async ({ where }: { where: { userId: string; mode?: { not: string } } }) =>
        store.prefs
          .filter(
            (p) => p.userId === where.userId && (!where.mode?.not || p.mode !== where.mode.not)
          )
          .map((p) => ({
            ...p,
            predefinedBenefit: p.predefinedBenefitId
              ? (pbById.get(p.predefinedBenefitId) ?? null)
              : null,
          }))
      ),
    },
    statementCreditClaim: {
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        store.claims.filter((c) => c.userId === where.userId)
      ),
    },
    benefit: {
      findMany: jest.fn(async ({ where }: { where: { OR: Array<Record<string, unknown>> } }) => {
        const userId = (where.OR[0] as { userId?: string })?.userId;
        const ownedCardIds = new Set(store.cards.filter((c) => c.userId === userId).map((c) => c.id));
        return store.benefits.filter(
          (b) => b.userId === userId || (b.creditCardId !== null && ownedCardIds.has(b.creditCardId))
        );
      }),
    },
    catalogMigrationLedger: {
      findMany: jest.fn(async () => []),
    },
    globalBenefitCategoryRepair: {
      findMany: jest.fn(async () => []),
    },
    predefinedCard: {
      findMany: jest.fn(
        async ({
          where,
        }: {
          where?: { OR?: Array<{ catalogKey?: { in: string[] }; name?: { in: string[] } }> };
        }) => {
          if (!where?.OR) return predefinedCards;
          const keys = new Set(where.OR[0]?.catalogKey?.in ?? []);
          const names = new Set((where.OR[1]?.name?.in ?? []).map((n) => n.toLowerCase()));
          return predefinedCards.filter(
            (c) => keys.has(c.catalogKey) || names.has(c.name.toLowerCase())
          );
        }
      ),
    },
    predefinedBenefit: {
      findMany: jest.fn(async ({ where }: { where?: { catalogKey?: { in: string[] } } }) => {
        if (!where?.catalogKey?.in) return predefinedBenefits;
        const keys = new Set(where.catalogKey.in);
        return predefinedBenefits.filter((b) => keys.has(b.catalogKey));
      }),
    },
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    raw: prisma,
    tx,
    store,
  };
}

describe('PrismaLedgerRepository', () => {
  const USER_ID = 'user_remote_mcp_1';
  const FIXED_NOW = new Date('2026-06-15T12:00:00.000Z');

  it('preserves card and status IDs and updates a single status row without touching unrelated cards', async () => {
    const { prisma, raw, tx, store } = createStatefulMockPrisma({
      userLedgerStates: [{ userId: USER_ID, revision: 4, auditLog: [] }],
      cards: [
        {
          id: 'card_vx_existing',
          userId: USER_ID,
          name: 'Capital One Venture X',
          issuer: 'Capital One',
          predefinedCardId: 'pc_card:venture-x',
          productKey: 'card:venture-x',
          nickname: 'Travel VX',
          playerLabel: 'P1',
          lastFourDigits: '4242',
          openedDate: new Date('2025-01-15T00:00:00.000Z'),
          lifecycleStatus: 'ACTIVE',
          closedDate: null,
          annualFeeAmount: 395,
          annualFeeDueDate: new Date('2027-01-15T00:00:00.000Z'),
          signupBonusDeadline: null,
          spendDeadline: null,
          productChangedFrom: null,
          productChangedTo: null,
          lifecycleNotes: null,
          createdAt: new Date('2025-01-15T00:00:00.000Z'),
        },
        {
          id: 'card_csp_unrelated',
          userId: USER_ID,
          name: 'Chase Sapphire Preferred',
          issuer: 'Chase',
          predefinedCardId: 'pc_card:csp',
          productKey: 'card:csp',
          nickname: 'Dining CSP',
          playerLabel: 'P2',
          lastFourDigits: '9999',
          openedDate: new Date('2024-03-01T00:00:00.000Z'),
          lifecycleStatus: 'ACTIVE',
          closedDate: null,
          annualFeeAmount: 95,
          annualFeeDueDate: null,
          signupBonusDeadline: null,
          spendDeadline: null,
          productChangedFrom: null,
          productChangedTo: null,
          lifecycleNotes: null,
          createdAt: new Date('2024-03-01T00:00:00.000Z'),
        },
      ],
      statuses: [
        {
          id: 'st_vx_travel_existing',
          userId: USER_ID,
          creditCardId: 'card_vx_existing',
          predefinedBenefitId: 'pb_benefit:venture-x:300-annual-travel-credit-via-capital-one-travel',
          benefitId: null,
          cycleStartDate: new Date('2026-01-15T00:00:00.000Z'),
          cycleEndDate: new Date('2027-01-14T23:59:59.999Z'),
          occurrenceIndex: 0,
          usedAmount: 0,
          isCompleted: false,
          completedAt: null,
          isNotUsable: false,
          claimSource: null,
          orderIndex: 7,
        },
      ],
    });

    const repo = new PrismaLedgerRepository(prisma, USER_ID, { now: () => FIXED_NOW });

    const res = await repo.applyBenefitUsageUpdates(
      [
        {
          benefitStatusId: 'st_vx_travel_existing',
          usedAmount: 300,
          isCompleted: true,
          completedAt: FIXED_NOW.toISOString(),
          isNotUsable: false,
          claimSource: 'USER',
        },
      ],
      {
        expectedRevision: 4,
        audit: {
          actor: 'agent',
          clientName: 'Claude',
          toolName: 'set_benefit_usage',
        },
        now: FIXED_NOW,
      }
    );

    expect(res.revision).toBe(5);
    expect(res.updated).toHaveLength(1);
    expect(res.updated[0].id).toBe('st_vx_travel_existing');

    // Only the single BenefitStatus row and UserLedgerState were touched.
    expect(tx.userLedgerState.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.benefitStatus.update).toHaveBeenCalledTimes(1);
    expect(tx.benefitStatus.update).toHaveBeenCalledWith({
      where: { id: 'st_vx_travel_existing' },
      data: expect.objectContaining({
        usedAmount: 300,
        isCompleted: true,
        claimSource: 'USER',
      }),
    });
    expect(tx.benefitStatus.createMany).not.toHaveBeenCalled();
    expect(tx.benefitStatus.deleteMany).not.toHaveBeenCalled();
    expect(tx.creditCard.create).not.toHaveBeenCalled();
    expect(tx.creditCard.update).not.toHaveBeenCalled();
    expect(tx.creditCard.deleteMany).not.toHaveBeenCalled();
    expect(raw.predefinedCard.findMany).not.toHaveBeenCalled();
    expect(raw.predefinedBenefit.findMany).not.toHaveBeenCalled();

    // Preserved orderIndex and unrelated card completely untouched.
    expect(store.statuses[0].orderIndex).toBe(7);
    expect(store.cards.map((c) => c.id)).toEqual(['card_vx_existing', 'card_csp_unrelated']);

    // Now update ONLY the Venture X card nickname and verify ID preservation & unrelated card untouched.
    jest.clearAllMocks();
    const updatedCard = await repo.updateCard(
      'card_vx_existing',
      { nickname: 'Primary VX' },
      { actor: 'agent', clientName: 'Claude', toolName: 'update_card' }
    );
    expect(updatedCard.card.id).toBe('card_vx_existing');
    expect(updatedCard.revision).toBe(6);
    expect(tx.creditCard.update).toHaveBeenCalledTimes(1);
    expect(tx.creditCard.update).toHaveBeenCalledWith({
      where: { id: 'card_vx_existing' },
      data: expect.objectContaining({ nickname: 'Primary VX' }),
    });
    expect(tx.creditCard.create).not.toHaveBeenCalled();
    expect(tx.creditCard.deleteMany).not.toHaveBeenCalled();
    expect(store.cards.find((c) => c.id === 'card_csp_unrelated')?.nickname).toBe('Dining CSP');
  });

  it('throws CONFLICT_REVISION when UserLedgerState revision changes concurrently during CAS commit', async () => {
    const { prisma, tx } = createStatefulMockPrisma({
      userLedgerStates: [{ userId: USER_ID, revision: 2, auditLog: [] }],
    });

    // Simulate a concurrent writer advancing revision from 2 -> 3 right before our CAS updateMany.
    tx.userLedgerState.updateMany.mockResolvedValueOnce({ count: 0 });

    const repo = new PrismaLedgerRepository(prisma, USER_ID, { now: () => FIXED_NOW });

    let caught: unknown;
    try {
      await repo.createCards(
        [
          {
            cardCatalogKey: 'card:venture-x',
            name: 'Capital One Venture X',
            issuer: 'Capital One',
            annualFeeAmount: 395,
          },
        ],
        { actor: 'agent', toolName: 'add_cards' }
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(PerksCoreError);
    expect((caught as PerksCoreError).code).toBe(PerksErrorCode.CONFLICT_REVISION);
    expect(tx.creditCard.create).not.toHaveBeenCalled();
  });

  it('commits runAtomicBatch (ingestBenefitStatus) and cleanly restores pre-batch state on undoAuditEntry', async () => {
    const { prisma, tx, store } = createStatefulMockPrisma();
    const catalog = getDefaultCatalogIndex();
    const repo = new PrismaLedgerRepository(prisma, USER_ID, {
      catalog,
      now: () => FIXED_NOW,
    });

    const ingestResult = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Capital One Venture X',
          lastFourDigits: '4242',
          openedDate: '2026-01-15',
          benefits: [{ benefit: '$300 Annual Travel Credit', usedAmount: 150 }],
        },
      ],
      idempotencyKey: 'ingest-vx-batch-1',
      audit: {
        actor: 'agent',
        clientName: 'ChatGPT',
        toolName: 'ingest_benefit_status',
        idempotencyKey: 'ingest-vx-batch-1',
      },
      now: FIXED_NOW,
    });

    expect(ingestResult.applied).toBe(true);
    expect(ingestResult.auditId).toBeTruthy();
    expect(ingestResult.revision).toBe(1);
    expect(ingestResult.cardsCreated).toHaveLength(1);
    const createdCardId = ingestResult.cardsCreated[0].id;

    // DB now holds the created card with the exact core-minted ID and materialized statuses.
    expect(store.cards.map((c) => c.id)).toEqual([createdCardId]);
    expect(store.statuses.length).toBeGreaterThan(0);
    expect(store.statuses.some((s) => s.usedAmount === 150)).toBe(true);
    expect(store.userLedgerStates[0]?.revision).toBe(1);

    // Replaying with the same idempotencyKey must NOT open a DB write transaction.
    jest.clearAllMocks();
    const replayed = await ingestBenefitStatus(repo, catalog, {
      cards: [
        {
          card: 'Capital One Venture X',
          lastFourDigits: '4242',
          openedDate: '2026-01-15',
          benefits: [{ benefit: '$300 Annual Travel Credit', usedAmount: 150 }],
        },
      ],
      idempotencyKey: 'ingest-vx-batch-1',
      now: FIXED_NOW,
    });
    expect(replayed.replayed).toBe(true);
    expect(tx.userLedgerState.updateMany).not.toHaveBeenCalled();

    // Now undo the batch audit entry and verify created card + statuses are cleanly removed.
    jest.clearAllMocks();
    const undoResult = await repo.undoAuditEntry(ingestResult.auditId!, {
      actor: 'agent',
      clientName: 'ChatGPT',
      toolName: 'undo_audit_entry',
    });

    expect(undoResult.alreadyUndone).toBe(false);
    expect(undoResult.undoneAuditId).toBe(ingestResult.auditId);
    expect(undoResult.revision).toBe(2);
    expect(store.cards).toHaveLength(0);
    expect(store.statuses).toHaveLength(0);
    expect(tx.creditCard.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, id: { in: [createdCardId] } },
    });

    // Undoing the compensating entry restores the exact original card ID and status rows!
    const redoResult = await repo.undoAuditEntry(undoResult.compensatingAuditId, {
      actor: 'agent',
      clientName: 'ChatGPT',
      toolName: 'undo_audit_entry',
    });
    expect(redoResult.revision).toBe(3);
    expect(store.cards.map((c) => c.id)).toEqual([createdCardId]);
    expect(store.statuses.some((s) => s.usedAmount === 150)).toBe(true);
  });

  it('skips DB write transaction in ensureCyclesMaterialized when inserted === 0', async () => {
    const { prisma, raw, tx } = createStatefulMockPrisma();
    const catalog = getDefaultCatalogIndex();
    const repo = new PrismaLedgerRepository(prisma, USER_ID, {
      catalog,
      now: () => FIXED_NOW,
    });

    await repo.createCards(
      [
        {
          cardCatalogKey: 'card:venture-x',
          name: 'Capital One Venture X',
          issuer: 'Capital One',
          openedDate: '2026-01-15',
          annualFeeAmount: 395,
        },
      ],
      { actor: 'agent', toolName: 'add_cards' }
    );

    // First materialization inserts rows -> commits via $transaction.
    jest.clearAllMocks();
    const first = await repo.ensureCyclesMaterialized(FIXED_NOW, catalog);
    expect(first.inserted).toBeGreaterThan(0);
    expect(raw.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.benefitStatus.createMany).toHaveBeenCalledTimes(1);

    // Second materialization finds 0 missing rows -> MUST NOT start a write transaction.
    jest.clearAllMocks();
    const second = await repo.ensureCyclesMaterialized(FIXED_NOW, catalog);
    expect(second.inserted).toBe(0);
    expect(raw.$transaction).not.toHaveBeenCalled();
    expect(tx.userLedgerState.updateMany).not.toHaveBeenCalled();
    expect(tx.benefitStatus.createMany).not.toHaveBeenCalled();
  });

  it('caps stored UserLedgerState.auditLog to maxAuditEntries and deletes only target card rows on deleteCard', async () => {
    const { prisma, tx, store } = createStatefulMockPrisma();
    const repo = new PrismaLedgerRepository(prisma, USER_ID, {
      now: () => FIXED_NOW,
      maxAuditEntries: 2,
    });

    const first = await repo.createCards(
      [
        {
          cardCatalogKey: 'card:venture-x',
          name: 'Capital One Venture X',
          issuer: 'Capital One',
          annualFeeAmount: 395,
        },
      ],
      { actor: 'agent', toolName: 'add_cards' }
    );
    const second = await repo.createCards(
      [
        {
          cardCatalogKey: 'card:csp',
          name: 'Chase Sapphire Preferred',
          issuer: 'Chase',
          annualFeeAmount: 95,
        },
      ],
      { actor: 'agent', toolName: 'add_cards' }
    );

    await repo.updateCard(
      first.cards[0].id,
      { nickname: 'Main VX' },
      { actor: 'agent', toolName: 'update_card' }
    );

    // 3 writes happened, but UserLedgerState.auditLog is bounded to maxAuditEntries = 2.
    const storedLog = store.userLedgerStates[0]?.auditLog as unknown[];
    expect(Array.isArray(storedLog)).toBe(true);
    expect(storedLog).toHaveLength(2);
    expect(store.userLedgerStates[0]?.revision).toBe(3);

    // Deleting only the CSP card removes CSP without touching VX.
    jest.clearAllMocks();
    await repo.deleteCard(second.cards[0].id, { actor: 'agent', toolName: 'delete_card' });
    expect(tx.creditCard.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, id: { in: [second.cards[0].id] } },
    });
    expect(store.cards.map((c) => c.id)).toEqual([first.cards[0].id]);
    expect(store.cards[0].nickname).toBe('Main VX');
  });
});
