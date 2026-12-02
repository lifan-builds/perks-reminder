// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Offline fallback page for PWA
 * Displayed when user is offline and tries to navigate to a page not in cache
 */

import { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: "Offline - Perks Reminder",
  description: "You are currently offline. Please check your internet connection.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function OfflinePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 text-center">
        <div>
          <svg
            className="mx-auto h-16 w-16 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192L5.636 18.364M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z"
            />
          </svg>
          <h2 className="mt-6 text-3xl font-extrabold text-gray-900">
            You&apos;re offline
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            It looks like you&apos;re not connected to the internet. Check your connection and try again.
          </p>
        </div>
        
        <div className="space-y-4">
          <a
            href=""
            className="group relative flex w-full justify-center rounded-md border border-transparent bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            Try again
          </a>

          <Link
            href="/"
            className="group relative flex w-full justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            Go to homepage
          </Link>
        </div>
        
        <div className="text-xs text-gray-500">
          <p>You can still view cached content while offline.</p>
        </div>
      </div>
    </div>
  );
}
