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
    const unfolded = ics.replace(/\r?\n[ \t]/g, '');
    expect((unfolded.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
    expect((unfolded.match(/BEGIN:VALARM/g) ?? []).length).toBe(2);
    expect(unfolded).toContain('2 perks');
    expect(unfolded).toContain('How to trigger: Link your card in DoorDash');
    expect(unfolded).toContain('Perks checkup: https://www.perks-reminder.com/checkup');
    expect(ics.endsWith('\r\n')).toBe(true);
  });

  it('preserves partial amounts, slow-posting and urgent buffer warnings, sunset/upcoming notes, and stable per-date UIDs', () => {
    const items = [
      {
        ...base,
        instanceKey: 'a',
        cardName: 'American Express Platinum Card',
        description: '$50 Semi-Annual Saks Fifth Avenue Credit',
        remainingAmount: 20,
        maxAmount: 50,
        cycleEndDate: '2026-12-31T23:59:59.999Z',
        sunsetAfter: '2026-12-31',
        upcomingChangeNote: 'Replaced by new retail credit in 2027.',
      },
      {
        ...base,
        instanceKey: 'b',
        cardName: 'Chase Sapphire Reserve',
        description: '$15 Monthly Uber Cash',
        remainingAmount: 15,
        maxAmount: 15,
        cycleEndDate: '2026-12-31T23:59:59.999Z',
      },
    ];
    // On Dec 28, both the 7-day slow-posting Saks buffer and 4-day Uber buffer have passed -> same digest date Dec 28.
    const icsTwo = buildExpiringCreditsIcs({
      now: new Date('2026-12-28T12:00:00Z'),
      shareUrl: 'https://www.perks-reminder.com/benefits',
      items,
    });
    const unfoldedTwo = icsTwo.replace(/\r?\n[ \t]/g, '');
    expect(unfoldedTwo).toContain('$20 of $50 remaining');
    expect(unfoldedTwo).toContain('URGENT: 7-day posting buffer passed — charge immediately before Dec 31');
    expect(unfoldedTwo).toContain('Warning: Last chance — sunsets after Dec 31.');
    expect(unfoldedTwo).toContain('Upcoming change: Replaced by new retail credit in 2027.');
    expect(unfoldedTwo).toContain('Manage perks: https://www.perks-reminder.com/benefits');

    // Redeeming one perk keeps the same per-date UID so live webcal feeds update in place.
    const icsOne = buildExpiringCreditsIcs({
      now: new Date('2026-12-28T12:00:00Z'),
      shareUrl: 'https://www.perks-reminder.com/benefits',
      items: [items[0]],
    });
    const uidTwo = unfoldedTwo.match(/^UID:(.+)$/m)?.[1];
    const uidOne = icsOne.replace(/\r?\n[ \t]/g, '').match(/^UID:(.+)$/m)?.[1];
    expect(uidTwo).toBe('digest-2026-12-28@perks-reminder.com');
    expect(uidOne).toBe(uidTwo);

    // Earlier in the month, slow-posting Saks shows its 7-day buffer and cycle close date.
    const earlyIcs = buildExpiringCreditsIcs({
      now: new Date('2026-12-10T12:00:00Z'),
      items: [items[0]],
    }).replace(/\r?\n[ \t]/g, '');
    expect(earlyIcs).toContain('Cycle closes Dec 31 (slow-posting 7-day buffer).');
  });

  it('routes DoorDash promos before CSR dining matching', () => {
    for (const description of ['$35 Monthly DoorDash Promos ($15 restaurant/general + two $10 non-restaurant)', '$10 Monthly DoorDash Non-Restaurant Promo Credit']) {
      expect(inferBenefitUsageWaySlug({ category: 'Food Delivery', description, cardName: 'Chase Sapphire Reserve' })).toBe('delivery-grocery-credits');
    }
  });
});
