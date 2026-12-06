// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useId, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckIcon, ChevronRightIcon, ClockIcon } from '@heroicons/react/24/outline';
import { formatDate } from '@perks-reminder/core';
import { resolveCardPlayerLabel } from '@perks-reminder/core';
import {
  markFullCompletionAction,
  addPartialCompletionAction,
} from '@/app/benefits/actions';

function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function labelIncludesPlayer(label: string | null, playerLabel: string | null): boolean {
  if (!label || !playerLabel) return false;
  const lowerLabel = label.toLowerCase();
  const lowerPlayer = playerLabel.toLowerCase();
  return lowerLabel.includes(`(${lowerPlayer})`) || lowerLabel.includes(`[${lowerPlayer}]`);
}

interface DashboardBenefitRowProps {
  status: {
    id: string;
    cycleEndDate: Date;
    usedAmount: number | null;
    isCompleted: boolean;
    benefit: {
      description: string;
      maxAmount: number | null;
      creditCard: {
        name: string;
        displayName?: string | null;
        lastFourDigits?: string | null;
        playerLabel?: string | null;
        nickname?: string | null;
      } | null;
    };
  };
  nowIso: string;
  isExpiringSoon?: boolean;
  onComplete?: () => void;
}

export default function DashboardBenefitRow({
  status,
  nowIso,
  isExpiringSoon = false,
  onComplete,
}: DashboardBenefitRowProps) {
  const router = useRouter();
  const partialInputId = useId();
  const modalTitleId = useId();
  const [isPending, startTransition] = useTransition();
  const [showPartialModal, setShowPartialModal] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [optimisticUsed, setOptimisticUsed] = useState<{
    forServerValue: number | null;
    value: number;
  } | null>(null);
  const [isRemoved, setIsRemoved] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!showPartialModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isPending) {
        setShowPartialModal(false);
        setPartialAmount('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPartialModal, isPending]);

  const benefitAmount = status.benefit.maxAmount ?? 0;
  const usedAmount =
    optimisticUsed && optimisticUsed.forServerValue === status.usedAmount
      ? optimisticUsed.value
      : (status.usedAmount ?? 0);
  const remainingAmount = Math.max(0, benefitAmount - usedAmount);
  const daysLeft = Math.ceil(
    (new Date(status.cycleEndDate).getTime() - new Date(nowIso).getTime()) / (1000 * 60 * 60 * 24)
  );
  const card = status.benefit.creditCard;
  const cardLabel = card?.displayName || card?.nickname || card?.name || null;
  const playerLabel = resolveCardPlayerLabel(card);
  const showPlayerBadge = Boolean(playerLabel && !labelIncludesPlayer(cardLabel, playerLabel));

  const handleFullCompletion = () => {
    const formData = new FormData();
    formData.append('benefitStatusId', status.id);

    startTransition(async () => {
      try {
        setActionError(null);
        const result = await markFullCompletionAction(formData);
        if (result?.success === false) {
          setActionError(result.error ?? 'Failed to mark benefit as complete.');
          return;
        }
        setIsRemoved(true);
        onComplete?.();
        router.refresh();
      } catch (error) {
        console.error('Failed to mark full completion:', error);
        setActionError(
          error instanceof Error ? error.message : 'Failed to mark benefit as complete.'
        );
      }
    });
  };

  const handlePartialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(partialAmount);
    if (isNaN(amount) || amount <= 0 || amount > remainingAmount) return;

    const formData = new FormData();
    formData.append('benefitStatusId', status.id);
    formData.append('amount', amount.toString());

    startTransition(async () => {
      try {
        setActionError(null);
        const result = await addPartialCompletionAction(formData);
        if (result?.success) {
          if (typeof result.newUsedAmount === 'number') {
            setOptimisticUsed({
              forServerValue: status.usedAmount,
              value: result.newUsedAmount,
            });
          }
          if (result.isComplete) {
            setIsRemoved(true);
            onComplete?.();
          }
          setShowPartialModal(false);
          setPartialAmount('');
          router.refresh();
          return;
        }
        setActionError('Failed to add partial amount.');
      } catch (error) {
        console.error('Failed to add partial completion:', error);
        setActionError(
          error instanceof Error ? error.message : 'Failed to add partial amount.'
        );
      }
    });
  };

  if (isRemoved) return null;

  return (
    <>
      <li
        className={`group px-4 py-3.5 transition-colors hover:bg-secondary/50 sm:px-5 ${
          isExpiringSoon ? 'bg-stamp-wash/35' : ''
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                isExpiringSoon
                  ? 'border-stamp/20 bg-stamp-wash text-stamp-text'
                  : 'border-border/80 bg-secondary text-muted-foreground'
              }`}
            >
              <ClockIcon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug text-foreground">
                {status.benefit.description}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                {card ? (
                  <>
                    <span className="truncate font-medium text-foreground/85">{cardLabel}</span>
                    {card.lastFourDigits && !cardLabel?.includes(card.lastFourDigits) && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        ••••{card.lastFourDigits}
                      </span>
                    )}
                    {showPlayerBadge && playerLabel && (
                      <span className="inline-flex shrink-0 items-center rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {playerLabel}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="font-medium text-foreground">Custom Benefit</span>
                )}
                {benefitAmount > 0 && (
                  <>
                    <span className="text-border" aria-hidden="true">·</span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatMoney(remainingAmount)}
                      {usedAmount > 0 && (
                        <span className="font-normal text-muted-foreground">
                          {' '}left of{' '}
                          <span className="tabular-nums">{formatMoney(benefitAmount)}</span>
                        </span>
                      )}
                    </span>
                  </>
                )}
              </div>
              {actionError && (
                <div
                  role="alert"
                  className="mt-2 rounded-xl border border-stamp/20 bg-stamp-wash px-3 py-1.5 text-xs text-stamp-text"
                >
                  {actionError}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
            <div className="text-left sm:text-right">
              <p className="text-xs font-medium text-foreground tabular-nums">
                Due {formatDate(status.cycleEndDate)}
              </p>
              <p
                className={`text-xs font-medium tabular-nums ${
                  isExpiringSoon || daysLeft <= 7 ? 'text-stamp-text' : 'text-muted-foreground'
                }`}
              >
                {daysLeft} day{daysLeft === 1 ? '' : 's'} left
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleFullCompletion}
                disabled={isPending}
                className="btn-primary !min-h-8 cursor-pointer !gap-1 !px-3 !py-1 !text-xs"
              >
                <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {isPending ? 'Saving...' : 'Complete'}
              </button>
              {benefitAmount > 0 && remainingAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPartialModal(true)}
                  disabled={isPending}
                  className="btn-secondary !min-h-8 cursor-pointer !px-2.5 !py-1 !text-xs"
                >
                  Partial
                </button>
              )}
              <Link
                href="/benefits"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                aria-label="View all benefits"
              >
                <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </li>

      {showPartialModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={modalTitleId}
          onClick={(event) => {
            if (event.target === event.currentTarget && !isPending) {
              setShowPartialModal(false);
              setPartialAmount('');
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="surface-card w-full max-w-md p-6 shadow-xl">
            <h3 id={modalTitleId} className="font-display text-lg font-semibold text-foreground">
              Add Partial Amount
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{status.benefit.description}</p>
            <p className="mt-2 text-xs text-muted-foreground tabular-nums">
              Remaining: {formatMoney(remainingAmount)}
            </p>
            <form onSubmit={handlePartialSubmit} className="mt-4">
              <label htmlFor={partialInputId} className="block text-sm font-medium text-foreground">
                Amount to add
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  $
                </span>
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
                  disabled={
                    isPending ||
                    !partialAmount ||
                    parseFloat(partialAmount) <= 0 ||
                    parseFloat(partialAmount) > remainingAmount
                  }
                  className="btn-brand min-h-10 cursor-pointer px-4"
                >
                  {isPending ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
