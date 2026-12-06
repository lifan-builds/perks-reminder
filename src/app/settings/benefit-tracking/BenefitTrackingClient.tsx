// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { resetBenefitTrackingPreferenceAction } from '@/app/benefits/actions';

export interface TrackedBenefitPreference {
  id: string;
  mode: 'AUTO_CLAIM' | 'IGNORE';
  description: string;
  category: string;
  cardLabel: string;
}

const MODE_COPY: Record<TrackedBenefitPreference['mode'], { label: string; detail: string }> = {
  AUTO_CLAIM: {
    label: 'Auto-claimed',
    detail: 'Each new cycle opens already claimed and still counts toward ROI.',
  },
  IGNORE: {
    label: 'Ignored',
    detail: 'Hidden from the dashboard and excluded from claimed value and ROI.',
  },
};

export default function BenefitTrackingClient({
  preferences,
}: {
  preferences: TrackedBenefitPreference[];
}) {
  const [isPending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleReset = (preferenceId: string) => {
    const formData = new FormData();
    formData.append('preferenceId', preferenceId);
    setPendingId(preferenceId);

    startTransition(async () => {
      try {
        setError(null);
        await resetBenefitTrackingPreferenceAction(formData);
      } catch (resetError) {
        console.error('Failed to reset tracking preference:', resetError);
        setError(
          resetError instanceof Error ? resetError.message : 'Failed to reset tracking preference.'
        );
      } finally {
        setPendingId(null);
      }
    });
  };

  if (preferences.length === 0) {
    return (
      <div className="tensegrity-panel p-8 text-center">
        <p className="mx-auto max-w-md text-sm leading-6 text-muted-foreground">
          Every benefit is tracked normally. Use the tracking menu on any benefit to claim it
          automatically or ignore it.
        </p>
        <Link
          href="/benefits"
          className="tensegrity-btn-secondary mt-5 min-h-9 px-4 text-xs"
        >
          Go to benefits
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p
          role="alert"
          className="rounded-[2px] border border-stamp/40 bg-stamp-wash px-4 py-3 text-sm text-stamp"
        >
          {error}
        </p>
      )}

      <div className="tensegrity-panel divide-y divide-border overflow-hidden">
        {preferences.map((preference) => (
          <div
            key={preference.id}
            className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {preference.description}
                </span>
                <span
                  className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    preference.mode === 'AUTO_CLAIM'
                      ? 'border-visa/35 bg-visa-wash text-visa'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {MODE_COPY[preference.mode].label}
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                {preference.cardLabel} · {preference.category}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {MODE_COPY[preference.mode].detail}
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleReset(preference.id)}
              disabled={isPending && pendingId === preference.id}
              className="tensegrity-btn-secondary !min-h-8 shrink-0 !px-3.5 !py-1 !text-xs"
            >
              {isPending && pendingId === preference.id ? 'Resetting…' : 'Track normally'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
