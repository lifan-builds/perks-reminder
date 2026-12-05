// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import BenefitsDisplayClient from '@/components/BenefitsDisplayClient';
import { Metadata } from 'next';
import { loadBenefitDashboard } from '@/lib/benefit-dashboard';

export const metadata: Metadata = {
  title: "Benefits Dashboard - Track All Your Credit Card Benefits",
  description: "Track and manage all your credit card benefits in one place. Monitor upcoming credits, expiring benefits, and maximize your annual fee ROI.",
  keywords: [
    'credit card benefits dashboard',
    'track credit card benefits',
    'benefits tracker',
    'credit card perks',
    'annual fee ROI'
  ],
  alternates: {
    canonical: '/benefits',
  },
};

export default async function BenefitsDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fbenefits');
  }
  const userId = session.user.id;
  const params = await searchParams;
  const initialPlayerFilter =
    typeof params.player === 'string' && params.player.trim()
      ? params.player.trim()
      : undefined;
  const now = new Date();
  const dashboard = await loadBenefitDashboard(prisma, { userId, now });

  return (
    <BenefitsDisplayClient
      {...dashboard}
      nowIso={now.toISOString()}
      initialPlayerFilter={initialPlayerFilter}
    />
  );
}
