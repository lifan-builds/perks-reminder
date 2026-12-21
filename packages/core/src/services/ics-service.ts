// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { biltDay } from '../cycles/bilt.js';
import type { CatalogIndex } from '../catalog/catalog-index.js';
import {
  buildExpiringCreditsIcs,
  type ExpiringCreditIcsItem,
} from '../ics/expiring-ics.js';
import {
  DEFAULT_POSTING_BUFFER_DAYS,
  POSTING_BUFFER_OPTIONS,
} from '../ics/year-end-rescue.js';
import type { LedgerRepository } from '../repository/types.js';
import { PerksCoreError, PerksErrorCode } from '../types/index.js';
import { getWalletSummary } from './wallet-summary-service.js';

export interface ExportExpiringIcsInput {
  horizonDays?: number;
  playerLabel?: string;
  baseBufferDays?: 2 | 4 | 7;
  shareUrl?: string;
  now?: Date;
}

export interface ExportExpiringIcsResult {
  ics: string;
  eventCount: number;
  generatedAt: string;
}

export async function exportExpiringIcs(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: ExportExpiringIcsInput = {}
): Promise<ExportExpiringIcsResult> {
  const now = input.now ?? new Date();
  const horizonDays = input.horizonDays ?? 45;
  const baseBufferDays = input.baseBufferDays ?? DEFAULT_POSTING_BUFFER_DAYS;

  if (!Number.isInteger(horizonDays) || horizonDays < 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'horizonDays must be a non-negative integer.'
    );
  }
  if (!(POSTING_BUFFER_OPTIONS as readonly number[]).includes(baseBufferDays)) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'baseBufferDays must be 2, 4, or 7.'
    );
  }

  const summary = await getWalletSummary(repo, catalog, {
    playerLabel: input.playerLabel,
    status: 'open',
    expiringWithinDays: horizonDays,
    now,
  });

  const items: ExpiringCreditIcsItem[] = summary.benefitStatuses.map((item) => {
    const way = item.usageWaySlug ? catalog.getUsageWayBySlug(item.usageWaySlug) : undefined;
    const benefit = item.benefitCatalogKey ? catalog.getBenefitByKey(item.benefitCatalogKey)?.benefit : undefined;
    const tips = (benefit?.usageTips ?? way?.tips)?.filter(Boolean).slice(0, 2) ?? [];
    const triggerInstructions =
      tips.length > 0 ? tips.join('. ').replace(/\.\.+/g, '.') : (way?.description ?? null);

    return {
      instanceKey: item.id,
      cardName: item.cardName ?? 'Custom Benefit',
      cardDisplayName: item.cardDisplayName ?? item.cardName ?? 'Custom Benefit',
      issuer: item.issuer ?? '',
      playerLabel: item.playerLabel,
      lastFourDigits: item.lastFourDigits,
      description: item.description,
      category: item.category,
      remainingAmount: item.remainingAmount,
      maxAmount: item.maxAmount,
      cycleStartDate: item.cycleStartDate,
      cycleEndDate: item.issuerEndDay ?? item.cycleEndDate,
      issuerToday: item.issuerEndDay ? biltDay(now) : undefined,
      usageGuide: way ? { slug: way.slug, title: way.title } : null,
      triggerInstructions,
      sunsetAfter: item.sunsetAfter ?? null,
      upcomingChangeNote: item.upcomingChanges?.[0]?.summary ?? null,
    };
  });

  const ics = buildExpiringCreditsIcs({
    items,
    baseBufferDays,
    shareUrl: input.shareUrl,
    now,
  });

  return {
    ics,
    eventCount: items.length,
    generatedAt: now.toISOString(),
  };
}
