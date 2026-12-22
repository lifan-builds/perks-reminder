/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import {
  CARD_ALIASES,
  getDefaultCatalogIndex,
  parseBulkCardInput,
  predefinedCardsData,
  resolveCatalogCardToken,
} from '../index.js';

describe('CatalogIndex.listCards() alias resolution & false-positive prevention', () => {
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const bulkCatalog = catalog.cards.map((card) => ({
    id: card.catalogKey,
    name: card.name,
    issuer: card.issuer,
  }));

  it('ranks each full catalog name first', () => {
    for (const card of catalog.cards) {
      expect(catalog.listCards({ query: card.name })[0]?.catalogKey).toBe(card.catalogKey);
    }
  });

  it('promotes normalized exact names while retaining broader matches', () => {
    const partial = catalog.listCards({ query: 'American Express Gold' });
    const exact = catalog.listCards({ query: 'american  express GOLD card' });
    expect(exact[0]?.name).toBe('American Express Gold Card');
    expect(partial[0]?.name).toBe('American Express Business Gold Card');
    expect(exact.slice(1)).toEqual(partial.filter((card) => card !== exact[0]));
  });

  it('keeps every CARD_ALIASES target mapped to a valid predefined card name', () => {
    const validNames = new Set(predefinedCardsData.map((card) => card.name));
    const missingTargets = Object.entries(CARD_ALIASES).filter(
      ([, targetName]) => !validNames.has(targetName)
    );
    expect(missingTargets).toEqual([]);
  });

  it('resolves all shorthand queries accurately in both listCards() and bulk-card-parser', () => {
    const expectedSingleMatches: Array<[string, string]> = [
      ['VX', 'card:venture-x'],
      ['C1 VX', 'card:venture-x'],
      ['Cap1 VX', 'card:venture-x'],
      ['BoA PR', 'card:bofa-premium-rewards'],
      ['BoA PRE', 'card:bofa-premium-rewards-elite'],
      ['BoA Premium Rewards', 'card:bofa-premium-rewards'],
      ['Amex Biz Plat', 'card:american-express-business-platinum-card'],
      ['SW Priority', 'card:southwest-priority'],
      ['CIP', 'card:ink-business-preferred'],
      ['Ritz', 'card:ritz-carlton'],
      ['UAR', 'card:usbank-altitude-reserve'],
      ['UAC', 'card:usbank-altitude-connect'],
      ['USB AR', 'card:usbank-altitude-reserve'],
      ['USBank AR', 'card:usbank-altitude-reserve'],
      ['U.S. Bank AR', 'card:usbank-altitude-reserve'],
      ['CSR', 'card:csr'],
      ['CSP', 'card:csp'],
      ['Robinhood Platinum', 'card:robinhood-platinum'],
    ];

    for (const [query, expectedKey] of expectedSingleMatches) {
      const listed = catalog.listCards({ query });
      expect(listed.map((card) => card.catalogKey)).toEqual([expectedKey]);

      const parsed = parseBulkCardInput(query, bulkCatalog);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].matchedCard?.id).toBe(expectedKey);

      const resolved = resolveCatalogCardToken(query, catalog);
      expect(resolved.kind).toBe('matched');
      if (resolved.kind === 'matched') {
        expect(resolved.card.catalogKey).toBe(expectedKey);
      }
    }
  });

  it('expands multi-card issuer + business shorthands without cross-card false positives', () => {
    const amexBiz = catalog.listCards({ query: 'Amex Biz' });
    expect(amexBiz.length).toBeGreaterThanOrEqual(7);
    expect(amexBiz.every((card) => card.issuer === 'American Express')).toBe(true);
    expect(amexBiz.every((card) => /business/i.test(card.name))).toBe(true);

    const chaseBiz = catalog.listCards({ query: 'Chase Biz' });
    expect(chaseBiz.length).toBeGreaterThanOrEqual(7);
    expect(chaseBiz.every((card) => card.issuer === 'Chase')).toBe(true);
    expect(chaseBiz.every((card) => /business/i.test(card.name))).toBe(true);
    expect(chaseBiz.map((card) => card.catalogKey)).not.toContain('card:british-airways');
  });

  it('prevents substring and benefit-mention false positives (AR, USB AR, CIP, UAR, Robinhood Gold, Chase Sapphire)', () => {
    // Short token "AR" must never match inside "card", "rewards", "marriott", "barclays"
    expect(catalog.listCards({ query: 'AR' })).toEqual([]);
    expect(catalog.listCards({ query: 'USB AR' }).map((c) => c.catalogKey)).toEqual([
      'card:usbank-altitude-reserve',
    ]);
    expect(catalog.listCards({ query: 'USBank AR' }).map((c) => c.catalogKey)).toEqual([
      'card:usbank-altitude-reserve',
    ]);

    // "Robinhood Gold" resolves strictly to Robinhood Gold Card (never Robinhood Platinum),
    // and non-existent tiers like "Robinhood Silver" never falsely match via benefit text.
    expect(catalog.listCards({ query: 'Robinhood Gold' }).map((c) => c.catalogKey)).toEqual([
      'card:robinhood-gold',
    ]);
    expect(catalog.listCards({ query: 'Robinhood Gold Card' }).map((c) => c.catalogKey)).toEqual([
      'card:robinhood-gold',
    ]);
    expect(parseBulkCardInput('Robinhood Gold', bulkCatalog)[0].matchedCard?.id).toBe(
      'card:robinhood-gold'
    );
    expect(catalog.listCards({ query: 'Robinhood Silver' })).toEqual([]);
    expect(parseBulkCardInput('Robinhood Silver', bulkCatalog)[0].matchedCard).toBeNull();

    // Non-existent issuer+tier variants must not match cards via status/membership benefit prose
    expect(catalog.listCards({ query: 'Chase Gold' })).toEqual([]);
    expect(catalog.listCards({ query: 'Hilton Gold' })).toEqual([]);

    // "Chase Sapphire" must match Sapphire cards only — not Ritz-Carlton via Sapphire Lounge benefit
    expect(catalog.listCards({ query: 'Chase Sapphire' }).map((c) => c.catalogKey)).toEqual([
      'card:csp',
      'card:csr',
      'card:sapphire-reserve-business',
    ]);
  });

  it('preserves perk/merchant fallback searches and issuer filter aliases', () => {
    const resyCards = catalog.listCards({ query: 'Resy' });
    expect(resyCards.length).toBeGreaterThan(0);
    expect(resyCards.map((c) => c.catalogKey)).toContain('card:american-express-platinum-card');

    const amexResy = catalog.listCards({ query: 'Amex Resy' });
    expect(amexResy.length).toBeGreaterThan(0);
    expect(amexResy.every((c) => c.issuer === 'American Express')).toBe(true);

    const uberCash = catalog.listCards({ query: 'Uber Cash' });
    expect(uberCash.map((c) => c.catalogKey)).toContain('card:american-express-gold-card');

    // Explicit perk search for Robinhood Gold membership still resolves Robinhood Platinum
    expect(
      catalog.listCards({ query: 'Robinhood Gold Membership' }).map((c) => c.catalogKey)
    ).toEqual(['card:robinhood-platinum']);

    // Issuer shorthand filters & issuer + generic alias disambiguation
    expect(catalog.listCards({ issuer: 'BoA' }).every((c) => c.issuer === 'Bank of America')).toBe(
      true
    );
    expect(catalog.listCards({ issuer: 'C1' }).every((c) => c.issuer === 'Capital One')).toBe(true);
    expect(catalog.listCards({ issuer: 'USB' }).every((c) => c.issuer === 'U.S. Bank')).toBe(true);
    expect(
      catalog.listCards({ issuer: 'Robinhood', query: 'Platinum' }).map((c) => c.catalogKey)
    ).toEqual(['card:robinhood-platinum']);
  });

  it('carries corrected canonical issuerSourceUrl entries for BoA Air France KLM, PenFed Pathfinder, and Citi MileUp', () => {
    expect(catalog.getCardByKey('card:bofa-air-france-klm')?.issuerSourceUrl).toBe(
      'https://www.bankofamerica.com/credit-cards/products/air-france-credit-card/'
    );
    expect(catalog.getCardByKey('card:penfed-pathfinder')?.issuerSourceUrl).toBe(
      'https://www.penfed.org/credit-cards/pathfinder-rewards-visa'
    );
    expect(catalog.getCardByKey('card:citi-aadvantage-mileup')?.issuerSourceUrl).toBe(
      'https://www.citi.com/credit-cards/aadvantage-mile-up-credit-card'
    );
  });

  it('tracks Iberia 2,500 Anniversary Avios alongside the $1,000 voucher and marks closed-to-new cards cleanly', () => {
    const iberia = catalog.getCardByKey('card:iberia');
    expect(iberia?.benefits.map((b) => b.catalogKey)).toEqual([
      'benefit:iberia:2500-anniversary-avios',
      'benefit:iberia:1000-discount-voucher-after-30k-spend',
    ]);

    for (const [key, expectedFragment] of [
      ['card:american-express-green-card', '2026-07'],
      ['card:usbank-altitude-reserve', '2024-11'],
      ['card:usbank-shopper-cash-rewards', '2026-06-22'],
      ['card:wf-one-key-plus', 'Unlisted / closed'],
    ] as const) {
      const card = catalog.getCardByKey(key);
      expect(card?.closedToNewApplicants).toContain(expectedFragment);
      expect(card?.issuerSourceUrl).toBeUndefined();
    }

    const ritz = catalog.getCardByKey('card:ritz-carlton');
    expect(ritz?.closedToNewApplicants).toContain('2018-07');
    expect(ritz?.issuerSourceUrl).toBe('https://marriott.chase.com/ritz-carlton/benefits');

    const csp = catalog.getCardByKey('card:csp');
    expect(csp?.issuerSourceUrl).toBe(
      'https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred'
    );
    expect(csp?.benefits.find((b) => b.catalogKey.includes('apple-tv'))?.issuerSourceUrl)
      .toBe('https://www.chase.com/sapphire-cards/personal/preferred');
  });

  it('tracks live-verified Bilt 2026/2027 opt-out & Chase canonical upcomingChanges without premature 2027 flips', () => {
    const obsidian = catalog.getCardByKey('card:bilt-obsidian');
    const palladium = catalog.getCardByKey('card:bilt-palladium');
    expect(obsidian?.benefits.map((b) => b.maxAmount)).toEqual([50, 50]);
    expect(
      obsidian?.benefits.every((b) =>
        b.upcomingChanges?.some(
          (c) => c.effectiveOn === '2027-01-01' && c.summary.includes('before that anniversary') && c.sourceUrl === 'https://www.bilt.com/terms/bilt-card-offer-terms'
        )
      )
    ).toBe(true);

    const palladiumCash = palladium?.benefits.find(
      (b) => b.catalogKey === 'benefit:bilt-palladium:200-annual-bilt-cash-credit'
    );
    expect(palladiumCash?.maxAmount).toBe(200);
    expect(palladiumCash).toMatchObject({ sunsetAfter: '2026-12-31' });
    expect(palladiumCash?.upcomingChanges?.[0]).toMatchObject({ effectiveOn: '2027-01-01' });
    expect(palladiumCash?.upcomingChanges?.[0]?.summary).toContain('$600');

    const biltGuides = catalog.findUsageGuides({ query: 'Bilt Cash' });
    const statementCreditsGuide = biltGuides.find((g) => g.usageWay.slug === 'statement-credits');
    expect(statementCreditsGuide?.usageWay.content).toContain('Flexible Bilt Cash');
    expect(statementCreditsGuide?.usageWay.content).toContain('2 per calendar year');

    for (const [cardKey, expectedPrefix] of [
      ['card:sapphire-reserve-business', 'https://creditcards.chase.com/'],
      ['card:ihg-premier', 'https://creditcards.chase.com/'],
      ['card:ihg-premier-business', 'https://creditcards.chase.com/'],
    ] as const) {
      const card = catalog.getCardByKey(cardKey);
      const upcomingUrls = card?.benefits.flatMap((b) =>
        (b.upcomingChanges ?? []).map((c) => c.sourceUrl).filter(Boolean)
      );
      expect(upcomingUrls?.length).toBeGreaterThan(0);
      expect(upcomingUrls?.every((url) => url?.startsWith(expectedPrefix))).toBe(true);
    }
  });
});
