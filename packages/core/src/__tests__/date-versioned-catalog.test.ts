/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  addCards,
  exportExpiringIcs,
  getWalletSummary,
  InMemoryLedgerRepository,
  assertCatalogLifecycle,
  auditCatalogFreshness,
  benefitUsageWays,
  buildCatalogSnapshotJson,
  buildYearEndRescue,
  calculateAnnualBenefitValue,
  CATALOG_TRANSITION_MAP,
  catalogProjectionDates,
  getDefaultCatalogIndex,
  getPublicStaticCards,
  predefinedCardsData,
  projectCatalog,
  resolveCatalogForDate,
  retiredBenefitsData,
  STATIC_CATALOG_UPDATED_AT,
  validateCatalogSource,
  validateRetiredBenefitsAndTransitions,
  validateStaticCatalog,
  type CatalogSource,
  type ResolvedCatalog,
  type StaticPredefinedBenefit,
  type StaticPredefinedCard,
} from '../index.js';

const WAVE_A = [
  'benefit:csp:complimentary-apple-tv-subscription-through-2026-12-31',
  'benefit:csr:250-select-chase-travel-hotel-credit-through-12-31-2026',
  'benefit:sapphire-reserve-business:250-select-chase-travel-hotel-credit-through-2026-12-31',
  'benefit:marriott-boundless:50-semi-annual-airline-credit-jul-dec',
];
const BILT_2026 = [
  'benefit:bilt-obsidian:50-semi-annual-bilt-travel-hotel-credit-jan-jun',
  'benefit:bilt-obsidian:50-semi-annual-bilt-travel-hotel-credit-jul-dec',
  'benefit:bilt-palladium:200-semi-annual-bilt-travel-hotel-credit-jan-jun',
  'benefit:bilt-palladium:200-semi-annual-bilt-travel-hotel-credit-jul-dec',
  'benefit:bilt-palladium:200-annual-bilt-cash-credit',
];
const BILT_2027 = [
  'benefit:bilt-obsidian:100-annual-bilt-cash-credit:anniversary',
  'benefit:bilt-palladium:600-annual-bilt-cash-credit:anniversary',
];
const AMEX_LODGING = ['american-express-platinum-card', 'american-express-business-platinum-card', 'american-express-platinum-card-charles-schwab']
  .flatMap((card) => ['h1', 'h2'].map((half) => `benefit:${card}:hotel:calendar-half-${half}`));
const SRB_EDIT = 'benefit:sapphire-reserve-business:500-the-edit-credit';
const IHG_FREE_NIGHTS = [
  'benefit:ihg-premier:annual-anniversary-free-night-up-to-40k-points',
  'benefit:ihg-premier-business:annual-anniversary-free-night-up-to-40k-points',
];
const AA_FLIGHT_DISCOUNT = 'benefit:citi-aadvantage-platinum-select:aa-flight-discount-after-20000-spend';
const PALLADIUM_TRANSITION = 'benefit:bilt-palladium:200-annual-bilt-cash-credit->benefit:bilt-palladium:600-annual-bilt-cash-credit:anniversary';

const benefitCount = (catalog: ResolvedCatalog) => catalog.cards.reduce((sum, card) => sum + card.benefits.length, 0);
const activeKeys = (catalog: ResolvedCatalog) => new Set(catalog.cards.flatMap((card) => card.benefits.map((benefit) => benefit.catalogKey)));
const benefit = (catalog: ResolvedCatalog, key: string) => catalog.cards.flatMap((card) => card.benefits).find((candidate) => candidate.catalogKey === key);
const card = (catalog: ResolvedCatalog, key: string) => catalog.cards.find((candidate) => candidate.catalogKey === key)!;
const retired = (catalog: ResolvedCatalog, key: string) => catalog.retiredBenefits.find((candidate) => candidate.catalogKey === key);
const transitionPairs = (catalog: ResolvedCatalog) => catalog.transitions.map((t) => `${t.oldCatalogKey}->${t.newCatalogKey}`);
const annualCreditValue = (catalog: ResolvedCatalog, cardKey: string) => card(catalog, cardKey).benefits
  .reduce((sum, b) => sum + calculateAnnualBenefitValue(b.maxAmount, b.frequency, b.fixedCycleDurationMonths) * (b.occurrencesInCycle ?? 1), 0);
const freshness = (asOf: string) => auditCatalogFreshness(resolveCatalogForDate(asOf).cards, getPublicStaticCards(asOf), { today: asOf });

