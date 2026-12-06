// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useState, useTransition } from 'react';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import BenefitCardClient from '@/components/BenefitCardClient';
import { batchCompleteBenefitsByCategoryAction } from '@/app/benefits/actions';
import type { DisplayBenefitStatus } from '@/lib/benefit-dashboard-client';
import type { BenefitTrackingMode } from '@perks-reminder/core';
import { formatDate } from '@perks-reminder/core';
import { calculateBenefitGroupSummary } from '@/lib/benefit-dashboard-client';
import CategoryIcon from '@/components/ui/CategoryIcon';

interface CategoryBenefitsGroupProps {
  category: string;
  iconCategory?: string;
  benefits: DisplayBenefitStatus[];
  onStatusChange?: (statusId: string, newIsCompleted: boolean, newUsedAmount?: number) => void;
  onDelete?: (benefitId: string) => void;
  onPartialCompletionChange?: (statusId: string, newUsedAmount: number, isNowComplete: boolean) => void;
  onTrackingModeChange?: (statusId: string, previousMode: BenefitTrackingMode, mode: BenefitTrackingMode) => void;
  isIgnoredView?: boolean;
}

function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function CategoryBenefitsGroup({
  category,
  iconCategory,
  benefits,
  onStatusChange,
  onDelete,
  onPartialCompletionChange,
  onTrackingModeChange,
  isIgnoredView = false,
}: CategoryBenefitsGroupProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [batchError, setBatchError] = useState<string | null>(null);

  const completableBenefits = isIgnoredView ? [] : benefits.filter(
    (benefit) => !benefit.isCompleted && benefit.trackingMode !== 'AUTO_CLAIM'
  );
  const groupSummary = calculateBenefitGroupSummary(benefits);

  const handleBatchComplete = async () => {
    if (completableBenefits.length === 0) return;

    // Group by each benefit's real category so "Complete All" persists cleanly
    // in both "Group by Category" and "Group by Card" views.
    const idsByCategory = new Map<string, string[]>();
    for (const benefit of completableBenefits) {
      const benefitCategory = benefit.benefit.category || category;
      const bucket = idsByCategory.get(benefitCategory) ?? [];
      bucket.push(benefit.id);
      idsByCategory.set(benefitCategory, bucket);
    }

    startTransition(async () => {
      try {
        setBatchError(null);
        await Promise.all(
          Array.from(idsByCategory.entries()).map(([benefitCategory, benefitStatusIds]) =>
            batchCompleteBenefitsByCategoryAction(benefitCategory, benefitStatusIds)
          )
        );
        if (onStatusChange) {
          completableBenefits.forEach(benefit => {
            onStatusChange(benefit.id, true);
          });
        }
      } catch (error) {
        console.error('Failed to batch complete benefits:', error);
        setBatchError(
          error instanceof Error ? error.message : 'Failed to complete benefits. Please try again.'
        );
      }
    });
  };

  return (
    <div className="surface-card overflow-hidden">
      <div
        className={`flex flex-col gap-3 bg-secondary/50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
          isExpanded ? 'border-b border-border' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-expanded={isExpanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left transition-colors hover:text-foreground"
        >
          <ChevronRightIcon
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-card text-muted-foreground">
            <CategoryIcon category={iconCategory ?? category} className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground sm:text-[0.9375rem]">
              {category}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              <span className="tabular-nums">{benefits.length}</span>{' '}
              {benefits.length === 1 ? 'benefit' : 'benefits'}
              {' · '}
              <span className="font-medium text-foreground tabular-nums">
                {formatMoney(groupSummary.remainingValue)}
              </span>{' '}
              remaining
              {groupSummary.claimedValue > 0 && (
                <>
                  {' · '}
                  <span className="font-medium tabular-nums text-visa">
                    {formatMoney(groupSummary.claimedValue)}
                  </span>{' '}
                  claimed
                </>
              )}
              {groupSummary.partialCount > 0 && ` · ${groupSummary.partialCount} partial`}
              {groupSummary.soonestDueDate && (
                <>
                  {' · due '}
                  <span className="tabular-nums">
                    {formatDate(groupSummary.soonestDueDate)}
                  </span>
                </>
              )}
            </p>
          </div>
        </button>

        {completableBenefits.length > 0 && (
          <button
            type="button"
            onClick={handleBatchComplete}
            disabled={isPending}
            className={`inline-flex min-h-8 w-full shrink-0 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors sm:w-auto ${
              isPending
                ? 'cursor-not-allowed border-border bg-secondary text-muted-foreground'
                : 'cursor-pointer border-visa/20 bg-visa-wash text-visa hover:bg-visa hover:text-white dark:hover:text-background'
            }`}
          >
            {isPending ? 'Completing...' : `Complete All (${completableBenefits.length})`}
          </button>
        )}
      </div>

      {batchError && (
        <div
          role="alert"
          className="border-b border-stamp/20 bg-stamp-wash px-4 py-2.5 text-xs text-stamp-text sm:px-5"
        >
          {batchError}
        </div>
      )}

      {isExpanded && (
        <div className="divide-y divide-border/80">
          {benefits.map(benefit => (
            <BenefitCardClient
              key={benefit.id}
              status={benefit}
              onStatusChange={onStatusChange}
              onDelete={onDelete}
              onPartialCompletionChange={onPartialCompletionChange}
              onTrackingModeChange={onTrackingModeChange}
              isIgnoredView={isIgnoredView}
            />
          ))}
        </div>
      )}
    </div>
  );
}
