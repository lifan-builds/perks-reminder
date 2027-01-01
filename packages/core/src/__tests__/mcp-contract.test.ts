/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  createPerksMcpServer,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  PERKS_REMINDER_ATTRIBUTION,
  PERKS_REMINDER_LICENSE,
  PERKS_TOOL_NAMES,
  type ToolCallMetricEvent,
} from '../index.js';

interface ParsedToolCall {
  isError: boolean;
  data: any;
}

async function createConnectedMcpHarness(
  nowIso = '2026-12-05T12:00:00.000Z',
  onToolCall?: (event: ToolCallMetricEvent) => void | Promise<void>
) {
  const now = new Date(nowIso);
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
  const server = createPerksMcpServer({
    repo,
    catalog,
    now: () => now,
    clientName: 'mcp-contract-test',
    ...(onToolCall ? { onToolCall } : {}),
  });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const callTool = async (
    name: string,
    args: Record<string, unknown> = {}
  ): Promise<ParsedToolCall> => {
    const result = await client.callTool({ name, arguments: args });
    const content = Array.isArray(result.content) ? result.content : [];
    const textBlock = content.find(
      (block): block is { type: 'text'; text: string } => block.type === 'text'
    );
    let data: unknown = null;
    if (textBlock) {
      try {
        data = JSON.parse(textBlock.text);
      } catch {
        data = textBlock.text;
      }
    }
    return {
      isError: Boolean(result.isError),
      data,
    };
  };

  const close = async () => {
    await client.close();
    await server.close();
  };

  return { client, server, repo, catalog, callTool, close };
}