describe('resolveCatalogForDate on 2026-12-21 (exact 2026 catalog)', () => {
  const catalog = resolveCatalogForDate('2026-12-21');

  it('projects 120 cards and 381 benefits at catalog version 2026-12-21 with every 2026 transition intact', () => {
    expect(catalog.version).toBe(STATIC_CATALOG_UPDATED_AT);
    expect(catalog.cards).toHaveLength(120);
    expect(benefitCount(catalog)).toBe(381);
    expect(catalog.retiredBenefits).toHaveLength(retiredBenefitsData.length);
    expect(catalog.transitions).toHaveLength(CATALOG_TRANSITION_MAP.length - 1);
    expect(transitionPairs(catalog)).not.toContain(PALLADIUM_TRANSITION);
    expect(validateStaticCatalog(catalog.cards)).toEqual({
      cards: 120, benefits: 381, amexCards: 25, amexBenefits: 123, amexWritableBenefits: 92,
    });
    expect(() => validateRetiredBenefitsAndTransitions(catalog.cards, catalog.retiredBenefits, catalog.transitions)).not.toThrow();
  });

  it('keeps Wave A and the 2026 Bilt credits active (no premature retirement) and withholds the 2027 Bilt successors', () => {
    const keys = activeKeys(catalog);
    for (const key of [...WAVE_A, ...BILT_2026]) {
      expect(keys.has(key)).toBe(true);
      expect(benefit(catalog, key)?.sunsetAfter).toBe('2026-12-31');
      expect(retired(catalog, key)).toBeUndefined();
    }
    for (const key of BILT_2027) expect(keys.has(key)).toBe(false);
    expect(card(catalog, 'card:bilt-palladium').benefits.map((b) => b.maxAmount)).toEqual([200, 200, 200, 0]);
  });

  it('keeps 2026 terms with the scheduled changes pending (SRB $500, FHR 1-night, IHG 40k, Citi AA $99/$125)', () => {
    expect(benefit(catalog, SRB_EDIT)).toMatchObject({ maxAmount: 500 });
    expect(benefit(catalog, SRB_EDIT)?.description).toMatch(/^\$500 Annual The Edit Credit/);
    expect(benefit(catalog, SRB_EDIT)?.upcomingChanges).toEqual([
      expect.objectContaining({ effectiveOn: '2027-01-01', maxAmount: 1000 }),
    ]);
    for (const key of AMEX_LODGING) {
      expect(benefit(catalog, key)?.description).not.toContain('2-night min');
      expect(benefit(catalog, key)?.upcomingChanges).toHaveLength(1);
    }
    for (const key of IHG_FREE_NIGHTS) expect(benefit(catalog, key)?.description).toContain('40k points in 2026');
    expect(card(catalog, 'card:citi-aadvantage-platinum-select')).toMatchObject({ annualFee: 99 });
    expect(card(catalog, 'card:citi-aadvantage-business')).toMatchObject({ annualFee: 99 });
    expect(benefit(catalog, AA_FLIGHT_DISCOUNT)).toMatchObject({ maxAmount: 125 });
    expect(benefit(catalog, AA_FLIGHT_DISCOUNT)?.upcomingChanges?.[0]).toMatchObject({ effectiveOn: '2027-01-24', maxAmount: 150 });
    expect(benefit(catalog, 'benefit:citi-aadvantage-platinum-select:100-annual-inflight-credit')?.effectiveFrom).toBe('2027-01-24');
  });

  it('reports zero freshness errors while warning about the Dec 31 sunsets and Jan 1 / Jan 24 changes', () => {
    const report = freshness('2026-12-21');
    expect(report.counts.error).toBe(0);
    const codes = report.findings.map((f) => `${f.code}:${f.benefitCatalogKey ?? f.cardCatalogKey}`);
    expect(codes).toEqual(expect.arrayContaining([
      ...BILT_2026.map((key) => `scheduled-change-soon:${key}`),
      ...WAVE_A.map((key) => `sunset-soon:${key}`),
      `scheduled-change-soon:${SRB_EDIT}`,
      'scheduled-change-soon:card:citi-aadvantage-platinum-select',
    ]));
  });

  it('keeps both Bilt hotel deadlines without expiring the cash balance or promising a universal end', async () => {
    const rescue = buildYearEndRescue(getPublicStaticCards('2026-12-31'), 2026);
    const hotels = rescue.credits.filter((credit) => BILT_2026.includes(credit.key));
    expect(hotels.map((credit) => credit.key).sort()).toEqual([BILT_2026[1], BILT_2026[3]]);
    for (const hotel of hotels) {
      expect(hotel.endsForGood).toBe(false);
      expect(hotel.triggerInstructions).toContain('11:59 p.m. Pacific');
      expect(hotel.changeNote).toContain('Bilt anniversary');
    }
    expect(freshness('2026-12-21').findings.filter((f) =>
      f.code === 'sunset-soon' && f.benefitCatalogKey && BILT_2026.includes(f.benefitCatalogKey))).toEqual([]);

    const now = new Date('2026-12-21T12:00:00Z');
    const index = getDefaultCatalogIndex('2026-12-21');
    const repo = new InMemoryLedgerRepository({ catalog: index, now: () => now });
    await addCards(repo, index, { cards: [{ cardCatalogKey: 'card:bilt-palladium', openedDate: '2026-03-12' }], now });
    const summary = await getWalletSummary(repo, index, { now });
    expect(summary.benefitStatuses.some((b) => b.benefitCatalogKey === BILT_2026[4])).toBe(true);
    expect(summary.expiringQueue.map((b) => b.description)).toEqual([expect.stringContaining('Hotel Credit')]);
    expect(summary.expiringQueue[0].sunsetAfter).toBeUndefined();
    const { ics, eventCount } = await exportExpiringIcs(repo, index, { now });
    expect(eventCount).toBe(1);
    expect(ics).toContain('Hotel Credit');
    expect(ics).not.toContain('$200 Annual Bilt Cash');
  });

  it('limits the final Boundless period to the eligible application window', () => {
    const key = 'benefit:marriott-boundless:50-semi-annual-airline-credit-jan-jun';
    expect(benefit(catalog, WAVE_A[3])?.usageTips?.join(' ')).toContain('starts June 4');
    expect(benefit(resolveCatalogForDate('2027-01-01'), key)?.description).toContain('June 4–December 31, 2026 applicants only');
    expect(benefit(resolveCatalogForDate('2027-06-30'), key)?.maxAmount).toBe(50);
    expect(benefit(resolveCatalogForDate('2027-07-01'), key)).toBeUndefined();
  });

  it('includes the Premier Autograph four-year fee credit separately from the first airline purchase', () => {
    expect(benefit(catalog, 'benefit:wf-premier-autograph:120-trusted-traveler-credit'))
      .toMatchObject({ maxAmount: 120, fixedCycleDurationMonths: 48, cycleAlignment: 'CARD_ANNIVERSARY' });
    expect(annualCreditValue(catalog, 'card:wf-premier-autograph')).toBe(80);
    for (const key of ['card:wf-premier-autograph', 'card:wf-autograph-journey']) {
      const airline = card(catalog, key).benefits.find((b) => b.maxAmount === 50);
      expect(airline?.usageTips?.join(' ')).toContain('first of the month after the annual fee');
    }
  });

  it('feeds Year-End Rescue the 2026 Wave A credits and the Jan 1 change note', () => {
    const rescue = buildYearEndRescue(getPublicStaticCards('2026-12-21'), 2026);
    expect(rescue.credits.find((credit) => credit.key === WAVE_A[1]))
      .toEqual(expect.objectContaining({ endsForGood: true, window: 'calendar-year', amount: 250 }));
    expect(rescue.credits.find((credit) => credit.key === SRB_EDIT)?.changeNote).toContain('$1,000');
  });
});

