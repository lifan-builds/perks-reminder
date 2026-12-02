// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowPathIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  DocumentArrowUpIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import type { DashboardCardSummary } from '@/lib/benefit-dashboard-client';
import {
  ALL_PLAYERS_FILTER,
  PRESET_PLAYER_LABELS,
  UNASSIGNED_PLAYER_FILTER,
  matchesPlayerFilter,
  type HouseholdPlayerSummary,
} from '@/lib/household-players';
import type {
  ReconcileClaimSelection,
  StatementReconcileApplyResult,
  StatementReconcilePreviewResult,
} from '@/lib/statement-reconciler/types';

interface StatementReconcilerDrawerProps {
  open: boolean;
  onClose: () => void;
  cards: DashboardCardSummary[];
  householdSummary: HouseholdPlayerSummary;
  initialPlayerFilter?: string;
  onAppliedClaims?: (
    updatedStatuses: StatementReconcileApplyResult['updatedStatuses']
  ) => void;
}

const SAMPLE_STATEMENT_SNIPPET = `Account Ending 4-71005
Statement Period: 12/01/2026 - 12/31/2026
12/04/2026  PLATINUM SAKS CREDIT  -$50.00
12/06/2026  PLATINUM DIGITAL ENTERTAINMENT CREDIT  -$25.00
12/09/2026  AMEX AIRLINE FEE REIMBURSEMENT  -$100.00`;

