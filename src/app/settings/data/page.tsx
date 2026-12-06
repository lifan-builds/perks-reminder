// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import DataManagementClient from './DataManagementClient';

export const metadata: Metadata = {
  title: 'Data Management - Settings',
  description: 'Export lossless ledger.json v2.0 backups or import from Perks Reminder Local.',
  alternates: {
    canonical: '/settings/data',
  },
};

export default async function DataManagementPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=/settings/data');
  }

  return <DataManagementClient />;
}
