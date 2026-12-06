// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import BenefitsDisplayClient from '../BenefitsDisplayClient';
import {
  CUSTOM_BENEFITS_CARD_NAME,
  type DisplayBenefitStatus,
} from '@/lib/benefit-dashboard-client';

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
    onStatusChange,
    onPartialCompletionChange,
    onTrackingModeChange,
  }: {
    category: string;
    benefits: DisplayBenefitStatus[];
    onStatusChange?: (statusId: string, newIsCompleted: boolean, newUsedAmount?: number) => void;
    onPartialCompletionChange?: (statusId: string, newUsedAmount: number, isNowComplete: boolean) => void;
    onTrackingModeChange?: (statusId: string, previousMode: 'TRACK' | 'AUTO_CLAIM' | 'IGNORE', mode: 'TRACK' | 'AUTO_CLAIM' | 'IGNORE') => void;
  }) {
    return (
      <div data-testid="category-group">
        <h2>{category}</h2>
        <div data-testid="category-count">{benefits.length}</div>
        {benefits.map((b) => (
          <div key={b.id}>
            {b.benefit.description}
            <button
              type="button"
              onClick={() => onStatusChange?.(b.id, !b.isCompleted)}
            >
              {b.isCompleted ? `Restore ${b.benefit.description}` : `Complete ${b.benefit.description}`}
            </button>
            <button
              type="button"
              onClick={() => onPartialCompletionChange?.(b.id, 40, false)}
            >
              {`Partial ${b.benefit.description}`}
            </button>
            <button type="button" onClick={() => onTrackingModeChange?.(b.id, 'TRACK', 'AUTO_CLAIM')}>Auto claim</button>
            <button type="button" onClick={() => onTrackingModeChange?.(b.id, 'TRACK', 'IGNORE')}>Ignore</button>
          </div>
        ))}
      </div>
    );
  },
}));

const defaultProps = {
  upcomingBenefits: [] as DisplayBenefitStatus[],
  completedBenefits: [] as DisplayBenefitStatus[],
  scheduledBenefits: [] as DisplayBenefitStatus[],
  totalUnusedValue: 0,
  totalUsedValue: 0,
  totalAnnualFees: 0,
};

function benefitStatus(
  id: string,
  description: string,
  frequency: 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
  cardOverride: Partial<NonNullable<DisplayBenefitStatus['benefit']['creditCard']>> = {},
): DisplayBenefitStatus {
  return {
    id,
    benefitId: `benefit-${id}`,
    userId: 'user-1',
    cycleStartDate: new Date('2026-04-01T00:00:00.000Z'),
    cycleEndDate: new Date('2026-04-30T00:00:00.000Z'),
    isCompleted: false,
    completedAt: null,
    isNotUsable: false,
    usedAmount: 0,
    createdAt: new Date('2026-04-01T00:00:00.000Z'),
    updatedAt: new Date('2026-04-01T00:00:00.000Z'),
    orderIndex: null,
    occurrenceIndex: 0,
    benefit: {
      id: `benefit-${id}`,
      category: 'Travel',
      description,
      percentage: 0,
      maxAmount: 100,
      startDate: new Date('2026-04-01T00:00:00.000Z'),
      endDate: null,
      frequency,
      creditCardId: 'card-1',
      userId: null,
      createdAt: new Date('2026-04-01T00:00:00.000Z'),
      updatedAt: new Date('2026-04-01T00:00:00.000Z'),
      cycleAlignment: 'CARD_ANNIVERSARY',
      fixedCycleDurationMonths: null,
      fixedCycleStartMonth: null,
      occurrencesInCycle: 1,
      productKey: null,
      creditFamilyKey: null,
      periodKey: null,
      creditCard: {
        id: 'card-1',
        name: 'Test Travel Card',
        issuer: 'Test Bank',
        cardNumber: null,
        expiryDate: null,
        openedDate: null,
        userId: 'user-1',
        createdAt: new Date('2026-04-01T00:00:00.000Z'),
        updatedAt: new Date('2026-04-01T00:00:00.000Z'),
        lastFourDigits: null,
        nickname: null,
        lifecycleStatus: 'ACTIVE',
        closedDate: null,
        annualFeeAmount: null,
        annualFeeDueDate: null,
        signupBonusDeadline: null,
        spendDeadline: null,
        productChangedFrom: null,
        productChangedTo: null,
        lifecycleNotes: null,
        productKey: null,
        displayName: 'Test Travel Card',
        ...cardOverride,
      },
    },
    usageWaySlug: null,
    isCustomBenefit: false,
  };
}

