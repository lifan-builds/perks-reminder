// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import { getServerSession } from 'next-auth/next';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import AddCustomBenefitClient from './AddCustomBenefitClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Add Custom Benefit',
  description: 'Track your own recurring coupons, discounts, or non-catalog statement credits.',
  alternates: {
    canonical: '/benefits/custom',
  },
};

export default async function AddCustomBenefitPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fbenefits%2Fcustom');
  }

  return <AddCustomBenefitClient />;
}