describe('resolveCatalogForDate on 2027-01-01 (automatic Wave A/B flip)', () => {
  const catalog = resolveCatalogForDate('2027-01-01');

  it('projects 120 cards and 374 benefits at version 2027-01-01 with 9 new retirement records and the Palladium transition', () => {
    expect(catalog.version).toBe('2027-01-01');
    expect(catalog.cards).toHaveLength(120);
    expect(benefitCount(catalog)).toBe(374);
    expect(catalog.retiredBenefits).toHaveLength(retiredBenefitsData.length + 9);
    expect(transitionPairs(catalog)).toContain(PALLADIUM_TRANSITION);
    expect(catalog.transitions).toHaveLength(CATALOG_TRANSITION_MAP.length);
    expect(validateStaticCatalog(catalog.cards)).toEqual({
      cards: 120, benefits: 374, amexCards: 25, amexBenefits: 123, amexWritableBenefits: 92,
    });
    expect(() => validateRetiredBenefitsAndTransitions(catalog.cards, catalog.retiredBenefits, catalog.transitions)).not.toThrow();
  });

  it('retires Wave A and the 2026 Bilt credits on 2027-01-01, preserving their 2026 amounts for historical ROI', () => {
    const keys = activeKeys(catalog);
    for (const key of [...WAVE_A, ...BILT_2026]) {
      expect(keys.has(key)).toBe(false);
      expect(retired(catalog, key)).toMatchObject({ sunsetAfter: '2026-12-31', retiredAt: '2027-01-01' });
      expect(retired(catalog, key)?.upcomingChanges).toBeUndefined();
    }
    expect(retired(catalog, WAVE_A[1])).toMatchObject({ maxAmount: 250, cardCatalogKey: 'card:csr' });
    expect(retired(catalog, 'benefit:bilt-palladium:200-annual-bilt-cash-credit')).toMatchObject({
      maxAmount: 200,
      cycleAlignment: 'CALENDAR_FIXED',
      replacedByCatalogKey: 'benefit:bilt-palladium:600-annual-bilt-cash-credit:anniversary',
    });
    expect(benefit(catalog, 'benefit:marriott-boundless:50-semi-annual-airline-credit-jan-jun')).toMatchObject({ sunsetAfter: '2027-06-30' });
  });

  it('applies Wave B.1 in place on the same catalogKeys (FHR 2-night min, SRB $1,000, IHG 50k)', () => {
    for (const key of AMEX_LODGING) {
      expect(benefit(catalog, key)?.description).toContain('2-night min');
      expect(benefit(catalog, key)).toMatchObject({ maxAmount: 300 });
      expect(benefit(catalog, key)?.upcomingChanges).toBeUndefined();
    }
    expect(benefit(catalog, SRB_EDIT)).toMatchObject({
      maxAmount: 1000,
      description: '$1,000 Annual The Edit Credit (4x $250 per prepaid 2+ night booking)',
    });
    expect(benefit(catalog, SRB_EDIT)?.upcomingChanges).toBeUndefined();
    for (const key of IHG_FREE_NIGHTS) {
      expect(benefit(catalog, key)?.description).toBe('Annual Anniversary Free Night (up to 50k points, with points top-off)');
    }
  });

  it('activates Wave B.2 Bilt successors without double-counting card value', () => {
    expect(card(catalog, 'card:bilt-obsidian').benefits.map((b) => b.catalogKey)).toEqual([BILT_2027[0]]);
    expect(card(catalog, 'card:bilt-palladium').benefits.map((b) => b.catalogKey)).toEqual([
      BILT_2027[1],
      'benefit:bilt-palladium:priority-pass-select-membership',
    ]);
    expect(benefit(catalog, BILT_2027[1])).toMatchObject({ maxAmount: 600, cycleAlignment: 'CARD_ANNIVERSARY', effectiveFrom: '2027-01-01' });
    const before = resolveCatalogForDate('2026-12-21');
    expect(annualCreditValue(before, 'card:bilt-palladium')).toBe(600);
    expect(annualCreditValue(catalog, 'card:bilt-palladium')).toBe(600);
    expect(annualCreditValue(before, 'card:bilt-obsidian')).toBe(100);
    expect(annualCreditValue(catalog, 'card:bilt-obsidian')).toBe(100);
  });

  it('switches the four affected usage guides to their 2027 text', () => {
    const guide = (slug: string) => catalog.usageWays.find((way) => way.slug === slug)!;
    expect(guide('amex-fhr-thc-hotel-credit').content).toContain('Booking a 1-night FHR stay expecting the $300 statement credit');
    expect(guide('chase-the-edit-hotel-credit').tips).toContain('Sapphire Reserve for Business The Edit resets per calendar year at $1,000/yr (4x $250)');
    expect(guide('travel-portal-credits').content).toContain('retired 12/31/2026');
    expect(guide('statement-credits').content).toContain('Consolidated Anniversary Bilt Cash (Effective Jan 1, 2027)');
    expect(catalog.usageWays.every((way) => way.upcomingChanges === undefined)).toBe(true);
    expect(catalog.usageWays).toHaveLength(benefitUsageWays.length);
  });

  it('reports zero expired-offer / scheduled-change-due errors and keeps Wave C staged', () => {
    const report = freshness('2027-01-01');
    expect(report.counts.error).toBe(0);
    expect(report.benefits).toBe(374);
    expect(report.findings.filter((f) => f.code === 'scheduled-change-soon' && f.date === '2027-01-24')).toHaveLength(3);
    expect(card(catalog, 'card:citi-aadvantage-platinum-select')).toMatchObject({ annualFee: 99 });
  });
});

