// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useMemo, useRef, useState } from 'react';
import { ArrowPathIcon, DocumentArrowUpIcon } from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import type { DashboardCardSummary } from '@/lib/benefit-dashboard-client';
import {
  buildHouseholdPlayerOptions,
  matchesPlayerFilter,
  type HouseholdPlayerSummary,
} from '@/lib/household-players';

export const SAMPLE_STATEMENT_SNIPPET = `Account Ending 4-71005
Statement Period: 12/01/2026 - 12/31/2026
12/04/2026  PLATINUM SAKS CREDIT  -$50.00
12/06/2026  PLATINUM DIGITAL ENTERTAINMENT CREDIT  -$25.00
12/09/2026  AMEX AIRLINE FEE REIMBURSEMENT  -$100.00`;

interface ReconcilerInputFormProps {
  cards: readonly DashboardCardSummary[];
  householdSummary: HouseholdPlayerSummary;
  playerScope: string;
  onPlayerScopeChange: (nextScope: string) => void;
  selectedCardId: string;
  onSelectedCardIdChange: (cardId: string) => void;
  statementText: string;
  onStatementTextChange: (text: string) => void;
  uploadedFile: File | null;
  onUploadedFileChange: (file: File | null) => void;
  isScanning: boolean;
  onScan: () => void;
  onTrySampleLines: (sampleText: string) => void;
}

export default function ReconcilerInputForm({
  cards,
  householdSummary,
  playerScope,
  onPlayerScopeChange,
  selectedCardId,
  onSelectedCardIdChange,
  statementText,
  onStatementTextChange,
  uploadedFile,
  onUploadedFileChange,
  isScanning,
  onScan,
  onTrySampleLines,
}: ReconcilerInputFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const playerOptions = useMemo(
    () => buildHouseholdPlayerOptions(householdSummary),
    [householdSummary]
  );

  const scopedCards = useMemo(
    () => cards.filter((card) => matchesPlayerFilter(card, playerScope)),
    [cards, playerScope]
  );

  const clearUploadedFileInput = () => {
    onUploadedFileChange(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {playerOptions.length > 1 && (
          <div>
            <label htmlFor="reconciler-player-scope" className="field-label block">
              Cardholder scope
            </label>
            <select
              id="reconciler-player-scope"
              value={playerScope}
              onChange={(e) => onPlayerScopeChange(e.target.value)}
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
            onChange={(e) => onSelectedCardIdChange(e.target.value)}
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
              onUploadedFileChange(dropped);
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
              onUploadedFileChange(chosen);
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
                onClick={clearUploadedFileInput}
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
                if (fileInputRef.current) {
                  fileInputRef.current.value = '';
                }
                onTrySampleLines(SAMPLE_STATEMENT_SNIPPET);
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
            onChange={(e) => onStatementTextChange(e.target.value)}
            placeholder={
              '12/05/2026  PLATINUM SAKS CREDIT  -$50.00\n12/08/2026  AMEX DINING CREDIT  -$10.00'
            }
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
            onClick={onScan}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isScanning && <ArrowPathIcon className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {isScanning ? 'Scanning…' : 'Scan statement'}
          </button>
        </div>
      </div>
    </>
  );
}
