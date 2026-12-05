// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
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
  const [isPending, startTransition] = useTransition();
  const [showPartialModal, setShowPartialModal] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [isRemoved, setIsRemoved] = useState(false);

  const benefitAmount = status.benefit.maxAmount ?? 0;
  const usedAmount = status.usedAmount ?? 0;
  const remainingAmount = Math.max(0, benefitAmount - usedAmount);
  const daysLeft = Math.ceil(
    (new Date(status.cycleEndDate).getTime() - new Date(nowIso).getTime()) / (1000 * 60 * 60 * 24)
  );
  const card = status.benefit.creditCard;
  const cardLabel = card?.displayName || card?.nickname || card?.name || null;

  const handleFullCompletion = () => {
    const formData = new FormData();
    formData.append('benefitStatusId', status.id);

    startTransition(async () => {
      try {
        await markFullCompletionAction(formData);
        setIsRemoved(true);
        onComplete?.();
      } catch (error) {
        console.error('Failed to mark full completion:', error);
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
        const result = await addPartialCompletionAction(formData);
        if (result?.success) {
          if (result.isComplete) {
            setIsRemoved(true);
            onComplete?.();
          }
          setShowPartialModal(false);
          setPartialAmount('');
        }
      } catch (error) {
        console.error('Failed to add partial completion:', error);
      }
    });
  };

  if (isRemoved) return null;

  return (
    <>
      <li
        className={`group px-4 py-3.5 transition-colors hover:bg-muted/35 sm:px-5 ${
          isExpiringSoon ? 'bg-stamp-wash/50' : ''
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                isExpiringSoon
                  ? 'border-stamp/30 bg-stamp-wash text-stamp'
                  : 'border-border bg-muted/60 text-muted-foreground'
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
                      <span className="font-mono text-[11px] text-muted-foreground">
                        ••••{card.lastFourDigits}
                      </span>
                    )}
                    {resolveCardPlayerLabel(card) && (
                      <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                        {resolveCardPlayerLabel(card)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="font-medium text-primary">Custom Benefit</span>
                )}
                {benefitAmount > 0 && (
                  <>
                    <span className="text-border" aria-hidden="true">·</span>
                    <span className="font-semibold text-foreground tabular">
                      {formatMoney(remainingAmount)}
                      {usedAmount > 0 && (
                        <span className="font-normal text-muted-foreground">
                          {' '}left of {formatMoney(benefitAmount)}
                        </span>
                      )}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
            <div className="text-left sm:text-right tabular">
              <p className="text-xs font-semibold text-foreground">
                Due {formatDate(status.cycleEndDate)}
              </p>
              <p
                className={`text-xs font-medium ${
                  isExpiringSoon || daysLeft <= 7 ? 'text-stamp' : 'text-muted-foreground'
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
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Complete
              </button>
              {benefitAmount > 0 && remainingAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPartialModal(true)}
                  disabled={isPending}
                  className="inline-flex min-h-8 items-center rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Partial
                </button>
              )}
              <Link
                href="/benefits"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="View all benefits"
              >
                <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </li>

      {showPartialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-foreground">Add Partial Amount</h3>
            <p className="mt-1 text-sm text-muted-foreground">{status.benefit.description}</p>
            <p className="mt-2 text-xs text-muted-foreground tabular">
              Remaining: {formatMoney(remainingAmount)}
            </p>
            <form onSubmit={handlePartialSubmit} className="mt-4">
              <label htmlFor="partialAmount" className="block text-sm font-medium text-foreground">
                Amount to add
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                  $
                </span>
                <input
                  type="number"
                  id="partialAmount"
                  value={partialAmount}
                  onChange={(e) => setPartialAmount(e.target.value)}
                  placeholder={remainingAmount.toFixed(2)}
                  step="0.01"
                  min="0.01"
                  max={remainingAmount}
                  className="h-11 w-full rounded-lg border border-input bg-background pl-8 pr-4 text-base text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
                  autoFocus
                />
              </div>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPartialModal(false);
                    setPartialAmount('');
                  }}
                  disabled={isPending}
                  className="inline-flex min-h-10 items-center rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground hover:bg-muted"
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
                  className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
