// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useId, useState, useTransition } from 'react';
import {
  ArrowPathIcon,
  CheckIcon,
  ChevronDownIcon,
  Cog6ToothIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { formatDate } from '@perks-reminder/core';
import {
  toggleBenefitStatusAction,
  deleteCustomBenefitAction,
  addPartialCompletionAction,
  markFullCompletionAction,
  setBenefitTrackingModeAction,
} from '@/app/benefits/actions';
import type { BenefitTrackingMode } from '@perks-reminder/core';
import {
  calculateCompletionPercentage,
  type DisplayBenefitStatus,
} from '@/lib/benefit-dashboard-client';
import { resolveCardPlayerLabel } from '@perks-reminder/core';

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

function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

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

export default function BenefitCardClient({
  status,
  onStatusChange,
  onDelete,
  onPartialCompletionChange,
  onTrackingModeChange,
  isScheduled = false,
  isIgnoredView = false,
}: BenefitCardClientProps) {
  const [isPending, startTransition] = useTransition();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPartialModal, setShowPartialModal] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showTrackingMenu, setShowTrackingMenu] = useState(false);

  const trackingPanelId = useId();
  const deleteTitleId = useId();
  const partialTitleId = useId();
  const partialInputId = useId();

  useEffect(() => {
    if (!showDeleteConfirm && !showPartialModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (showDeleteConfirm && !isDeleting) {
        setShowDeleteConfirm(false);
      }
      if (showPartialModal && !isPending) {
        setShowPartialModal(false);
        setPartialAmount('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDeleteConfirm, showPartialModal, isDeleting, isPending]);
  const propTrackingMode: BenefitTrackingMode = status.trackingMode ?? 'TRACK';
  const [optimisticTrackingMode, setOptimisticTrackingMode] = useState<{
    forStatus: DisplayBenefitStatus;
    mode: BenefitTrackingMode;
  } | null>(null);
  const trackingMode =
    optimisticTrackingMode?.forStatus === status
      ? optimisticTrackingMode.mode
      : propTrackingMode;
  const trackingModeLabel =
    TRACKING_MODE_OPTIONS.find((option) => option.mode === trackingMode)?.label ?? 'Track every cycle';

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
          onPartialCompletionChange?.(status.id, result.newUsedAmount ?? 0, result.isComplete ?? false);
          setShowPartialModal(false);
          setPartialAmount('');
          return;
        }
        setActionError('Failed to add partial amount.');
      } catch (error) {
        console.error('Failed to add partial completion:', error);
        setActionError(error instanceof Error ? error.message : 'Failed to add partial amount.');
      }
    });
  };

  const handleDeleteCustomBenefit = async () => {
    if (!status.benefit.id) return;
    setIsDeleting(true);
    const formData = new FormData();
    formData.append('benefitId', status.benefit.id);

    try {
      const result = await deleteCustomBenefitAction(formData);
      if (result.success) {
        setShowDeleteConfirm(false);
        onDelete?.(status.benefit.id);
      } else {
        setActionError('Failed to delete custom benefit.');
      }
    } catch (error) {
      console.error('Failed to delete custom benefit:', error);
      setActionError('Failed to delete custom benefit.');
    } finally {
      setIsDeleting(false);
    }
  };

  const isCompleted = status.isCompleted;
  const isCustomBenefit = status.isCustomBenefit ?? !status.benefit.creditCard;
  const hasPartialProgress = !isCompleted && usedAmount > 0 && benefitAmount > 0;
  const statusLabel = isIgnoredView
    ? 'Ignored'
    : isScheduled
      ? 'Scheduled'
      : isCompleted
        ? trackingMode === 'AUTO_CLAIM'
          ? 'Auto-claimed'
          : 'Claimed'
        : hasPartialProgress
          ? 'Partial'
          : 'Open';

  const card = status.benefit.creditCard;
  const cardPlayerLabel = resolveCardPlayerLabel(card);
  const displayNameLower = card?.displayName?.toLowerCase() ?? '';
  const showPlayerBadge = Boolean(
    cardPlayerLabel &&
      !displayNameLower.includes(`(${cardPlayerLabel.toLowerCase()})`) &&
      !displayNameLower.includes(`[${cardPlayerLabel.toLowerCase()}]`)
  );
  const cardIdentityDetails = card
    ? [
        card.nickname?.trim() && !displayNameLower.includes(card.name.toLowerCase()) ? card.name : null,
        card.lastFourDigits && !card.displayName?.includes(card.lastFourDigits)
          ? `••••${card.lastFourDigits}`
          : null,
      ].filter(Boolean)
    : [];

  return (
    <div className="px-4 py-3.5 transition-colors hover:bg-secondary/45 sm:px-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isScheduled || isIgnoredView
                  ? 'bg-secondary text-muted-foreground'
                  : isCompleted
                    ? 'bg-visa-wash text-visa'
                    : hasPartialProgress
                      ? 'bg-foil-wash text-foil'
                      : 'bg-secondary text-foreground'
              }`}
            >
              {statusLabel}
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {status.benefit.category}
            </span>
            <span className="text-border" aria-hidden="true">·</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {isScheduled
                ? `Starts ${formatDate(status.cycleStartDate)}`
                : `Due ${formatDate(status.cycleEndDate)}`}
            </span>
          </div>

          <h3 className="mt-1.5 text-sm font-semibold leading-snug text-foreground sm:text-[0.9375rem]">
            {status.benefit.description}
            {status.benefit.occurrencesInCycle && status.benefit.occurrencesInCycle > 1 && (
              <span className="ml-1.5 text-xs font-normal tabular-nums text-muted-foreground">
                ({(status.occurrenceIndex || 0) + 1} of {status.benefit.occurrencesInCycle})
              </span>
            )}
          </h3>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            {card ? (
              <>
                <span className="font-medium text-foreground/85" title={card.displayName}>
                  {card.displayName}
                </span>
                {showPlayerBadge && cardPlayerLabel && (
                  <span className="inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                    {cardPlayerLabel}
                  </span>
                )}
                {cardIdentityDetails.length > 0 && (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {cardIdentityDetails.join(' · ')}
                  </span>
                )}
              </>
            ) : (
              <span className="font-medium text-foreground">Custom Benefit</span>
            )}
          </div>

          {hasPartialProgress && (
            <div className="mt-2.5 max-w-xs">
              <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
                <span>{formatMoney(usedAmount)} used</span>
                <span>{formatMoney(remainingAmount)} left</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-brand transition-all duration-200"
                  style={{ width: `${completionPercent}%` }}
                />
              </div>
            </div>
          )}

          {actionError && (
            <div
              className="mt-2.5 rounded-xl border border-stamp/20 bg-stamp-wash px-3 py-2 text-xs text-stamp-text"
              role="alert"
            >
              {actionError}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:shrink-0 lg:justify-end">
          {benefitAmount > 0 && (
            <div className="text-left sm:mr-2 sm:text-right">
              <p
                className={`text-sm font-semibold tabular-nums sm:text-base ${
                  isCompleted ? 'text-visa' : 'text-foreground'
                }`}
              >
                {hasPartialProgress ? formatMoney(remainingAmount) : formatMoney(benefitAmount)}
              </p>
              {hasPartialProgress && (
                <p className="text-xs tabular-nums text-muted-foreground">
                  of {formatMoney(benefitAmount)}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {!isIgnoredView && !isScheduled && trackingMode !== 'AUTO_CLAIM' && (
              <>
                {isCompleted ? (
                  <form onSubmit={handleSubmit}>
                    <input type="hidden" name="benefitStatusId" value={status.id} />
                    <input type="hidden" name="isCompleted" value={status.isCompleted.toString()} />
                    <button
                      type="submit"
                      disabled={isPending}
                      className="btn-secondary !min-h-8 !gap-1.5 !px-3 !py-1 !text-xs"
                    >
                      <ArrowPathIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {isPending ? 'Updating...' : 'Mark Pending'}
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleFullCompletion}
                      disabled={isPending}
                      className="btn-primary !min-h-8 !gap-1.5 !px-3 !py-1 !text-xs"
                    >
                      <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {isPending ? 'Updating...' : 'Mark Complete'}
                    </button>
                    {benefitAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowPartialModal(true)}
                        disabled={isPending}
                        className="btn-secondary !min-h-8 !gap-1 !px-2.5 !py-1 !text-xs"
                      >
                        <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Add Amount
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            <button
              type="button"
              disabled={isPending}
              onClick={() => setShowTrackingMenu((open) => !open)}
              aria-expanded={showTrackingMenu}
              aria-controls={trackingPanelId}
              aria-label={`Tracking mode: ${trackingModeLabel}. ${showTrackingMenu ? 'Close' : 'Choose'} tracking mode`}
              className={`inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                showTrackingMenu || trackingMode !== 'TRACK'
                  ? 'border-brand/25 bg-brand-wash text-brand-text'
                  : 'border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <Cog6ToothIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {trackingMode === 'TRACK'
                  ? 'Tracking'
                  : trackingMode === 'AUTO_CLAIM'
                    ? 'Auto-claim'
                    : 'Ignore'}
              </span>
              <ChevronDownIcon
                className={`h-3 w-3 transition-transform ${showTrackingMenu ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {isCustomBenefit && !isIgnoredView && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={isPending || isDeleting}
                className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-[9px] border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-stamp/30 hover:bg-stamp-wash hover:text-stamp-text disabled:cursor-not-allowed disabled:opacity-50"
              >
                <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </button>
            )}
          </div>
        </div>
      </div>

      {showTrackingMenu && (
        <div
          id={trackingPanelId}
          className="mt-3 rounded-xl border border-border bg-secondary/70 p-3"
        >
          <p className="field-label px-2 pb-2">How should this benefit be tracked?</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {TRACKING_MODE_OPTIONS.map((option) => {
              const isActive = option.mode === trackingMode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  disabled={isPending}
                  aria-pressed={isActive}
                  onClick={() => handleTrackingModeChange(option.mode)}
                  className={`cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    isActive
                      ? 'border-brand/40 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                      : 'border-transparent hover:border-border hover:bg-card/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-foreground">
                    <span>{option.label}</span>
                    {isActive && (
                      <span className="rounded-full bg-brand-wash px-2 py-0.5 text-[11px] font-medium text-brand-text">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{option.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={deleteTitleId}
          onClick={(event) => {
            if (event.target === event.currentTarget && !isDeleting) {
              setShowDeleteConfirm(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="surface-card w-full max-w-md p-6 shadow-xl">
            <h3 id={deleteTitleId} className="font-display text-lg font-semibold text-foreground">
              Delete Custom Benefit
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Are you sure you want to delete <strong className="text-foreground">&quot;{status.benefit.description}&quot;</strong>? This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="btn-secondary min-h-10 cursor-pointer px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCustomBenefit}
                disabled={isDeleting}
                className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-[9px] bg-stamp px-4 text-sm font-medium text-stamp-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPartialModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={partialTitleId}
          onClick={(event) => {
            if (event.target === event.currentTarget && !isPending) {
              setShowPartialModal(false);
              setPartialAmount('');
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="surface-card w-full max-w-md p-6 shadow-xl">
            <h3 id={partialTitleId} className="font-display text-lg font-semibold text-foreground">
              Add Partial Amount
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{status.benefit.description}</p>

            <div className="mt-4">
              <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
                <span>Used: {formatMoney(usedAmount)}</span>
                <span>Remaining: {formatMoney(remainingAmount)}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-brand transition-all duration-200"
                  style={{ width: `${completionPercent}%` }}
                />
              </div>
            </div>

            <form onSubmit={handlePartialSubmit} className="mt-4">
              <label htmlFor={partialInputId} className="block text-sm font-medium text-foreground">
                Amount to add
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                <input
                  type="number"
                  id={partialInputId}
                  value={partialAmount}
                  onChange={(e) => setPartialAmount(e.target.value)}
                  placeholder={remainingAmount.toFixed(2)}
                  step="0.01"
                  min="0.01"
                  max={remainingAmount}
                  className="min-h-11 w-full rounded-lg border border-input bg-background pl-8 pr-4 text-base tabular-nums text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:text-sm"
                  autoFocus
                />
              </div>
              {parseFloat(partialAmount) > remainingAmount && (
                <p className="mt-1.5 text-xs text-stamp-text">
                  Amount exceeds remaining balance of {formatMoney(remainingAmount)}
                </p>
              )}

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPartialModal(false);
                    setPartialAmount('');
                  }}
                  disabled={isPending}
                  className="btn-secondary min-h-10 cursor-pointer px-4"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !partialAmount || parseFloat(partialAmount) <= 0 || parseFloat(partialAmount) > remainingAmount}
                  className="btn-brand min-h-10 cursor-pointer px-4"
                >
                  {isPending ? 'Adding...' : 'Add Amount'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
