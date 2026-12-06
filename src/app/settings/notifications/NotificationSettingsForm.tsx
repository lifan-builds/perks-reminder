// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useTransition } from 'react';

interface NotificationSettings {
  notifyNewBenefit: boolean;
  notifyBenefitExpiration: boolean;
  notifyExpirationDays: number;
}

interface NotificationSettingsFormProps {
  initialSettings: NotificationSettings;
  updateAction: (formData: FormData) => Promise<void>;
}

export default function NotificationSettingsForm({
  initialSettings,
  updateAction,
}: NotificationSettingsFormProps) {
  const [isPending, startTransition] = useTransition();
  const [saveStatus, setSaveStatus] = useState<{
    type: 'success' | 'error' | null;
    message: string;
  }>({ type: null, message: '' });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      try {
        await updateAction(formData);
        setSaveStatus({
          type: 'success',
          message: 'Settings saved successfully!',
        });
        setTimeout(() => {
          setSaveStatus({ type: null, message: '' });
        }, 3000);
      } catch (error) {
        console.error('Failed to update notification settings:', error);
        setSaveStatus({
          type: 'error',
          message: 'Failed to save settings. Please try again.',
        });
        setTimeout(() => {
          setSaveStatus({ type: null, message: '' });
        }, 5000);
      }
    });
  };

  return (
    <div>
      {saveStatus.type && (
        <div
          role={saveStatus.type === 'error' ? 'alert' : 'status'}
          className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
            saveStatus.type === 'success'
              ? 'border-visa/30 bg-visa-wash text-visa'
              : 'border-stamp/30 bg-stamp-wash text-stamp'
          }`}
        >
          <div className="flex items-center gap-2">
            {saveStatus.type === 'success' ? (
              <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
            <span>{saveStatus.message}</span>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="surface-card divide-y divide-border overflow-hidden"
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-5 items-center">
              <input
                id="notifyNewBenefit"
                name="notifyNewBenefit"
                type="checkbox"
                defaultChecked={initialSettings.notifyNewBenefit}
                className="h-4 w-4 rounded-sm border-input accent-brand"
              />
            </div>
            <div className="text-sm">
              <label htmlFor="notifyNewBenefit" className="font-semibold text-foreground">
                New Benefit Notifications
              </label>
              <p className="mt-0.5 text-muted-foreground">
                Send an email when a new benefit cycle becomes available (e.g., start of month/quarter/year).
              </p>
            </div>
          </div>
        </div>

        <div id="notifyBenefitExpiration" className="scroll-mt-24 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-5 items-center">
              <input
                id="notifyBenefitExpirationInput"
                name="notifyBenefitExpiration"
                type="checkbox"
                defaultChecked={initialSettings.notifyBenefitExpiration}
                className="h-4 w-4 rounded-sm border-input accent-brand"
              />
            </div>
            <div className="text-sm">
              <label htmlFor="notifyBenefitExpirationInput" className="font-semibold text-foreground">
                Benefit Expiration Reminder
              </label>
              <p className="mt-0.5 text-muted-foreground">
                Send an email reminder before a benefit cycle is about to expire.
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <label htmlFor="notifyExpirationDays" className="block text-sm font-semibold text-foreground">
            Days Before Benefit Expiration to Notify
          </label>
          <div className="mt-2">
            <input
              type="number"
              id="notifyExpirationDays"
              name="notifyExpirationDays"
              min="1"
              defaultValue={initialSettings.notifyExpirationDays}
              required
              className="block min-h-11 w-full max-w-xs rounded-lg border border-input bg-background px-3.5 text-base tabular-nums text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Enter the number of days before the benefit cycle end date to receive the reminder.
          </p>
        </div>

        <div className="bg-secondary/45 px-5 py-4 sm:px-6">
          <button
            type="submit"
            disabled={isPending}
            className="btn-brand min-h-10 cursor-pointer px-5"
          >
            {isPending ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
} 
