// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled page error:', error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col justify-center py-16 sm:py-24">
      <div className="surface-card p-6 text-center sm:p-9">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stamp-wash text-stamp-text">
          <ExclamationTriangleIcon className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] text-foreground">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          We ran into an unexpected problem loading this view. Your saved cards and perks are safe.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="btn-brand min-h-10 cursor-pointer px-4"
          >
            Try again
          </button>
          <Link href="/" className="btn-secondary min-h-10 px-4">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
