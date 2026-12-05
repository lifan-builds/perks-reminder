// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use server';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';

export async function updateNotificationSettingsAction(formData: FormData) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new Error('User not authenticated.');
  }

  const notifyNewBenefit = formData.get('notifyNewBenefit') === 'on';
  const notifyBenefitExpiration = formData.get('notifyBenefitExpiration') === 'on';
  const notifyPointsExpiration = formData.get('notifyPointsExpiration') === 'on';
  const notifyExpirationDaysString = formData.get('notifyExpirationDays') as string;
  const pointsExpirationDaysString = formData.get('pointsExpirationDays') as string;

  let notifyExpirationDays = parseInt(notifyExpirationDaysString, 10);
  if (isNaN(notifyExpirationDays) || notifyExpirationDays < 1) {
    console.warn('Invalid benefit expiration days provided, defaulting to 7.');
    notifyExpirationDays = 7;
  }
  let pointsExpirationDays = parseInt(pointsExpirationDaysString, 10);
  if (isNaN(pointsExpirationDays) || pointsExpirationDays < 1) {
    console.warn('Invalid points expiration days provided, defaulting to 30.');
    pointsExpirationDays = 30;
  }

  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        notifyNewBenefit,
        notifyBenefitExpiration,
        notifyExpirationDays,
        notifyPointsExpiration,
        pointsExpirationDays,
      },
    });

    revalidatePath('/settings/notifications');
  } catch (error) {
    console.error('Error updating notification settings:', error);
    throw new Error('Failed to update settings.');
  }
} 
