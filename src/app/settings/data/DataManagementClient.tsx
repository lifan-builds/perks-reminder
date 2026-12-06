// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';

export default function DataManagementClient() {
  // Lossless Ledger v2.0 state
  const [ledgerFile, setLedgerFile] = useState<File | null>(null);
  const [ledgerMode, setLedgerMode] = useState<'merge' | 'replace'>('merge');
  const [isImportingLedger, setIsImportingLedger] = useState(false);
  const [ledgerMessage, setLedgerMessage] = useState<string | null>(null);
  const [ledgerError, setLedgerError] = useState(false);
  const [isLedgerPending, startLedgerTransition] = useTransition();

  // Legacy cards-only (v1.1) state
  const [file, setFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();

  const handleLedgerFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      setLedgerFile(event.target.files[0]);
      setLedgerMessage(null);
      setLedgerError(false);
    }
  };

  const handleLedgerImport = async () => {
    if (!ledgerFile) {
      setLedgerMessage('Please select a ledger.json v2.0 file to import.');
      setLedgerError(true);
      return;
    }

    if (
      ledgerMode === 'replace' &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'Replace mode will overwrite all existing cards, benefit statuses, tracking preferences, and statement claims in your Web account with the uploaded file. Continue?'
      )
    ) {
      return;
    }

    setIsImportingLedger(true);
    setLedgerMessage('Importing ledger v2.0...');
    setLedgerError(false);

    const formData = new FormData();
    formData.append('file', ledgerFile);
    formData.append('mode', ledgerMode);

    try {
      const response = await fetch('/api/ledger/import', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        setLedgerMessage(`Import failed: ${data.message || 'Unknown error'}`);
        setLedgerError(true);
      } else {
        setLedgerMessage(data.message || 'Ledger v2.0 imported successfully!');
        setLedgerError(false);
        setLedgerFile(null);
      }
    } catch (error) {
      console.error('Ledger v2.0 import fetch error:', error);
      setLedgerMessage('An error occurred during ledger import. Please check the console.');
      setLedgerError(true);
    } finally {
      setIsImportingLedger(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      setFile(event.target.files[0]);
      setImportMessage(null);
      setImportErrors([]);
    }
  };

  const handleImport = async () => {
    if (!file) {
      setImportMessage('Please select a JSON file to import.');
      return;
    }

    setIsImporting(true);
    setImportMessage('Importing...');
    setImportErrors([]);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/user-cards/import', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        setImportMessage(`Import failed: ${result.message || 'Unknown error'}`);
        if (result.errors && Array.isArray(result.errors)) {
          setImportErrors(result.errors);
        }
      } else {
        setImportMessage(result.message || 'Import successful!');
        setImportErrors(result.errors || []);
        setFile(null);
      }
    } catch (error) {
      console.error('Import fetch error:', error);
      setImportMessage('An error occurred during import. Please check the console.');
      setImportErrors([]);
    } finally {
      setIsImporting(false);
    }
  };

  const fileInputClass =
    'block min-h-11 w-full rounded-lg border border-input bg-background text-base text-foreground file:mr-4 file:h-full file:cursor-pointer file:border-0 file:border-r file:border-border file:bg-secondary file:px-4 file:py-2.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm';

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Data Management"
        description="Export a lossless ledger.json v2.0 for Perks Reminder Local (MCP/CLI), or restore a backup."
      >
        <Link href="/settings" className="btn-secondary min-h-9 px-3.5 text-xs">
          Back to Settings
        </Link>
      </PageHeader>

      <div className="space-y-5">
        <section className="surface-card p-5 sm:p-6">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground sm:text-lg">
              Full Ledger v2.0 (Local MCP &amp; Lossless Backup)
            </h2>
            <span className="rounded-full bg-visa-wash px-2.5 py-0.5 text-xs font-medium text-visa">
              Recommended
            </span>
          </div>
          <p className="mb-4 text-sm leading-6 text-muted-foreground">
            Exports every card, timeline event, benefit cycle usage status, tracking preference (
            <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">AUTO_CLAIM</code>{' '}
            /{' '}
            <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">IGNORE</code>
            ), custom benefit, and statement claim in portable{' '}
            <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">ledger.json</code>{' '}
            v2.0 format — compatible with{' '}
            <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">perks-reminder import</code>{' '}
            and Local MCP.
          </p>

          <div className="mb-6">
            <a
              href="/api/ledger/export"
              download
              className="btn-brand min-h-10 px-4"
            >
              Download Full Ledger (v2.0)
            </a>
          </div>

          <div className="border-t border-border pt-5">
            <h3 className="mb-1.5 text-sm font-semibold text-foreground sm:text-base">
              Import Full Ledger (v2.0)
            </h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Upload a{' '}
              <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">ledger.json</code>{' '}
              v2.0 exported from Perks Reminder Local or Web.
            </p>
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-3 text-sm transition-colors ${
                    ledgerMode === 'merge'
                      ? 'border-brand bg-brand-wash/45 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-foreground/25 hover:bg-secondary/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="ledgerImportMode"
                    value="merge"
                    checked={ledgerMode === 'merge'}
                    onChange={() => setLedgerMode('merge')}
                    disabled={isImportingLedger || isLedgerPending}
                    className="accent-brand"
                  />
                  <span>Merge into account (preserves existing data)</span>
                </label>
                <label
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-3 text-sm transition-colors ${
                    ledgerMode === 'replace'
                      ? 'border-stamp/50 bg-stamp-wash/50 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-foreground/25 hover:bg-secondary/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="ledgerImportMode"
                    value="replace"
                    checked={ledgerMode === 'replace'}
                    onChange={() => setLedgerMode('replace')}
                    disabled={isImportingLedger || isLedgerPending}
                    className="accent-stamp"
                  />
                  <span>Replace entire account</span>
                </label>
              </div>

              <input
                id="ledger-v2-file-input"
                type="file"
                accept=".json"
                onChange={handleLedgerFileChange}
                disabled={isImportingLedger || isLedgerPending}
                className={fileInputClass}
                key={ledgerFile ? 'ledger-selected' : 'no-ledger'}
              />

              <button
                type="button"
                onClick={() => startLedgerTransition(() => handleLedgerImport())}
                disabled={!ledgerFile || isImportingLedger || isLedgerPending}
                className={
                  ledgerMode === 'replace'
                    ? 'inline-flex min-h-10 cursor-pointer items-center justify-center rounded-[9px] border border-transparent bg-stamp px-4 text-sm font-medium text-stamp-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'
                    : 'btn-brand min-h-10 cursor-pointer px-4'
                }
              >
                {isLedgerPending || isImportingLedger ? 'Importing...' : `Import Ledger (${ledgerMode})`}
              </button>

              {ledgerMessage && (
                <p
                  role={ledgerError ? 'alert' : 'status'}
                  className={`rounded-xl border px-4 py-2.5 text-sm ${
                    ledgerError
                      ? 'border-stamp/30 bg-stamp-wash text-stamp'
                      : 'border-visa/30 bg-visa-wash text-visa'
                  }`}
                >
                  {ledgerMessage}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="surface-card p-5 sm:p-6">
          <h2 className="mb-1.5 text-base font-semibold tracking-[-0.01em] text-foreground">
            Cards-Only Export (Legacy v1.1)
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Download a JSON file containing only your added credit cards and opening dates (excludes benefit usage history and tracking preferences).
          </p>
          <a
            href="/api/user-cards/export"
            download
            className="btn-secondary min-h-10 px-4"
          >
            Download Cards Only (v1.1)
          </a>
        </section>

        <section className="surface-card p-5 sm:p-6">
          <h2 className="mb-1.5 text-base font-semibold tracking-[-0.01em] text-foreground">
            Import Cards-Only File (Legacy v1.0 / v1.1)
          </h2>
          <p className="mb-4 text-sm leading-6 text-muted-foreground">
            Upload a previously exported legacy JSON file (
            <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">perks_reminder_data_*.json</code>{' '}
            or{' '}
            <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">couponcycle_data_*.json</code>
            ) to add cards to your account. Existing cards with the same name, issuer, and opening date will be skipped.
          </p>
          <div className="space-y-4">
            <input
              id="import-file-input"
              type="file"
              accept=".json"
              onChange={handleFileChange}
              disabled={isImporting || isPending}
              className={fileInputClass}
              key={file ? 'file-selected' : 'no-file'}
            />
            <button
              type="button"
              onClick={() => startTransition(() => handleImport())}
              disabled={!file || isImporting || isPending}
              className="btn-secondary min-h-10 cursor-pointer px-4"
            >
              {isPending ? 'Processing...' : isImporting ? 'Importing...' : 'Import Legacy File'}
            </button>
            {importMessage && (
              <p
                role={importErrors.length > 0 || importMessage.toLowerCase().includes('fail') ? 'alert' : 'status'}
                className={`rounded-xl border px-4 py-2.5 text-sm ${
                  importErrors.length > 0 || importMessage.toLowerCase().includes('fail')
                    ? 'border-stamp/30 bg-stamp-wash text-stamp'
                    : 'border-visa/30 bg-visa-wash text-visa'
                }`}
              >
                {importMessage}
              </p>
            )}
            {importErrors.length > 0 && (
              <div className="rounded-xl border border-stamp/30 bg-stamp-wash/60 p-4">
                <h3 className="mb-1 text-xs font-semibold text-stamp">
                  Import errors
                </h3>
                <ul className="list-inside list-disc space-y-1 text-sm text-stamp">
                  {importErrors.map((error, index) => (
                    <li key={index}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
