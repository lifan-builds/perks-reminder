// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import BenefitsDisplayClient from '../BenefitsDisplayClient';
import type { DisplayBenefitStatus } from '@/lib/benefit-dashboard-client';

jest.mock('../BenefitCardClient', () => {
  return function MockBenefitCardClient({ status }: { status: DisplayBenefitStatus }) {
    return <div data-testid="benefit-card">{status.benefit.description}</div>;
  };
});

jest.mock('../CategoryBenefitsGroup', () => ({
  __esModule: true,
  default: function MockCategoryBenefitsGroup({
    category,
    benefits,
  }: {
    category: string;
    benefits: DisplayBenefitStatus[];
  }) {
    return (
      <div data-testid="category-group">
        <h2>{category}</h2>
        {benefits.map((b) => (
          <div key={b.id}>{b.benefit.description}</div>
        ))}
      </div>
    );
  },
}));

function makeDisplayStatus(
  id: string,
  description: string,
  maxAmount: number,
  playerLabel: string,
  cardId: string,
  cardName: string,
  annualFee: number
): DisplayBenefitStatus {
  return {
    id,
    benefitId: `benefit-${id}`,
    userId: 'user-1',
    cycleStartDate: new Date('2026-07-01T00:00:00.000Z'),
    cycleEndDate: new Date('2026-12-31T23:59:59.999Z'),
    isCompleted: false,
    completedAt: null,
    isNotUsable: false,
    usedAmount: 0,
    createdAt: new Date('2026-07-01T00:00:00.000Z'),
    updatedAt: new Date('2026-07-01T00:00:00.000Z'),
    orderIndex: null,
    occurrenceIndex: 0,
    benefit: {
      id: `benefit-${id}`,
      category: 'Shopping',
      description,
      percentage: 0,
      maxAmount,
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: null,
      frequency: 'YEARLY',
      creditCardId: cardId,
      userId: null,
      createdAt: new Date('2026-07-01T00:00:00.000Z'),
      updatedAt: new Date('2026-07-01T00:00:00.000Z'),
      cycleAlignment: 'CALENDAR_FIXED',
      fixedCycleDurationMonths: 6,
      fixedCycleStartMonth: 7,
      occurrencesInCycle: 1,
      productKey: null,
      creditFamilyKey: null,
      periodKey: null,
      creditCard: {
        id: cardId,
        name: cardName,
        issuer: 'American Express',
        cardNumber: null,
        expiryDate: null,
        openedDate: null,
        userId: 'user-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        lastFourDigits: playerLabel === 'P1' ? '71005' : '82009',
        nickname: null,
        playerLabel,
        lifecycleStatus: 'ACTIVE',
        closedDate: null,
        annualFeeAmount: annualFee,
        annualFeeDueDate: null,
        signupBonusDeadline: null,
        spendDeadline: null,
        productChangedFrom: null,
        productChangedTo: null,
        lifecycleNotes: null,
        productKey: null,
        displayName: `${cardName} (${playerLabel})`,
      },
    },
    usageWaySlug: 'saks-credit',
    isCustomBenefit: false,
  };
}

describe('Household Multi-Player Dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('isolates P1 and P2 benefits and KPI totals without mixing credits', () => {
    const p1Saks = makeDisplayStatus(
      'status-p1-saks',
      'P1 Saks Credit',
      50,
      'P1',
      'card-p1',
      'American Express Platinum Card',
      695
    );
    const p2Hilton = makeDisplayStatus(
      'status-p2-hilton',
      'P2 Hilton Resort Credit',
      200,
      'P2',
      'card-p2',
      'Hilton Honors American Express Aspire Card',
      550
    );

    render(
      <BenefitsDisplayClient
        upcomingBenefits={[p1Saks, p2Hilton]}
        completedBenefits={[]}
        scheduledBenefits={[]}
        totalUnusedValue={250}
        totalUsedValue={0}
        totalAnnualFees={1245}
        cardCount={2}
        nowIso="2026-12-10T12:00:00.000Z"
      />
    );

    expect(screen.getByText('P1 Saks Credit')).toBeInTheDocument();
    expect(screen.getByText('P2 Hilton Resort Credit')).toBeInTheDocument();

    const playerBar = screen.getByRole('group', { name: 'Filter by cardholder' });
    fireEvent.click(within(playerBar).getByRole('button', { name: /P2/ }));

    expect(screen.getByText('P2 Hilton Resort Credit')).toBeInTheDocument();
    expect(screen.queryByText('P1 Saks Credit')).not.toBeInTheDocument();
    expect(screen.getByText(/\$0\.00 claimed vs \$550\.00 fees/)).toBeInTheDocument();

    fireEvent.click(within(playerBar).getByRole('button', { name: /P1/ }));
    expect(screen.getByText('P1 Saks Credit')).toBeInTheDocument();
    expect(screen.queryByText('P2 Hilton Resort Credit')).not.toBeInTheDocument();
  });
});
