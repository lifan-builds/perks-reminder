// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  addCards,
  auditCatalogFreshness,
  buildCatalogSnapshotJson,
  CARD_EARN_PROFILES,
  createPerksMcpServer,
  exportLedgerV2,
  getDefaultCatalogIndex,
  getPublicStaticCards,
  getWalletSummary,
  importLedgerV2,
  InMemoryLedgerRepository,
  parseBulkCardInput,
  parseSpendQuery,
  PERKS_TOOL_NAMES,
  predefinedCardsData,
  recommendBestCard,
  setBenefitUsage,
  setTrackingMode,
  validateRetiredBenefitsAndTransitions,
  validateStaticCatalog,
} from '../index.js';

describe('120-card catalog expansion, earn profiles & recommendBestCard engine', () => {
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const bulkCatalog = catalog.cards.map((c) => ({
    id: c.catalogKey,
    name: c.name,
    issuer: c.issuer,
  }));

  it('validates 120 zero-duplicate catalog cards, 25 Amex registry products, and 60+ earn profiles', () => {
    const summary = validateStaticCatalog(predefinedCardsData);
    expect(summary.cards).toBe(120);
    expect(summary.amexCards).toBe(25);
    expect(summary.amexBenefits).toBe(123);
    expect(summary.amexWritableBenefits).toBe(92);

    expect(() =>
      validateRetiredBenefitsAndTransitions(catalog.cards, catalog.retiredBenefits, catalog.transitions),
    ).not.toThrow();

    const snapshot = buildCatalogSnapshotJson();
    expect(snapshot.counts.cards).toBe(120);
    const profiledCount = snapshot.cards.filter((c) => Boolean(c.earnProfile)).length;
    expect(profiledCount).toBeGreaterThanOrEqual(59);
    expect(Object.keys(CARD_EARN_PROFILES).length).toBeGreaterThanOrEqual(59);

    // Every profiled key exists in the 120-card catalog
    for (const key of Object.keys(CARD_EARN_PROFILES)) {
      expect(catalog.getCardByKey(key)).toBeDefined();
    }
  });

  it('resolves all new Tier 1 & Tier 2 short-name aliases accurately', () => {
    const cases: Array<[string, string]> = [
      ['hilton white', 'card:hilton-honors-american-express-card'],
      ['wf autograph premier', 'card:wf-premier-autograph'],
      ['cfu', 'card:freedom-unlimited'],
      ['cic', 'card:ink-business-cash'],
      ['ciu', 'card:ink-business-unlimited'],
      ['prime visa', 'card:prime-visa'],
      ['bbp', 'card:american-express-blue-business-plus-card'],
      ['bbc', 'card:american-express-blue-business-cash-card'],
      ['cdc', 'card:citi-double-cash'],
      ['c1 savor', 'card:capital-one-savor'],
      ['wf active cash', 'card:wf-active-cash'],
      ['wf autograph', 'card:wf-autograph'],
      ['boa 123', 'card:bofa-customized-cash-rewards'],
      ['boa ccr', 'card:bofa-customized-cash-rewards'],
      ['boa ucr', 'card:bofa-unlimited-cash-rewards'],
      ['usb cash+', 'card:usbank-cash-plus'],
      ['altitude go', 'card:usbank-altitude-go'],
      ['rh gold', 'card:robinhood-gold'],
      ['fidelity visa', 'card:fidelity-rewards-visa'],
      ['apple card', 'card:apple-card'],
      ['og freedom', 'card:chase-freedom-og'],
      ['united gateway', 'card:united-gateway'],
      ['marriott bold', 'card:marriott-bold'],
      ['ihg traveler', 'card:ihg-traveler'],
      ['delta blue', 'card:delta-skymiles-blue-american-express-card'],
      ['c1 ventureone', 'card:capital-one-venture-one'],
      ['c1 quicksilver', 'card:capital-one-quicksilver'],
      ['boa travel', 'card:bofa-travel-rewards'],
      ['aaa daily', 'card:aaa-daily-advantage'],
      ['paypal mc', 'card:paypal-cashback-mastercard'],
      ['wf attune', 'card:wf-attune'],
      ['sofi 2', 'card:sofi-unlimited-2'],
      ['smartly', 'card:usbank-smartly-visa'],
    ];

    for (const [alias, expectedKey] of cases) {
      const parsed = parseBulkCardInput(alias, bulkCatalog);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].matchedCard?.id).toBe(expectedKey);
      expect(catalog.listCards({ query: alias }).map((c) => c.catalogKey)).toContain(expectedKey);
    }
  });

  it('supports 0-benefit cards end-to-end across add, wallet summary, export, and import', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    const added = await addCards(repo, catalog, {
      shorthand: 'hilton white, cfu, bbp, og freedom',
      now,
    });
    expect(added.cards).toHaveLength(4);
    expect(added.materializedCycleCount).toBe(0);

    const summary = await getWalletSummary(repo, catalog, { now });
    expect(summary.isEmpty).toBe(false);
    expect(summary.cards).toHaveLength(4);
    expect(summary.benefitStatuses).toHaveLength(0);
    expect(summary.totals.annualFeesUsd).toBe(0);

    const exported = await exportLedgerV2(repo);
    expect(exported.schemaVersion).toBe('2.0');
    expect(exported.cards).toHaveLength(4);

    const repo2 = new InMemoryLedgerRepository();
    const imported = await importLedgerV2(repo2, exported, 'replace');
    expect(imported.counts.cards).toBe(4);
  });

  it('enforces Costco Visa-only hard filter and explains excluded Amex/MC/Discover cards', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, {
      shorthand: 'amex gold, c1 savor, discover it, aaa daily, fidelity visa',
      now,
    });

    const result = await recommendBestCard(repo, catalog, {
      query: 'Costco',
      now,
    });
    expect(result.resolved.category).toBe('wholesale_clubs');
    expect(result.resolved.merchant).toBe('costco');
    expect(result.resolved.requiredNetwork).toBe('visa');
    expect(result.bestCard?.cardCatalogKey).toBe('card:aaa-daily-advantage');
    expect(result.bestCard?.effectiveReturnPct).toBe(3);
    expect(result.runnerUps.map((c) => c.cardCatalogKey)).toEqual(['card:fidelity-rewards-visa']);
    expect(result.excludedCards.map((c) => c.cardCatalogKey).sort()).toEqual([
      'card:american-express-gold-card',
      'card:capital-one-savor',
      'card:discover-it',
    ]);
    expect(result.excludedCards[0].reason).toMatch(/VISA/i);
  });

  it('routes Amazon and Whole Foods to Prime Visa 5%', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, {
      shorthand: 'prime visa, cfu, bce',
      now,
    });

    const amazon = await recommendBestCard(repo, catalog, { query: 'Amazon', now });
    expect(amazon.bestCard?.cardCatalogKey).toBe('card:prime-visa');
    expect(amazon.bestCard?.matchedRate).toBe(5);
    expect(amazon.bestCard?.effectiveReturnPct).toBe(5);

    const wf = await recommendBestCard(repo, catalog, { query: 'Whole Foods', now });
    expect(wf.bestCard?.cardCatalogKey).toBe('card:prime-visa');
    expect(wf.bestCard?.matchedRate).toBe(5);
  });

  it('handles foreign transactions: drops us_only rules to baseRate and deducts FTF', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, {
      shorthand: 'amex gold, c1 savor, cdc',
      now,
    });

    // Foreign groceries: Amex Gold 4x is us_only -> drops to 1x MR (1.5%), beaten by C1 Savor global 3% (0 FTF).
    // Citi Double Cash 2x TYP (3.0%) - 3% FTF = 0% net!
    const foreignGroceries = await recommendBestCard(repo, catalog, {
      query: '日本超市买菜',
      now,
    });
    expect(foreignGroceries.resolved.isForeignTransaction).toBe(true);
    expect(foreignGroceries.resolved.category).toBe('groceries');
    expect(foreignGroceries.bestCard?.cardCatalogKey).toBe('card:capital-one-savor');
    expect(foreignGroceries.bestCard?.effectiveReturnPct).toBe(3);

    const goldCandidate = foreignGroceries.runnerUps.find(
      (c) => c.cardCatalogKey === 'card:american-express-gold-card',
    );
    expect(goldCandidate?.matchedRate).toBe(1);
    expect(goldCandidate?.effectiveReturnPct).toBe(1.5);
    expect(goldCandidate?.notes.some((n) => /U\.S\.-only/i.test(n))).toBe(true);

    const cdcCandidate = foreignGroceries.runnerUps.find(
      (c) => c.cardCatalogKey === 'card:citi-double-cash',
    );
    expect(cdcCandidate?.appliedFtfPct).toBe(3);
    expect(cdcCandidate?.effectiveReturnPct).toBe(0);

    // Foreign dining: Amex Gold 4x dining is worldwide (0% FTF) -> 6.0% beats Savor 3.0%!
    const tokyoRamen = await recommendBestCard(repo, catalog, {
      query: '日本拉面',
      now,
    });
    expect(tokyoRamen.resolved.isForeignTransaction).toBe(true);
    expect(tokyoRamen.resolved.category).toBe('dining');
    expect(tokyoRamen.bestCard?.cardCatalogKey).toBe('card:american-express-gold-card');
    expect(tokyoRamen.bestCard?.effectiveReturnPct).toBe(6);
  });

  it('applies Robinhood Gold 2026-07-01 FTF cutoff based on openedDate', async () => {
    const now = new Date('2026-12-15T12:00:00.000Z');

    // Grandfathered account (opened before 2026-07-01) -> 0% FTF, 3.0% net abroad
    const repoOld = new InMemoryLedgerRepository();
    await addCards(repoOld, catalog, {
      cards: [{ cardCatalogKey: 'card:robinhood-gold', openedDate: '2026-03-15' }],
      now,
    });
    const oldRes = await recommendBestCard(repoOld, catalog, {
      query: 'Tokyo shopping',
      isForeignTransaction: true,
      now,
    });
    expect(oldRes.bestCard?.appliedFtfPct).toBe(0);
    expect(oldRes.bestCard?.effectiveReturnPct).toBe(3);

    // Post-cutoff account (opened >= 2026-07-01) -> 3% FTF, 0% net abroad
    const repoNew = new InMemoryLedgerRepository();
    await addCards(repoNew, catalog, {
      cards: [{ cardCatalogKey: 'card:robinhood-gold', openedDate: '2026-08-01' }],
      now,
    });
    const newRes = await recommendBestCard(repoNew, catalog, {
      query: 'Tokyo shopping',
      isForeignTransaction: true,
      now,
    });
    expect(newRes.bestCard?.appliedFtfPct).toBe(3);
    expect(newRes.bestCard?.effectiveReturnPct).toBe(0);

    // Unknown openedDate -> conservative 3% FTF with explicit note
    const repoUnknown = new InMemoryLedgerRepository();
    await addCards(repoUnknown, catalog, {
      cards: [{ cardCatalogKey: 'card:robinhood-gold' }],
      now,
    });
    const unknownRes = await recommendBestCard(repoUnknown, catalog, {
      query: 'Tokyo shopping',
      isForeignTransaction: true,
      now,
    });
    expect(unknownRes.bestCard?.appliedFtfPct).toBe(3);
    expect(unknownRes.bestCard?.notes.some((n) => /2026-07-01/.test(n))).toBe(true);
  });

  it('values Hilton 5x below 3% cashback and flips Amex MR when toggling points vs cashback mode', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, {
      shorthand: 'hilton white, c1 savor, amex gold',
      now,
    });

    // Dining in points mode: Amex Gold (4x * 1.5 = 6.0%) > C1 Savor (3.0%) > Hilton White (5x * 0.5 = 2.5%)
    const pointsRes = await recommendBestCard(repo, catalog, {
      query: 'dining',
      valuationMode: 'points',
      now,
    });
    expect(pointsRes.bestCard?.cardCatalogKey).toBe('card:american-express-gold-card');
    expect(pointsRes.bestCard?.effectiveReturnPct).toBe(6);
    expect(pointsRes.runnerUps[0]?.cardCatalogKey).toBe('card:capital-one-savor');
    expect(pointsRes.runnerUps[0]?.effectiveReturnPct).toBe(3);
    expect(pointsRes.runnerUps[1]?.cardCatalogKey).toBe('card:hilton-honors-american-express-card');
    expect(pointsRes.runnerUps[1]?.effectiveReturnPct).toBe(2.5);

    // Dining in cashback mode: C1 Savor (3.0%) > Amex Gold (4x * 0.6 = 2.4%) > Hilton White (5x * 0.4 = 2.0%)
    const cashRes = await recommendBestCard(repo, catalog, {
      query: 'dining',
      valuationMode: 'cashback',
      now,
    });
    expect(cashRes.bestCard?.cardCatalogKey).toBe('card:capital-one-savor');
    expect(cashRes.bestCard?.effectiveReturnPct).toBe(3);
    expect(cashRes.runnerUps[0]?.cardCatalogKey).toBe('card:american-express-gold-card');
    expect(cashRes.runnerUps[0]?.effectiveReturnPct).toBe(2.4);
  });

  it('flags U.S. Bank Smartly tax exclusion on tax queries and emits rotating 5% unactivated alert', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, {
      shorthand: 'smartly, fidelity visa, cff',
      now,
    });

    const taxRes = await recommendBestCard(repo, catalog, { query: '交税', now });
    expect(taxRes.resolved.category).toBe('other');
    expect(taxRes.resolved.isTaxPayment).toBe(true);
    expect(taxRes.bestCard?.cardCatalogKey).toBe('card:fidelity-rewards-visa');
    expect(taxRes.warnings.some((w) => /Smartly.*tax/i.test(w))).toBe(true);

    // Q4 2026 CFF rotating 5% covers PayPal
    const paypalRes = await recommendBestCard(repo, catalog, { query: 'PayPal', now });
    expect(paypalRes.bestCard?.cardCatalogKey).toBe('card:freedom-flex');
    expect(paypalRes.bestCard?.isRotating).toBe(true);
    expect(paypalRes.bestCard?.rotatingUnactivated).toBe(true);
    expect(paypalRes.warnings.some((w) => /Activate 2026-Q4 5%/i.test(w))).toBe(true);
  });

  it('surfaces Active Perk Synergy alerts for unused open perks and excludes completed or ignored ones', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, {
      shorthand: 'amex gold, plat, aspire',
      now,
    });

    const resy = await recommendBestCard(repo, catalog, { query: 'Resy dinner', now });
    expect(resy.activePerkAlerts.length).toBeGreaterThanOrEqual(2);
    expect(resy.activePerkAlerts.some((a) => /Resy/i.test(a.description))).toBe(true);
    expect(resy.activePerkAlerts[0].safeByDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Mark Amex Gold Resy H2 completed and Platinum Resy Q4 ignored -> should disappear from alerts
    const summary = await getWalletSummary(repo, catalog, { now });
    const goldResy = summary.benefitStatuses.find(
      (b) => b.benefitCatalogKey === 'benefit:american-express-gold-card:resy:calendar-half-h2',
    )!;
    const platResy = summary.benefitStatuses.find(
      (b) => b.benefitCatalogKey === 'benefit:american-express-platinum-card:resy:calendar-quarter-q4',
    )!;

    await setBenefitUsage(repo, catalog, {
      benefitStatusId: goldResy.id,
      markComplete: true,
      now,
    });
    await setTrackingMode(repo, catalog, {
      creditCardId: platResy.creditCardId,
      benefitCatalogKey: platResy.benefitCatalogKey!,
      mode: 'IGNORE',
      now,
    });

    const resyAfter = await recommendBestCard(repo, catalog, { query: 'Resy', now });
    expect(resyAfter.activePerkAlerts.some((a) => a.benefitStatusId === goldResy.id)).toBe(false);
    expect(resyAfter.activePerkAlerts.some((a) => a.benefitStatusId === platResy.id)).toBe(false);
  });

  it('exposes recommend_best_card as the 15th read-only MCP tool with telemetry', async () => {
    const repo = new InMemoryLedgerRepository();
    const now = new Date('2026-12-15T12:00:00.000Z');
    await addCards(repo, catalog, { shorthand: 'amex gold, prime visa', now });

    const server = createPerksMcpServer({ repo, catalog, now: () => now });
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);

    try {
      const { tools } = await client.listTools();
      expect(tools).toHaveLength(15);
      expect(tools.map((t) => t.name)).toEqual([...PERKS_TOOL_NAMES]);
      const recTool = tools.find((t) => t.name === 'recommend_best_card')!;
      expect(recTool.annotations?.readOnlyHint).toBe(true);
      expect(recTool.annotations?.idempotentHint).toBe(true);

      const response = await client.callTool({
        name: 'recommend_best_card',
        arguments: { query: 'Amazon', includeCatalogGaps: true },
      });
      const text = (response.content as Array<{ type: string; text: string }>)[0].text;
      const parsed = JSON.parse(text);
      expect(parsed.bestCard.cardCatalogKey).toBe('card:prime-visa');
      expect(parsed.bestCard.effectiveReturnPct).toBe(5);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });

  it('audits earnProfile staleness (180d) and upcoming rotating calendar gaps in freshness.ts', () => {
    // On 2026-12-15, all profiles are fresh and 2027-Q1 is present -> 0 errors, 0 stale-earn-profile
    const freshReport = auditCatalogFreshness(predefinedCardsData, getPublicStaticCards(), {
      today: '2026-12-15',
    });
    expect(freshReport.counts.error).toBe(0);
    expect(freshReport.findings.some((f) => f.code === 'stale-earn-profile')).toBe(false);
    expect(freshReport.findings.some((f) => f.code === 'rotating-calendar-upcoming')).toBe(false);

    // Within 14 days of Q1 2027 end (2027-03-25), missing 2027-Q2 triggers rotating-calendar-upcoming warning
    const q1EndReport = auditCatalogFreshness(predefinedCardsData, getPublicStaticCards(), {
      today: '2027-03-25',
    });
    expect(q1EndReport.findings.filter((f) => f.code === 'rotating-calendar-upcoming')).toHaveLength(3);

    // >180 days later (2027-07-01), earn profiles trigger stale-earn-profile info findings
    const staleReport = auditCatalogFreshness(predefinedCardsData, getPublicStaticCards(), {
      today: '2027-07-01',
    });
    expect(staleReport.findings.filter((f) => f.code === 'stale-earn-profile').length).toBeGreaterThanOrEqual(59);
  });

  it('parses EN and ZH spend queries accurately', () => {
    expect(parseSpendQuery('Costco').requiredNetwork).toBe('visa');
    expect(parseSpendQuery('Costco gas').category).toBe('gas_ev');
    expect(parseSpendQuery('日本拉面')).toMatchObject({
      category: 'dining',
      isForeignTransaction: true,
    });
    expect(parseSpendQuery('Apple Pay').channel).toBe('apple_pay');
    expect(parseSpendQuery('房租').category).toBe('rent_mortgage');
    expect(parseSpendQuery('Home Depot')).toMatchObject({
      category: 'other',
      merchant: 'home_improvement',
    });
    expect(parseSpendQuery("Macy's")).toMatchObject({
      category: 'other',
      merchant: 'department_store',
    });
  });

  it('recommends official Q1 2027 rotating 5% categories for Chase Freedom Flex and Discover it accurately', async () => {
    const q1Now = new Date('2027-01-15T12:00:00.000Z');

    // Chase Freedom Flex Q1 2027: Grocery Stores & Top Streaming Services (excluding Walmart/Target)
    const chaseRepo = new InMemoryLedgerRepository();
    await addCards(chaseRepo, catalog, { shorthand: 'cff, cfu', now: q1Now });

    const groceryRes = await recommendBestCard(chaseRepo, catalog, { query: "Trader Joe's", now: q1Now });
    expect(groceryRes.bestCard?.cardCatalogKey).toBe('card:freedom-flex');
    expect(groceryRes.bestCard?.matchedRate).toBe(5);
    expect(groceryRes.bestCard?.isRotating).toBe(true);

    const streamingRes = await recommendBestCard(chaseRepo, catalog, { query: 'Netflix', now: q1Now });
    expect(streamingRes.bestCard?.cardCatalogKey).toBe('card:freedom-flex');
    expect(streamingRes.bestCard?.matchedRate).toBe(5);
    expect(streamingRes.bestCard?.isRotating).toBe(true);

    const walmartRes = await recommendBestCard(chaseRepo, catalog, { query: 'Walmart', now: q1Now });
    expect(walmartRes.bestCard?.cardCatalogKey).toBe('card:freedom-unlimited');

    // Discover it Q1 2027: Grocery Stores, Home Improvement Stores & Department Stores
    const discoverRepo = new InMemoryLedgerRepository();
    await addCards(discoverRepo, catalog, { shorthand: 'discover it, fidelity visa', now: q1Now });

    for (const q of ["Trader Joe's", 'Home Depot', "Lowe's", "Macy's", 'Nordstrom']) {
      const res = await recommendBestCard(discoverRepo, catalog, { query: q, now: q1Now });
      expect(res.bestCard?.cardCatalogKey).toBe('card:discover-it');
      expect(res.bestCard?.matchedRate).toBe(5);
      expect(res.bestCard?.isRotating).toBe(true);
    }

    for (const q of ['dining', 'CVS', 'insurance']) {
      const res = await recommendBestCard(discoverRepo, catalog, { query: q, now: q1Now });
      expect(res.bestCard?.cardCatalogKey).toBe('card:fidelity-rewards-visa');
      expect(res.bestCard?.effectiveReturnPct).toBe(2);
    }
  });
});
