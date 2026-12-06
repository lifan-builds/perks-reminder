// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { updateNotificationSettingsAction } from './actions';
import NotificationSettingsForm from './NotificationSettingsForm';
import PageHeader from '@/components/ui/PageHeader';

export default async function NotificationSettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fsettings%2Fnotifications');
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      notifyNewBenefit: true,
      notifyBenefitExpiration: true,
      notifyExpirationDays: true,
    },
  });

  if (!user) {
    throw new Error('User not found.');
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Notification Settings"
        description="Choose which credit card benefit reminders should reach your inbox."
      >
        <Link href="/settings" className="btn-secondary min-h-9 px-3.5 text-xs">
          Back to Settings
        </Link>
      </PageHeader>

      <NotificationSettingsForm 
        initialSettings={user}
        updateAction={updateNotificationSettingsAction}
      />

      <div className="surface-card mt-6 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-foreground">Additional Settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Import and export your credit card and benefit data in lossless{' '}
          <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
            ledger.json
          </code>{' '}
          v2.0 format.
        </p>
        <div className="mt-4">
          <Link href="/settings/data" className="btn-secondary min-h-9 px-4 text-xs">
            Data Management
          </Link>
        </div>
      </div>
    </div>
  );
} 
