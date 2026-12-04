// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import { formatShortUtcDate, formatUsdFixed } from '@/lib/format-currency-date';
import type { StatementReconcilePreviewResult } from '@/lib/statement-reconciler/types';

interface ReconcilerPreviewLedgerProps {
  preview: StatementReconcilePreviewResult;
  selectedStatusIds: ReadonlySet<string>;
  onToggleStatusSelection: (statusId: string) => void;
  onSelectAllMatched: (selectAll: boolean) => void;
  resolvedAmbiguousByFp: Readonly<Record<string, string>>;
  onResolveAmbiguous: (lineFingerprint: string, benefitStatusId: string) => void;
  onNavigateClose: () => void;
}

export default function ReconcilerPreviewLedger({
  preview,
  selectedStatusIds,
  onToggleStatusSelection,
  onSelectAllMatched,
  resolvedAmbiguousByFp,
  onResolveAmbiguous,
  onNavigateClose,
}: ReconcilerPreviewLedgerProps) {
  const [showAuditDetails, setShowAuditDetails] = useState(false);
  const allMatchedSelected =
    preview.matchedBenefits.length > 0 &&
    selectedStatusIds.size === preview.matchedBenefits.length;

  return (
    <div className="space-y-6">
      <dl className="document-frame grid grid-cols-3 gap-3 rounded-xl p-4">
        <div>
          <dt className="field-label">Ready to claim</dt>
          <dd className="font-display mt-1 text-2xl text-visa tabular">
            {formatUsdFixed(preview.summary.claimableTotalAmount)}
          </dd>
          <p className="mt-0.5 text-xs text-muted-foreground tabular">
            {preview.summary.claimableCount} matched
          </p>
        </div>
        <div>
          <dt className="field-label">Still unposted</dt>
          <dd
            className={cn(
              'font-display mt-1 text-2xl tabular',
              preview.summary.missingDec31Count > 0 ? 'text-stamp' : 'text-foreground'
            )}
          >
            {preview.summary.missingCount}
          </dd>
          <p className="mt-0.5 text-xs text-muted-foreground tabular">
            {preview.summary.missingDec31Count > 0
              ? `${formatUsdFixed(preview.summary.missingDec31Amount)} closes Dec 31`
              : 'Open on scoped cards'}
          </p>
        </div>
        <div>
          <dt className="field-label">Already claimed</dt>
          <dd className="font-display mt-1 text-2xl text-foreground tabular">
            {preview.summary.alreadyClaimedCount}
          </dd>
          <p className="mt-0.5 text-xs text-muted-foreground tabular">
            {preview.metadata.creditLinesDetected} credit line
            {preview.metadata.creditLinesDetected === 1 ? '' : 's'} read
          </p>
        </div>
      </dl>

      <section aria-label="Matched statement credits">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            Matched statement credits ({preview.matchedBenefits.length})
          </h3>
          {preview.matchedBenefits.length > 1 && (
            <button
              type="button"
              onClick={() => onSelectAllMatched(!allMatchedSelected)}
              className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
            >
              {allMatchedSelected ? 'Clear selection' : 'Select all'}
            </button>
          )}
        </div>

        {preview.matchedBenefits.length === 0 ? (
          <p className="mt-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            {preview.alreadyClaimedBenefits.length > 0
              ? 'Every matched credit on this statement is already marked claimed.'
              : 'No new claimable benefit matches were found in these statement rows.'}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {preview.matchedBenefits.map((item) => {
              const checked = selectedStatusIds.has(item.benefitStatusId);
              return (
                <li key={item.benefitStatusId} className="p-4">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleStatusSelection(item.benefitStatusId)}
                      className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-ring"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {item.benefitDescription}
                        </span>
                        <span className="rounded-full border border-visa/35 bg-visa-wash px-2.5 py-0.5 text-xs font-semibold text-visa tabular">
                          +{formatUsdFixed(item.claimableDeltaAmount)} ·{' '}
                          {item.willComplete
                            ? 'Full claim'
                            : `${formatUsdFixed(item.proposedUsedAmount)} of ${formatUsdFixed(item.maxAmount)}`}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {item.card && <span>{item.card.displayName}</span>}
                        {item.card?.playerLabel && (
                          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                            {item.card.playerLabel}
                          </span>
                        )}
                        <span>Due {formatShortUtcDate(item.cycleEndDate, 'Open cycle')}</span>
                      </div>
                      <ul className="mt-2 space-y-1">
                        {item.matchedLines.map((line) => (
                          <li
                            key={line.lineFingerprint}
                            className="rounded bg-muted/70 px-2 py-1 font-mono text-[11px] text-foreground tabular"
                          >
                            {line.postedDate ?? 'Open'} · {line.description} · -
                            {formatUsdFixed(line.amount)}
                            {line.alreadyReconciled ? ' (already recorded)' : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {preview.ambiguousCredits.length > 0 && (
        <section aria-label="Credits needing card selection">
          <h3 className="text-sm font-semibold text-stamp">
            Needs card selection ({preview.ambiguousCredits.length})
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Multiple household cards hold this benefit. Choose which physical card received the credit.
          </p>
          <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-stamp/35 bg-card">
            {preview.ambiguousCredits.map((amb) => {
              const selectedId = resolvedAmbiguousByFp[amb.line.lineFingerprint] ?? '';
              return (
                <li key={amb.line.lineFingerprint} className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 font-mono text-xs text-foreground tabular">
                    <span className="truncate">
                      {amb.line.postedDate ?? 'Open'} · {amb.line.description}
                    </span>
                    <span className="font-semibold text-visa">
                      -{formatUsdFixed(amb.line.amount)}
                    </span>
                  </div>
                  <div>
                    <label
                      htmlFor={`ambiguous-${amb.line.lineFingerprint}`}
                      className="sr-only"
                    >
                      Assign card for {amb.line.description}
                    </label>
                    <select
                      id={`ambiguous-${amb.line.lineFingerprint}`}
                      value={selectedId}
                      onChange={(e) => onResolveAmbiguous(amb.line.lineFingerprint, e.target.value)}
                      className="min-h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground"
                    >
                      <option value="">Choose cardholder / card to claim…</option>
                      {amb.candidates.map((cand) => (
                        <option
                          key={cand.benefitStatusId}
                          value={cand.benefitStatusId}
                          disabled={cand.isCompleted}
                        >
                          {cand.card?.displayName ?? 'Card'}
                          {cand.card?.lastFourDigits
                            ? ` (••••${cand.card.lastFourDigits})`
                            : ''}{' '}
                          — {cand.benefitDescription}
                          {cand.isCompleted ? ' [Already claimed]' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {preview.missingCredits.length > 0 && (
        <section aria-label="Missing or unposted credits">
          <h3 className="text-sm font-semibold text-foreground">
            Still unposted on this statement ({preview.missingCredits.length})
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Open statement credits on the scoped card(s) with no matching credit posted yet.
          </p>
          <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {preview.missingCredits.map((missing) => (
              <li
                key={missing.benefitStatusId}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {missing.benefitDescription}
                    </span>
                    {missing.closesDec31 && (
                      <span className="rounded-full border border-stamp/40 bg-stamp-wash px-2 py-0.5 text-[11px] font-semibold text-stamp">
                        Closes Dec 31
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {missing.card && <span>{missing.card.displayName}</span>}
                    {missing.card?.playerLabel && (
                      <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                        {missing.card.playerLabel}
                      </span>
                    )}
                    <span>Due {formatShortUtcDate(missing.cycleEndDate, 'Open cycle')}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
                  <span className="font-display text-lg text-foreground tabular">
                    {formatUsdFixed(missing.remainingAmount)}
                  </span>
                  {missing.usageWaySlug && (
                    <Link
                      href={`/benefits/how-to-use/${missing.usageWaySlug}`}
                      onClick={onNavigateClose}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      How to use
                      <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(preview.alreadyClaimedBenefits.length > 0 || preview.unmatchedLines.length > 0) && (
        <div className="border-t border-border pt-3">
          <button
            type="button"
            aria-expanded={showAuditDetails}
            onClick={() => setShowAuditDetails((v) => !v)}
            className="text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {showAuditDetails ? 'Hide' : 'Show'} already-claimed matches (
            {preview.alreadyClaimedBenefits.length}) &amp; unmatched credit rows (
            {preview.unmatchedLines.length})
          </button>

          {showAuditDetails && (
            <div className="mt-3 space-y-4">
              {preview.alreadyClaimedBenefits.length > 0 && (
                <div>
                  <p className="field-label mb-1.5">Already claimed this cycle</p>
                  <ul className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
                    {preview.alreadyClaimedBenefits.map((item) => (
                      <li
                        key={item.benefitStatusId}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <span className="truncate text-foreground">
                          {item.benefitDescription}
                          {item.card ? ` · ${item.card.displayName}` : ''}
                        </span>
                        <span className="font-semibold text-visa">
                          {item.willComplete
                            ? 'Claimed'
                            : `${formatUsdFixed(item.proposedUsedAmount)} recorded`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.unmatchedLines.length > 0 && (
                <div>
                  <p className="field-label mb-1.5">
                    Other credits / refunds not tied to an open benefit
                  </p>
                  <ul className="divide-y divide-border rounded-lg border border-border bg-card font-mono text-[11px]">
                    {preview.unmatchedLines.map((line) => (
                      <li
                        key={line.lineFingerprint}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-muted-foreground tabular"
                      >
                        <span className="truncate">
                          {line.postedDate ?? 'Undated'} · {line.description}
                        </span>
                        <span>-{formatUsdFixed(line.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
