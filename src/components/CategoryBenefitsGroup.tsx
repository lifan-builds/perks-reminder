// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useState, useTransition } from 'react';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import BenefitCardClient from '@/components/BenefitCardClient';
import { batchCompleteBenefitsByCategoryAction } from '@/app/benefits/actions';
import type { DisplayBenefitStatus } from '@/lib/benefit-dashboard-client';
import type { BenefitTrackingMode } from '@/lib/benefit-tracking-modes';
import { formatDate } from '@/lib/dateUtils';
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

  const completableBenefits = isIgnoredView ? [] : benefits.filter(
    (benefit) => !benefit.isCompleted && benefit.trackingMode !== 'AUTO_CLAIM'
  );
  const groupSummary = calculateBenefitGroupSummary(benefits);

  const handleBatchComplete = async () => {
    if (completableBenefits.length === 0) return;
    const benefitStatusIds = completableBenefits.map(benefit => benefit.id);

    startTransition(async () => {
      try {
        await batchCompleteBenefitsByCategoryAction(category, benefitStatusIds);
        if (onStatusChange) {
          completableBenefits.forEach(benefit => {
            onStatusChange(benefit.id, true);
          });
        }
      } catch (error) {
        console.error('Failed to batch complete benefits:', error);
      }
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="flex flex-col gap-3 border-b border-border bg-muted/35 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-expanded={isExpanded}
          className="flex min-w-0 flex-1 items-center gap-3 text-left transition-colors hover:text-foreground"
        >
          <ChevronRightIcon
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground">
            <CategoryIcon category={iconCategory ?? category} className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground sm:text-base">
              {category}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground tabular">
              {benefits.length} {benefits.length === 1 ? 'benefit' : 'benefits'}
              {' · '}
              <span className="font-medium text-foreground">{formatMoney(groupSummary.remainingValue)} remaining</span>
              {groupSummary.claimedValue > 0 && ` · ${formatMoney(groupSummary.claimedValue)} claimed`}
              {groupSummary.partialCount > 0 && ` · ${groupSummary.partialCount} partial`}
              {groupSummary.soonestDueDate && ` · due ${formatDate(groupSummary.soonestDueDate)}`}
            </p>
          </div>
        </button>

        {completableBenefits.length > 0 && (
          <button
            type="button"
            onClick={handleBatchComplete}
            disabled={isPending}
            className={`inline-flex min-h-9 w-full shrink-0 items-center justify-center rounded-lg border px-3.5 text-xs font-semibold transition-colors sm:w-auto ${
              isPending
                ? 'cursor-not-allowed border-border bg-muted text-muted-foreground'
                : 'border-visa/30 bg-visa-wash text-visa hover:bg-visa hover:text-white dark:hover:text-background'
            }`}
          >
            {isPending ? 'Completing...' : `Complete All (${completableBenefits.length})`}
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="divide-y divide-border">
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
