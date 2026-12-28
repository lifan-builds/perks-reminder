// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { buildExpiringCreditsIcs } from '../ics/expiring-ics.js';
import { inferBenefitUsageWaySlug } from '../catalog/benefit-usage-matching.js';

describe('calendar digest export', () => {
  const base = {
    issuer: 'Chase', playerLabel: null,
    description: '$35 Monthly DoorDash Promos', category: 'Food Delivery',
    remainingAmount: 35, maxAmount: 35, usageGuide: null,
    triggerInstructions: 'Link your card in DoorDash and use eligible promos.',
  };
  it('consolidates same-date perks into one event and one alarm', () => {
    const ics = buildExpiringCreditsIcs({ now: new Date('2026-01-01T12:00:00Z'), shareUrl: 'https://www.perks-reminder.com/checkup', items: [
      { ...base, instanceKey: 'a', cardName: 'Card A', cycleEndDate: '2026-01-31T23:59:59.999Z' },
      { ...base, instanceKey: 'b', cardName: 'Card B', cycleEndDate: '2026-01-31T23:59:59.999Z' },
      { ...base, instanceKey: 'c', cardName: 'Card C', cycleEndDate: '2026-02-28T23:59:59.999Z' },
    ] });
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(2);
    expect(ics).toContain('2 perks');
    expect(ics).toContain('How to trigger: Link your card in DoorDash');
    expect(ics.replace(/\r?\n[ \t]/g, '')).toContain('Perks checkup: https://www.perks-reminder.com/checkup');
    expect(ics.endsWith('\r\n')).toBe(true);
  });
  it('routes DoorDash promos before CSR dining matching', () => {
    for (const description of ['$35 Monthly DoorDash Promos ($15 restaurant/general + two $10 non-restaurant)', '$10 Monthly DoorDash Non-Restaurant Promo Credit']) {
      expect(inferBenefitUsageWaySlug({ category: 'Food Delivery', description, cardName: 'Chase Sapphire Reserve' })).toBe('delivery-grocery-credits');
    }
  });
});
