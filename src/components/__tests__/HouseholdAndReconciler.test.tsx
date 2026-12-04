// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BenefitsDisplayClient from '../BenefitsDisplayClient';
import YearEndRescueClient from '@/app/expiring/YearEndRescueClient';
import { buildYearEndRescue } from '@/lib/year-end-rescue';
import { RESCUE_STORAGE_KEY } from '@/lib/year-end-rescue-export';
import { getPublicStaticCards } from '@/lib/static-catalog';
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

describe('Household Multi-Player Dashboard + Statement Reconciler Drawer + Year-End Rescue UI', () => {
  const staticCards = getPublicStaticCards();
  const rescue = buildYearEndRescue(staticCards, 2026);
  const pickerCards = staticCards.map((c) => ({
    catalogKey: c.catalogKey,
    name: c.name,
    issuer: c.issuer,
    imageUrl: c.imageUrl,
  }));

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/expiring');
  });

  it('isolates P1 and P2 benefits, KPI totals, and Dec 31 Rescue banner without mixing credits', () => {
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

    expect(screen.getByRole('heading', { name: '$250 closes on Dec 31' })).toBeInTheDocument();
    expect(screen.getByText('P1 Saks Credit')).toBeInTheDocument();
    expect(screen.getByText('P2 Hilton Resort Credit')).toBeInTheDocument();

    const playerBar = screen.getByRole('group', { name: 'Filter by cardholder' });
    fireEvent.click(within(playerBar).getByRole('button', { name: /P2/ }));

    expect(screen.getByRole('heading', { name: '$200 closes on Dec 31 for P2' })).toBeInTheDocument();
    expect(screen.getByText('P2 Hilton Resort Credit')).toBeInTheDocument();
    expect(screen.queryByText('P1 Saks Credit')).not.toBeInTheDocument();
    expect(screen.getByText(/\$0\.00 claimed vs \$550\.00 fees/)).toBeInTheDocument();

    fireEvent.click(within(playerBar).getByRole('button', { name: /P1/ }));
    expect(screen.getByRole('heading', { name: '$50 closes on Dec 31 for P1' })).toBeInTheDocument();
    expect(screen.getByText('P1 Saks Credit')).toBeInTheDocument();
    expect(screen.queryByText('P2 Hilton Resort Credit')).not.toBeInTheDocument();
  });

  it('scans statement text in StatementReconcilerDrawer, 1-click claims matched benefits, and restores trigger focus on close', async () => {
    const p1Saks = makeDisplayStatus(
      'status-p1-saks',
      '$50 Saks Fifth Avenue Credit (Jul-Dec)',
      50,
      'P1',
      'card-p1',
      'American Express Platinum Card',
      695
    );
    const p1Hotel = makeDisplayStatus(
      'status-p1-hotel',
      '$300 Semi-Annual Hotel Credit (FHR/THC prepaid bookings - Jul-Dec)',
      300,
      'P1',
      'card-p1',
      'American Express Platinum Card',
      695
    );

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          metadata: {
            sourceFormat: 'text',
            fileName: null,
            detectedCardDigits: '71005',
            detectedIssuer: 'American Express',
            detectedCardProduct: 'American Express Platinum Card',
            statementPeriodStart: '2026-12-01',
            statementPeriodEnd: '2026-12-31',
            totalRowsScanned: 2,
            creditLinesDetected: 1,
          },
          matchedBenefits: [
            {
              benefitStatusId: 'status-p1-saks',
              benefitDescription: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
              category: 'Shopping',
              maxAmount: 50,
              currentUsedAmount: 0,
              claimableDeltaAmount: 50,
              proposedUsedAmount: 50,
              willComplete: true,
              alreadyClaimed: false,
              cycleStartDate: '2026-07-01T00:00:00.000Z',
              cycleEndDate: '2026-12-31T23:59:59.999Z',
              closesDec31: true,
              card: {
                id: 'card-p1',
                name: 'American Express Platinum Card',
                displayName: 'American Express Platinum Card (P1)',
                issuer: 'American Express',
                lastFourDigits: '71005',
                nickname: null,
                playerLabel: 'P1',
              },
              confidence: 'high',
              matchReason: 'Saks Fifth Avenue credit · exact $50 amount',
              matchedLines: [
                {
                  lineFingerprint: 'fp_saks_50',
                  postedDate: '2026-12-05',
                  description: 'PLATINUM SAKS CREDIT',
                  amount: 50,
                  rawLine: '12/05/2026 PLATINUM SAKS CREDIT -$50.00',
                  cardDigitsHint: '71005',
                  cardMemberHint: null,
                  cardProductHint: null,
                  alreadyReconciled: false,
                },
              ],
            },
          ],
          alreadyClaimedBenefits: [],
          ambiguousCredits: [],
          missingCredits: [
            {
              benefitStatusId: 'status-p1-hotel',
              benefitDescription:
                '$300 Semi-Annual Hotel Credit (FHR/THC prepaid bookings - Jul-Dec)',
              category: 'Travel',
              frequency: 'YEARLY',
              maxAmount: 300,
              currentUsedAmount: 0,
              remainingAmount: 300,
              cycleStartDate: '2026-07-01T00:00:00.000Z',
              cycleEndDate: '2026-12-31T23:59:59.999Z',
              closesDec31: true,
              usageWaySlug: 'amex-fhr-thc-hotel-credit',
              card: {
                id: 'card-p1',
                name: 'American Express Platinum Card',
                displayName: 'American Express Platinum Card (P1)',
                issuer: 'American Express',
                lastFourDigits: '71005',
                nickname: null,
                playerLabel: 'P1',
              },
            },
          ],
          unmatchedLines: [],
          summary: {
            claimableCount: 1,
            claimableTotalAmount: 50,
            alreadyClaimedCount: 0,
            ambiguousCount: 0,
            missingCount: 1,
            missingDec31Count: 1,
            missingDec31Amount: 300,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          updatedCount: 1,
          skippedIdempotentCount: 0,
          totalRecordedAmount: 50,
          updatedStatuses: [
            {
              benefitStatusId: 'status-p1-saks',
              usedAmount: 50,
              isCompleted: true,
              maxAmount: 50,
            },
          ],
        }),
      });

    render(
      <BenefitsDisplayClient
        upcomingBenefits={[p1Saks, p1Hotel]}
        completedBenefits={[]}
        scheduledBenefits={[]}
        totalUnusedValue={350}
        totalUsedValue={0}
        totalAnnualFees={695}
        cardCount={1}
        nowIso="2026-12-10T12:00:00.000Z"
      />
    );

    const triggerBtn = screen.getAllByRole('button', { name: /Reconcile statement/i })[0];
    triggerBtn.focus();
    fireEvent.click(triggerBtn);
    const dialog = screen.getByRole('dialog', { name: /Reconcile statement credits/i });

    fireEvent.change(within(dialog).getByLabelText(/Or paste statement/i), {
      target: { value: '12/05/2026  PLATINUM SAKS CREDIT  -$50.00' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Scan statement' }));

    await waitFor(() => {
      expect(within(dialog).getByText(/Matched statement credits \(1\)/)).toBeInTheDocument();
    });
    expect(within(dialog).getByText(/Still unposted on this statement \(1\)/)).toBeInTheDocument();
    expect(within(dialog).getByText('Closes Dec 31')).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole('button', { name: /Claim 1 matched credit \(\$50\.00\)/i })
    );

    await waitFor(() => {
      expect(within(dialog).getByRole('status')).toHaveTextContent(/Claimed 1 credit/i);
    });

    expect(screen.getByRole('button', { name: /Claimed \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '$300 closes on Dec 31' })).toBeInTheDocument();

    // Closing via Escape restores keyboard focus to the trigger button
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Reconcile statement credits/i })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it('clears uploadedFile when clicking "Try sample lines" and updates ledger state optimistically when claiming ambiguous credits', async () => {
    const p1Saks = makeDisplayStatus(
      'saks-p1',
      '$50 Saks Fifth Avenue Credit (Jul-Dec)',
      50,
      'P1',
      'card-p1',
      'American Express Platinum Card',
      695
    );
    const p2Saks = makeDisplayStatus(
      'saks-p2',
      '$50 Saks Fifth Avenue Credit (Jul-Dec)',
      50,
      'P2',
      'card-p2',
      'American Express Platinum Card',
      695
    );

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          metadata: {
            sourceFormat: 'text',
            fileName: null,
            detectedCardDigits: null,
            detectedIssuer: 'American Express',
            detectedCardProduct: 'American Express Platinum Card',
            statementPeriodStart: '2026-12-01',
            statementPeriodEnd: '2026-12-31',
            totalRowsScanned: 3,
            creditLinesDetected: 1,
          },
          matchedBenefits: [],
          alreadyClaimedBenefits: [],
          ambiguousCredits: [
            {
              line: {
                lineFingerprint: 'fp_amb_saks',
                postedDate: '2026-12-04',
                description: 'PLATINUM SAKS CREDIT',
                amount: 50,
                rawLine: '12/04/2026 PLATINUM SAKS CREDIT -$50.00',
                cardDigitsHint: null,
                cardMemberHint: null,
                cardProductHint: null,
              },
              reason: 'Matches multiple cards in your wallet.',
              candidates: [
                {
                  benefitStatusId: 'saks-p1',
                  benefitDescription: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
                  category: 'Shopping',
                  frequency: 'YEARLY',
                  maxAmount: 50,
                  currentUsedAmount: 0,
                  isCompleted: false,
                  cycleStartDate: '2026-07-01T00:00:00.000Z',
                  cycleEndDate: '2026-12-31T23:59:59.999Z',
                  closesDec31: true,
                  usageWaySlug: 'saks-credit',
                  card: {
                    id: 'card-p1',
                    name: 'American Express Platinum Card',
                    displayName: 'American Express Platinum Card (P1)',
                    issuer: 'American Express',
                    lastFourDigits: '71005',
                    nickname: null,
                    playerLabel: 'P1',
                  },
                },
                {
                  benefitStatusId: 'saks-p2',
                  benefitDescription: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
                  category: 'Shopping',
                  frequency: 'YEARLY',
                  maxAmount: 50,
                  currentUsedAmount: 0,
                  isCompleted: false,
                  cycleStartDate: '2026-07-01T00:00:00.000Z',
                  cycleEndDate: '2026-12-31T23:59:59.999Z',
                  closesDec31: true,
                  usageWaySlug: 'saks-credit',
                  card: {
                    id: 'card-p2',
                    name: 'American Express Platinum Card',
                    displayName: 'American Express Platinum Card (P2)',
                    issuer: 'American Express',
                    lastFourDigits: '82009',
                    nickname: null,
                    playerLabel: 'P2',
                  },
                },
              ],
            },
          ],
          missingCredits: [
            {
              benefitStatusId: 'saks-p1',
              benefitDescription: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
              category: 'Shopping',
              frequency: 'YEARLY',
              maxAmount: 50,
              currentUsedAmount: 0,
              remainingAmount: 50,
              cycleStartDate: '2026-07-01T00:00:00.000Z',
              cycleEndDate: '2026-12-31T23:59:59.999Z',
              closesDec31: true,
              usageWaySlug: 'saks-credit',
              card: {
                id: 'card-p1',
                name: 'American Express Platinum Card',
                displayName: 'American Express Platinum Card (P1)',
                issuer: 'American Express',
                lastFourDigits: '71005',
                nickname: null,
                playerLabel: 'P1',
              },
            },
            {
              benefitStatusId: 'saks-p2',
              benefitDescription: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
              category: 'Shopping',
              frequency: 'YEARLY',
              maxAmount: 50,
              currentUsedAmount: 0,
              remainingAmount: 50,
              cycleStartDate: '2026-07-01T00:00:00.000Z',
              cycleEndDate: '2026-12-31T23:59:59.999Z',
              closesDec31: true,
              usageWaySlug: 'saks-credit',
              card: {
                id: 'card-p2',
                name: 'American Express Platinum Card',
                displayName: 'American Express Platinum Card (P2)',
                issuer: 'American Express',
                lastFourDigits: '82009',
                nickname: null,
                playerLabel: 'P2',
              },
            },
          ],
          unmatchedLines: [],
          summary: {
            claimableCount: 0,
            claimableTotalAmount: 0,
            alreadyClaimedCount: 0,
            ambiguousCount: 1,
            missingCount: 2,
            missingDec31Count: 2,
            missingDec31Amount: 100,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          updatedCount: 1,
          skippedIdempotentCount: 0,
          totalRecordedAmount: 50,
          updatedStatuses: [
            {
              benefitStatusId: 'saks-p2',
              usedAmount: 50,
              isCompleted: true,
              maxAmount: 50,
            },
          ],
        }),
      });

    render(
      <BenefitsDisplayClient
        upcomingBenefits={[p1Saks, p2Saks]}
        completedBenefits={[]}
        scheduledBenefits={[]}
        totalUnusedValue={100}
        totalUsedValue={0}
        totalAnnualFees={1390}
        cardCount={2}
        nowIso="2026-12-10T12:00:00.000Z"
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: /Reconcile statement/i })[0]);
    const dialog = screen.getByRole('dialog', { name: /Reconcile statement credits/i });

    // Attach a file first, then click "Try sample lines" -> must clear file and send JSON text
    const fileInput = dialog.querySelector('#statement-file-upload') as HTMLInputElement;
    const staleFile = new File(['stale'], 'stale-upload.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [staleFile] } });
    expect(within(dialog).getByText('stale-upload.pdf')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Try sample lines' }));
    expect(within(dialog).queryByText('stale-upload.pdf')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(within(dialog).getByText(/Needs card selection \(1\)/)).toBeInTheDocument();
    });
    // Sent JSON preview rather than FormData with stale-upload.pdf
    expect((global.fetch as jest.Mock).mock.calls[0]?.[1]?.headers).toEqual({
      'Content-Type': 'application/json',
    });

    // Resolve ambiguous credit to P2 and apply claim
    fireEvent.change(within(dialog).getByLabelText(/Assign card for PLATINUM SAKS CREDIT/i), {
      target: { value: 'saks-p2' },
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Claim 1 matched credit \(\$50\.00\)/i })
    );

    await waitFor(() => {
      expect(within(dialog).getByRole('status')).toHaveTextContent(/Claimed 1 credit/i);
    });

    // Ambiguous section cleared, Still unposted dropped from 2 ($100) to 1 ($50), Already claimed = 1
    expect(within(dialog).queryByText(/Needs card selection/)).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Still unposted on this statement \(1\)/)).toBeInTheDocument();
    expect(within(dialog).getByText('$50.00 closes Dec 31')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: /already-claimed matches \(1\)/i })
    ).toBeInTheDocument();
  });

  it('tracks P1 and P2 duplicate cards separately on public /expiring Year-End Rescue', () => {
    window.history.replaceState(
      null,
      '',
      '/expiring?cards=american-express-platinum-card&p2=american-express-platinum-card'
    );

    render(
      <YearEndRescueClient
        rescue={rescue}
        cards={pickerCards}
        nowIso="2026-12-10T12:00:00.000Z"
      />
    );

    const playerFilterGroup = screen.getByRole('group', { name: 'Filter by cardholder' });
    expect(within(playerFilterGroup).getByRole('button', { name: /All household/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText('on 2 cards')).toBeInTheDocument();

    fireEvent.click(within(playerFilterGroup).getByRole('button', { name: /^P1/ }));
    expect(screen.getByText('on 1 card')).toBeInTheDocument();
  });

  it('preserves recipient localStorage when opening someone else’s share URL and prevents P2-only share links from leaking P1 cards', () => {
    const recipientSaved = JSON.stringify({
      cards: ['card:american-express-platinum-card'],
      p2: ['card:american-express-gold-card'],
      buffer: 2,
    });
    window.localStorage.setItem(RESCUE_STORAGE_KEY, recipientSaved);

    // Open a P2-only share URL (?p2=csr)
    window.history.replaceState(null, '', '/expiring?p2=csr');

    render(
      <YearEndRescueClient
        rescue={rescue}
        cards={pickerCards}
        nowIso="2026-12-10T12:00:00.000Z"
      />
    );

    // Only P2's CSR is shown; recipient's saved Amex Platinum P1 card did NOT leak in!
    expect(screen.getByText('on 1 card')).toBeInTheDocument();
    expect(screen.queryByText('American Express Platinum Card')).not.toBeInTheDocument();
    expect(screen.getAllByText('Chase Sapphire Reserve').length).toBeGreaterThan(0);

    // Recipient's saved localStorage was NOT clobbered by opening the share link!
    expect(window.localStorage.getItem(RESCUE_STORAGE_KEY)).toBe(recipientSaved);
  });

  it('survives localStorage.setItem QuotaExceededError, auto-resets stranded windowFilter, clears stale icsFeedback, and restores Share modal focus', async () => {
    window.URL.createObjectURL = jest.fn(() => 'blob:test-ics');
    window.URL.revokeObjectURL = jest.fn();
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    let resolveFonts!: () => void;
    Object.defineProperty(document, 'fonts', {
      value: {
        ready: new Promise<void>((r) => {
          resolveFonts = r;
        }),
      },
      configurable: true,
    });

    const setItemSpy = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('QuotaExceededError');
      });

    try {
      render(
        <YearEndRescueClient
          rescue={rescue}
          cards={pickerCards}
          nowIso="2026-12-10T12:00:00.000Z"
        />
      );

      // 1. Toggling a card does not throw when localStorage.setItem throws QuotaExceededError
      fireEvent.click(screen.getByRole('button', { name: /Amex Platinum Card/ }));
      expect(screen.getByRole('heading', { name: 'Your Dec 31 credits' })).toBeInTheDocument();

      // 2. Select "December" window pill, then switch to Citi Strata Elite (0 December credits, >0 Dec 31 credits)
      const windowGroup = screen.getByRole('group', { name: 'Filter by window' });
      fireEvent.click(within(windowGroup).getByRole('button', { name: /December/ }));
      expect(within(windowGroup).getByRole('button', { name: /December/ })).toHaveAttribute(
        'aria-pressed',
        'true'
      );

      // Export .ics and verify status feedback appears, then clears on state change
      fireEvent.click(screen.getByRole('button', { name: 'Export .ics Calendar' }));
      expect(screen.getByRole('status')).toHaveTextContent(/Downloaded \.ics/);

      // Clear Platinum and pick Citi Strata Elite -> stranded "December" window resets to "All" and stale icsFeedback clears
      fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
      fireEvent.click(screen.getByRole('button', { name: /Citi Strata Elite/ }));

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(within(windowGroup).getByRole('button', { name: /^All/ })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      expect(screen.queryByText('Nothing on these cards closes on Dec 31.')).not.toBeInTheDocument();

      // 3. Share modal mounts <canvas>, cancels pending document.fonts.ready on close, and restores focus to trigger
      const shareBtn = screen.getByRole('button', { name: 'Share Rescue Card' });
      shareBtn.focus();
      fireEvent.click(shareBtn);

      const modal = screen.getByRole('dialog', { name: 'Dec 31 Unclaimed Credits' });
      const canvas = within(modal).getByRole('img', {
        name: /Dec 31 Unclaimed Credits summary card/i,
      });
      expect(canvas.tagName).toBe('CANVAS');
      expect(canvas).toHaveAttribute('width', '1200');
      expect(canvas).toHaveAttribute('height', '675');

      fireEvent.click(within(modal).getByRole('button', { name: 'Close share rescue card' }));
      expect(screen.queryByRole('dialog', { name: 'Dec 31 Unclaimed Credits' })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(shareBtn);

      // Resolving document.fonts.ready after modal unmount is a safe no-op
      await act(async () => {
        resolveFonts();
      });
    } finally {
      setItemSpy.mockRestore();
      clickSpy.mockRestore();
    }
  });
});
