/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { deflateSync } from 'node:zlib';
import { getServerSession } from 'next-auth/next';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import {
  fetchEffectiveBenefitStatuses,
  findEffectiveBenefitStatus,
} from '@/lib/effective-benefit';
import { parseStatementContent } from '../parser';
import { reconcileStatementCredits, type ReconcilableBenefitStatusInput } from '../matcher';
import {
  applyStatementReconciliationClaims,
  previewStatementReconciliationForUser,
} from '../service';
import {
  extractTextFromScreenshot,
  resolveScreenshotMimeType,
} from '../vision-ocr';
import { POST } from '@/app/api/benefits/reconcile/route';

jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: ResponseInit) => new Response(JSON.stringify(data), init),
  },
}));
jest.mock('@/lib/effective-benefit', () => {
  const actual = jest.requireActual('@/lib/effective-benefit');
  return {
    ...actual,
    findEffectiveBenefitStatus: jest.fn(),
    fetchEffectiveBenefitStatuses: jest.fn().mockResolvedValue([]),
    fetchEffectiveCardTerms: jest.fn().mockResolvedValue([]),
  };
});

const mockGetServerSession = jest.mocked(getServerSession);
const mockFindEffectiveStatus = jest.mocked(findEffectiveBenefitStatus);
const mockFetchEffectiveStatuses = jest.mocked(fetchEffectiveBenefitStatuses);
const mockRevalidatePath = jest.mocked(revalidatePath);

function makeStatus(
  id: string,
  description: string,
  maxAmount: number,
  overrides: {
    usedAmount?: number;
    isCompleted?: boolean;
    cycleStart?: string;
    cycleEnd?: string;
    cardId?: string;
    cardName?: string;
    issuer?: string;
    lastFourDigits?: string | null;
    playerLabel?: string | null;
    nickname?: string | null;
  } = {}
): ReconcilableBenefitStatusInput {
  return {
    id,
    cycleStartDate: overrides.cycleStart ?? '2026-07-01T00:00:00.000Z',
    cycleEndDate: overrides.cycleEnd ?? '2026-12-31T23:59:59.999Z',
    isCompleted: overrides.isCompleted ?? false,
    isNotUsable: false,
    usedAmount: overrides.usedAmount ?? 0,
    usageWaySlug: 'saks-credit',
    benefit: {
      id: `benefit-${id}`,
      category: 'Shopping',
      description,
      frequency: 'YEARLY',
      maxAmount,
      creditCard: {
        id: overrides.cardId ?? 'card-plat-p1',
        name: overrides.cardName ?? 'American Express Platinum Card',
        displayName: overrides.playerLabel
          ? `${overrides.cardName ?? 'American Express Platinum Card'} (${overrides.playerLabel})`
          : (overrides.cardName ?? 'American Express Platinum Card'),
        issuer: overrides.issuer ?? 'American Express',
        lastFourDigits:
          overrides.lastFourDigits === undefined ? '71005' : overrides.lastFourDigits,
        nickname: overrides.nickname ?? null,
        playerLabel: overrides.playerLabel ?? null,
      },
    },
  };
}

