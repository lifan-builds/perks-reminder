// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Data Management"
        description="Export a lossless ledger.json v2.0 for Perks Reminder Local (MCP/CLI), or restore a backup."
      />

      <div className="mb-6 rounded-lg border border-blue-200 bg-white p-5 shadow-sm dark:border-blue-800/70 dark:bg-gray-800">
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
            Full Ledger v2.0 (Local MCP &amp; Lossless Backup)
          </h2>
          <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
            Recommended
          </span>
        </div>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
          Exports every card, timeline event, benefit cycle usage status, tracking preference
          (<code className="font-mono text-xs">AUTO_CLAIM</code> / <code className="font-mono text-xs">IGNORE</code>),
          custom benefit, and statement claim in portable <code className="font-mono text-xs">ledger.json</code> v2.0 format — compatible
          with <code className="font-mono text-xs">perks-reminder import</code> and Local MCP.
        </p>

        <div className="mb-6">
          <Button asChild>
            <a href="/api/ledger/export" download>Download Full Ledger (v2.0)</a>
          </Button>
        </div>

        <div className="border-t border-gray-200 pt-5 dark:border-gray-700">
          <h3 className="mb-2 text-base font-semibold text-gray-900 dark:text-gray-100">
            Import Full Ledger (v2.0)
          </h3>
          <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
            Upload a <code className="font-mono text-xs">ledger.json</code> v2.0 exported from Perks Reminder Local or Web.
          </p>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700 dark:text-gray-200">
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="ledgerImportMode"
                  value="merge"
                  checked={ledgerMode === 'merge'}
                  onChange={() => setLedgerMode('merge')}
                  disabled={isImportingLedger || isLedgerPending}
                />
                <span>Merge into account (preserves existing data)</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="ledgerImportMode"
                  value="replace"
                  checked={ledgerMode === 'replace'}
                  onChange={() => setLedgerMode('replace')}
                  disabled={isImportingLedger || isLedgerPending}
                />
                <span>Replace entire account</span>
              </label>
            </div>

            <Input
              id="ledger-v2-file-input"
              type="file"
              accept=".json"
              onChange={handleLedgerFileChange}
              disabled={isImportingLedger || isLedgerPending}
              className="dark:bg-gray-700 dark:border-gray-600 dark:text-gray-300 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-50 dark:file:bg-blue-900/20 file:text-blue-700 dark:file:text-blue-300 hover:file:bg-blue-100 dark:hover:file:bg-blue-900/30"
              key={ledgerFile ? 'ledger-selected' : 'no-ledger'}
            />

            <Button
              onClick={() => startLedgerTransition(() => handleLedgerImport())}
              disabled={!ledgerFile || isImportingLedger || isLedgerPending}
            >
              {isLedgerPending || isImportingLedger ? 'Importing...' : `Import Ledger (${ledgerMode})`}
            </Button>

            {ledgerMessage && (
              <p className={`text-sm ${ledgerError ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                {ledgerMessage}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="text-lg font-semibold mb-2 text-gray-900 dark:text-gray-100">
          Cards-Only Export (Legacy v1.1)
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          Download a JSON file containing only your added credit cards and opening dates (excludes benefit usage history and tracking preferences).
        </p>
        <Button variant="outline" asChild>
          <a href="/api/user-cards/export" download>Download Cards Only (v1.1)</a>
        </Button>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <h2 className="text-lg font-semibold mb-2 text-gray-900 dark:text-gray-100">
          Import Cards-Only File (Legacy v1.0 / v1.1)
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          Upload a previously exported legacy JSON file (<code className="font-mono text-xs">perks_reminder_data_*.json</code> or{' '}
          <code className="font-mono text-xs">couponcycle_data_*.json</code>) to add cards to your account.
          Existing cards with the same name, issuer, and opening date will be skipped.
        </p>
        <div className="space-y-4">
          <Input
            id="import-file-input"
            type="file"
            accept=".json"
            onChange={handleFileChange}
            disabled={isImporting || isPending}
            className="dark:bg-gray-700 dark:border-gray-600 dark:text-gray-300 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-50 dark:file:bg-blue-900/20 file:text-blue-700 dark:file:text-blue-300 hover:file:bg-blue-100 dark:hover:file:bg-blue-900/30"
            key={file ? 'file-selected' : 'no-file'}
          />
          <Button
            variant="outline"
            onClick={() => startTransition(() => handleImport())}
            disabled={!file || isImporting || isPending}
          >
            {isPending ? 'Processing...' : isImporting ? 'Importing...' : 'Import Legacy File'}
          </Button>
          {importMessage && (
            <p className={`text-sm ${importErrors.length > 0 || importMessage.toLowerCase().includes('fail') ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
              {importMessage}
            </p>
          )}
          {importErrors.length > 0 && (
            <div className="mt-2 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700/50 rounded-md">
              <h3 className="text-sm font-medium text-red-800 dark:text-red-300 mb-1">Import Errors:</h3>
              <ul className="list-disc list-inside text-sm text-red-700 dark:text-red-400 space-y-1">
                {importErrors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
