// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CategoryBenefitsGroup from '../CategoryBenefitsGroup';
import { batchCompleteBenefitsByCategoryAction } from '@/app/benefits/actions';
import type { DisplayBenefitStatus } from '@/lib/benefit-dashboard-client';

jest.mock('@/app/benefits/actions', () => ({
  batchCompleteBenefitsByCategoryAction: jest.fn().mockResolvedValue({ success: true, updatedCount: 1 }),
  toggleBenefitStatusAction: jest.fn().mockResolvedValue(undefined),
  deleteCustomBenefitAction: jest.fn().mockResolvedValue({ success: true }),
  addPartialCompletionAction: jest.fn().mockResolvedValue({ success: true, isComplete: false, newUsedAmount: 10 }),
  markFullCompletionAction: jest.fn().mockResolvedValue({ success: true, usedAmount: 10 }),
  setBenefitTrackingModeAction: jest.fn().mockResolvedValue(undefined),
}));

function makeStatus(id: string, category: string, description: string): DisplayBenefitStatus {
  return {
    id,
    userId: 'user-1',
    benefitId: `b-${id}`,
    cycleStartDate: new Date('2026-12-01T00:00:00Z'),
    cycleEndDate: new Date('2026-12-31T00:00:00Z'),
    isCompleted: false,
    isNotUsable: false,
    completedAt: null,
    usedAmount: 0,
    orderIndex: 0,
    occurrenceIndex: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    isCustomBenefit: false,
    benefit: {
      id: `b-${id}`,
      creditCardId: 'card-1',
      category,
      description,
      percentage: 0,
      maxAmount: 50,
      frequency: 'MONTHLY',
      cycleAlignment: null,
      fixedCycleStartMonth: null,
      fixedCycleDurationMonths: null,
      occurrencesInCycle: 1,
      startDate: new Date(),
      endDate: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      creditCard: {
        id: 'card-1',
        name: 'American Express Platinum Card',
        displayName: 'American Express Platinum Card',
        issuer: 'American Express',
        openedDate: new Date(),
        userId: 'user-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  } as unknown as DisplayBenefitStatus;
}

describe('CategoryBenefitsGroup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('batches Complete All by each benefit real category when grouped by Card', async () => {
    const onStatusChange = jest.fn();
    render(
      <CategoryBenefitsGroup
        category="American Express Platinum Card"
        iconCategory="credit_card"
        benefits={[
          makeStatus('st-travel', 'Travel', '$200 Airline Fee Credit'),
          makeStatus('st-shopping', 'Shopping', '$50 Saks Fifth Avenue Credit'),
        ]}
        onStatusChange={onStatusChange}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Complete All \(2\)/i }));

    await waitFor(() => {
      expect(batchCompleteBenefitsByCategoryAction).toHaveBeenCalledWith('Travel', ['st-travel']);
      expect(batchCompleteBenefitsByCategoryAction).toHaveBeenCalledWith('Shopping', ['st-shopping']);
      expect(onStatusChange).toHaveBeenCalledWith('st-travel', true);
      expect(onStatusChange).toHaveBeenCalledWith('st-shopping', true);
    });
  });
});
