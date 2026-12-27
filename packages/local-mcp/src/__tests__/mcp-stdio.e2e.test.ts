/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  PERKS_REMINDER_ATTRIBUTION,
  PERKS_TOOL_NAMES,
} from '@perks-reminder/core';

const CLI_DIST_PATH = path.resolve(__dirname, '../../dist/cli.js');

interface ParsedToolCall {
  isError: boolean;
  data: any;
}

async function connectChildStdioMcp(ledgerPath: string, homeDir: string) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [CLI_DIST_PATH, 'mcp', '--ledger', ledgerPath],
    env: {
      PATH: process.env.PATH ?? '',
      HOME: homeDir,
      NODE_ENV: 'test',
    },
    stderr: 'pipe',
  });

  const stderrChunks: string[] = [];
  if (transport.stderr) {
    transport.stderr.on('data', (chunk: Buffer | string) => {
      stderrChunks.push(chunk.toString());
    });
  }

  const client = new Client({ name: 'stdio-e2e-test-client', version: '1.0.0' });
  await client.connect(transport);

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
  };

  return { client, transport, callTool, close, getStderr: () => stderrChunks.join('') };
}

describe('Perks Reminder Local stdio MCP real child-process E2E', () => {
  jest.setTimeout(30_000);

  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perks-mcp-e2e-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('spawns built CLI over real stdio, completes full 14-tool workflow, and persists across process restart', async () => {
    expect(fs.existsSync(CLI_DIST_PATH)).toBe(true);

    const ledgerPath = path.join(tmpDir, 'wallet', 'ledger.json');
    const homeDir = path.join(tmpDir, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
    const todayIso = new Date().toISOString().slice(0, 10);

    let savedRevision = 0;
    let plat1Id = '';

    const proc1 = await connectChildStdioMcp(ledgerPath, homeDir);
    try {
      // Verify serverInfo attribution + all 14 canonical tools
      const serverVersion = proc1.client.getServerVersion();
      expect(serverVersion?.name).toBe('perks-reminder');
      expect((serverVersion as { description?: string } | undefined)?.description).toContain(
        PERKS_REMINDER_ATTRIBUTION
      );

      const { tools } = await proc1.client.listTools();
      expect(tools.map((t) => t.name)).toEqual([...PERKS_TOOL_NAMES]);
      expect(tools).toHaveLength(16);
      expect(tools.map((t) => t.name)).toContain('ingest_benefit_status');
      expect(tools.map((t) => t.name)).toContain('report_issue');

      const destructiveTools = tools
        .filter((t) => t.annotations?.destructiveHint === true)
        .map((t) => t.name)
        .sort();
      expect(destructiveTools).toEqual([
        'batch_set_benefit_usage',
        'delete_card',
        'ingest_benefit_status',
        'manage_custom_benefit',
        'reconcile_statement_lines',
        'set_benefit_usage',
        'set_tracking_mode',
        'undo_audit_entry',
        'update_card',
      ]);

      // 1. Onboarding on empty wallet
      const emptySummary = await proc1.callTool('get_wallet_summary', {});
      expect(emptySummary.isError).toBe(false);
      expect(emptySummary.data.isEmpty).toBe(true);
      expect(emptySummary.data.onboarding.recommendedTool).toBe('add_cards');

      // 2. add_cards (shorthand with duplicates)
      const added = await proc1.callTool('add_cards', {
        shorthand: 'plat x2, csr',
      });
      expect(added.isError).toBe(false);
      expect(added.data.cards).toHaveLength(3);
      expect(added.data.materializedCycleCount).toBeGreaterThan(10);

      const [plat1, plat2] = added.data.cards.filter(
        (c: any) => c.cardCatalogKey === 'card:american-express-platinum-card'
      );
      plat1Id = plat1.id;

      // Label the two Platinum cards P1/1008 and P2/2009
      const upd1 = await proc1.callTool('update_card', {
        cardId: plat1.id,
        playerLabel: 'P1',
        lastFourDigits: '1008',
        nickname: 'P1 Plat',
      });
      expect(upd1.isError).toBe(false);

      const upd2 = await proc1.callTool('update_card', {
        cardId: plat2.id,
        playerLabel: 'P2',
        lastFourDigits: '2009',
      });
      expect(upd2.isError).toBe(false);

      // 3. AMBIGUOUS_CARD when calling set_benefit_usage without disambiguation
      const ambig = await proc1.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Lululemon',
        markComplete: true,
      });
      expect(ambig.isError).toBe(true);
      expect(ambig.data.error.code).toBe('AMBIGUOUS_CARD');
      expect(ambig.data.error.candidates).toHaveLength(2);

      // 4. Disambiguated set_benefit_usage
      const usedLulu = await proc1.callTool('set_benefit_usage', {
        cardQuery: 'plat',
        benefitQuery: 'Lululemon',
        playerLabel: 'P1',
        lastFourDigits: '1008',
        usedAmount: 75,
        idempotencyKey: 'e2e-lulu-75',
      });
      expect(usedLulu.isError).toBe(false);
      expect(usedLulu.data.benefitStatus.usedAmount).toBe(75);
      expect(usedLulu.data.benefitStatus.isCompleted).toBe(true);

      const reconciled = await proc1.callTool('reconcile_statement_lines', {
        lines: [
          {
            postedDate: todayIso,
            description: 'AMEX RESY CREDIT',
            amount: 100,
            cardDigitsHint: '1008',
          },
        ],
      });
      expect(reconciled.isError).toBe(false);
      expect(reconciled.data.applied).toHaveLength(1);
      expect(reconciled.data.summary.totalRecordedAmount).toBe(100);
      expect(reconciled.data.auditId).toMatch(/^aud_/);

      const icsRes = await proc1.callTool('export_expiring_ics', {
        horizonDays: 365,
        playerLabel: 'P1',
        baseBufferDays: 4,
      });
      expect(icsRes.isError).toBe(false);
      expect(icsRes.data.eventCount).toBeGreaterThan(0);
      expect(icsRes.data.ics).toContain('BEGIN:VCALENDAR');
      expect(icsRes.data.ics).toContain('BEGIN:VALARM');

      // 7. undo_audit_entry (list + revert the reconcile entry)
      const auditList = await proc1.callTool('undo_audit_entry', { listRecentLimit: 5 });
      expect(auditList.isError).toBe(false);
      expect(auditList.data.entries[0].id).toBe(reconciled.data.auditId);

      const undoRes = await proc1.callTool('undo_audit_entry', {
        auditId: reconciled.data.auditId,
      });
      expect(undoRes.isError).toBe(false);
      expect(undoRes.data.undoneAuditId).toBe(reconciled.data.auditId);
      expect(undoRes.data.alreadyUndone).toBe(false);
      savedRevision = undoRes.data.revision;

      // 8. ingest_benefit_status over real stdio + single-audit undo
      const ingested = await proc1.callTool('ingest_benefit_status', {
        cards: [
          {
            card: 'vx',
            lastFourDigits: '4242',
            benefits: [{ benefit: 'Travel Credit', usedAmount: 100 }],
          },
        ],
        idempotencyKey: 'stdio-ingest-1',
      });
      expect(ingested.isError).toBe(false);
      expect(ingested.data.applied).toBe(true);
      expect(ingested.data.cardsCreated).toHaveLength(1);
      expect(ingested.data.benefitsUpdated).toHaveLength(1);

      const undoIngest = await proc1.callTool('undo_audit_entry', {
        auditId: ingested.data.auditId,
      });
      expect(undoIngest.isError).toBe(false);
      savedRevision = undoIngest.data.revision;

      // Confirm zero unexpected stderr errors
      expect(proc1.getStderr()).toBe('');
    } finally {
      await proc1.close();
    }

    // Verify ledger file persisted atomically on disk
    expect(fs.existsSync(ledgerPath)).toBe(true);

    const proc2 = await connectChildStdioMcp(ledgerPath, homeDir);
    try {
      const persisted = await proc2.callTool('get_wallet_summary', { status: 'all' });
      expect(persisted.isError).toBe(false);
      expect(persisted.data.isEmpty).toBe(false);
      expect(persisted.data.revision).toBe(savedRevision);
      expect(persisted.data.cards).toHaveLength(3);

      const p1Card = persisted.data.cards.find((c: any) => c.id === plat1Id);
      expect(p1Card).toMatchObject({
        playerLabel: 'P1',
        lastFourDigits: '1008',
        nickname: 'P1 Plat',
      });

      // Lululemon $75 survived restart; undone Resy $100 remains reverted to $0
      expect(persisted.data.totals.claimedUsd).toBe(75);

      const p1Resy = persisted.data.benefitStatuses.find(
        (s: any) => s.creditCardId === plat1Id && s.description.toLowerCase().includes('resy')
      );
      expect(p1Resy.usedAmount).toBe(0);
      expect(p1Resy.isCompleted).toBe(false);
    } finally {
      await proc2.close();
    }
  });
});