describe('reconcileStatementCredits — partial credits, dates, multi-card disambiguation, soft-scoring, and January lookback', () => {
  const referenceDate = new Date('2026-12-20T12:00:00.000Z');

  it('aggregates multiple partial credits onto one benefit and keeps the remaining unposted balance in missingCredits', () => {
    const parsed = parseStatementContent({
      text: [
        'Account Ending 4-71005',
        '12/04/2026  AMEX AIRLINE FEE REIMBURSEMENT  -$80.00',
        '12/11/2026  AMEX AIRLINE FEE REIMBURSEMENT  -$45.00',
      ].join('\n'),
      referenceDate,
    });

    const statuses = [
      makeStatus(
        'status-airline',
        '$200 Airline Fee Credit (Incidental Fees, select one airline)',
        200,
        { cycleStart: '2026-01-01T00:00:00.000Z', cycleEnd: '2026-12-31T23:59:59.999Z' }
      ),
      makeStatus('status-saks', '$50 Saks Fifth Avenue Credit (Jul-Dec)', 50),
      makeStatus('status-uber', '$15 Monthly Uber Cash ($35 in December)', 35, {
        cycleStart: '2026-12-01T00:00:00.000Z',
        cycleEnd: '2026-12-31T23:59:59.999Z',
      }),
    ];

    const result = reconcileStatementCredits({
      metadata: parsed.metadata,
      creditLines: parsed.creditLines,
      statuses,
      referenceDate,
    });

    expect(result.matchedBenefits).toHaveLength(1);
    expect(result.matchedBenefits[0]).toMatchObject({
      benefitStatusId: 'status-airline',
      claimableDeltaAmount: 125,
      proposedUsedAmount: 125,
      willComplete: false,
    });
    expect(result.matchedBenefits[0].matchedLines).toHaveLength(2);

    expect(result.missingCredits.map((m) => [m.benefitStatusId, m.remainingAmount])).toEqual([
      ['status-airline', 75],
      ['status-saks', 50],
    ]);
    expect(result.summary.missingDec31Amount).toBe(125);
  });

  it('caps membership sales-tax overage (e.g. Walmart+ $13.98 credit on $12.95 benefit) to maxAmount', () => {
    const parsed = parseStatementContent({
      text: '12/08/2026  PLATINUM WALMART+ MEMBERSHIP CREDIT  -$13.98',
      referenceDate,
    });

    const statuses = [
      makeStatus('status-walmart', '$12.95 Monthly Walmart+ Membership Credit', 12.95, {
        cycleStart: '2026-12-01T00:00:00.000Z',
        cycleEnd: '2026-12-31T23:59:59.999Z',
      }),
    ];

    const result = reconcileStatementCredits({
      metadata: parsed.metadata,
      creditLines: parsed.creditLines,
      statuses,
      referenceDate,
    });

    expect(result.matchedBenefits).toHaveLength(1);
    expect(result.matchedBenefits[0]).toMatchObject({
      benefitStatusId: 'status-walmart',
      claimableDeltaAmount: 12.95,
      proposedUsedAmount: 12.95,
      willComplete: true,
    });
  });

  it('enforces cycle date boundaries so an H1 June credit never claims an H2 Jul-Dec cycle', () => {
    const parsed = parseStatementContent({
      text: '06/20/2026  PLATINUM SAKS CREDIT  -$50.00',
      referenceDate,
    });

    const statuses = [
      makeStatus('status-saks-h2', '$50 Saks Fifth Avenue Credit (Jul-Dec)', 50, {
        cycleStart: '2026-07-01T00:00:00.000Z',
        cycleEnd: '2026-12-31T23:59:59.999Z',
      }),
    ];

    const result = reconcileStatementCredits({
      metadata: parsed.metadata,
      creditLines: parsed.creditLines,
      statuses,
      referenceDate,
    });

    expect(result.matchedBenefits).toHaveLength(0);
    expect(result.unmatchedLines).toHaveLength(1);
  });

  it('soft-scores false issuer mentions in merchant text (e.g. CITI BIKE on a Chase statement) instead of hard-rejecting', () => {
    const chaseCsvWithMerchantMention = [
      'Transaction Date,Post Date,Description,Category,Type,Amount',
      '12/02/2026,12/03/2026,CITI BIKE NYC PASS,Travel,Sale,-25.00',
      '12/10/2026,12/11/2026,ANNUAL TRAVEL CREDIT,Travel,Adjustment,300.00',
      '12/12/2026,12/13/2026,CSR STUBHUB CREDIT,Entertainment,Adjustment,150.00',
    ].join('\n');

    const parsed = parseStatementContent({
      text: chaseCsvWithMerchantMention,
      referenceDate,
    });
    expect(parsed.metadata.detectedIssuer).toBe('Citi');

    const statuses = [
      makeStatus('csr-travel', '$300 Annual Travel Credit', 300, {
        cardId: 'card-csr',
        cardName: 'Chase Sapphire Reserve',
        issuer: 'Chase',
        lastFourDigits: null,
        cycleStart: '2026-01-01T00:00:00.000Z',
        cycleEnd: '2026-12-31T23:59:59.999Z',
      }),
      makeStatus('csr-stubhub', '$150 Semi-Annual StubHub Credit (Jul-Dec)', 150, {
        cardId: 'card-csr',
        cardName: 'Chase Sapphire Reserve',
        issuer: 'Chase',
        lastFourDigits: null,
      }),
    ];

    const result = reconcileStatementCredits({
      metadata: parsed.metadata,
      creditLines: parsed.creditLines,
      statuses,
      referenceDate,
    });

    expect(result.matchedBenefits.map((m) => m.benefitStatusId).sort()).toEqual([
      'csr-stubhub',
      'csr-travel',
    ]);
  });

  it('queries a 90-day prior-year lookback in January and computes closesDec31 using each cycle’s own UTC year', async () => {
    const jan2027 = new Date('2027-01-08T12:00:00.000Z');
    (prisma.creditCard.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'card-plat-p1',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        lastFourDigits: '71005',
        nickname: null,
        playerLabel: 'P1',
      },
    ]);
    mockFetchEffectiveStatuses.mockResolvedValueOnce([
      {
        id: 'saks-2026-h2',
        benefitId: 'benefit-saks',
        creditCardId: 'card-plat-p1',
        predefinedBenefitId: 'pb-saks',
        userId: 'user-1',
        cycleStartDate: new Date('2026-07-01T00:00:00.000Z'),
        cycleEndDate: new Date('2026-12-31T23:59:59.999Z'),
        isCompleted: false,
        completedAt: null,
        isNotUsable: false,
        usedAmount: 0,
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
        updatedAt: new Date('2026-07-01T00:00:00.000Z'),
        orderIndex: 0,
        occurrenceIndex: 0,
        usageWaySlug: 'saks-credit',
        isCustomBenefit: false,
        canMutateDefinition: false,
        source: { kind: 'standard', predefinedBenefitId: 'pb-saks', creditCardId: 'card-plat-p1' },
        benefit: {
          id: 'pb-saks',
          category: 'Shopping',
          description: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
          percentage: 0,
          maxAmount: 50,
          startDate: new Date('2026-01-01T00:00:00.000Z'),
          endDate: null,
          frequency: 'YEARLY',
          creditCardId: 'card-plat-p1',
          userId: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          cycleAlignment: 'CALENDAR_FIXED',
          fixedCycleStartMonth: 7,
          fixedCycleDurationMonths: 6,
          occurrencesInCycle: 1,
          productKey: null,
          creditFamilyKey: null,
          periodKey: null,
          creditCard: {
            id: 'card-plat-p1',
            name: 'American Express Platinum Card',
            issuer: 'American Express',
            lastFourDigits: '71005',
            nickname: null,
            playerLabel: 'P1',
          } as never,
        },
      },
      {
        id: 'airline-2026',
        benefitId: 'benefit-airline',
        creditCardId: 'card-plat-p1',
        predefinedBenefitId: 'pb-airline',
        userId: 'user-1',
        cycleStartDate: new Date('2026-01-01T00:00:00.000Z'),
        cycleEndDate: new Date('2026-12-31T23:59:59.999Z'),
        isCompleted: false,
        completedAt: null,
        isNotUsable: false,
        usedAmount: 0,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        orderIndex: 1,
        occurrenceIndex: 0,
        usageWaySlug: 'airline-fee-credits',
        isCustomBenefit: false,
        canMutateDefinition: false,
        source: { kind: 'standard', predefinedBenefitId: 'pb-airline', creditCardId: 'card-plat-p1' },
        benefit: {
          id: 'pb-airline',
          category: 'Travel',
          description: '$200 Airline Fee Credit',
          percentage: 0,
          maxAmount: 200,
          startDate: new Date('2026-01-01T00:00:00.000Z'),
          endDate: null,
          frequency: 'YEARLY',
          creditCardId: 'card-plat-p1',
          userId: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          cycleAlignment: 'CALENDAR_FIXED',
          fixedCycleStartMonth: 1,
          fixedCycleDurationMonths: 12,
          occurrencesInCycle: 1,
          productKey: null,
          creditFamilyKey: null,
          periodKey: null,
          creditCard: {
            id: 'card-plat-p1',
            name: 'American Express Platinum Card',
            issuer: 'American Express',
            lastFourDigits: '71005',
            nickname: null,
            playerLabel: 'P1',
          } as never,
        },
      },
    ]);

    const preview = await previewStatementReconciliationForUser(prisma, {
      userId: 'user-1',
      text: [
        'Account Ending 4-71005',
        'Opening/Closing Date 12/05/26 - 01/04/27',
        '12/28/2026  PLATINUM SAKS CREDIT  -$50.00',
      ].join('\n'),
      now: jan2027,
    });

    const passedFilter = mockFetchEffectiveStatuses.mock.calls[0]?.[1];
    expect(passedFilter?.cycleEndOnOrAfter?.toISOString()).toBe('2026-10-10T12:00:00.000Z');

    expect(preview.matchedBenefits).toHaveLength(1);
    expect(preview.matchedBenefits[0]).toMatchObject({
      benefitStatusId: 'saks-2026-h2',
      closesDec31: true,
      claimableDeltaAmount: 50,
    });
    expect(preview.missingCredits).toHaveLength(1);
    expect(preview.missingCredits[0]).toMatchObject({
      benefitStatusId: 'airline-2026',
      closesDec31: true,
      remainingAmount: 200,
    });
  });

  it('disambiguates P1 vs P2 duplicate Platinum cards via digits or playerFilter, and flags ambiguous credits when neither is provided', () => {
    const statuses = [
      makeStatus('saks-p1', '$50 Saks Fifth Avenue Credit (Jul-Dec)', 50, {
        cardId: 'plat-p1',
        lastFourDigits: '71005',
        playerLabel: 'P1',
      }),
      makeStatus('saks-p2', '$50 Saks Fifth Avenue Credit (Jul-Dec)', 50, {
        cardId: 'plat-p2',
        lastFourDigits: '82009',
        playerLabel: 'P2',
      }),
    ];

    const ambiguousParsed = parseStatementContent({
      text: '12/05/2026  PLATINUM SAKS CREDIT  -$50.00',
      referenceDate,
    });
    const ambiguousResult = reconcileStatementCredits({
      metadata: ambiguousParsed.metadata,
      creditLines: ambiguousParsed.creditLines,
      statuses,
      playerFilter: 'ALL',
      referenceDate,
    });
    expect(ambiguousResult.matchedBenefits).toHaveLength(0);
    expect(ambiguousResult.ambiguousCredits).toHaveLength(1);
    expect(ambiguousResult.ambiguousCredits[0].candidates.map((c) => c.benefitStatusId)).toEqual([
      'saks-p1',
      'saks-p2',
    ]);

    const p2FilteredResult = reconcileStatementCredits({
      metadata: ambiguousParsed.metadata,
      creditLines: ambiguousParsed.creditLines,
      statuses,
      playerFilter: 'P2',
      referenceDate,
    });
    expect(p2FilteredResult.ambiguousCredits).toHaveLength(0);
    expect(p2FilteredResult.matchedBenefits).toHaveLength(1);
    expect(p2FilteredResult.matchedBenefits[0].benefitStatusId).toBe('saks-p2');

    const digitsParsed = parseStatementContent({
      text: 'Account Ending 2009\n12/05/2026  PLATINUM SAKS CREDIT  -$50.00',
      referenceDate,
    });
    const digitsResult = reconcileStatementCredits({
      metadata: digitsParsed.metadata,
      creditLines: digitsParsed.creditLines,
      statuses,
      playerFilter: 'ALL',
      referenceDate,
    });
    expect(digitsResult.ambiguousCredits).toHaveLength(0);
    expect(digitsResult.matchedBenefits).toHaveLength(1);
    expect(digitsResult.matchedBenefits[0].benefitStatusId).toBe('saks-p2');
  });
});