describe('resolveCatalogForDate on 2027-01-24 and later', () => {
  it('applies Wave C Citi AAdvantage changes on 2027-01-24, not a day earlier', () => {
    const eve = resolveCatalogForDate('2027-01-23');
    expect(card(eve, 'card:citi-aadvantage-platinum-select')).toMatchObject({ annualFee: 99 });
    expect(benefit(eve, AA_FLIGHT_DISCOUNT)).toMatchObject({ maxAmount: 125 });

    const catalog = resolveCatalogForDate('2027-01-24');
    expect(catalog.version).toBe('2027-01-24');
    expect(benefitCount(catalog)).toBe(374);
    for (const key of ['card:citi-aadvantage-platinum-select', 'card:citi-aadvantage-business']) {
      expect(card(catalog, key)).toMatchObject({ annualFee: 150 });
      expect(card(catalog, key).upcomingChanges).toBeUndefined();
    }
    expect(benefit(catalog, AA_FLIGHT_DISCOUNT)).toMatchObject({
      maxAmount: 150,
      description: '$150 American Airlines Flight Discount after $20,000 cardmembership-year spend and renewal',
    });
    expect(benefit(catalog, AA_FLIGHT_DISCOUNT)?.upcomingChanges).toBeUndefined();
    expect(freshness('2027-01-24').counts.error).toBe(0);
  });

  it('retires the HSBC Elite 2027-01-31 sunsets on 2027-02-01 with zero freshness errors', () => {
    const catalog = resolveCatalogForDate('2027-02-01');
    expect(benefitCount(catalog)).toBe(372);
    expect(retired(catalog, 'benefit:hsbc-elite:10-monthly-instacart-credit-second-order')).toMatchObject({ retiredAt: '2027-02-01' });
    expect(freshness('2027-02-01').counts.error).toBe(0);
  });

  it('never lists a benefit next to the definition it replaces on any projection date', () => {
    for (const asOf of [STATIC_CATALOG_UPDATED_AT, ...catalogProjectionDates(catalogSource()).filter((d) => d > STATIC_CATALOG_UPDATED_AT)]) {
      const catalog = resolveCatalogForDate(asOf);
      const keys = activeKeys(catalog);
      for (const b of catalog.cards.flatMap((c) => c.benefits)) {
        if (b.replacesCatalogKey) expect(keys.has(b.replacesCatalogKey)).toBe(false);
      }
    }
  });
});

