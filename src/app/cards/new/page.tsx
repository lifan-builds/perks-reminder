// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import AddNewCardClient, { type CardWithBenefits } from './AddNewCardClient';

export const dynamic = 'force-dynamic';

export default async function AddNewCardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fcards%2Fnew');
  }

  const cards = await prisma.predefinedCard.findMany({
    include: {
      benefits: {
        orderBy: { maxAmount: 'desc' },
      },
    },
    orderBy: [
      { issuer: 'asc' },
      { name: 'asc' },
    ],
  });

  const initialCards: CardWithBenefits[] = cards.map((card) => ({
    id: card.id,
    name: card.name,
    issuer: card.issuer,
    annualFee: card.annualFee,
    imageUrl: card.imageUrl,
    benefits: card.benefits.map((benefit) => ({
      id: benefit.id,
      category: benefit.category,
      description: benefit.description,
      maxAmount: benefit.maxAmount,
      frequency: benefit.frequency,
    })),
  }));

  return <AddNewCardClient initialCards={initialCards} />;
}
