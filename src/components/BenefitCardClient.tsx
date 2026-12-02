// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useId, useState, useTransition } from 'react';
import Link from 'next/link';
import { formatDate } from '@/lib/dateUtils';
import {
  toggleBenefitStatusAction,
  deleteCustomBenefitAction,
  addPartialCompletionAction,
  markFullCompletionAction,
  setBenefitTrackingModeAction,
} from '@/app/benefits/actions';
import type { BenefitTrackingMode } from '@/lib/benefit-tracking-modes';
import {
  calculateCompletionPercentage,
  type DisplayBenefitStatus,
} from '@/lib/benefit-dashboard-client';
import { resolveCardPlayerLabel } from '@/lib/household-players';
import SuggestCorrectionLink from '@/components/SuggestCorrectionLink';

const TRACKING_MODE_OPTIONS: ReadonlyArray<{
  mode: BenefitTrackingMode;
  label: string;
  description: string;
}> = [
  {
    mode: 'TRACK',
    label: 'Track every cycle',
    description: 'Confirm this benefit yourself each cycle.',
  },
  {
    mode: 'AUTO_CLAIM',
    label: 'Always claim it for me',
    description: 'Opens each cycle already claimed. Still counts toward ROI.',
  },
  {
    mode: 'IGNORE',
    label: 'Ignore this benefit',
    description: 'Moves it to the Ignored tab and drops it from totals and ROI.',
  },
];

interface BenefitCardClientProps {
  status: DisplayBenefitStatus;
  onStatusChange?: (statusId: string, newIsCompleted: boolean, newUsedAmount?: number) => void;
  onDelete?: (benefitId: string) => void;
  onPartialCompletionChange?: (statusId: string, newUsedAmount: number, isNowComplete: boolean) => void;
  onTrackingModeChange?: (statusId: string, previousMode: BenefitTrackingMode, mode: BenefitTrackingMode) => void;
  isScheduled?: boolean;
  /** Render a read-only card from the dashboard's Ignored tab. */
  isIgnoredView?: boolean;
}