describe('date-keyed catalog consumers', () => {
  it('caches getDefaultCatalogIndex per day and versions catalog.json snapshots by projection', () => {
    expect(getDefaultCatalogIndex('2026-12-21')).toBe(getDefaultCatalogIndex('2026-12-21'));
    expect(getDefaultCatalogIndex('2026-12-21').version).toBe('2026-12-21');
    expect(getDefaultCatalogIndex('2027-01-01').version).toBe('2027-01-01');
    expect(getDefaultCatalogIndex('2027-01-01').getBenefitByKey(WAVE_A[1], { includeRetired: true })?.benefit)
      .toMatchObject({ retiredAt: '2027-01-01' });

    const december = buildCatalogSnapshotJson({ asOf: '2026-12-21' });
    const january = buildCatalogSnapshotJson({ asOf: '2027-01-01' });
    expect([december.catalogVersion, december.generatedAt, december.counts.benefits]).toEqual(['2026-12-21', '2026-12-21T00:00:00.000Z', 381]);
    expect([january.catalogVersion, january.generatedAt, january.counts.benefits]).toEqual(['2027-01-01', '2027-01-01T00:00:00.000Z', 374]);
    expect(getPublicStaticCards('2027-01-01')[0].updatedAt).toBe('2027-01-01');
  });
});

function catalogSource(): CatalogSource {
  return {
    updatedAt: STATIC_CATALOG_UPDATED_AT,
    cards: predefinedCardsData,
    retiredBenefits: retiredBenefitsData,
    transitions: CATALOG_TRANSITION_MAP,
    usageWays: benefitUsageWays,
  };
}