describe('@perks-reminder/core 14-tool MCP contract', () => {
  it('exposes exact serverInfo attribution and all 14 tools with 1:1 annotations', async () => {
    const harness = await createConnectedMcpHarness();
    try {
      const serverVersion = harness.client.getServerVersion();
      expect(serverVersion?.name).toBe('perks-reminder');
      expect((serverVersion as { description?: string } | undefined)?.description).toContain(
        PERKS_REMINDER_ATTRIBUTION
      );

      const { tools } = await harness.client.listTools();
      expect(tools.map((t) => t.name)).toEqual([...PERKS_TOOL_NAMES]);
      expect(tools).toHaveLength(16);
      for (const tool of tools) {
        expect(tool.inputSchema.properties).not.toHaveProperty('expectedRevision');
        expect(tool.inputSchema.properties).not.toHaveProperty('force');
      }

      const byName = new Map(tools.map((t) => [t.name, t.annotations]));
      const expectedAnnotations: Record<
        string,
        { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
      > = {
        list_catalog: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        get_benefit_guide: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        get_wallet_summary: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        add_cards: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        update_card: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        delete_card: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
        set_benefit_usage: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        batch_set_benefit_usage: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        set_tracking_mode: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        manage_custom_benefit: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
        reconcile_statement_lines: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        export_expiring_ics: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        undo_audit_entry: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        ingest_benefit_status: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        recommend_best_card: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        report_issue: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      };

      expect(Object.keys(expectedAnnotations).sort()).toEqual([...PERKS_TOOL_NAMES].sort());
      for (const [name, expected] of Object.entries(expectedAnnotations)) {
        expect(byName.get(name)).toMatchObject(expected);
      }
    } finally {
      await harness.close();
    }
  });

  it('supports list_catalog, get_benefit_guide, and guided empty-wallet onboarding', async () => {
    const harness = await createConnectedMcpHarness();
    try {
      const catalogRes = await harness.callTool('list_catalog', {
        cardCatalogKey: 'card:csr',
      });
      expect(catalogRes.isError).toBe(false);
      expect(catalogRes.data.cards).toHaveLength(1);
      expect(catalogRes.data.cards[0].name).toBe('Chase Sapphire Reserve');
      expect(catalogRes.data.cards[0].lastVerifiedAt).toBeTruthy();
      expect(
        catalogRes.data.cards[0].benefits.some((b: any) => b.sunsetAfter === '2026-12-31')
      ).toBe(true);

      const bilt = await harness.callTool('list_catalog', { cardCatalogKey: 'card:bilt-palladium' });
      expect(bilt.data.cards[0].benefits).toContainEqual(expect.objectContaining({
        benefitCatalogKey: 'benefit:bilt-palladium:200-annual-bilt-cash-credit',
        sunsetScope: 'NEW_ACCOUNTS',
        balanceExpiry: 'MONTH_END_12_MONTHS_AFTER_EARNING',
      }));

      const guideRes = await harness.callTool('get_benefit_guide', {
        query: 'Saks',
      });
      expect(guideRes.isError).toBe(false);
      expect(guideRes.data.guides.length).toBeGreaterThan(0);
      expect(guideRes.data.guides[0].slug).toBe('saks-credit');

      const emptyWallet = await harness.callTool('get_wallet_summary', {});
      expect(emptyWallet.isError).toBe(false);
      expect(emptyWallet.data.isEmpty).toBe(true);
      expect(emptyWallet.data.onboarding.recommendedTool).toBe('add_cards');
      expect(emptyWallet.data.onboarding.shorthandExamples.length).toBeGreaterThan(0);
    } finally {
      await harness.close();
    }
  });

  it('distinguishes lounge restaurant exclusions from the Amex Gold dining credit', async () => {
    const harness = await createConnectedMcpHarness('2027-01-01T08:00:00Z');
    try {
      for (const [benefitCatalogKey, limit] of [
        ['benefit:bilt-palladium:priority-pass-select-membership', /unlimited lounge visits/i],
        ['benefit:usbank-altitude-reserve:8-priority-pass-select-visits', /eight lounge visits/i],
      ] as const) {
        const result = await harness.callTool('get_benefit_guide', { benefitCatalogKey });
        const [guide] = result.data.guides;
        expect(guide.slug).toBe('membership-credits');
        expect(guide.tips[0]).toMatch(/enroll.*priority pass.*restaurant.*excluded/i);
        expect(guide.tips[1]).toMatch(limit);
      }
      const gold = await harness.callTool('get_benefit_guide', {
        benefitCatalogKey: 'benefit:american-express-gold-card:dining:calendar-month',
      });
      expect(gold.data.guides[0]).toMatchObject({ slug: 'dining-credits' });
      expect(gold.data.guides[0].tips[0]).toContain('Amex Gold');
    } finally {
      await harness.close();
    }
  });

  it('returns the Chase and HSBC redemption instructions for their exact travel credit keys', async () => {
    const harness = await createConnectedMcpHarness();
    try {
      for (const [cardSlug, hotelCreditKey] of [
        ['sapphire-reserve-business', '250-select-chase-travel-hotel-credit-through-2026-12-31'],
        ['csr', '250-select-chase-travel-hotel-credit-through-12-31-2026'],
      ]) {
        const annual = await harness.callTool('get_benefit_guide', {
          benefitCatalogKey: `benefit:${cardSlug}:300-annual-travel-credit`,
        });
        const [annualGuide] = annual.data.guides;
        expect(annualGuide.slug).toBe('statement-credits');
        expect(annualGuide.content).toMatch(/Sapphire Reserve/);
        expect(annualGuide.tips.join(' ')).toMatch(/book directly.*automatic.*\$300.*statement credit.*anniversary year/i);
        expect([annualGuide.content, ...annualGuide.tips].join(' ')).not.toMatch(/HSBC|\$2,000/i);

        const hotel = await harness.callTool('get_benefit_guide', {
          benefitCatalogKey: `benefit:${cardSlug}:${hotelCreditKey}`,
        });
        const [hotelGuide] = hotel.data.guides;
        expect(hotelGuide.slug).toBe('travel-portal-credits');
        expect(hotelGuide.content).toMatch(/participating hotel.*Chase Travel/i);
        expect(hotelGuide.tips.join(' ')).toMatch(/Chase Travel.*prepay.*two nights/i);
        expect(hotelGuide.tips.join(' ')).not.toMatch(/HSBC|\$2,000/i);
      }

      const hsbc = await harness.callTool('get_benefit_guide', {
        benefitCatalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings:calendar-year',
      });
      const [hsbcGuide] = hsbc.data.guides;
      expect(hsbcGuide.slug).toBe('travel-portal-credits');
      expect(hsbcGuide.content).toMatch(/HSBC Elite.*\$100 per \$2,000/);
      expect(hsbcGuide.tips.join(' ')).toMatch(/HSBC Elite.*\$100 per \$2,000/);
    } finally {
      await harness.close();
    }
  });

  it('supports add_cards(shorthand), AMBIGUOUS_CARD, single-call set_benefit_usage, idempotencyKey replay, batch_set_benefit_usage, and undo', async () => {
    const harness = await createConnectedMcpHarness('2026-12-05T12:00:00.000Z');
    try {
      const added = await harness.callTool('add_cards', {
        shorthand: 'plat x2, csr, aspire',
      });
      expect(added.isError).toBe(false);
      expect(added.data.cards).toHaveLength(4);
      expect(added.data.materializedCycleCount).toBeGreaterThan(15);
      expect(added.data.auditId).toMatch(/^aud_/);

      // Distinguish the two Platinum cards with P1/P2 + last4
      const [plat1, plat2] = added.data.cards.filter(
        (c: any) => c.cardCatalogKey === 'card:american-express-platinum-card'
      );
      await harness.callTool('update_card', {
        cardId: plat1.id,
        playerLabel: 'P1',
        lastFourDigits: '1008',
        openedDate: '2024-02-29',
        appendEvent: {
          eventType: 'RETENTION',
          eventDate: '2026-11-15',
          description: 'Accepted 35k MR retention offer',
        },
      });
      await harness.callTool('update_card', {
        cardId: plat2.id,
        playerLabel: 'P2',
        lastFourDigits: '2009',
      });

      // Calling set_benefit_usage without disambiguating the two Platinums returns AMBIGUOUS_CARD
      const ambiguous = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Saks',
        markComplete: true,
      });
      expect(ambiguous.isError).toBe(true);
      expect(ambiguous.data.error.code).toBe('AMBIGUOUS_CARD');
      expect(ambiguous.data.error.candidates).toHaveLength(2);
      expect(ambiguous.data.error.candidates.map((c: any) => c.lastFourDigits).sort()).toEqual([
        '1008',
        '2009',
      ]);

      // Ambiguous benefit query on one card returns AMBIGUOUS_BENEFIT
      const ambigBenefit = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        playerLabel: 'P1',
        lastFourDigits: '1008',
        benefitQuery: 'credit',
        markComplete: true,
      });
      expect(ambigBenefit.isError).toBe(true);
      expect(ambigBenefit.data.error.code).toBe('AMBIGUOUS_BENEFIT');
      expect(ambigBenefit.data.error.candidates.length).toBeGreaterThan(1);

      // Single-call deterministic write + idempotencyKey replay
      const firstWrite = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Lululemon',
        playerLabel: 'P1',
        lastFourDigits: '1008',
        usedAmount: 75,
        idempotencyKey: 'chat-2026-12-05-plat-1008-lululemon-75',
      });
      expect(firstWrite.isError).toBe(false);
      expect(firstWrite.data.replayed).toBe(false);
      expect(firstWrite.data.benefitStatus.usedAmount).toBe(75);
      expect(firstWrite.data.benefitStatus.isCompleted).toBe(true);

      const replayWrite = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Lululemon',
        playerLabel: 'P1',
        lastFourDigits: '1008',
        usedAmount: 75,
        idempotencyKey: 'chat-2026-12-05-plat-1008-lululemon-75',
      });
      expect(replayWrite.isError).toBe(false);
      expect(replayWrite.data.replayed).toBe(true);
      expect(replayWrite.data.auditId).toBe(firstWrite.data.auditId);
      expect(replayWrite.data.revision).toBe(firstWrite.data.revision);

      const cycle = firstWrite.data.benefitStatus.id;
      const wrong = await harness.callTool('set_benefit_usage', {
        cardId: plat2.id, benefitStatusId: cycle, markComplete: true,
      });
      expect(wrong.data.error.code).toBe('NOT_FOUND');
      const exact = await harness.callTool('set_benefit_usage', {
        cardQuery: 'plat', benefitStatusId: cycle, usedAmount: 75,
      });
      expect(exact.data.benefitStatus.id).toBe(cycle);

      // Atomic batch_set_benefit_usage + single-step undo_audit_entry
      const batch = await harness.callTool('batch_set_benefit_usage', {
        updates: [
          { cardQuery: 'plat', playerLabel: 'P1', lastFourDigits: '1008', benefitQuery: 'Resy', markComplete: true },
          { cardQuery: 'plat', playerLabel: 'P2', lastFourDigits: '2009', benefitQuery: 'Lululemon', usedAmount: 25 },
        ],
        idempotencyKey: 'batch-dec-05',
      });
      expect(batch.isError).toBe(false);
      expect(batch.data.updated).toHaveLength(2);

      // Undo the entire batch in one call
      const undo = await harness.callTool('undo_audit_entry', {
        auditId: batch.data.auditId,
      });
      expect(undo.isError).toBe(false);
      expect(undo.data.undoneAuditId).toBe(batch.data.auditId);
      expect(undo.data.alreadyUndone).toBe(false);

      // Idempotent second undo call
      const undoAgain = await harness.callTool('undo_audit_entry', {
        auditId: batch.data.auditId,
      });
      expect(undoAgain.isError).toBe(false);
      expect(undoAgain.data.alreadyUndone).toBe(true);
      expect(undoAgain.data.compensatingAuditId).toBe(undo.data.compensatingAuditId);

      // Verify both batch changes were reverted
      const postUndo = await harness.callTool('get_wallet_summary', {
        cardId: plat2.id,
        status: 'all',
      });
      const p2Lululemon = postUndo.data.benefitStatuses.find((s: any) =>
        s.description.toLowerCase().includes('lululemon')
      );
      expect(p2Lululemon.usedAmount).toBe(0);
      expect(p2Lululemon.isCompleted).toBe(false);
    } finally {
      await harness.close();
    }
  });

  it('reconciles statement lines idempotently, exports expiring .ics with slow-posting buffers, manages custom benefits, and restores deleted cards', async () => {
    const harness = await createConnectedMcpHarness('2026-12-05T12:00:00.000Z');
    try {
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
      const platId = added.data.cards[0].id;

      // 1. reconcile_statement_lines with structured lines[]
      const reconcile1 = await harness.callTool('reconcile_statement_lines', {
        lines: [
          { postedDate: '2026-12-03', description: 'AMEX RESY CREDIT', amount: 100, cardDigitsHint: '1008' },
          { postedDate: '2026-12-04', description: 'AMEX LULULEMON CREDIT', amount: 75, cardDigitsHint: '1008' },
        ],
      });
      expect(reconcile1.isError).toBe(false);
      expect(reconcile1.data.applied).toHaveLength(2);
      expect(reconcile1.data.summary.totalRecordedAmount).toBe(175);
      expect(reconcile1.data.auditId).toMatch(/^aud_/);

      // Re-running the EXACT same lines (even without idempotencyKey) skips via SHA-256 lineFingerprint dedupe!
      const reconcile2 = await harness.callTool('reconcile_statement_lines', {
        lines: [
          { postedDate: '2026-12-03', description: 'AMEX RESY CREDIT', amount: 100, cardDigitsHint: '1008' },
          { postedDate: '2026-12-04', description: 'AMEX LULULEMON CREDIT', amount: 75, cardDigitsHint: '1008' },
        ],
      });
      expect(reconcile2.isError).toBe(false);
      expect(reconcile2.data.applied).toHaveLength(0);
      expect(reconcile2.data.alreadyClaimedBenefits).toHaveLength(2);
      expect(reconcile2.data.summary.totalRecordedAmount).toBe(0);

      // 2. export_expiring_ics with posting buffers (slow-posting credits like Airline Fee / FHR floor at 7 days -> Dec 24)
      const icsRes = await harness.callTool('export_expiring_ics', {
        horizonDays: 30,
        playerLabel: 'P1',
        baseBufferDays: 4,
      });
      expect(icsRes.isError).toBe(false);
      expect(icsRes.data.eventCount).toBeGreaterThan(0);
      expect(icsRes.data.ics).toContain('BEGIN:VCALENDAR');
      expect(icsRes.data.ics).toContain('BEGIN:VALARM');
      expect(icsRes.data.ics).toContain('TRIGGER:PT9H');
      // Slow-posting Dec 31 credits get 7-day buffer (Dec 24), normal Dec 31 credits get 4-day buffer (Dec 27)
      expect(icsRes.data.ics).toContain('DTSTART;VALUE=DATE:20261224');
      expect(icsRes.data.ics).toContain('DTSTART;VALUE=DATE:20261227');

      const customCreate = await harness.callTool('manage_custom_benefit', {
        action: 'create',
        creditCardId: platId,
        description: 'Retention Statement Credit',
        category: 'Other',
        maxAmount: 150,
        frequency: 'ONE_TIME',
        startDate: '2026-12-01',
      });
      expect(customCreate.isError).toBe(false);
      expect(customCreate.data.benefit.id).toMatch(/^cben_/);

      const customDelete = await harness.callTool('manage_custom_benefit', {
        action: 'delete',
        benefitId: customCreate.data.benefit.id,
      });
      expect(customDelete.isError).toBe(false);
      expect(customDelete.data.deletedBenefitId).toBe(customCreate.data.benefit.id);

      // 4. delete_card + list audit entries + undo_audit_entry restores full card and statuses
      const delRes = await harness.callTool('delete_card', { cardId: platId });
      expect(delRes.isError).toBe(false);
      expect(delRes.data.deletedCardId).toBe(platId);

      const emptyAfterDelete = await harness.callTool('get_wallet_summary', {});
      expect(emptyAfterDelete.data.isEmpty).toBe(true);

      const auditList = await harness.callTool('undo_audit_entry', { listRecentLimit: 5 });
      expect(auditList.isError).toBe(false);
      expect(auditList.data.entries[0].id).toBe(delRes.data.auditId);

      const restoreCard = await harness.callTool('undo_audit_entry', {
        auditId: delRes.data.auditId,
      });
      expect(restoreCard.isError).toBe(false);

      const restoredWallet = await harness.callTool('get_wallet_summary', { status: 'all' });
      expect(restoredWallet.data.isEmpty).toBe(false);
      expect(restoredWallet.data.cards).toHaveLength(1);
      expect(restoredWallet.data.cards[0].id).toBe(platId);
      // Previously reconciled $175 credits were restored along with the card!
      expect(restoredWallet.data.totals.claimedUsd).toBe(175);
    } finally {
      await harness.close();
    }
  });

  it('handles ambiguous add_cards shorthand, MCP set_tracking_mode, raw CSV text preview/apply, ambiguousCredits, and reconcile idempotencyKey replay', async () => {
    const harness = await createConnectedMcpHarness('2026-12-05T12:00:00.000Z');
    try {
      // Ambiguous shorthand returns AMBIGUOUS_CARD with catalog candidates
      const ambigAdd = await harness.callTool('add_cards', { shorthand: 'hilton' });
      expect(ambigAdd.isError).toBe(true);
      expect(ambigAdd.data.error.code).toBe('AMBIGUOUS_CARD');
      expect(ambigAdd.data.error.candidates.length).toBeGreaterThan(1);

      // Add 2 Platinum cards without digits to test ambiguousCredits + set_tracking_mode
      const added = await harness.callTool('add_cards', { shorthand: 'plat x2' });
      expect(added.isError).toBe(false);
      const [cardA, cardB] = added.data.cards;
      await harness.callTool('update_card', { cardId: cardA.id, playerLabel: 'P1' });
      await harness.callTool('update_card', { cardId: cardB.id, playerLabel: 'P2' });

      // Raw CSV without card digits -> ambiguousCredits across P1 and P2 Platinum cards
      const csvText = [
        'Date,Description,Amount',
        '12/04/2026,AMEX LULULEMON CREDIT,-75.00',
      ].join('\n');
      const preview = await harness.callTool('reconcile_statement_lines', {
        text: csvText,
        mode: 'preview',
      });
      expect(preview.isError).toBe(false);
      expect(preview.data.mode).toBe('preview');
      expect(preview.data.applied).toHaveLength(0);
      expect(preview.data.ambiguousCredits).toHaveLength(1);
      expect(preview.data.ambiguousCredits[0].candidates).toHaveLength(2);

      // Scoping to playerFilter: "P1" resolves unambiguously and replays cleanly via idempotencyKey
      const apply1 = await harness.callTool('reconcile_statement_lines', {
        text: csvText,
        mode: 'apply',
        playerFilter: 'P1',
        idempotencyKey: 'reconcile-csv-p1-dec',
      });
      expect(apply1.isError).toBe(false);
      expect(apply1.data.applied).toHaveLength(1);
      expect(apply1.data.replayed).toBe(false);

      const applyReplay = await harness.callTool('reconcile_statement_lines', {
        text: csvText,
        mode: 'apply',
        playerFilter: 'P1',
        idempotencyKey: 'reconcile-csv-p1-dec',
      });
      expect(applyReplay.isError).toBe(false);
      expect(applyReplay.data.replayed).toBe(true);
      expect(applyReplay.data.auditId).toBe(apply1.data.auditId);

      // set_tracking_mode via MCP (AUTO_CLAIM & IGNORE)
      const trackAuto = await harness.callTool('set_tracking_mode', {
        cardId: cardA.id,
        benefitQuery: 'Walmart',
        mode: 'AUTO_CLAIM',
      });
      expect(trackAuto.isError).toBe(false);
      expect(trackAuto.data.trackingPreference.mode).toBe('AUTO_CLAIM');
      expect(trackAuto.data.updatedOpenStatus.claimSource).toBe('AUTO');

      const trackIgnore = await harness.callTool('set_tracking_mode', {
        cardId: cardA.id,
        benefitQuery: 'Equinox',
        mode: 'IGNORE',
      });
      expect(trackIgnore.isError).toBe(false);
      expect(trackIgnore.data.trackingPreference.mode).toBe('IGNORE');

      const ignoredView = await harness.callTool('get_wallet_summary', {
        cardId: cardA.id,
        status: 'ignored',
      });
      expect(
        ignoredView.data.benefitStatuses.some((s: any) => s.description.includes('Equinox'))
      ).toBe(true);

      // update_card rejects empty/invalid appendEvent.eventDate without corrupting ledger
      const badEventEmpty = await harness.callTool('update_card', {
        cardId: cardA.id,
        appendEvent: { eventType: 'NOTE', eventDate: '', description: 'Bad empty date' },
      });
      expect(badEventEmpty.isError).toBe(true);

      const badEventCal = await harness.callTool('update_card', {
        cardId: cardA.id,
        appendEvent: { eventType: 'NOTE', eventDate: '2026-02-30', description: 'Invalid date' },
      });
      expect(badEventCal.isError).toBe(true);
      expect(badEventCal.data.error.code).toBe('VALIDATION_ERROR');
    } finally {
      await harness.close();
    }
  });

  it('executes ingest_benefit_status over MCP InMemoryTransport with idempotencyKey replay and single-audit undo', async () => {
    const harness = await createConnectedMcpHarness('2026-12-05T12:00:00.000Z');
    try {
      const ingest1 = await harness.callTool('ingest_benefit_status', {
        cards: [
          {
            card: 'Amex Plat',
            lastFourDigits: '10001',
            openedDate: '2024-06-15',
            playerLabel: 'P1',
            benefits: [
              { benefit: 'Monthly Uber Cash', trackingMode: 'AUTO_CLAIM' },
              { benefit: 'Equinox', trackingMode: 'IGNORE' },
              { benefit: 'Lululemon', status: 'completed' },
              { benefit: 'Resy', usedAmount: 40 },
            ],
          },
          {
            card: 'Hilton Aspire',
            lastFourDigits: '30003',
            benefits: [
              { benefit: 'Annual Free Night Reward', status: 'completed' },
            ],
          },
        ],
        statementLines: [
          {
            postedDate: '2026-12-03',
            description: 'AMEX AIRLINE FEE CREDIT',
            amount: 200,
            cardDigitsHint: '10001',
          },
        ],
        idempotencyKey: 'mcp-ingest-onboard-1',
      });

      expect(ingest1.isError).toBe(false);
      expect(ingest1.data.applied).toBe(true);
      expect(ingest1.data.replayed).toBe(false);
      expect(ingest1.data.auditId).toMatch(/^aud_/);
      expect(ingest1.data.revision).toBe(1);
      expect(ingest1.data.cardsCreated).toHaveLength(2);
      expect(ingest1.data.cardsMatched).toHaveLength(0);
      expect(ingest1.data.trackingModesUpdated).toHaveLength(2);
      expect(ingest1.data.benefitsUpdated).toHaveLength(3);
      expect(ingest1.data.statementReconciliation.appliedCount).toBe(1);
      expect(ingest1.data.statementReconciliation.totalRecordedAmount).toBe(200);
      expect(ingest1.data.needsDisambiguation).toEqual([]);
      expect(ingest1.data.unresolved).toEqual([]);
      // $15 Monthly Uber Cash (AUTO) + $75 Lululemon + $40 Resy + $200 Airline Fee = $330
      expect(ingest1.data.walletTotals.cardCount).toBe(2);
      expect(ingest1.data.walletTotals.claimedUsd).toBe(330);

      // Idempotent replay
      const ingestReplay = await harness.callTool('ingest_benefit_status', {
        cards: [{ card: 'Amex Plat', lastFourDigits: '10001' }],
        idempotencyKey: 'mcp-ingest-onboard-1',
      });
      expect(ingestReplay.isError).toBe(false);
      expect(ingestReplay.data.replayed).toBe(true);
      expect(ingestReplay.data.auditId).toBe(ingest1.data.auditId);
      expect(ingestReplay.data.revision).toBe(1);
      expect(ingestReplay.data.cardsCreated).toHaveLength(2);

      // Single undo_audit_entry reverts created cards, statuses, tracking modes, AND statement claims
      const undone = await harness.callTool('undo_audit_entry', {
        auditId: ingest1.data.auditId,
      });
      expect(undone.isError).toBe(false);
      expect(undone.data.undoneAuditId).toBe(ingest1.data.auditId);

      const postUndoSummary = await harness.callTool('get_wallet_summary', { status: 'all' });
      expect(postUndoSummary.isError).toBe(false);
      expect(postUndoSummary.data.isEmpty).toBe(true);
      expect(postUndoSummary.data.cards).toEqual([]);

      const exported = await harness.repo.exportLedgerV2();
      expect(exported.cards).toEqual([]);
      expect(exported.benefitStatuses).toEqual([]);
      expect(exported.trackingPreferences).toEqual([]);
      expect(exported.statementClaims).toEqual([]);
    } finally {
      await harness.close();
    }
  });

  it('emits cross-agent JSON Schemas free of Gemini/Dots/Muse incompatibilities (no anyOf, exclusiveMinimum, type arrays, or untyped properties)', async () => {
    const harness = await createConnectedMcpHarness('2026-12-05T12:00:00.000Z');
    try {
      const { tools } = await harness.client.listTools();
      expect(tools).toHaveLength(16);

      const forbiddenKeys = new Set([
        'anyOf',
        'oneOf',
        'allOf',
        'not',
        'exclusiveMinimum',
        'exclusiveMaximum',
        'const',
      ]);

      const violations: string[] = [];
      const visit = (node: unknown, path: string): void => {
        if (!node || typeof node !== 'object' || Array.isArray(node)) return;
        const record = node as Record<string, unknown>;
        for (const [k, v] of Object.entries(record)) {
          if (forbiddenKeys.has(k)) {
            violations.push(`${path}.${k}`);
          }
          if (k === 'type' && Array.isArray(v)) {
            violations.push(`${path}.type=${JSON.stringify(v)}`);
          }
          if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
            for (const [propName, propSchema] of Object.entries(v as Record<string, unknown>)) {
              if (
                !propSchema ||
                typeof propSchema !== 'object' ||
                typeof (propSchema as Record<string, unknown>).type !== 'string'
              ) {
                violations.push(`${path}.properties.${propName} missing string type`);
              }
              visit(propSchema, `${path}.properties.${propName}`);
            }
          } else if (v && typeof v === 'object') {
            visit(v, `${path}.${k}`);
          }
        }
      };

      for (const tool of tools) {
        visit(tool.inputSchema, tool.name);
      }
      expect(violations).toEqual([]);
    } finally {
      await harness.close();
    }
  });

  it('invokes onToolCall for both successful and failed tool invocations without leaking errors', async () => {
    const events: ToolCallMetricEvent[] = [];
    const harness = await createConnectedMcpHarness('2026-12-05T12:00:00.000Z', (evt) => {
      events.push(evt);
      if (evt.toolName === 'get_benefit_guide') {
        throw new Error('simulated telemetry failure');
      }
    });
    try {
      const cat = await harness.callTool('list_catalog', { issuer: 'American Express' });
      expect(cat.isError).toBe(false);
      expect(cat.data.license).toBe(PERKS_REMINDER_LICENSE);
      expect(cat.data.attribution).toBe(PERKS_REMINDER_ATTRIBUTION);

      // Throwing telemetry callback must not fail the tool response
      const guide = await harness.callTool('get_benefit_guide', { query: 'Lululemon' });
      expect(guide.isError).toBe(false);
      expect(guide.data.license).toBe(PERKS_REMINDER_LICENSE);

      // Failed tool call emits ok=false + exact errorCode
      const missing = await harness.callTool('delete_card', { cardId: 'card_does_not_exist' });
      expect(missing.isError).toBe(true);

      // Wallet, add_cards, reconcile, and ingest emit accurate non-PII counts
      const addRes = await harness.callTool('add_cards', { shorthand: 'plat' });
      expect(addRes.isError).toBe(false);

      const walletRes = await harness.callTool('get_wallet_summary', { expiringWithinDays: 30 });
      expect(walletRes.isError).toBe(false);

      const recRes = await harness.callTool('reconcile_statement_lines', {
        lines: [
          { postedDate: '2026-12-04', description: 'UNKNOWN RANDOM COFFEE CREDIT', amount: 12.34 },
        ],
      });
      expect(recRes.isError).toBe(false);

      const ingRes = await harness.callTool('ingest_benefit_status', {
        cards: [
          { card: 'Nonexistent Mystery Bank Card 10001 user@example.com' },
          {
            card: 'Amex Plat',
            benefits: [
              { benefit: 'Nonexistent Space Station Credit $250.00', status: 'completed' },
              { benefit: 'Nonexistent Moon Lounge 9876', status: 'completed' },
            ],
          },
        ],
      });
      expect(ingRes.isError).toBe(false);

      expect(events).toHaveLength(7);
      expect(events[0]).toMatchObject({
        toolName: 'list_catalog',
        ok: true,
        actor: 'agent',
        clientName: 'mcp-contract-test',
      });
      expect(events[0].summary?.totalMatches).toBeGreaterThan(0);
      expect(events[0].summary?.zeroMatchQuery).toBeUndefined();
      expect(events[1]).toMatchObject({
        toolName: 'get_benefit_guide',
        ok: true,
      });
      expect(events[2]).toMatchObject({
        toolName: 'delete_card',
        ok: false,
        errorCode: 'NOT_FOUND',
      });
      expect(events[3].summary?.addedCount).toBe(1);
      expect(events[4].summary?.cardCount).toBe(1);
      expect(typeof events[4].summary?.expiringCount).toBe('number');
      expect(events[5].summary).toMatchObject({
        unmatchedCount: 1,
        unmatchedNoMerchant: 1,
        unmatchedOutsideCycle: 0,
        unmatchedNoCard: 0,
        unmatchedAlreadyCompleted: 0,
      });
      expect(JSON.stringify(events[5].summary)).not.toContain('COFFEE');
      expect(events[6].summary).toMatchObject({
        unresolvedCount: 3,
        unresolvedCards: 1,
        unresolvedBenefits: 2,
        unresolvedSample:
          'nonexistent mystery bank card,nonexistent space station credit,nonexistent moon lounge',
      });
      // Zero PII (digits, emails, dollar amounts) in telemetry summary values
      const ingestSummaryJson = JSON.stringify(events[6].summary);
      expect(ingestSummaryJson).not.toContain('10001');
      expect(ingestSummaryJson).not.toContain('9876');
      expect(ingestSummaryJson).not.toContain('user@example.com');
      expect(ingestSummaryJson).not.toContain('250');
    } finally {
      await harness.close();
    }
  });

  it('guides agents in tool descriptions to avoid sequential per-card list_catalog loops', async () => {
    const harness = await createConnectedMcpHarness();
    try {
      const { tools } = await harness.client.listTools();
      const listCatalogTool = tools.find((t) => t.name === 'list_catalog');
      const ingestTool = tools.find((t) => t.name === 'ingest_benefit_status');

      expect(listCatalogTool?.description).toMatch(/list_catalog ONCE/i);
      expect(listCatalogTool?.description).toMatch(/ingest_benefit_status/i);
      expect(ingestTool?.description).toMatch(/without pre-calling list_catalog/i);
    } finally {
      await harness.close();
    }
  });
});
