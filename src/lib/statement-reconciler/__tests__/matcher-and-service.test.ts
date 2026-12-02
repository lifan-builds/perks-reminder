/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { deflateSync } from 'node:zlib';
import { getServerSession } from 'next-auth/next';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { findEffectiveBenefitStatus } from '@/lib/effective-benefit';
import { parseStatementContent } from '../parser';
import { reconcileStatementCredits, type ReconcilableBenefitStatusInput } from '../matcher';
import { applyStatementReconciliationClaims } from '../service';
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
        displayName:
          overrides.playerLabel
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

describe('reconcileStatementCredits — partial credits, dates, multi-card disambiguation, and missing Dec 31 detection', () => {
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
      // Wallet-only Uber Cash should NOT be flagged as an unposted statement credit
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

    // Remaining $75 of Airline Fee + full $50 Saks are flagged as missing Dec 31 credits; Uber Cash is excluded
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

    // 1. No digits in text + ALL players -> surfaces in ambiguousCredits rather than guessing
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

    // 2. Filtering to P2 resolves cleanly to P2's card without touching P1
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

    // 3. Statement with P2's 5-digit ending (or 4-digit suffix 2009) resolves under ALL players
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

describe('applyStatementReconciliationClaims & POST /api/benefits/reconcile — idempotent claiming & API guards', () => {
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

    // First submission: $100 partial credit recorded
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

    // Duplicate retry of the exact same line: 0 writes, skippedIdempotentCount = 1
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
    expect(currentUsedAmount).toBe(100);

    // Second statement containing BOTH Nov line and new Dec line: applies ONLY Dec $100 -> completes at $200!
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
    expect(currentUsedAmount).toBe(200);
    expect(currentIsCompleted).toBe(true);
  });

  it('serves POST /api/benefits/reconcile for auth checks, apply mutations, PDF uploads, and unconfigured screenshot OCR', async () => {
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

    // 2. Apply via route -> 200 and revalidates /benefits and /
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

    // 3. Cross-user or unknown status -> 403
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

    // 4. Multipart PDF upload preview -> 200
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

    // 5. Screenshot image upload with zero paid API keys configured -> 422 VISION_UNCONFIGURED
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