function formatMoney(amount: number): string {
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Open cycle';
  const datePart = iso.slice(0, 10);
  const parsed = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return datePart;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export default function StatementReconcilerDrawer({
  open,
  onClose,
  cards,
  householdSummary,
  initialPlayerFilter = ALL_PLAYERS_FILTER,
  onAppliedClaims,
}: StatementReconcilerDrawerProps) {
  const headingId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [playerScopeOverride, setPlayerScopeOverride] = useState<{
    baseFilter: string;
    value: string;
  } | null>(null);
  const playerScope =
    playerScopeOverride?.baseFilter === initialPlayerFilter
      ? playerScopeOverride.value
      : initialPlayerFilter;
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [statementText, setStatementText] = useState<string>('');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<StatementReconcilePreviewResult | null>(null);
  const [selectedStatusIds, setSelectedStatusIds] = useState<Set<string>>(new Set());
  // lineFingerprint -> chosen benefitStatusId for ambiguous multi-card lines
  const [resolvedAmbiguousByFp, setResolvedAmbiguousByFp] = useState<Record<string, string>>({});
  const [applySuccessBanner, setApplySuccessBanner] = useState<{
    updatedCount: number;
    totalRecordedAmount: number;
  } | null>(null);
  const [showAuditDetails, setShowAuditDetails] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const scopedCards = useMemo(
    () => cards.filter((card) => matchesPlayerFilter(card, playerScope)),
    [cards, playerScope]
  );

  const playerOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [
      { value: ALL_PLAYERS_FILTER, label: 'All household' },
    ];
    const seen = new Set<string>();
    if (householdSummary.hasAnyPlayerLabels) {
      for (const preset of PRESET_PLAYER_LABELS) {
        options.push({ value: preset, label: preset });
        seen.add(preset.toLowerCase());
      }
      for (const p of householdSummary.players) {
        if (!seen.has(p.label.toLowerCase())) {
          seen.add(p.label.toLowerCase());
          options.push({ value: p.label, label: p.label });
        }
      }
      if (householdSummary.unassignedCount > 0) {
        options.push({ value: UNASSIGNED_PLAYER_FILTER, label: 'Unassigned' });
      }
    }
    return options;
  }, [householdSummary]);

  const runScan = async (overrideText?: string) => {
    const effectiveText = overrideText !== undefined ? overrideText : statementText;
    if (!uploadedFile && !effectiveText.trim()) {
      setErrorMessage('Upload a statement PDF, CSV, or paste statement lines first.');
      return;
    }

    setIsScanning(true);
    setErrorMessage(null);
    setApplySuccessBanner(null);

    try {
      let response: Response;
      if (uploadedFile) {
        const formData = new FormData();
        formData.append('file', uploadedFile);
        if (effectiveText.trim()) {
          formData.append('text', effectiveText.trim());
        }
        if (playerScope && playerScope !== ALL_PLAYERS_FILTER) {
          formData.append('playerFilter', playerScope);
        }
        if (selectedCardId) {
          formData.append('creditCardId', selectedCardId);
        }
        response = await fetch('/api/benefits/reconcile', {
          method: 'POST',
          body: formData,
        });
      } else {
        response = await fetch('/api/benefits/reconcile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'preview',
            text: effectiveText,
            playerFilter: playerScope === ALL_PLAYERS_FILTER ? null : playerScope,
            creditCardId: selectedCardId || null,
          }),
        });
      }

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data?.error || 'Could not parse statement.');
        return;
      }

      const previewData = data as StatementReconcilePreviewResult;
      setPreview(previewData);
      setSelectedStatusIds(
        new Set(previewData.matchedBenefits.map((item) => item.benefitStatusId))
      );
      setResolvedAmbiguousByFp({});
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error while reconciling statement.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const toggleStatusSelection = (statusId: string) => {
    setSelectedStatusIds((prev) => {
      const next = new Set(prev);
      if (next.has(statusId)) next.delete(statusId);
      else next.add(statusId);
      return next;
    });
  };

  const claimSelections = useMemo((): ReconcileClaimSelection[] => {
    if (!preview) return [];
    const byStatusId = new Map<string, ReconcileClaimSelection['lines']>();

    for (const match of preview.matchedBenefits) {
      if (!selectedStatusIds.has(match.benefitStatusId)) continue;
      const unseen = match.matchedLines
        .filter((l) => !l.alreadyReconciled)
        .map((l) => ({
          lineFingerprint: l.lineFingerprint,
          postedDate: l.postedDate,
          description: l.description,
          amount: l.amount,
        }));
      if (unseen.length > 0) {
        byStatusId.set(match.benefitStatusId, unseen);
      }
    }

    for (const amb of preview.ambiguousCredits) {
      const chosenStatusId = resolvedAmbiguousByFp[amb.line.lineFingerprint];
      if (!chosenStatusId) continue;
      const existing = byStatusId.get(chosenStatusId) ?? [];
      existing.push({
        lineFingerprint: amb.line.lineFingerprint,
        postedDate: amb.line.postedDate,
        description: amb.line.description,
        amount: amb.line.amount,
      });
      byStatusId.set(chosenStatusId, existing);
    }

    return Array.from(byStatusId.entries()).map(([benefitStatusId, lines]) => ({
      benefitStatusId,
      lines,
    }));
  }, [preview, selectedStatusIds, resolvedAmbiguousByFp]);

  const selectedClaimTotal = useMemo(() => {
    if (!preview) return 0;
    let sum = 0;
    for (const match of preview.matchedBenefits) {
      if (selectedStatusIds.has(match.benefitStatusId)) {
        sum += match.claimableDeltaAmount;
      }
    }
    for (const amb of preview.ambiguousCredits) {
      const chosenId = resolvedAmbiguousByFp[amb.line.lineFingerprint];
      if (!chosenId) continue;
      const candidate = amb.candidates.find((c) => c.benefitStatusId === chosenId);
      const cap = candidate
        ? Math.max(0, candidate.maxAmount - candidate.currentUsedAmount)
        : amb.line.amount;
      sum += Math.min(cap, amb.line.amount);
    }
    return Math.round(sum * 100) / 100;
  }, [preview, selectedStatusIds, resolvedAmbiguousByFp]);

  const handleApplyClaims = async () => {
    if (claimSelections.length === 0) return;
    setIsApplying(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/benefits/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply',
          claims: claimSelections,
        }),
      });
      const result = (await response.json()) as StatementReconcileApplyResult & {
        error?: string;
      };
      if (!response.ok || !result.success) {
        setErrorMessage(result?.error || 'Failed to record claimed benefits.');
        return;
      }

      setApplySuccessBanner({
        updatedCount: result.updatedCount,
        totalRecordedAmount: result.totalRecordedAmount,
      });
      onAppliedClaims?.(result.updatedStatuses);

      // Update preview state in-place so claimed rows move to alreadyClaimedBenefits
      setPreview((current) => {
        if (!current) return null;
        const updatedMap = new Map(
          result.updatedStatuses.map((u) => [u.benefitStatusId, u])
        );
        const remainingMatched = current.matchedBenefits.filter(
          (m) => !updatedMap.has(m.benefitStatusId)
        );
        const newlyClaimed = current.matchedBenefits
          .filter((m) => updatedMap.has(m.benefitStatusId))
          .map((m) => {
            const u = updatedMap.get(m.benefitStatusId)!;
            return {
              ...m,
              currentUsedAmount: u.usedAmount,
              claimableDeltaAmount: 0,
              proposedUsedAmount: u.usedAmount,
              willComplete: u.isCompleted,
              alreadyClaimed: true,
              matchedLines: m.matchedLines.map((l) => ({ ...l, alreadyReconciled: true })),
            };
          });
        const remainingAmbiguous = current.ambiguousCredits.filter(
          (a) => !resolvedAmbiguousByFp[a.line.lineFingerprint]
        );
        return {
          ...current,
          matchedBenefits: remainingMatched,
          alreadyClaimedBenefits: [...newlyClaimed, ...current.alreadyClaimedBenefits],
          ambiguousCredits: remainingAmbiguous,
          summary: {
            ...current.summary,
            claimableCount: remainingMatched.length,
            claimableTotalAmount: remainingMatched.reduce(
              (s, m) => s + m.claimableDeltaAmount,
              0
            ),
            alreadyClaimedCount:
              current.alreadyClaimedBenefits.length + newlyClaimed.length,
            ambiguousCount: remainingAmbiguous.length,
          },
        };
      });
      setSelectedStatusIds(new Set());
      setResolvedAmbiguousByFp({});
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to apply statement claims.'
      );
    } finally {
      setIsApplying(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="flex h-full w-full max-w-2xl flex-col border-l border-border bg-background text-foreground shadow-2xl"
      >
        {/* Header */}
        <header className="security-paper flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <p className="field-label">Statement audit</p>
            <h2 id={headingId} className="font-display mt-1 text-2xl leading-tight text-foreground sm:text-3xl">
              Reconcile statement credits
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Drop a statement PDF or CSV—or paste activity rows—to match posted credits and spot what still hasn&apos;t posted before Dec 31.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close statement reconciler"
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <XMarkIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Scope controls */}
          <div className="grid gap-3 sm:grid-cols-2">
            {playerOptions.length > 1 && (
              <div>
                <label htmlFor="reconciler-player-scope" className="field-label block">
                  Cardholder scope
                </label>
                <select
                  id="reconciler-player-scope"
                  value={playerScope}
                  onChange={(e) => {
                    setPlayerScopeOverride({
                      baseFilter: initialPlayerFilter,
                      value: e.target.value,
                    });
                    setSelectedCardId('');
                  }}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
                >
                  {playerOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={playerOptions.length <= 1 ? 'sm:col-span-2' : ''}>
              <label htmlFor="reconciler-card-scope" className="field-label block">
                Physical card
              </label>
              <select
                id="reconciler-card-scope"
                value={selectedCardId}
                onChange={(e) => setSelectedCardId(e.target.value)}
                className="mt-1.5 min-h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
              >
                <option value="">Auto-detect from statement</option>
                {scopedCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.displayName}
                    {card.lastFourDigits && !card.displayName.includes(card.lastFourDigits)
                      ? ` (••••${card.lastFourDigits})`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* File upload + paste area */}
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  setUploadedFile(dropped);
                  setErrorMessage(null);
                }
              }}
              className={cn(
                'flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-4 text-center transition-colors',
                isDragging
                  ? 'border-primary bg-accent/50'
                  : 'border-border bg-background/60 hover:bg-accent/25'
              )}
            >
              <input
                ref={fileInputRef}
                id="statement-file-upload"
                type="file"
                accept=".pdf,.csv,.tsv,.txt,.png,.jpg,.jpeg,.webp"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setUploadedFile(chosen);
                  setErrorMessage(null);
                }}
                className="sr-only"
              />
              {uploadedFile ? (
                <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
                  <span className="font-semibold text-foreground">{uploadedFile.name}</span>
                  <span className="text-xs text-muted-foreground tabular">
                    ({Math.max(1, Math.round(uploadedFile.size / 1024))} KB)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-xs font-semibold text-stamp underline-offset-4 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="statement-file-upload"
                  className="flex cursor-pointer flex-col items-center gap-1"
                >
                  <DocumentArrowUpIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                  <span className="text-sm font-semibold text-foreground">
                    Upload statement PDF, CSV, or screenshot
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Parsed locally with zero paid API dependency for PDF, CSV, and text
                  </span>
                </label>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="statement-paste-input" className="field-label">
                  Or paste statement / web activity lines
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setStatementText(SAMPLE_STATEMENT_SNIPPET);
                    setErrorMessage(null);
                    void runScan(SAMPLE_STATEMENT_SNIPPET);
                  }}
                  className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Try sample lines
                </button>
              </div>
              <textarea
                id="statement-paste-input"
                rows={4}
                value={statementText}
                onChange={(e) => setStatementText(e.target.value)}
                placeholder={'12/05/2026  PLATINUM SAKS CREDIT  -$50.00\n12/08/2026  AMEX DINING CREDIT  -$10.00'}
                className="mt-1.5 w-full rounded-lg border border-input bg-background p-3 font-mono text-xs leading-5 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Statement files are parsed in memory and never stored as raw documents.
              </p>
              <button
                type="button"
                disabled={isScanning || (!uploadedFile && !statementText.trim())}
                onClick={() => void runScan()}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isScanning && <ArrowPathIcon className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {isScanning ? 'Scanning…' : 'Scan statement'}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-stamp/40 bg-stamp-wash p-3.5 text-sm text-foreground"
            >
              <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-stamp" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {applySuccessBanner && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-visa/40 bg-visa-wash p-3.5 text-sm font-medium text-foreground"
            >
              <CheckCircleIcon className="h-5 w-5 flex-shrink-0 text-visa" aria-hidden="true" />
              <span>
                Claimed {applySuccessBanner.updatedCount} credit
                {applySuccessBanner.updatedCount === 1 ? '' : 's'} (
                {formatMoney(applySuccessBanner.totalRecordedAmount)} recorded for this cycle).
              </span>
            </div>
          )}

          {/* Preview Audit Ledger */}
          {preview && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <dl className="document-frame grid grid-cols-3 gap-3 rounded-xl p-4">
                <div>
                  <dt className="field-label">Ready to claim</dt>
                  <dd className="font-display mt-1 text-2xl text-visa tabular">
                    {formatMoney(preview.summary.claimableTotalAmount)}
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
                      ? `${formatMoney(preview.summary.missingDec31Amount)} closes Dec 31`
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

              {/* Section 1: Matched & Ready to Claim */}
              <section aria-label="Matched statement credits">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground">
                    Matched statement credits ({preview.matchedBenefits.length})
                  </h3>
                  {preview.matchedBenefits.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedStatusIds.size === preview.matchedBenefits.length) {
                          setSelectedStatusIds(new Set());
                        } else {
                          setSelectedStatusIds(
                            new Set(preview.matchedBenefits.map((m) => m.benefitStatusId))
                          );
                        }
                      }}
                      className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {selectedStatusIds.size === preview.matchedBenefits.length
                        ? 'Clear selection'
                        : 'Select all'}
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
                              onChange={() => toggleStatusSelection(item.benefitStatusId)}
                              className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-ring"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-foreground">
                                  {item.benefitDescription}
                                </span>
                                <span className="rounded-full border border-visa/35 bg-visa-wash px-2.5 py-0.5 text-xs font-semibold text-visa tabular">
                                  +{formatMoney(item.claimableDeltaAmount)} ·{' '}
                                  {item.willComplete
                                    ? 'Full claim'
                                    : `${formatMoney(item.proposedUsedAmount)} of ${formatMoney(item.maxAmount)}`}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                {item.card && <span>{item.card.displayName}</span>}
                                {item.card?.playerLabel && (
                                  <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                    {item.card.playerLabel}
                                  </span>
                                )}
                                <span>Due {formatShortDate(item.cycleEndDate)}</span>
                              </div>
                              <ul className="mt-2 space-y-1">
                                {item.matchedLines.map((line) => (
                                  <li
                                    key={line.lineFingerprint}
                                    className="rounded bg-muted/70 px-2 py-1 font-mono text-[11px] text-foreground tabular"
                                  >
                                    {line.postedDate ?? 'Open'} · {line.description} · -
                                    {formatMoney(line.amount)}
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

              {/* Section 2: Ambiguous Multi-Card Credits */}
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
                              -{formatMoney(amb.line.amount)}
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
                              onChange={(e) =>
                                setResolvedAmbiguousByFp((prev) => ({
                                  ...prev,
                                  [amb.line.lineFingerprint]: e.target.value,
                                }))
                              }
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

              {/* Section 3: Missing / Unposted Credits */}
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
                            <span>Due {formatShortDate(missing.cycleEndDate)}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
                          <span className="font-display text-lg text-foreground tabular">
                            {formatMoney(missing.remainingAmount)}
                          </span>
                          {missing.usageWaySlug && (
                            <Link
                              href={`/benefits/how-to-use/${missing.usageWaySlug}`}
                              onClick={onClose}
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

              {/* Section 4: Disclosure for Already Claimed & Unmatched Lines */}
              {(preview.alreadyClaimedBenefits.length > 0 ||
                preview.unmatchedLines.length > 0) && (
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
                                <span className="font-semibold text-visa">Claimed</span>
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
                                <span>-{formatMoney(line.amount)}</span>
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
          )}
        </div>

        {/* Sticky Claim Footer */}
        {preview && claimSelections.length > 0 && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-5 py-4 sm:px-6">
            <div className="text-sm">
              <span className="font-semibold text-foreground tabular">
                {claimSelections.length} benefit{claimSelections.length === 1 ? '' : 's'}
              </span>{' '}
              <span className="text-muted-foreground tabular">
                ({formatMoney(selectedClaimTotal)}) selected
              </span>
            </div>
            <button
              type="button"
              disabled={isApplying}
              onClick={() => void handleApplyClaims()}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-visa px-5 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isApplying && <ArrowPathIcon className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {isApplying
                ? 'Recording claims…'
                : `Claim ${claimSelections.length} matched credit${claimSelections.length === 1 ? '' : 's'} (${formatMoney(selectedClaimTotal)})`}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