describe('projectCatalog engine', () => {
  const base = (overrides: Partial<StaticPredefinedBenefit> & { catalogKey: string }): StaticPredefinedBenefit => ({
    parentCatalogKey: 'card:demo',
    category: 'Travel',
    description: overrides.catalogKey,
    percentage: 0,
    maxAmount: 100,
    frequency: 'YEARLY',
    ...overrides,
  });
  const demo = (benefits: StaticPredefinedBenefit[], extra: Partial<StaticPredefinedCard> = {}): CatalogSource => ({
    updatedAt: '2026-12-15',
    cards: [{ catalogKey: 'card:demo', name: 'Demo', issuer: 'Demo', annualFee: 95, imageUrl: null, benefits, ...extra }],
    retiredBenefits: [],
    transitions: [{ oldCatalogKey: 'benefit:demo:old', newCatalogKey: 'benefit:demo:new', cardCatalogKey: 'card:demo', reason: 'Replaced.' }],
    usageWays: [],
  });

  it('withholds handover successors but publishes unrelated scheduled benefits ahead', () => {
    const source = demo([
      base({ catalogKey: 'benefit:demo:old', sunsetAfter: '2026-12-31' }),
      base({ catalogKey: 'benefit:demo:new', effectiveFrom: '2027-01-01', replacesCatalogKey: 'benefit:demo:old' }),
      base({ catalogKey: 'benefit:demo:extra', effectiveFrom: '2027-03-01' }),
    ]);
    const december = projectCatalog(source, '2026-12-31');
    expect(december.cards[0].benefits.map((b) => b.catalogKey)).toEqual(['benefit:demo:old', 'benefit:demo:extra']);
    expect(december.transitions).toEqual([]);
    expect(december.version).toBe('2026-12-15');

    const january = projectCatalog(source, '2027-01-01');
    expect(january.cards[0].benefits.map((b) => b.catalogKey)).toEqual(['benefit:demo:new', 'benefit:demo:extra']);
    expect(january.retiredBenefits).toEqual([expect.objectContaining({
      catalogKey: 'benefit:demo:old', retiredAt: '2027-01-01', replacedByCatalogKey: 'benefit:demo:new', cardCatalogKey: 'card:demo',
    })]);
    expect(january.transitions).toHaveLength(1);
    expect(january.version).toBe('2027-01-01');
  });

  it('applies due patches in date order and keeps later ones pending', () => {
    const source = demo([base({
      catalogKey: 'benefit:demo:patched',
      upcomingChanges: [
        { effectiveOn: '2027-06-01', summary: 'Second step.', maxAmount: 300 },
        { effectiveOn: '2027-01-01', summary: 'First step.', maxAmount: 200, description: 'Bigger' },
      ],
    })], { upcomingChanges: [{ effectiveOn: '2027-01-01', summary: 'Fee up.', annualFee: 150 }] });
    const january = projectCatalog(source, '2027-01-01');
    expect(january.cards[0]).toMatchObject({ annualFee: 150 });
    expect(january.cards[0].upcomingChanges).toBeUndefined();
    expect(january.cards[0].benefits[0]).toMatchObject({ maxAmount: 200, description: 'Bigger' });
    expect(january.cards[0].benefits[0].upcomingChanges).toEqual([expect.objectContaining({ effectiveOn: '2027-06-01' })]);
    expect(projectCatalog(source, '2027-06-01').cards[0].benefits[0]).toMatchObject({ maxAmount: 300, description: 'Bigger' });
    expect(source.cards[0].benefits[0].maxAmount).toBe(100);
    expect(() => projectCatalog(source, '2027-13-01')).toThrow('Invalid catalog date');
  });

  it('rejects a source whose future projection would break the transition invariants', () => {
    const source = catalogSource();
    const broken: CatalogSource = {
      ...source,
      cards: source.cards.map((c) => c.catalogKey !== 'card:bilt-palladium' ? c : {
        ...c,
        benefits: c.benefits.map((b) => b.catalogKey === 'benefit:bilt-palladium:200-annual-bilt-cash-credit'
          ? { ...b, sunsetAfter: undefined } : b),
      }),
    };
    expect(() => validateCatalogSource(source)).not.toThrow();
    expect(() => validateCatalogSource(broken)).toThrow(/bilt-palladium/);
  });

  it('rejects patches scheduled after a definition sunsets', () => {
    expect(() => assertCatalogLifecycle('benefit:demo:late', {
      sunsetAfter: '2026-12-31',
      upcomingChanges: [{ effectiveOn: '2027-01-01', summary: 'Too late.', maxAmount: 600 }],
    })).toThrow('patches fields after its sunsetAfter');
    expect(() => assertCatalogLifecycle('benefit:demo:notice', {
      sunsetAfter: '2026-12-31',
      upcomingChanges: [{ effectiveOn: '2027-01-01', summary: 'Notice only.' }],
    })).not.toThrow();
  });
});
