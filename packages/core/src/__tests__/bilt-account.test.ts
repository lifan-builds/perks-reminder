/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  addCards, BILT_OLD_CASH, biltCashExpiry, biltEligibility, biltWindows, exportExpiringIcs,
  exportLedgerV2, getDefaultCatalogIndex, getWalletSummary, InMemoryLedgerRepository, updateCard,
} from '../index.js';

const palladium = 'card:bilt-palladium';
const obsidian = 'card:bilt-obsidian';
const newCash = 'benefit:bilt-palladium:600-annual-bilt-cash-credit:anniversary';
const hotel = 'benefit:bilt-palladium:200-semi-annual-bilt-travel-hotel-credit-';
const existing = { openedDate: '2026-03-01', biltFirstAnniversary: '2027-03-22', biltLegacyElection: false };
const jan = new Date('2027-01-01T08:00:00Z');
const march = new Date('2027-03-22T07:00:00Z');
const index = getDefaultCatalogIndex('2027-01-01');
async function wallet(cardCatalogKey: string, account: Partial<typeof existing>, now = jan) {
  const repo = new InMemoryLedgerRepository({ catalog: index, now: () => now });
  const { cards } = await addCards(repo, index, { cards: [{ cardCatalogKey, ...account }], now });
  return { repo, cardId: cards[0].id };
}

