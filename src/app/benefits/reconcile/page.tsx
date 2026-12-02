// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { loadBenefitDashboard } from '@/lib/benefit-dashboard';
import BenefitsDisplayClient from '@/components/BenefitsDisplayClient';

export const metadata: Metadata = {
  title: 'Statement Credit Reconciler — Perks Reminder',
  description:
    'Upload or paste a credit card statement PDF, CSV, or activity lines to reconcile posted statement credits against your tracked benefits.',
  alternates: { canonical: '/benefits/reconcile' },
};

export default async function BenefitsReconcilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/api/auth/signin?callbackUrl=/benefits/reconcile');
  }
  const params = await searchParams;
  const initialPlayerFilter =
    typeof params.player === 'string' && params.player.trim()
      ? params.player.trim()
      : undefined;
  const now = new Date();
  const dashboard = await loadBenefitDashboard(prisma, {
    userId: session.user.id,
    now,
  });

  return (
    <BenefitsDisplayClient
      {...dashboard}
      nowIso={now.toISOString()}
      initialPlayerFilter={initialPlayerFilter}
      initialReconcilerOpen={true}
    />
  );
}