describe('applyStatementReconciliationClaims, vision-ocr MIME inference, & POST /api/benefits/reconcile guards', () => {
  const claimedFingerprints = new Set<string>();
  let currentUsedAmount = 0;
  let currentIsCompleted = false;

  beforeEach(() => {
    jest.clearAllMocks();
    claimedFingerprints.clear();
    currentUsedAmount = 0;
    currentIsCompleted = false;

    mockGetServerSession.mockResolvedValue({ user: { id: 'user-1' } });
    mockFindEffectiveStatus.mockImplementation(async (_db, userId, statusId) => {
      if (userId !== 'user-1' || statusId !== 'status-hilton') return null;
      return {
        id: 'status-hilton',
        userId: 'user-1',
        creditCardId: 'card-aspire',
        isCompleted: currentIsCompleted,
        isNotUsable: false,
        completedAt: currentIsCompleted ? new Date('2026-12-05T00:00:00Z') : null,
        usedAmount: currentUsedAmount,
        benefit: {
          id: 'benefit-hilton',
          category: 'Travel',
          description: '$200 Semi-Annual Hilton Resort Credit (Jul-Dec)',
          maxAmount: 200,
          creditCard: { id: 'card-aspire' },
        },
      } as never;
    });

    (prisma.statementCreditClaim.findMany as jest.Mock).mockImplementation(
      async ({ where }: { where: { lineFingerprint?: { in: string[] } } }) => {
        const requested = where.lineFingerprint?.in ?? [];
        return requested
          .filter((fp) => claimedFingerprints.has(fp))
          .map((lineFingerprint) => ({ benefitStatusId: 'status-hilton', lineFingerprint }));
      }
    );

    (prisma.statementCreditClaim.deleteMany as jest.Mock).mockImplementation(async () => {
      const count = claimedFingerprints.size;
      claimedFingerprints.clear();
      return { count };
    });

    (prisma.statementCreditClaim.createMany as jest.Mock).mockImplementation(
      async ({ data }: { data: Array<{ lineFingerprint: string }> }) => {
        for (const item of data) claimedFingerprints.add(item.lineFingerprint);
        return { count: data.length };
      }
    );

    (prisma.benefitStatus.updateMany as jest.Mock).mockImplementation(
      async ({ data }: { data: { usedAmount: number; isCompleted: boolean } }) => {
        currentUsedAmount = data.usedAmount;
        currentIsCompleted = data.isCompleted;
        return { count: 1 };
      }
    );
  });

  it('applies partial credits idempotently across repeated submissions and completes when a new credit arrives', async () => {
    const novLine = {
      lineFingerprint: 'fp_nov_hilton_100',
      postedDate: '2026-11-18',
      description: 'AMEX HILTON RESORT CREDIT',
      amount: 100,
    };
    const decLine = {
      lineFingerprint: 'fp_dec_hilton_100',
      postedDate: '2026-12-12',
      description: 'AMEX HILTON RESORT CREDIT',
      amount: 100,
    };

    const first = await applyStatementReconciliationClaims(prisma, {
      userId: 'user-1',
      claims: [{ benefitStatusId: 'status-hilton', lines: [novLine] }],
    });
    expect(first).toEqual({
      success: true,
      updatedCount: 1,
      skippedIdempotentCount: 0,
      totalRecordedAmount: 100,
      updatedStatuses: [
        { benefitStatusId: 'status-hilton', usedAmount: 100, isCompleted: false, maxAmount: 200 },
      ],
    });
    expect(currentUsedAmount).toBe(100);
    expect(currentIsCompleted).toBe(false);

    const duplicate = await applyStatementReconciliationClaims(prisma, {
      userId: 'user-1',
      claims: [{ benefitStatusId: 'status-hilton', lines: [novLine] }],
    });
    expect(duplicate).toEqual({
      success: true,
      updatedCount: 0,
      skippedIdempotentCount: 1,
      totalRecordedAmount: 0,
      updatedStatuses: [],
    });

    const combined = await applyStatementReconciliationClaims(prisma, {
      userId: 'user-1',
      claims: [{ benefitStatusId: 'status-hilton', lines: [novLine, decLine] }],
    });
    expect(combined).toEqual({
      success: true,
      updatedCount: 1,
      skippedIdempotentCount: 1,
      totalRecordedAmount: 100,
      updatedStatuses: [
        { benefitStatusId: 'status-hilton', usedAmount: 200, isCompleted: true, maxAmount: 200 },
      ],
    });
  });

  it('allows re-claiming in both preview and apply after a user undoes/resets BenefitStatus to usedAmount=0 && !isCompleted', async () => {
    const saksLine = {
      lineFingerprint: 'fp_hilton_undo_test',
      postedDate: '2026-12-05',
      description: 'AMEX HILTON RESORT CREDIT',
      amount: 200,
    };

    await applyStatementReconciliationClaims(prisma, {
      userId: 'user-1',
      claims: [{ benefitStatusId: 'status-hilton', lines: [saksLine] }],
    });
    expect(currentUsedAmount).toBe(200);
    expect(currentIsCompleted).toBe(true);
    expect(claimedFingerprints.has('fp_hilton_undo_test')).toBe(true);

    // Simulate user clicking "Mark Incomplete / Undo" on dashboard (resets status row, leaving stale claim row)
    currentUsedAmount = 0;
    currentIsCompleted = false;

    // 1. Matcher preview treats reset status as claimable rather than alreadyClaimed
    const previewAfterReset = reconcileStatementCredits({
      metadata: {
        sourceFormat: 'text',
        fileName: null,
        detectedCardDigits: '71005',
        detectedIssuer: 'American Express',
        detectedCardProduct: null,
        statementPeriodStart: null,
        statementPeriodEnd: null,
        totalRowsScanned: 1,
        creditLinesDetected: 1,
      },
      creditLines: [
        {
          ...saksLine,
          rawLine: '12/05/2026 AMEX HILTON RESORT CREDIT -$200.00',
          cardDigitsHint: '71005',
          cardMemberHint: null,
          cardProductHint: null,
        },
      ],
      statuses: [
        makeStatus('status-hilton', '$200 Semi-Annual Hilton Resort Credit (Jul-Dec)', 200, {
          usedAmount: 0,
          isCompleted: false,
        }),
      ],
      existingClaimsByStatusId: new Map([['status-hilton', new Set(['fp_hilton_undo_test'])]]),
      referenceDate: new Date('2026-12-20T00:00:00Z'),
    });
    expect(previewAfterReset.matchedBenefits).toHaveLength(1);
    expect(previewAfterReset.alreadyClaimedBenefits).toHaveLength(0);

    // 2. Apply purges stale StatementCreditClaim rows and re-claims cleanly
    const reclaimed = await applyStatementReconciliationClaims(prisma, {
      userId: 'user-1',
      claims: [{ benefitStatusId: 'status-hilton', lines: [saksLine] }],
    });
    expect(prisma.statementCreditClaim.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', benefitStatusId: 'status-hilton' },
    });
    expect(reclaimed).toEqual({
      success: true,
      updatedCount: 1,
      skippedIdempotentCount: 0,
      totalRecordedAmount: 200,
      updatedStatuses: [
        { benefitStatusId: 'status-hilton', usedAmount: 200, isCompleted: true, maxAmount: 200 },
      ],
    });
  });

  it('deduplicates duplicate benefitStatusId entries in claims[] and serializes concurrent updates via SELECT ... FOR UPDATE', async () => {
    const lineA = {
      lineFingerprint: 'fp_concurrent_80',
      postedDate: '2026-12-04',
      description: 'AMEX HILTON RESORT CREDIT',
      amount: 80,
    };
    const lineB = {
      lineFingerprint: 'fp_concurrent_45',
      postedDate: '2026-12-11',
      description: 'AMEX HILTON RESORT CREDIT',
      amount: 45,
    };

    // 1. Duplicate benefitStatusId entries in a single payload coalesce into one update
    const coalesced = await applyStatementReconciliationClaims(prisma, {
      userId: 'user-1',
      claims: [
        { benefitStatusId: 'status-hilton', lines: [lineA] },
        { benefitStatusId: 'status-hilton', lines: [lineA, lineB] },
      ],
    });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(coalesced).toEqual({
      success: true,
      updatedCount: 1,
      skippedIdempotentCount: 0,
      totalRecordedAmount: 125,
      updatedStatuses: [
        { benefitStatusId: 'status-hilton', usedAmount: 125, isCompleted: false, maxAmount: 200 },
      ],
    });

    // 2. Concurrent transactions serialized by row lock never lose updates
    claimedFingerprints.clear();
    currentUsedAmount = 0;
    currentIsCompleted = false;

    let lockChain = Promise.resolve();
    (prisma.$transaction as jest.Mock).mockImplementation(async (fn: (tx: typeof prisma) => Promise<unknown>) => {
      let release!: () => void;
      const prev = lockChain;
      lockChain = new Promise<void>((r) => {
        release = r;
      });
      await prev;
      try {
        return await fn(prisma);
      } finally {
        release();
      }
    });

    const [res1, res2] = await Promise.all([
      applyStatementReconciliationClaims(prisma, {
        userId: 'user-1',
        claims: [{ benefitStatusId: 'status-hilton', lines: [lineA] }],
      }),
      applyStatementReconciliationClaims(prisma, {
        userId: 'user-1',
        claims: [{ benefitStatusId: 'status-hilton', lines: [lineB] }],
      }),
    ]);

    expect(res1.totalRecordedAmount + res2.totalRecordedAmount).toBe(125);
    expect(currentUsedAmount).toBe(125);

    // Restore default $transaction mock
    (prisma.$transaction as jest.Mock).mockImplementation(async (op: (tx: typeof prisma) => Promise<unknown>) =>
      op(prisma)
    );
  });

  it('infers image/jpeg and image/webp accurately from image/jpg MIME, .jpg/.webp filenames, and magic bytes in vision-ocr', async () => {
    expect(resolveScreenshotMimeType('image/jpg', null)).toBe('image/jpeg');
    expect(resolveScreenshotMimeType('IMAGE/JPEG', null)).toBe('image/jpeg');
    expect(resolveScreenshotMimeType('application/octet-stream', 'statement.jpg')).toBe('image/jpeg');
    expect(resolveScreenshotMimeType('', 'statement.jpeg')).toBe('image/jpeg');
    expect(resolveScreenshotMimeType('', 'statement.webp')).toBe('image/webp');
    expect(
      resolveScreenshotMimeType('', null, Buffer.from([0xff, 0xd8, 0xff, 0xe0]))
    ).toBe('image/jpeg');

    const prevGemini = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '2026-12-05 PLATINUM SAKS CREDIT -$50.00' }] } }],
      }),
    } as unknown as Response);

    try {
      const ocr = await extractTextFromScreenshot(
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        'image/jpg',
        'shot.jpg'
      );
      expect(ocr).toEqual({
        ok: true,
        text: '2026-12-05 PLATINUM SAKS CREDIT -$50.00',
        provider: 'gemini',
      });
      const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
      expect(sentBody.contents[0].parts[1].inline_data.mime_type).toBe('image/jpeg');
    } finally {
      fetchSpy.mockRestore();
      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it('serves POST /api/benefits/reconcile with auth checks, postedDate validation, 1MB multipart text caps, PDF uploads, and OCR guards', async () => {
    // 1. Unauthenticated -> 401
    mockGetServerSession.mockResolvedValueOnce(null);
    const unauthRes = await POST(
      new Request('http://localhost/api/benefits/reconcile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: '12/05/2026 PLATINUM SAKS CREDIT -$50.00' }),
      })
    );
    expect(unauthRes.status).toBe(401);

    // 2. Reject invalid postedDate formats (non-ISO or impossible calendar day) -> 400
    for (const badDate of ['12/19/2026', '2026-02-30', 'not-a-date']) {
      const badDateRes = await POST(
        new Request('http://localhost/api/benefits/reconcile', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action: 'apply',
            claims: [
              {
                benefitStatusId: 'status-hilton',
                lines: [
                  {
                    lineFingerprint: 'fp_bad_date_1',
                    postedDate: badDate,
                    description: 'AMEX HILTON RESORT CREDIT',
                    amount: 50,
                  },
                ],
              },
            ],
          }),
        })
      );
      expect(badDateRes.status).toBe(400);
    }

    // 3. Reject >1MB multipart text field & >1MB non-PDF CSV file -> 400
    const hugeTextForm = new FormData();
    hugeTextForm.set('text', 'A'.repeat(1_000_001));
    const hugeTextRes = await POST({
      headers: new Map([['content-type', 'multipart/form-data']]),
      formData: async () => hugeTextForm,
    } as unknown as Request);
    expect(hugeTextRes.status).toBe(400);

    const hugeCsvForm = new FormData();
    hugeCsvForm.set(
      'file',
      new File([Buffer.alloc(1_000_010, 0x41)], 'huge.csv', { type: 'text/csv' })
    );
    const hugeCsvRes = await POST({
      headers: new Map([['content-type', 'multipart/form-data']]),
      formData: async () => hugeCsvForm,
    } as unknown as Request);
    expect(hugeCsvRes.status).toBe(400);

    // 4. Apply via route -> 200 and revalidates /benefits and /
    const applyRes = await POST(
      new Request('http://localhost/api/benefits/reconcile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'apply',
          claims: [
            {
              benefitStatusId: 'status-hilton',
              lines: [
                {
                  lineFingerprint: 'fp_route_hilton_200',
                  postedDate: '2026-12-19',
                  description: 'AMEX HILTON RESORT CREDIT',
                  amount: 200,
                },
              ],
            },
          ],
        }),
      })
    );
    expect(applyRes.status).toBe(200);
    expect(await applyRes.json()).toMatchObject({
      success: true,
      updatedCount: 1,
      totalRecordedAmount: 200,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/benefits');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/');

    // 5. Cross-user or unknown status -> 403
    const forbiddenRes = await POST(
      new Request('http://localhost/api/benefits/reconcile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'apply',
          claims: [
            {
              benefitStatusId: 'status-not-owned',
              lines: [
                {
                  lineFingerprint: 'fp_other_user',
                  postedDate: '2026-12-19',
                  description: 'AMEX SAKS CREDIT',
                  amount: 50,
                },
              ],
            },
          ],
        }),
      })
    );
    expect(forbiddenRes.status).toBe(403);

    // 6. Multipart PDF upload preview -> 200
    (prisma.creditCard.findMany as jest.Mock).mockResolvedValueOnce([]);
    const compressedStream = deflateSync(
      Buffer.from('BT 1 0 0 1 40 700 Tm (12/05/2026 PLATINUM SAKS CREDIT -$50.00) Tj ET', 'latin1')
    );
    const pdfBytes = Buffer.concat([
      Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode /Length ${compressedStream.length} >>\nstream\n`, 'latin1'),
      compressedStream,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ]);
    const pdfForm = new FormData();
    pdfForm.set('file', new File([pdfBytes], 'statement.pdf', { type: 'application/pdf' }));
    const pdfRes = await POST({
      headers: new Map([['content-type', 'multipart/form-data']]),
      formData: async () => pdfForm,
    } as unknown as Request);
    expect(pdfRes.status).toBe(200);
    expect(await pdfRes.json()).toMatchObject({
      metadata: expect.objectContaining({ sourceFormat: 'pdf', creditLinesDetected: 1 }),
    });

    // 7. Screenshot image upload with zero paid API keys configured -> 422 VISION_UNCONFIGURED
    const prevOpenai = process.env.OPENAI_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const imgForm = new FormData();
      imgForm.set('file', new File([Buffer.from([0x89, 0x50, 0x4e, 0x47])], 'shot.png', { type: 'image/png' }));
      const imgRes = await POST({
        headers: new Map([['content-type', 'multipart/form-data']]),
        formData: async () => imgForm,
      } as unknown as Request);
      expect(imgRes.status).toBe(422);
      expect(await imgRes.json()).toMatchObject({ code: 'VISION_UNCONFIGURED' });
    } finally {
      if (prevOpenai !== undefined) process.env.OPENAI_API_KEY = prevOpenai;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    }
  });
});
