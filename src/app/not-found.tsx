// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col justify-center py-16 sm:py-24">
      <div className="surface-card p-6 text-center sm:p-9">
        <p className="font-mono text-xs font-medium text-muted-foreground tabular-nums">404</p>
        <h1 className="font-display mt-3 text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-[1.75rem]">
          Page not found
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
          The page you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Link href="/" className="btn-brand min-h-10 px-4">
            Back to Home
          </Link>
          <Link href="/benefits" className="btn-secondary min-h-10 px-4">
            Open Benefits
          </Link>
        </div>
      </div>
    </div>
  );
}