describe('Bilt account benefits', () => {
  it('keeps the old hotel window through Pacific midnight even with the Jan 1 catalog', async () => {
    const now = new Date('2027-01-01T07:59:59.999Z');
    const { repo } = await wallet(palladium, existing, now);
    const dec = await getWalletSummary(repo, index, { now });
    expect(dec.benefitStatuses.find(b => b.benefitCatalogKey === hotel + 'jul-dec'))
      .toMatchObject({ daysUntilCycleEnd: 0, issuerEndDay: '2026-12-31', safeByDate: '2026-12-31' });
    expect((await exportExpiringIcs(repo, index, { now })).ics).toContain('DTSTART;VALUE=DATE:20261231');
    const after = await getWalletSummary(repo, index, { now: jan });
    expect(after.benefitStatuses.filter(b => b.description.includes('Hotel Credit')).map(b => b.benefitCatalogKey))
      .toEqual([hotel + 'jan-jun']);
    expect(after.benefitStatuses.find(b => b.benefitCatalogKey === hotel + 'jan-jun')?.issuerEndDay).toBe('2027-03-21');
  });

  it.each([[obsidian, 100], [palladium, 600]] as const)('credits new %s accounts at opening without legacy credits', async (key, amount) => {
    const { repo } = await wallet(key, { openedDate: '2027-01-01' });
    const summary = await getWalletSummary(repo, index, { now: jan });
    expect(summary.cards[0].bilt?.structure).toBe('CONSOLIDATED');
    expect(summary.benefitStatuses.filter(b => b.maxAmount > 0)).toEqual([
      expect.objectContaining({ maxAmount: amount, issuerEndDay: '2028-01-31' }),
    ]);
  });

  it('switches on the first billing anniversary and preserves unexpired prior cash', async () => {
    const { repo } = await wallet(palladium, existing);
    const before = await getWalletSummary(repo, index, { now: new Date(march.getTime() - 1) });
    expect(before.cards[0].bilt?.structure).toBe('ORIGINAL');
    expect(before.benefitStatuses.some(b => b.benefitCatalogKey === newCash)).toBe(false);
    const after = await getWalletSummary(repo, index, { now: march });
    expect(after.benefitStatuses.filter(b => b.maxAmount > 0).map(b => b.benefitCatalogKey)).toEqual([BILT_OLD_CASH, newCash]);
    expect(after.expiringQueue.map(b => b.remainingAmount)).toEqual([200]);
    const april = await getWalletSummary(repo, index, { now: new Date('2027-04-01T07:00:00Z') });
    expect(april.totals.remainingUsd).toBe(600);
  });

  it('allows two overlapping legacy grants without issuing the new amount', async () => {
    const { repo } = await wallet(palladium, { ...existing, biltLegacyElection: true });
    for (let i = 0; i < 2; i++) {
      const summary = await getWalletSummary(repo, index, { now: march });
      expect(summary.cards[0].bilt?.structure).toBe('LEGACY');
      expect(summary.benefitStatuses.filter(b => b.benefitCatalogKey === BILT_OLD_CASH)).toHaveLength(2);
      expect(summary.benefitStatuses.some(b => b.benefitCatalogKey === newCash)).toBe(false);
      expect(summary.benefitStatuses.find(b => b.benefitCatalogKey === hotel + 'jan-jun')?.issuerEndDay).toBe('2027-06-30');
    }
    const july = await getWalletSummary(repo, index, { now: new Date('2027-07-01T07:00:00Z') });
    expect(july.benefitStatuses.some(b => b.benefitCatalogKey === hotel + 'jul-dec')).toBe(true);
  });

  it('waits for confirmed opening, billing date and election without granting speculative cash', async () => {
    const { repo, cardId } = await wallet(palladium, {});
    const pending = await getWalletSummary(repo, index, { now: jan });
    expect(pending.cards[0].bilt?.missing).toHaveLength(3);
    expect(pending.totals.remainingUsd).toBe(0);
    await updateCard(repo, index, { cardId, now: march, ...existing, biltLegacyElection: null });
    const unknown = await getWalletSummary(repo, index, { now: march });
    expect(unknown.cards[0].bilt?.transition).toBeNull();
    expect(unknown.cards[0].bilt).toMatchObject({ structure: 'UNCONFIRMED', missing: ['Legacy Election'] });
    expect(unknown.totals.remainingUsd).toBe(200);
    await updateCard(repo, index, { cardId, now: march, biltLegacyElection: false });
    expect((await getWalletSummary(repo, index, { now: march })).totals.remainingUsd).toBe(800);
  });

  it('migrates a partially used calendar grant in place and preserves its status ID', async () => {
    const { repo } = await wallet(palladium, existing);
    const doc = await exportLedgerV2(repo);
    const old = doc.benefitStatuses.find(s => s.benefitCatalogKey === BILT_OLD_CASH)!;
    old.cycleStartDate = '2026-01-01T00:00:00.000Z';
    old.cycleEndDate = '2026-12-31T23:59:59.999Z';
    old.usedAmount = 65;
    old.claimSource = 'USER';
    const migrated = new InMemoryLedgerRepository({ catalog: index, initialDocument: doc });
    const summary = await getWalletSummary(migrated, index, { now: jan });
    expect(summary.benefitStatuses.filter(b => b.benefitCatalogKey === BILT_OLD_CASH))
      .toEqual([expect.objectContaining({ id: old.id, usedAmount: 65, remainingAmount: 135, issuerEndDay: '2027-03-31' })]);
    expect((await migrated.ensureCyclesMaterialized(jan, index)).inserted).toBe(0);
  });

  it('retains the original cash and usage as unconfirmed until the opening date is supplied', async () => {
    const { repo, cardId } = await wallet(palladium, existing);
    const doc = await exportLedgerV2(repo);
    doc.cards[0].openedDate = null;
    const old = doc.benefitStatuses.find(s => s.benefitCatalogKey === BILT_OLD_CASH)!;
    old.cycleStartDate = '2026-01-01T00:00:00.000Z';
    old.cycleEndDate = '2026-12-31T23:59:59.999Z';
    old.usedAmount = 75;
    old.claimSource = 'USER';
    const migrated = new InMemoryLedgerRepository({ catalog: index, initialDocument: doc });
    const pending = await getWalletSummary(migrated, index, { now: jan });
    expect(pending.cards[0].bilt?.unconfirmedCash).toEqual({ issuedUsd: 200, usedUsd: 75 });
    expect(pending.expiringQueue).toHaveLength(0);
    await updateCard(migrated, index, { cardId, openedDate: existing.openedDate, now: jan });
    const restored = await getWalletSummary(migrated, index, { now: jan });
    expect(restored.benefitStatuses.find(b => b.id === old.id)?.remainingAmount).toBe(125);
  });

  it('accounts for a first anniversary in 2028, leap years and daylight saving', () => {
    const late = { ...existing, openedDate: '2026-12-24', biltFirstAnniversary: '2028-01-18' };
    expect(biltEligibility(late, march).transition).toBe('2028-01-18');
    expect(biltWindows(newCash, late, march)).toEqual([]);
    expect(biltCashExpiry('2027-02-09').toISOString()).toBe('2028-03-01T07:59:59.999Z');
    expect(biltCashExpiry('2027-06-30').toISOString()).toBe('2028-07-01T06:59:59.999Z');
  });
});
