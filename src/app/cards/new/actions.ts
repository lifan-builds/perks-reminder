// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use server';

// import { prisma } from '@/lib/prisma'; // Removed unused import
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
// import { calculateBenefitCycle, calculateOneTimeBenefitLifetime } from '@/lib/benefit-cycle'; // Removed unused imports
// import { BenefitFrequency, BenefitCycleAlignment } from '@/generated/prisma'; // Also remove this as it's not used after refactor
import { createCardForUser } from '@/lib/actions/cardUtils';
import { isAmexCard, validateCardDigits } from '@/lib/cardDisplayUtils';
import { normalizePlayerLabel } from '@/lib/household-players';
import { AMEX_READER_SUGGESTION_PARAM } from '@/lib/amex-reader-suggestion';
import { loadAmexReaderSuggestion } from '@/lib/amex-reader-suggestion.server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const bulkCardItemSchema = z.object({
  predefinedCardId: z.string().cuid(),
  nickname: z.string().max(50).optional().default(''),
  owner: z.string().max(50).optional().default(''),
  lastFourDigits: z.string().max(5).optional().default(''),
});

const bulkCardsSchema = z.array(bulkCardItemSchema).min(1).max(50);

async function benefitsPathAfterAdding(userId: string, addedAmex: boolean): Promise<string> {
  return addedAmex && await loadAmexReaderSuggestion(userId)
    ? `/benefits?${AMEX_READER_SUGGESTION_PARAM}=1`
    : '/benefits';
}

export async function addCardAction(formData: FormData) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    redirect('/api/auth/signin?callbackUrl=/cards/new');
  }
  const userId = session.user.id;

  const predefinedCardId = formData.get('predefinedCardId') as string;
  const openedMonthString = formData.get('openedMonth') as string | null;
  const openedYearString = formData.get('openedYear') as string | null;
  const lastFourDigits = formData.get('lastFourDigits') as string | null;
  const nickname = formData.get('nickname') as string | null;
  const playerLabel = formData.get('playerLabel') as string | null;

  if (!predefinedCardId) {
    throw new Error('Predefined card ID is missing.');
  }

  let openedDate: Date | null = null;
  if (openedMonthString && openedYearString) {
    const month = parseInt(openedMonthString, 10);
    const year = parseInt(openedYearString, 10);
    if (!isNaN(month) && month >= 1 && month <= 12 && !isNaN(year)) {
      openedDate = new Date(Date.UTC(year, month - 1, 1));
    } else {
      throw new Error('Invalid month or year provided.');
    }
  } else if (openedMonthString || openedYearString) {
    throw new Error('Please provide both month and year or leave both blank.');
  }

  // Get predefined card issuer for validation
  const predefinedCard = await prisma.predefinedCard.findUnique({
    where: { id: predefinedCardId },
    select: { issuer: true },
  });

  if (!predefinedCard) {
    throw new Error('Card template not found.');
  }

  // Validate last digits if provided (dynamic for AMEX vs other cards)
  if (lastFourDigits && lastFourDigits.trim()) {
    const validation = validateCardDigits(lastFourDigits, predefinedCard.issuer);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid card digits.');
    }
  }



  try {
    const result = await createCardForUser(
      userId,
      predefinedCardId,
      openedDate,
      lastFourDigits,
      nickname,
      normalizePlayerLabel(playerLabel)
    );

    if (!result.success) {
      throw new Error(result.message || 'Failed to add card in helper function.');
    }



    revalidatePath('/');
    revalidatePath('/cards');
    revalidatePath('/benefits');

  } catch (error) {
    console.error('addCardAction error:', error instanceof Error ? error.message : error);
    if (error instanceof Error) {
      throw new Error(`Failed to add card: ${error.message}`);
    } else {
        throw new Error('An unknown error occurred while adding the card.');
    }
  }


  redirect(await benefitsPathAfterAdding(userId, isAmexCard(predefinedCard.issuer)));
}

export async function bulkAddCardsAction(formData: FormData) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    redirect('/api/auth/signin?callbackUrl=/cards/new');
  }

  const payload = formData.get('bulkCards');
  if (typeof payload !== 'string') {
    throw new Error('Bulk card payload is missing.');
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(payload);
  } catch {
    throw new Error('Bulk card payload is invalid JSON.');
  }

  const parseResult = bulkCardsSchema.safeParse(parsedPayload);
  if (!parseResult.success) {
    throw new Error('Please review the bulk card list before adding cards.');
  }

  const items = parseResult.data;
  const predefinedCards = await prisma.predefinedCard.findMany({
    where: {
      id: {
        in: Array.from(new Set(items.map((item) => item.predefinedCardId))),
      },
    },
    select: {
      id: true,
      name: true,
      issuer: true,
    },
  });
  const cardById = new Map(predefinedCards.map((card) => [card.id, card]));

  const currentYear = new Date().getUTCFullYear();
  const openedDate = new Date(Date.UTC(currentYear, 0, 1));

  for (const item of items) {
    const card = cardById.get(item.predefinedCardId);
    if (!card) {
      throw new Error('One of the selected card templates no longer exists.');
    }

    const lastDigits = item.lastFourDigits.trim();
    if (lastDigits) {
      const validation = validateCardDigits(lastDigits, card.issuer);
      if (!validation.valid) {
        throw new Error(`${card.name}: ${validation.error || 'Invalid card digits.'}`);
      }
    }

    const normalizedOwner = normalizePlayerLabel(item.owner);
    const nickname = item.nickname.trim() || null;
    const result = await createCardForUser(
      session.user.id,
      item.predefinedCardId,
      openedDate,
      lastDigits || null,
      nickname,
      normalizedOwner
    );

    if (!result.success) {
      throw new Error(`${card.name}: ${result.message || 'Failed to add card.'}`);
    }
  }

  revalidatePath('/');
  revalidatePath('/cards');
  revalidatePath('/benefits');

  redirect(await benefitsPathAfterAdding(
    session.user.id,
    items.some((item) => isAmexCard(cardById.get(item.predefinedCardId)?.issuer ?? '')),
  ));
}