describe('BenefitsDisplayClient', () => {
  it('renders tabs for Upcoming and Claimed without the deprecated Not Usable tab', () => {
    render(<BenefitsDisplayClient {...defaultProps} />);

    expect(screen.getByRole('button', { name: /Upcoming/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Claimed/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Not Usable/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ignored \(0\)/i })).toBeInTheDocument();
  });

  it('shows ignored benefits in the Ignored tab', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        ignoredBenefits={[{ ...benefitStatus('ignored', 'Ignored dining credit', 'MONTHLY'), trackingMode: 'IGNORE' }]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Ignored \(1\)/i }));
    expect(screen.getByText('Ignored dining credit')).toBeInTheDocument();
  });

  it('renders summary widgets with value totals', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        totalUnusedValue={100}
        totalUsedValue={50}
        totalAnnualFees={95}
      />
    );

    expect(screen.getByText('Claimed YTD')).toBeInTheDocument();
    expect(screen.getByText('Remaining')).toBeInTheDocument();
    expect(screen.getByText('Annual Fees')).toBeInTheDocument();
    expect(screen.getByText('Net ROI')).toBeInTheDocument();
    expect(screen.queryByText('Not Usable')).not.toBeInTheDocument();
    expect(screen.getByText(/\$50\.00 claimed vs \$95\.00 fees/)).toBeInTheDocument();
  });

  it('shows empty state when no upcoming benefits', () => {
    render(<BenefitsDisplayClient {...defaultProps} cardCount={1} />);

    expect(
      screen.getByText(/You don't have any upcoming benefits|Add some credit cards to get started/i)
    ).toBeInTheDocument();
  });

  it('shows first-card onboarding when the user has no cards', () => {
    render(<BenefitsDisplayClient {...defaultProps} />);

    expect(screen.getByRole('heading', { name: 'Add your first card' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add your first card' })).toHaveAttribute('href', '/cards/new');
  });

  it('renders view mode toggle (Group by Category / Group by Card)', () => {
    render(<BenefitsDisplayClient {...defaultProps} />);

    expect(screen.getByRole('button', { name: /Group by Category/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Group by Card/i })).toBeInTheDocument();
  });

  it('offers benefit sorting controls for daily prioritization', () => {
    render(<BenefitsDisplayClient {...defaultProps} />);

    expect(screen.getByLabelText('Sort benefits')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Expires soon' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Highest value' })).toBeInTheDocument();
  });

  it('offers frequency and free-night filters', () => {
    render(<BenefitsDisplayClient {...defaultProps} />);

    expect(screen.getByLabelText('Filter by frequency')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Quarterly' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Free Night \/ Cert/i })).toBeInTheDocument();
  });

  it('filters displayed benefits by frequency and free-night status', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        upcomingBenefits={[
          benefitStatus('monthly', 'Monthly dining credit', 'MONTHLY'),
          benefitStatus('quarterly', 'Quarterly Hilton credit', 'QUARTERLY'),
          benefitStatus('yearly-fn', 'Annual Free Night Award', 'YEARLY'),
        ]}
      />
    );

    fireEvent.change(screen.getByLabelText('Filter by frequency'), {
      target: { value: 'YEARLY' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Free Night \/ Cert/i }));

    expect(screen.getByText('Annual Free Night Award')).toBeInTheDocument();
    expect(screen.queryByText('Monthly dining credit')).not.toBeInTheDocument();
    expect(screen.queryByText('Quarterly Hilton credit')).not.toBeInTheDocument();
  });

  it('filters duplicate cards by per-card display identity', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        upcomingBenefits={[
          benefitStatus('aspire-1', 'Q2 airline credit - card one', 'QUARTERLY', {
            id: 'card-aspire-1',
            name: 'Hilton Honors American Express Aspire Card',
            displayName: 'Aspire P1',
            nickname: 'Aspire P1',
            lastFourDigits: '12345',
          }),
          benefitStatus('aspire-2', 'Q2 airline credit - card two', 'QUARTERLY', {
            id: 'card-aspire-2',
            name: 'Hilton Honors American Express Aspire Card',
            displayName: 'Aspire P2',
            nickname: 'Aspire P2',
            lastFourDigits: '67890',
          }),
        ]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Filters/i }));
    fireEvent.change(screen.getByLabelText('Card'), {
      target: { value: 'card-aspire-2' },
    });

    expect(screen.getByText('Q2 airline credit - card two')).toBeInTheDocument();
    expect(screen.queryByText('Q2 airline credit - card one')).not.toBeInTheDocument();
  });

  it('keeps same-name card instances in separate card groups', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        upcomingBenefits={[
          benefitStatus('duplicate-2', 'Dining credit - second physical card', 'MONTHLY', {
            id: 'card-duplicate-2',
            name: 'American Express Gold Card',
            displayName: 'American Express Gold Card',
          }),
          benefitStatus('duplicate-1', 'Dining credit - first physical card', 'MONTHLY', {
            id: 'card-duplicate-1',
            name: 'American Express Gold Card',
            displayName: 'American Express Gold Card',
          }),
        ]}
      />
    );

    const groups = screen.getAllByTestId('category-group');
    expect(groups).toHaveLength(2);
    expect(screen.getAllByText('American Express Gold Card')).toHaveLength(2);
    expect(groups[0]).toHaveTextContent('Dining credit - first physical card');
    expect(groups[1]).toHaveTextContent('Dining credit - second physical card');
  });

  it('keeps card groups alphabetized across completion and restoration', () => {
    const alphaPrimary = benefitStatus('alpha-primary', 'Alpha primary benefit', 'MONTHLY', {
      id: 'card-alpha',
      name: 'Alpha Card',
      displayName: 'Alpha Card',
    });
    const alphaRemaining = benefitStatus('alpha-remaining', 'Alpha remaining benefit', 'MONTHLY', {
      id: 'card-alpha',
      name: 'Alpha Card',
      displayName: 'Alpha Card',
    });
    alphaRemaining.benefit.maxAmount = 25;

    const customBenefit = benefitStatus('custom', 'Custom benefit', 'MONTHLY');
    customBenefit.benefit.creditCardId = null;
    customBenefit.benefit.creditCard = null;
    customBenefit.isCustomBenefit = true;

    render(
      <BenefitsDisplayClient
        {...defaultProps}
        upcomingBenefits={[
          benefitStatus('bravo', 'Bravo benefit', 'MONTHLY', {
            id: 'card-bravo',
            name: 'Bravo Card',
            displayName: 'Bravo Card',
          }),
          alphaPrimary,
          alphaRemaining,
          customBenefit,
        ]}
        totalUnusedValue={325}
      />
    );

    const groupLabels = () => screen.getAllByTestId('category-group').map((group) => (
      within(group).getByRole('heading').textContent
    ));

    expect(groupLabels()).toEqual([CUSTOM_BENEFITS_CARD_NAME, 'Alpha Card', 'Bravo Card']);

    fireEvent.click(screen.getByRole('button', { name: 'Complete Alpha primary benefit' }));

    expect(groupLabels()).toEqual([CUSTOM_BENEFITS_CARD_NAME, 'Alpha Card', 'Bravo Card']);

    fireEvent.click(screen.getByRole('button', { name: /Claimed \(1\)/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore Alpha primary benefit' }));
    fireEvent.click(screen.getByRole('button', { name: /Upcoming \(4\)/i }));

    expect(groupLabels()).toEqual([CUSTOM_BENEFITS_CARD_NAME, 'Alpha Card', 'Bravo Card']);
    expect(screen.getByRole('button', { name: 'Complete Alpha primary benefit' })).toBeInTheDocument();
  });

  it('moves an open benefit to Claimed when AUTO_CLAIM is selected', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        upcomingBenefits={[benefitStatus('auto', 'Auto claim me', 'MONTHLY')]}
        totalUnusedValue={100}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Auto claim' }));

    expect(screen.getByRole('button', { name: /Claimed \(1\)/i })).toBeInTheDocument();
    expect(screen.getByText('Claimed YTD')).toBeInTheDocument();
    expect(screen.getAllByText('$100.00').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Upcoming \(0\)/i })).toBeInTheDocument();
  });

  it('removes an ignored benefit from the dashboard and totals', () => {
    render(
      <BenefitsDisplayClient
        {...defaultProps}
        upcomingBenefits={[benefitStatus('ignore', 'Ignore me', 'MONTHLY')]}
        totalUnusedValue={100}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ignore' }));

    expect(screen.queryByText('Ignore me')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upcoming \(0\)/i })).toBeInTheDocument();
    expect(screen.getByText('Remaining')).toBeInTheDocument();
    expect(screen.getAllByText('$0.00').length).toBeGreaterThan(0);
  });

  it('does not double-count partial completion totals under React.StrictMode', () => {
    render(
      <React.StrictMode>
        <BenefitsDisplayClient
          {...defaultProps}
          upcomingBenefits={[benefitStatus('partial-1', 'Airline Fee Credit', 'YEARLY')]}
          totalUnusedValue={100}
          totalUsedValue={0}
        />
      </React.StrictMode>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Partial Airline Fee Credit' }));

    expect(screen.getByText('$60.00')).toBeInTheDocument();
    expect(screen.getByText(/\$40\.00 claimed vs \$0\.00 fees/)).toBeInTheDocument();
  });

  it('restoring an ignored benefit directly to AUTO_CLAIM adds claimed value without subtracting Remaining', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const pastDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const ignored = {
      ...benefitStatus('ignored-auto', 'Ignored monthly perk', 'MONTHLY'),
      cycleStartDate: pastDate,
      cycleEndDate: futureDate,
      trackingMode: 'IGNORE' as const,
    };

    render(
      <BenefitsDisplayClient
        {...defaultProps}
        ignoredBenefits={[ignored]}
        totalUnusedValue={200}
        totalUsedValue={50}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Ignored \(1\)/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Auto claim' }));

    expect(screen.getByText('$200.00')).toBeInTheDocument();
    expect(screen.getByText('$150.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Claimed \(1\)/i })).toBeInTheDocument();
  });
});
