// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { Metadata } from 'next';
import Link from 'next/link';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Perks Reminder collects, uses, and protects your data. We store only what is needed to run the app and never sell your information.',
  alternates: {
    canonical: '/privacy',
  },
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-3xl py-8 sm:py-12">
      <h1 className="font-display text-3xl font-bold tracking-[-0.03em] text-foreground sm:text-4xl">
        Privacy Policy
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Last updated: December 2026
      </p>

      <div className="prose mt-8 max-w-none">
        <section>
          <h2>Overview</h2>
          <p>
            Perks Reminder is a free, open-source application that helps you track credit card
            benefits. We take your privacy seriously. This policy describes what data we collect
            and how we use it.
          </p>
        </section>

        <section>
          <h2>Data We Collect</h2>
          <ul>
            <li>
              <strong>Account data:</strong> When you sign in with Google, GitHub, or email, we
              store your email address and display name to authenticate your account.
            </li>
            <li>
              <strong>Your cards and benefits:</strong> Card names, opening dates, benefit details,
              and completion status you enter are stored to provide the tracking features. We never
              ask for bank credentials or full card numbers.
            </li>
            <li>
              <strong>Notification preferences:</strong> Email notification settings you choose in
              Settings.
            </li>
          </ul>
        </section>

        <section>
          <h2>How We Use Your Data</h2>
          <p>
            Your data is used only to run the app: to show your benefits dashboard, send optional
            email reminders, and support import/export. We do not sell, rent, or share your data
            with third parties for marketing or advertising.
          </p>
        </section>

        <section>
          <h2>Data Storage and Security</h2>
          <p>
            Data is stored on managed cloud PostgreSQL infrastructure with TLS encryption in
            transit. You can export or delete your data at any time from Settings.
          </p>
        </section>

        <section>
          <h2>Your Rights</h2>
          <p>
            You can export your data from Settings &rarr; Import &amp; Export Data. To stop using
            the app, you may sign out and discontinue use; reach out if you want your account and
            data removed.
          </p>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Questions about this policy? Email{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or open an issue on{' '}
            <a
              href="https://github.com/lifan-builds/perks-reminder/issues"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
            .
          </p>
        </section>
      </div>

      <div className="mt-10 border-t border-border pt-6">
        <Link href="/" className="text-sm font-medium text-brand-text hover:underline">
          &larr; Back to Home
        </Link>
      </div>
    </div>
  );
}