export default function BenefitCardClient({ status, onStatusChange, onDelete, onPartialCompletionChange, onTrackingModeChange, isScheduled = false, isIgnoredView = false }: BenefitCardClientProps) {
  const [isPending, startTransition] = useTransition();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPartialModal, setShowPartialModal] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showTrackingMenu, setShowTrackingMenu] = useState(false);

  const trackingPanelId = useId();
  const propTrackingMode: BenefitTrackingMode = status.trackingMode ?? 'TRACK';
  // Keep the control responsive after a server action succeeds before the
  // parent supplies an updated status object, while falling back to fresh props
  // as soon as status updates.
  const [optimisticTrackingMode, setOptimisticTrackingMode] = useState<{
    forStatus: DisplayBenefitStatus;
    mode: BenefitTrackingMode;
  } | null>(null);
  const trackingMode =
    optimisticTrackingMode?.forStatus === status
      ? optimisticTrackingMode.mode
      : propTrackingMode;
  const trackingModeLabel = TRACKING_MODE_OPTIONS.find((option) => option.mode === trackingMode)?.label ?? 'Track every cycle';

  const handleTrackingModeChange = (mode: BenefitTrackingMode) => {
    if (mode === trackingMode) {
      setShowTrackingMenu(false);
      return;
    }
    const previousMode = trackingMode;
    const formData = new FormData();
    formData.append('benefitStatusId', status.id);
    formData.append('trackingMode', mode);

    startTransition(async () => {
      try {
        setActionError(null);
        await setBenefitTrackingModeAction(formData);
        setOptimisticTrackingMode({ forStatus: status, mode });
        setShowTrackingMenu(false);
        onTrackingModeChange?.(status.id, previousMode, mode);
      } catch (error) {
        console.error('Failed to set benefit tracking mode:', error);
        setActionError(error instanceof Error ? error.message : 'Failed to update tracking mode.');
      }
    });
  };

  const benefitAmount = status.benefit.maxAmount || 0;
  const usedAmount = status.usedAmount ?? 0;
  const remainingAmount = Math.max(0, benefitAmount - usedAmount);
  const completionPercent = calculateCompletionPercentage(usedAmount, benefitAmount);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const newIsCompleted = !status.isCompleted;

    startTransition(async () => {
      try {
        setActionError(null);
        await toggleBenefitStatusAction(formData);
        // Call the callback to update parent state
        onStatusChange?.(status.id, newIsCompleted);
      } catch (error) {
        console.error('Failed to toggle benefit status:', error);
        setActionError(error instanceof Error ? error.message : 'Failed to update benefit status.');
      }
    });
  };

  const handleFullCompletion = async () => {
    const formData = new FormData();
    formData.append('benefitStatusId', status.id);

    startTransition(async () => {
      try {
        setActionError(null);
        const result = await markFullCompletionAction(formData);
        if (result?.success) {
          onStatusChange?.(status.id, true, result.usedAmount);
          return;
        }
        setActionError(result?.error ?? 'Failed to mark benefit as used.');
      } catch (error) {
        console.error('Failed to mark full completion:', error);
        setActionError(error instanceof Error ? error.message : 'Failed to mark benefit as used.');
      }
    });
  };

  const handlePartialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(partialAmount);
    if (isNaN(amount) || amount <= 0) return;

    const formData = new FormData();
    formData.append('benefitStatusId', status.id);
    formData.append('amount', amount.toString());

    startTransition(async () => {
      try {
        setActionError(null);
        const result = await addPartialCompletionAction(formData);
        if (result.success) {
          if (result.isComplete) {
            onStatusChange?.(status.id, true, result.newUsedAmount);
          } else {
            onPartialCompletionChange?.(status.id, result.newUsedAmount, result.isComplete);
          }
          setShowPartialModal(false);
          setPartialAmount('');
          return;
        }
        setActionError('Failed to add used amount.');
      } catch (error) {
        console.error('Failed to add partial completion:', error);
        setActionError(error instanceof Error ? error.message : 'Failed to add used amount.');
      }
    });
  };

  const handleDeleteCustomBenefit = async () => {
    if (!status.isCustomBenefit) return;

    setIsDeleting(true);
    try {
      const formData = new FormData();
      formData.append('benefitId', status.benefit.id);
      await deleteCustomBenefitAction(formData);
      onDelete?.(status.benefit.id);
    } catch (error) {
      console.error('Failed to delete custom benefit:', error);
      setShowDeleteConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const isCompleted = status.isCompleted;
  const isCustomBenefit = status.isCustomBenefit;
  const hasPartialProgress = usedAmount > 0 && !isCompleted;
  const statusLabel = isIgnoredView ? 'Ignored' : isScheduled ? 'Scheduled' : isCompleted ? 'Claimed' : hasPartialProgress ? 'Partially used' : 'Open';

  const card = status.benefit.creditCard;
  const cardPlayerLabel = resolveCardPlayerLabel(card);
  const cardIdentityDetails = card
    ? [
        card.nickname?.trim() ? card.name : null,
        card.lastFourDigits ? `Last ${card.lastFourDigits.length}: ${'*'.repeat(card.lastFourDigits.length)}${card.lastFourDigits}` : null,
      ].filter(Boolean)
    : [];

  return (
    <div className={`group relative overflow-hidden rounded-lg border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
      isScheduled
        ? 'bg-card border-border'
        : isCompleted
          ? 'bg-card border-emerald-200 dark:border-emerald-900/70'
          : 'bg-card border-border hover:bg-accent/35'
    }`}>
            <div className={`absolute top-0 left-0 w-1 h-full ${
        isScheduled ? 'bg-muted-foreground' : isCompleted ? 'bg-emerald-500' : 'bg-amber-500'
      }`} />

      <div className="p-4 sm:p-5">
                <div className="space-y-4">
                    <div className="flex items-start gap-3">
            <div className={`flex-shrink-0 p-2 rounded-lg ${
              isScheduled
                ? 'bg-muted'
                : isCompleted
                  ? 'bg-emerald-50 dark:bg-emerald-950/30'
                  : 'bg-muted'
            }`}>
              {isScheduled ? (
                <svg className="h-5 w-5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              ) : isCompleted ? (
                <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="h-5 w-5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  isScheduled
                    ? 'bg-muted text-muted-foreground ring-1 ring-border'
                    : isCompleted
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-200 dark:ring-emerald-800'
                      : hasPartialProgress
                        ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:ring-amber-800'
                        : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900/60'
                }`}>
                  {statusLabel}
                </span>
                <span className="text-xs font-medium uppercase tracking-normal text-muted-foreground">
                  {status.benefit.category}
                </span>
              </div>
              <h3 className="text-base font-semibold text-gray-950 dark:text-gray-100 group-hover:text-foreground transition-colors leading-snug">
                {status.benefit.description}
                {status.benefit.occurrencesInCycle && status.benefit.occurrencesInCycle > 1 && (
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    ({(status.occurrenceIndex || 0) + 1} of {status.benefit.occurrencesInCycle})
                  </span>
                )}
              </h3>
              {benefitAmount > 0 && (
                <div className="mt-1">
                  <p className={`text-lg sm:text-xl font-semibold tabular-nums ${
                    isCompleted
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : hasPartialProgress
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-muted-foreground'
                  }`}>
                    {hasPartialProgress ? (
                      <span>
                        ${usedAmount.toFixed(2)} <span className="text-sm font-normal text-gray-500">of ${benefitAmount.toFixed(2)}</span>
                      </span>
                    ) : (
                      <span>${benefitAmount.toFixed(2)}</span>
                    )}
                  </p>
                  {hasPartialProgress && (
                    <div className="mt-2 w-full bg-muted rounded-full h-2">
                      <div
                        className="bg-amber-500 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${completionPercent}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Card info - more compact on mobile */}
          <div className="space-y-1.5 sm:pl-11">
            {card ? (
              // Regular credit card benefit
              <>
                <div className="flex flex-wrap items-center gap-y-1 text-sm text-muted-foreground">
                  <svg className="h-4 w-4 mr-2 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                  </svg>
                  <span className="min-w-0 font-medium leading-snug break-words" title={card.displayName}>
                    {card.displayName}
                  </span>
                  {cardPlayerLabel && (
                    <span className="ml-2 inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                      {cardPlayerLabel}
                    </span>
                  )}
                  <span className="mx-2 hidden sm:inline text-border">/</span>
                  <span className="text-muted-foreground hidden sm:inline">{card.issuer}</span>
                </div>
                {cardIdentityDetails.length > 0 && (
                  <div className="flex items-start text-xs text-muted-foreground">
                    <svg className="h-4 w-4 mr-2 text-gray-300 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586l6.257-6.257A6 6 0 1121 9z" />
                    </svg>
                    <span>{cardIdentityDetails.join(' / ')}</span>
                  </div>
                )}
                {/* Show issuer on mobile in a separate line for better readability */}
                <div className="flex items-center text-sm text-muted-foreground sm:hidden">
                  <svg className="h-4 w-4 mr-2 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h4a1 1 0 011 1v5m-6 0V9a1 1 0 011-1h4a1 1 0 011 1v11" />
                  </svg>
                  <span>{card.issuer}</span>
                </div>
              </>
            ) : (
              // Custom/standalone benefit - no credit card
              <div className="flex items-center text-sm text-muted-foreground">
                <svg className="h-4 w-4 mr-2 text-muted-foreground flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                </svg>
                <span className="font-medium text-muted-foreground">Custom Benefit</span>
                <span className="ml-2 px-2 py-0.5 text-xs bg-muted text-muted-foreground rounded-full">
                  Personal
                </span>
              </div>
            )}
            <div className="flex items-center text-sm text-muted-foreground">
              <svg className="h-4 w-4 mr-2 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {isScheduled ? (
                <span>Starts: <span className="font-medium text-muted-foreground">{formatDate(status.cycleStartDate)}</span></span>
              ) : (
                <span>Due: <span className="font-medium">{formatDate(status.cycleEndDate)}</span></span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:pl-11">
            {status.usageWaySlug && (
              <Link
                href={`/benefits/how-to-use/${status.usageWaySlug}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 transition-colors hover:text-amber-900 hover:underline dark:text-amber-300 dark:hover:text-amber-100"
              >
                <svg className="h-3.5 w-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                <span>How to use</span>
              </Link>
            )}
            <SuggestCorrectionLink
              subject={`Correction: ${status.benefit.description}`}
              context={[
                `Benefit: ${status.benefit.description}`,
                `Category: ${status.benefit.category}`,
                card ? `Card: ${card.displayName} (${card.name}, ${card.issuer})` : 'Card: Custom benefit',
              ].join('\n')}
              label="Suggest benefit fix"
              className="text-xs"
            />
          </div>

          {actionError && (
            <div className="sm:pl-11">
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200" role="alert">
                {actionError}
              </div>
            </div>
          )}

          {/* Action buttons - full width on mobile, fixed width on larger screens */}
          <div className="sm:pl-11">
            <div className="flex flex-col sm:flex-row gap-2">
              {/* Completion buttons - hide for scheduled benefits */}
              {!isIgnoredView && !isScheduled && trackingMode !== 'AUTO_CLAIM' && (
                <>
                  {isCompleted ? (
                    // For completed benefits, show "Mark Pending" to undo
                    <form onSubmit={handleSubmit}>
                      <input type="hidden" name="benefitStatusId" value={status.id} />
                      <input type="hidden" name="isCompleted" value={status.isCompleted.toString()} />
                      <button
                        type="submit"
                        disabled={isPending}
                        className={`w-full sm:w-auto relative px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 focus:ring-amber-500 dark:bg-amber-900/20 dark:hover:bg-amber-900/30 dark:text-amber-200 dark:border-amber-800 ${isPending ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {isPending ? (
                          <div className="flex items-center justify-center">
                            <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Updating...
                          </div>
                        ) : (
                          <div className="flex items-center justify-center">
                            <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                            Mark Pending
                          </div>
                        )}
                      </button>
                    </form>
                  ) : (
                    // For upcoming benefits with maxAmount, show split buttons
                    <>
                      <button
                        type="button"
                        onClick={handleFullCompletion}
                        disabled={isPending}
                        className={`w-full sm:w-auto relative px-4 py-2 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm focus:ring-green-500 ${isPending ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {isPending ? (
                          <div className="flex items-center justify-center">
                            <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Updating...
                          </div>
                        ) : (
                          <div className="flex items-center justify-center">
                            <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            Mark Complete
                          </div>
                        )}
                      </button>
                      {benefitAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowPartialModal(true)}
                          disabled={isPending}
                          className={`w-full sm:w-auto relative px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 focus:ring-amber-500 dark:bg-gray-800 dark:hover:bg-gray-700 dark:text-gray-200 dark:border-gray-600 ${isPending ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          <div className="flex items-center justify-center">
                            <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                            </svg>
                            Add Amount
                          </div>
                        </button>
                      )}
                    </>
                  )}
                </>
              )}

              {/* Cycle-independent tracking choice for benefits the user does
                  not want to confirm again every cycle. Available on scheduled
                  cards too: the preference stores immediately and status rows
                  are only ever touched once their cycle opens. */}
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowTrackingMenu((open) => !open)}
                aria-expanded={showTrackingMenu}
                aria-controls={trackingPanelId}
                aria-label={`Tracking mode: ${trackingModeLabel}. ${showTrackingMenu ? 'Close' : 'Choose'} tracking mode`}
                className={`w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                  showTrackingMenu || trackingMode !== 'TRACK'
                    ? 'border-blue-400 bg-blue-50 text-blue-950 shadow-sm dark:border-blue-600 dark:bg-blue-950/40 dark:text-blue-100'
                    : 'border-border bg-card text-foreground hover:bg-accent'
                } ${isPending ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <div className="flex items-center justify-center">
                  <svg aria-hidden="true" className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <span>Tracking: {trackingModeLabel}</span>
                  <svg
                    aria-hidden="true"
                    className={`h-3 w-3 ml-1 transition-transform ${showTrackingMenu ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </button>

              {/* Delete button - only show for custom benefits */}
              {isCustomBenefit && !isIgnoredView && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={isPending || isDeleting}
                  className="w-full sm:w-auto relative px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 focus:ring-red-500 dark:bg-red-900/20 dark:hover:bg-red-900/30 dark:text-red-200 dark:border-red-800"
                >
                  <div className="flex items-center justify-center">
                    <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Delete
                  </div>
                </button>
              )}
            </div>

            {/* Expands inline rather than overlaying: the card root is
                overflow-hidden for its rounded corners and status bar, which
                would clip an absolutely positioned menu. */}
            {showTrackingMenu && (
              <div
                id={trackingPanelId}
                className="mt-2 rounded-lg border border-border bg-background/60 p-2"
              >
                <p className="px-2 pb-1 pt-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  How should this benefit be tracked?
                </p>
                <div className="flex flex-col gap-1">
                  {TRACKING_MODE_OPTIONS.map((option) => {
                    const isActive = option.mode === trackingMode;
                    return (
                      <button
                        key={option.mode}
                        type="button"
                        disabled={isPending}
                        aria-pressed={isActive}
                        onClick={() => handleTrackingModeChange(option.mode)}
                        className={`w-full rounded-md border px-3 py-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-ring ${
                          isActive
                            ? 'border-blue-400 bg-blue-50 shadow-sm dark:border-blue-600 dark:bg-blue-950/40'
                            : 'border-transparent hover:bg-accent'
                        } ${isPending ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                          <span className="flex items-center">
                            <span
                              aria-hidden="true"
                              className={`mr-2 flex h-4 w-4 items-center justify-center rounded-full border ${
                                isActive
                                  ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-blue-950'
                                  : 'border-muted-foreground/50'
                              }`}
                            >
                              {isActive && (
                                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                              )}
                            </span>
                            {option.label}
                          </span>
                          {isActive && (
                            <span className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{option.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="rounded-xl border border-border bg-card shadow-xl shadow-black/10 max-w-md w-full p-6">
            <div className="flex items-center mb-4">
              <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-full mr-3">
                <svg className="h-6 w-6 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-foreground">Delete Custom Benefit</h3>
            </div>
            <p className="text-muted-foreground mb-6">
              Are you sure you want to delete <strong>&quot;{status.benefit.description}&quot;</strong>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="px-4 py-2 text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCustomBenefit}
                disabled={isDeleting}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors flex items-center"
              >
                {isDeleting ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Deleting...
                  </>
                ) : (
                  'Delete'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Partial Amount Modal */}
      {showPartialModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="rounded-xl border border-border bg-card shadow-xl shadow-black/10 max-w-md w-full p-6">
            <div className="flex items-center mb-4">
              <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-full mr-3">
                <svg className="h-6 w-6 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-foreground">Add Partial Amount</h3>
            </div>

            <div className="mb-4">
              <p className="text-sm text-muted-foreground mb-2">
                {status.benefit.description}
              </p>
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>Used: ${usedAmount.toFixed(2)}</span>
                <span>Remaining: ${remainingAmount.toFixed(2)}</span>
              </div>
              {/* Progress bar */}
              <div className="mt-2 w-full bg-muted rounded-full h-2">
                <div
                  className="bg-amber-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${completionPercent}%` }}
                />
              </div>
            </div>

            <form onSubmit={handlePartialSubmit}>
              <div className="mb-4">
                <label htmlFor="partialAmount" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Amount to add
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                  <input
                    type="number"
                    id="partialAmount"
                    value={partialAmount}
                    onChange={(e) => setPartialAmount(e.target.value)}
                    placeholder={remainingAmount.toFixed(2)}
                    step="0.01"
                    min="0.01"
                    max={remainingAmount}
                    className="w-full pl-7 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 dark:bg-gray-700 dark:text-white"
                    autoFocus
                  />
                </div>
                {parseFloat(partialAmount) > remainingAmount && (
                  <p className="mt-1 text-sm text-red-500">
                    Amount exceeds remaining balance of ${remainingAmount.toFixed(2)}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowPartialModal(false);
                    setPartialAmount('');
                  }}
                  disabled={isPending}
                  className="px-4 py-2 text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !partialAmount || parseFloat(partialAmount) <= 0 || parseFloat(partialAmount) > remainingAmount}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition-colors flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPending ? (
                    <>
                      <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Adding...
                    </>
                  ) : (
                    'Add Amount'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
