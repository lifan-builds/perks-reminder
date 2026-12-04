// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import type { DashboardCardSummary } from '@/lib/benefit-dashboard-client';
import { formatUsdFixed } from '@/lib/format-currency-date';
import {
  ALL_PLAYERS_FILTER,
  type HouseholdPlayerSummary,
} from '@/lib/household-players';
import type {
  StatementReconcileApplyResult,
  StatementReconcilePreviewResult,
} from '@/lib/statement-reconciler/types';
import {
  applyOptimisticReconcileResult,
  buildReconcilerClaimSelections,
  computeSelectedClaimTotal,
} from './reconciler/reconciler-ledger-state';
import ReconcilerInputForm from './reconciler/ReconcilerInputForm';
import ReconcilerPreviewLedger from './reconciler/ReconcilerPreviewLedger';

export { applyOptimisticReconcileResult };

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

export default function StatementReconcilerDrawer({
  open,
  onClose,
  cards,
  householdSummary,
  initialPlayerFilter = ALL_PLAYERS_FILTER,
  onAppliedClaims,
}: StatementReconcilerDrawerProps) {
  const headingId = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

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
  const [isScanning, setIsScanning] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<StatementReconcilePreviewResult | null>(null);
  const [selectedStatusIds, setSelectedStatusIds] = useState<Set<string>>(new Set());
  const [resolvedAmbiguousByFp, setResolvedAmbiguousByFp] = useState<Record<string, string>>({});
  const [applySuccessBanner, setApplySuccessBanner] = useState<{
    updatedCount: number;
    totalRecordedAmount: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [open, onClose]);

  const runScan = async (overrides?: { text?: string; file?: File | null }) => {
    const effectiveText = overrides?.text !== undefined ? overrides.text : statementText;
    const effectiveFile = overrides?.file !== undefined ? overrides.file : uploadedFile;

    if (!effectiveFile && !effectiveText.trim()) {
      setErrorMessage('Upload a statement PDF, CSV, or paste statement lines first.');
      return;
    }

    setIsScanning(true);
    setErrorMessage(null);
    setApplySuccessBanner(null);

    try {
      let response: Response;
      if (effectiveFile) {
        const formData = new FormData();
        formData.append('file', effectiveFile);
        if (effectiveText.trim()) formData.append('text', effectiveText.trim());
        if (playerScope && playerScope !== ALL_PLAYERS_FILTER) {
          formData.append('playerFilter', playerScope);
        }
        if (selectedCardId) formData.append('creditCardId', selectedCardId);
        response = await fetch('/api/benefits/reconcile', { method: 'POST', body: formData });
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
      setSelectedStatusIds(new Set(previewData.matchedBenefits.map((m) => m.benefitStatusId)));
      setResolvedAmbiguousByFp({});
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Network error while reconciling statement.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const claimSelections = useMemo(
    () => buildReconcilerClaimSelections(preview, selectedStatusIds, resolvedAmbiguousByFp),
    [preview, selectedStatusIds, resolvedAmbiguousByFp]
  );

  const selectedClaimTotal = useMemo(
    () => computeSelectedClaimTotal(preview, selectedStatusIds, resolvedAmbiguousByFp),
    [preview, selectedStatusIds, resolvedAmbiguousByFp]
  );

  const handleApplyClaims = async () => {
    if (claimSelections.length === 0) return;
    setIsApplying(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/benefits/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply', claims: claimSelections }),
      });
      const result = (await response.json()) as StatementReconcileApplyResult & { error?: string };
      if (!response.ok || !result.success) {
        setErrorMessage(result?.error || 'Failed to record claimed benefits.');
        return;
      }

      setApplySuccessBanner({
        updatedCount: result.updatedCount,
        totalRecordedAmount: result.totalRecordedAmount,
      });
      onAppliedClaims?.(result.updatedStatuses);

      const snapshotAmbiguous = { ...resolvedAmbiguousByFp };
      setPreview((current) =>
        current ? applyOptimisticReconcileResult(current, result, snapshotAmbiguous) : null
      );
      setSelectedStatusIds(new Set());
      setResolvedAmbiguousByFp({});
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to apply statement claims.');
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
        <header className="security-paper flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <p className="field-label">Statement audit</p>
            <h2
              id={headingId}
              className="font-display mt-1 text-2xl leading-tight text-foreground sm:text-3xl"
            >
              Reconcile statement credits
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Drop a statement PDF or CSV—or paste activity rows—to match posted credits and spot what still hasn&apos;t posted before Dec 31.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close statement reconciler"
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <XMarkIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          <ReconcilerInputForm
            cards={cards}
            householdSummary={householdSummary}
            playerScope={playerScope}
            onPlayerScopeChange={(next) => {
              setPlayerScopeOverride({ baseFilter: initialPlayerFilter, value: next });
              setSelectedCardId('');
            }}
            selectedCardId={selectedCardId}
            onSelectedCardIdChange={setSelectedCardId}
            statementText={statementText}
            onStatementTextChange={setStatementText}
            uploadedFile={uploadedFile}
            onUploadedFileChange={(file) => {
              setUploadedFile(file);
              setErrorMessage(null);
            }}
            isScanning={isScanning}
            onScan={() => void runScan()}
            onTrySampleLines={(sample) => {
              setUploadedFile(null);
              setStatementText(sample);
              setErrorMessage(null);
              void runScan({ text: sample, file: null });
            }}
          />

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-stamp/40 bg-stamp-wash p-3.5 text-sm text-foreground"
            >
              <ExclamationTriangleIcon
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-stamp"
                aria-hidden="true"
              />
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
                {formatUsdFixed(applySuccessBanner.totalRecordedAmount)} recorded for this cycle).
              </span>
            </div>
          )}

          {preview && (
            <ReconcilerPreviewLedger
              preview={preview}
              selectedStatusIds={selectedStatusIds}
              onToggleStatusSelection={(statusId) => {
                setSelectedStatusIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(statusId)) next.delete(statusId);
                  else next.add(statusId);
                  return next;
                });
              }}
              onSelectAllMatched={(selectAll) => {
                setSelectedStatusIds(
                  selectAll
                    ? new Set(preview.matchedBenefits.map((m) => m.benefitStatusId))
                    : new Set()
                );
              }}
              resolvedAmbiguousByFp={resolvedAmbiguousByFp}
              onResolveAmbiguous={(fp, statusId) => {
                setResolvedAmbiguousByFp((prev) => ({ ...prev, [fp]: statusId }));
              }}
              onNavigateClose={onClose}
            />
          )}
        </div>

        {preview && claimSelections.length > 0 && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-5 py-4 sm:px-6">
            <div className="text-sm">
              <span className="font-semibold text-foreground tabular">
                {claimSelections.length} benefit{claimSelections.length === 1 ? '' : 's'}
              </span>{' '}
              <span className="text-muted-foreground tabular">
                ({formatUsdFixed(selectedClaimTotal)}) selected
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
                : `Claim ${claimSelections.length} matched credit${claimSelections.length === 1 ? '' : 's'} (${formatUsdFixed(selectedClaimTotal)})`}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
