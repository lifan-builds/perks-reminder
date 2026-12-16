/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  createPerksMcpServer,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  sanitizeMetricToken,
  type ToolCallMetricEvent,
} from '../index.js';

interface ParsedToolCall {
  isError: boolean;
  data: any;
}

async function createTelemetryHarness(nowIso = '2026-12-05T12:00:00.000Z') {
  const now = new Date(nowIso);
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
  const events: ToolCallMetricEvent[] = [];
  const server = createPerksMcpServer({
    repo,
    catalog,
    now: () => now,
    clientName: 'telemetry-metrics-test',
    onToolCall: (event) => {
      events.push(event);
    },
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'telemetry-test-client', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const callTool = async (
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<ParsedToolCall> => {
    const result = await client.callTool({ name, arguments: args });
    const content = Array.isArray(result.content) ? result.content : [];
    const textBlock = content.find(
      (block): block is { type: 'text'; text: string } => block.type === 'text',
    );
    return {
      isError: Boolean(result.isError),
      data: textBlock ? JSON.parse(textBlock.text) : null,
    };
  };

  const close = async () => {
    await client.close();
    await server.close();
  };

  return { events, callTool, close };
}

describe('sanitizeMetricToken', () => {
  it('preserves clean card and benefit queries', () => {
    expect(sanitizeMetricToken('Chase Freedom Unlimited')).toBe('chase freedom unlimited');
    expect(sanitizeMetricToken('  Apple Card  ')).toBe('apple card');
    expect(sanitizeMetricToken('One Key+')).toBe('one key+');
    expect(sanitizeMetricToken('Ritz-Carlton')).toBe('ritz-carlton');
    expect(sanitizeMetricToken('Food & Beverage')).toBe('food & beverage');
    expect(sanitizeMetricToken('Cap1')).toBe('cap1');
    expect(sanitizeMetricToken('VX')).toBe('vx');
  });

  it('strips card last-4/5 digits, full card numbers, SSNs, phones, and years', () => {
    expect(sanitizeMetricToken('Amex Plat 1008')).toBe('amex plat');
    expect(sanitizeMetricToken('Amex Plat ••10001')).toBe('amex plat');
    expect(sanitizeMetricToken('Chase Freedom 4111-1111-1111-1111')).toBe('chase freedom');
    expect(sanitizeMetricToken('Apple Card 123-45-6789')).toBe('apple card');
    expect(sanitizeMetricToken('Citi Custom 415-555-1234')).toBe('citi custom');
    expect(sanitizeMetricToken('CSR 2026')).toBe('csr');
    expect(sanitizeMetricToken('acct987654321')).toBe('acct');
    expect(sanitizeMetricToken('1008')).toBeNull();
    expect(sanitizeMetricToken('10001')).toBeNull();
    expect(sanitizeMetricToken('4111 2222 3333 4444')).toBeNull();
  });

  it('strips email addresses and dollar amounts', () => {
    expect(sanitizeMetricToken('user@example.com')).toBeNull();
    expect(sanitizeMetricToken('alice.smith+test@gmail.com Apple Card')).toBe('apple card');
    expect(sanitizeMetricToken('email:bob@test.org')).toBeNull();
    expect(sanitizeMetricToken('$50')).toBeNull();
    expect(sanitizeMetricToken('$12.34')).toBeNull();
    expect(sanitizeMetricToken('$1,250.75')).toBeNull();
    expect(sanitizeMetricToken('-$75.00 lululemon')).toBe('lululemon');
    expect(sanitizeMetricToken('$300 Travel Credit')).toBe('travel credit');
    expect(sanitizeMetricToken('12.34')).toBeNull();
    expect(sanitizeMetricToken('$ 200')).toBeNull();
    expect(sanitizeMetricToken('bob@example.com 10001 $99.99')).toBeNull();
  });

  it('caps length at 40 chars, strips disallowed punctuation, and rejects empty or <2-char results', () => {
    const longInput =
      'Super Long Credit Card Name That Definitely Exceeds Forty Characters In Length';
    const sanitized = sanitizeMetricToken(longInput);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.length).toBeLessThanOrEqual(40);
    expect(sanitized).toBe('super long credit card name that definit');

    expect(sanitizeMetricToken('card:apple-card')).toBe('card apple-card');
    expect(sanitizeMetricToken('Chase/Freedom (Unlimited)!')).toBe('chase freedom unlimited');
    expect(sanitizeMetricToken('')).toBeNull();
    expect(sanitizeMetricToken('   ')).toBeNull();
    expect(sanitizeMetricToken('a')).toBeNull();
    expect(sanitizeMetricToken('---')).toBeNull();
    expect(sanitizeMetricToken('99')).toBeNull();
  });
});

describe('MCP telemetry upgrades', () => {
  it('emits sanitized zeroMatchQuery on list_catalog ONLY when totalMatches === 0', async () => {
    const harness = await createTelemetryHarness();
    try {
      // Non-zero matches never emit zeroMatchQuery
      await harness.callTool('list_catalog', { query: 'Amex Platinum' });
      await harness.callTool('list_catalog', { issuer: 'Chase' });
      await harness.callTool('list_catalog', {});

      // Zero-match by query (with PII stripped)
      await harness.callTool('list_catalog', {
        query: 'Chase Sapphire Obsidian ••1008 alice@example.com $50.00',
      });
      // Zero-match by issuer
      await harness.callTool('list_catalog', { issuer: 'Apple Bank' });
      // Zero-match by cardCatalogKey
      await harness.callTool('list_catalog', { cardCatalogKey: 'card:mars-galactic-card' });
      // Zero-match whose query is strictly PII -> zeroMatchQuery omitted
      await harness.callTool('list_catalog', { query: 'user@example.com 12345 $99.95' });

      expect(harness.events).toHaveLength(7);

      expect(harness.events[0].summary?.totalMatches).toBeGreaterThan(0);
      expect(harness.events[0].summary?.zeroMatchQuery).toBeUndefined();
      expect(harness.events[1].summary?.totalMatches).toBeGreaterThan(0);
      expect(harness.events[1].summary?.zeroMatchQuery).toBeUndefined();
      expect(harness.events[2].summary?.totalMatches).toBeGreaterThan(0);
      expect(harness.events[2].summary?.zeroMatchQuery).toBeUndefined();

      expect(harness.events[3].summary).toEqual({
        totalMatches: 0,
        zeroMatchQuery: 'chase sapphire obsidian',
      });
      expect(harness.events[4].summary).toEqual({
        totalMatches: 0,
        zeroMatchQuery: 'apple bank',
      });
      expect(harness.events[5].summary).toEqual({
        totalMatches: 0,
        zeroMatchQuery: 'card mars-galactic-card',
      });
      expect(harness.events[6].summary).toEqual({
        totalMatches: 0,
      });
    } finally {
      await harness.close();
    }
  });

  it('emits deduplicated, PII-stripped, length-capped unresolvedSample on ingest_benefit_status', async () => {
    const harness = await createTelemetryHarness();
    try {
      // Clean ingest -> unresolvedCount === 0, no unresolvedSample
      await harness.callTool('ingest_benefit_status', {
        cards: [{ card: 'Amex Plat', lastFourDigits: '1008' }],
      });

      // Unresolved items with digits, emails, dollar amounts, and duplicates
      await harness.callTool('ingest_benefit_status', {
        cards: [
          { card: 'Mars Card ••10001 alice@example.com' },
          { card: 'MARS CARD 99999' }, // duplicate after sanitization
          { card: '12345' }, // digits-only -> dropped
          { card: 'bob@example.com' }, // email-only -> dropped
          {
            card: 'Amex Plat',
            lastFourDigits: '1008',
            benefits: [
              { benefit: '$500 Quantum Lounge 4321', status: 'completed' },
              { benefit: 'Mars Shuttle Rebate $75.00', status: 'completed' },
            ],
          },
        ],
      });

      // 7 distinct long unresolved queries -> max 5 tokens and max 160 chars total
      await harness.callTool('ingest_benefit_status', {
        cards: [
          { card: 'Alpha Omega Galactic Rewards Platinum One' },
          { card: 'Beta Sigma Galactic Rewards Platinum Two' },
          { card: 'Gamma Delta Galactic Rewards Platinum Thr' },
          { card: 'Delta Epsilon Galactic Rewards Platinum F' },
          { card: 'Epsilon Zeta Galactic Rewards Platinum Fi' },
          { card: 'Zeta Eta Galactic Rewards Platinum Sixxx' },
          { card: 'Eta Theta Galactic Rewards Platinum Seven' },
        ],
      });

      expect(harness.events).toHaveLength(3);

      expect(harness.events[0].summary?.unresolvedCount).toBe(0);
      expect(harness.events[0].summary?.unresolvedSample).toBeUndefined();

      expect(harness.events[1].summary).toMatchObject({
        unresolvedCount: 6,
        unresolvedCards: 4,
        unresolvedBenefits: 2,
        unresolvedSample: 'mars card,quantum lounge,mars shuttle rebate',
      });
      const sampleJson = JSON.stringify(harness.events[1].summary);
      expect(sampleJson).not.toContain('10001');
      expect(sampleJson).not.toContain('99999');
      expect(sampleJson).not.toContain('12345');
      expect(sampleJson).not.toContain('4321');
      expect(sampleJson).not.toContain('500');
      expect(sampleJson).not.toContain('75');
      expect(sampleJson).not.toContain('@');

      const cappedSample = harness.events[2].summary?.unresolvedSample as string;
      expect(typeof cappedSample).toBe('string');
      expect(cappedSample.length).toBeLessThanOrEqual(160);
      expect(cappedSample.split(',').length).toBeLessThanOrEqual(5);
      expect(cappedSample.split(',').length).toBeGreaterThanOrEqual(3);
    } finally {
      await harness.close();
    }
  });

  it('emits accurate structured unmatchedReason enum counts on reconcile_statement_lines with zero raw text', async () => {
    const harness = await createTelemetryHarness('2026-12-05T12:00:00.000Z');
    try {
      // 1. Empty wallet -> valid credit line is classified as no_matching_card
      const emptyRec = await harness.callTool('reconcile_statement_lines', {
        lines: [
          { postedDate: '2026-12-04', description: 'AMEX RESY CREDIT', amount: 100 },
          { postedDate: '2026-12-04', description: 'BUDGET BLINDS REFUND', amount: 85 },
        ],
      });
      expect(emptyRec.isError).toBe(false);
      expect(emptyRec.data.unmatchedLines.map((l: any) => l.unmatchedReason)).toEqual([
        'no_matching_card',
        'no_merchant_match',
      ]);
      expect(emptyRec.data.summary.unmatchedReasons).toEqual({
        no_merchant_match: 1,
        outside_cycle: 0,
        no_matching_card: 1,
        already_completed: 0,
      });
      const emptyEvent = harness.events[harness.events.length - 1];
      expect(emptyEvent.summary).toMatchObject({
        unmatchedCount: 2,
        unmatchedNoMerchant: 1,
        unmatchedOutsideCycle: 0,
        unmatchedNoCard: 1,
        unmatchedAlreadyCompleted: 0,
      });
      expect(JSON.stringify(emptyEvent.summary)).not.toContain('RESY');
      expect(JSON.stringify(emptyEvent.summary)).not.toContain('BUDGET');

      // 2. Add Amex Platinum (P1, ending 1008) and mark Equinox as not usable (closed out for cycle)
      const added = await harness.callTool('add_cards', {
        cards: [
          {
            cardCatalogKey: 'card:american-express-platinum-card',
            openedDate: '2024-01-10',
            lastFourDigits: '1008',
            playerLabel: 'P1',
          },
        ],
      });
      expect(added.isError).toBe(false);

      const closeEquinox = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Equinox',
        markNotUsable: true,
      });
      expect(closeEquinox.isError).toBe(false);

      // Mark Resy complete to confirm manually completed benefits still go to alreadyClaimedBenefits (non-breaking)
      const completeResy = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Resy',
        markComplete: true,
      });
      expect(completeResy.isError).toBe(false);

      // 3. Reconcile one batch covering ALL 4 unmatched reasons + 1 matched + 1 alreadyClaimed
      const mixedRec = await harness.callTool('reconcile_statement_lines', {
        lines: [
          // Matches open Q4 Lululemon credit
          { postedDate: '2026-12-04', description: 'AMEX LULULEMON CREDIT', amount: 75, cardDigitsHint: '1008' },
          // Matches already-completed Resy -> alreadyClaimedBenefits (non-breaking)
          { postedDate: '2026-12-04', description: 'AMEX RESY CREDIT', amount: 100, cardDigitsHint: '1008' },
          // Unmatched #1: no_merchant_match (unknown credit)
          { postedDate: '2026-12-04', description: 'AMEX MYSTERY CAFE CREDIT', amount: 15, cardDigitsHint: '1008' },
          // Unmatched #2: no_merchant_match (bare merchant without credit qualifier)
          { postedDate: '2026-12-04', description: 'LULULEMON ATHLETICA', amount: 75, cardDigitsHint: '1008' },
          // Unmatched #3: outside_cycle (Q2 date outside active Q4 Lululemon cycle)
          { postedDate: '2026-05-10', description: 'AMEX LULULEMON CREDIT', amount: 75, cardDigitsHint: '1008' },
          // Unmatched #4: no_matching_card (wrong card digits)
          { postedDate: '2026-12-04', description: 'AMEX LULULEMON CREDIT', amount: 75, cardDigitsHint: '9999' },
          // Unmatched #5: no_matching_card (issuer not in wallet)
          { postedDate: '2026-12-04', description: 'CHASE SAPPHIRE TRAVEL CREDIT', amount: 50 },
          // Unmatched #6: already_completed (Equinox marked not usable for this cycle)
          { postedDate: '2026-12-04', description: 'AMEX EQUINOX CREDIT', amount: 300, cardDigitsHint: '1008' },
        ],
      });

      expect(mixedRec.isError).toBe(false);
      expect(mixedRec.data.applied).toHaveLength(1);
      expect(mixedRec.data.alreadyClaimedBenefits).toHaveLength(1);
      expect(mixedRec.data.unmatchedLines).toHaveLength(6);
      expect(mixedRec.data.unmatchedLines.map((l: any) => l.unmatchedReason)).toEqual([
        'no_merchant_match',
        'no_merchant_match',
        'outside_cycle',
        'no_matching_card',
        'no_matching_card',
        'already_completed',
      ]);
      expect(mixedRec.data.summary.unmatchedReasons).toEqual({
        no_merchant_match: 2,
        outside_cycle: 1,
        no_matching_card: 2,
        already_completed: 1,
      });

      const mixedEvent = harness.events[harness.events.length - 1];
      expect(mixedEvent.summary).toMatchObject({
        mode: 'apply',
        appliedCount: 1,
        duplicateCount: 1,
        ambiguousCount: 0,
        unmatchedCount: 6,
        unmatchedNoMerchant: 2,
        unmatchedOutsideCycle: 1,
        unmatchedNoCard: 2,
        unmatchedAlreadyCompleted: 1,
      });
      const mixedSummaryJson = JSON.stringify(mixedEvent.summary);
      expect(mixedSummaryJson).not.toContain('MYSTERY');
      expect(mixedSummaryJson).not.toContain('LULULEMON');
      expect(mixedSummaryJson).not.toContain('EQUINOX');
      expect(mixedSummaryJson).not.toContain('CHASE');
      expect(mixedSummaryJson).not.toContain('9999');

      // 4. playerFilter mismatch -> no_matching_card
      const filteredRec = await harness.callTool('reconcile_statement_lines', {
        playerFilter: 'P2',
        lines: [
          { postedDate: '2026-12-04', description: 'AMEX AIRLINE FEE CREDIT', amount: 200 },
        ],
      });
      expect(filteredRec.isError).toBe(false);
      expect(filteredRec.data.unmatchedLines).toHaveLength(1);
      expect(filteredRec.data.unmatchedLines[0].unmatchedReason).toBe('no_matching_card');
      const filteredEvent = harness.events[harness.events.length - 1];
      expect(filteredEvent.summary).toMatchObject({
        unmatchedCount: 1,
        unmatchedNoCard: 1,
        unmatchedNoMerchant: 0,
        unmatchedOutsideCycle: 0,
        unmatchedAlreadyCompleted: 0,
      });

      // 5. ingest_benefit_status statementLines also forwards unmatchedReason counts
      const ingestStmt = await harness.callTool('ingest_benefit_status', {
        statementLines: [
          { postedDate: '2026-05-10', description: 'AMEX LULULEMON CREDIT', amount: 75, cardDigitsHint: '1008' },
          { postedDate: '2026-12-04', description: 'AMEX EQUINOX CREDIT', amount: 300, cardDigitsHint: '1008' },
        ],
      });
      expect(ingestStmt.isError).toBe(false);
      expect(ingestStmt.data.statementReconciliation.unmatchedReasons).toEqual({
        no_merchant_match: 0,
        outside_cycle: 1,
        no_matching_card: 0,
        already_completed: 1,
      });
      const ingestEvent = harness.events[harness.events.length - 1];
      expect(ingestEvent.summary).toMatchObject({
        unmatchedCount: 2,
        unmatchedNoMerchant: 0,
        unmatchedOutsideCycle: 1,
        unmatchedNoCard: 0,
        unmatchedAlreadyCompleted: 1,
      });
    } finally {
      await harness.close();
    }
  });
});
