// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const card = await prisma.creditCard.findFirst({
      where: {
        id: id,
        userId: session.user.id // Ensure user owns the card
      },
      select: {
        id: true,
        name: true,
        issuer: true,
        lastFourDigits: true,
        nickname: true,
        playerLabel: true,
        openedDate: true,
        lifecycleStatus: true,
        closedDate: true,
        annualFeeAmount: true,
        annualFeeDueDate: true,
        signupBonusDeadline: true,
        spendDeadline: true,
        productChangedFrom: true,
        productChangedTo: true,
        lifecycleNotes: true,
        events: {
          orderBy: { eventDate: 'desc' },
          select: {
            id: true,
            eventType: true,
            eventDate: true,
            description: true,
          },
        },
      }
    });

    if (!card) {
      return NextResponse.json({ error: 'Card not found' }, { status: 404 });
    }

    return NextResponse.json(card);
  } catch (error) {
    console.error("Error fetching user card:", error);
    return NextResponse.json(
      { error: "Failed to fetch card" },
      { status: 500 }
    );
  }
}
