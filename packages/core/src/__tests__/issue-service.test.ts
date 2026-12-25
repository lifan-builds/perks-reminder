/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  AGENT_ISSUE_CATEGORIES,
  AGENT_ISSUE_LIMITS,
  createPerksMcpServer,
  detectSensitiveData,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
  parseAgentIssueInput,
  PerksCoreError,
  PerksErrorCode,
  reportAgentIssue,
  type AgentIssueReceipt,
  type ToolCallMetricEvent,
} from '../index.js';

describe('issue-service boundary validation & PII/secret rejection', () => {
  it('accepts valid payloads across all categories and normalizes whitespace', () => {
    for (const category of AGENT_ISSUE_CATEGORIES) {
      const parsed = parseAgentIssueInput({
        category,
        title: `  Issue for ${category}  `,
        description: '  Amex Platinum Saks credit resets semi-annually and needs updated dates for 2026-12-24 ($50).  ',
        cardSlug: '  card:american-express-platinum-card  ',
        benefitId: '  benefit:american-express-platinum-card:saks:calendar-half-h1  ',
        sourceContext: '  tool=get_benefit_guide url=https://www.americanexpress.com/us/credit-cards/card/platinum/  ',
      });

      expect(parsed).toEqual({
        category,
        title: `Issue for ${category}`,
        description:
          'Amex Platinum Saks credit resets semi-annually and needs updated dates for 2026-12-24 ($50).',
        cardSlug: 'card:american-express-platinum-card',
        benefitId: 'benefit:american-express-platinum-card:saks:calendar-half-h1',
        sourceContext:
          'tool=get_benefit_guide url=https://www.americanexpress.com/us/credit-cards/card/platinum/',
      });
    }
  });

  it('allows harmless last-4 digits, dates, amounts, and issuer URLs', () => {
    const parsed = parseAgentIssueInput({
      category: 'wrong_benefit',
      title: 'Resy credit $100 quarterly reset on 2026-07-01',
      description:
        'User noticed the $100 quarterly Resy benefit (ending 1008) shows $50 instead of $100 as of 2026-07-01.',
    });
    expect(parsed.cardSlug).toBeUndefined();
    expect(parsed.benefitId).toBeUndefined();
    expect(parsed.sourceContext).toBeUndefined();
  });

  it('rejects invalid enum, empty/too-short/oversized fields, and malformed identifiers', () => {
    const badInputs: Array<{ label: string; payload: unknown }> = [
      {
        label: 'invalid category enum',
        payload: {
          category: 'complaint',
          title: 'Valid title',
          description: 'Valid description with enough characters.',
        },
      },
      {
        label: 'empty title',
        payload: {
          category: 'bug',
          title: '   ',
          description: 'Valid description with enough characters.',
        },
      },
      {
        label: 'too-short title',
        payload: {
          category: 'bug',
          title: 'ab',
          description: 'Valid description with enough characters.',
        },
      },
      {
        label: 'oversized title',
        payload: {
          category: 'bug',
          title: 'a'.repeat(AGENT_ISSUE_LIMITS.titleMax + 1),
          description: 'Valid description with enough characters.',
        },
      },
      {
        label: 'multiline title',
        payload: {
          category: 'bug',
          title: 'Line 1\nLine 2',
          description: 'Valid description with enough characters.',
        },
      },
      {
        label: 'too-short description',
        payload: {
          category: 'bug',
          title: 'Valid title',
          description: 'short',
        },
      },
      {
        label: 'oversized description',
        payload: {
          category: 'bug',
          title: 'Valid title',
          description: 'x'.repeat(AGENT_ISSUE_LIMITS.descriptionMax + 1),
        },
      },
      {
        label: 'invalid cardSlug characters',
        payload: {
          category: 'missing_perk',
          title: 'Missing perk',
          description: 'Valid description with enough characters.',
          cardSlug: 'amex platinum / script',
        },
      },
      {
        label: 'empty benefitId',
        payload: {
          category: 'wrong_benefit',
          title: 'Wrong benefit',
          description: 'Valid description with enough characters.',
          benefitId: '   ',
        },
      },
      {
        label: 'oversized sourceContext',
        payload: {
          category: 'other',
          title: 'Context test',
          description: 'Valid description with enough characters.',
          sourceContext: 'c'.repeat(AGENT_ISSUE_LIMITS.sourceContextMax + 1),
        },
      },
    ];

    for (const { label, payload } of badInputs) {
      let caught: unknown;
      try {
        parseAgentIssueInput(payload);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(PerksCoreError);
      expect((caught as PerksCoreError).code).toBe(PerksErrorCode.VALIDATION_ERROR);
      expect(label).toBeTruthy();
    }
  });

  it('rejects credit card numbers, SSNs, emails, and auth tokens/secrets', () => {
    const sensitiveSamples = [
      'Card number 4111-1111-1111-1111 failed to reconcile',
      'Amex PAN 3782 822463 10005 on statement',
      'Continuous PAN 5425233430109903 in notes',
      'User SSN is 123-45-6789',
      'Contact user at alice.smith@example.com for details',
      'Token pr_pat_abc123456789 leaked in log',
      'OAuth token pr_oat_xyz987654321 failed',
      'Header Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'Key sk-proj-abcdefghijklmnopqrstuvwxyz1234',
      'GitHub token ghp_1234567890abcdefghij1234567890abcdef',
      '-----BEGIN RSA PRIVATE KEY-----\nabc',
      'postgres://admin:supersecret@db.example.com:5432/neondb',
    ];

    for (const sample of sensitiveSamples) {
      expect(detectSensitiveData(sample)).not.toBeNull();
      expect(() =>
        parseAgentIssueInput({
          category: 'bug',
          title: 'Sensitive test report',
          description: sample,
        })
      ).toThrow(PerksCoreError);
    }
  });

  it('fails fast when submitIssue handler is not configured', async () => {
    await expect(
      reportAgentIssue(
        {
          category: 'feature_request',
          title: 'Add Bilt Palladian card',
          description: 'Please add support for tracking Bilt Palladian annual travel benefits.',
        },
        { actor: 'agent' }
      )
    ).rejects.toMatchObject({
      code: PerksErrorCode.VALIDATION_ERROR,
    });
  });
});

describe('MCP report_issue tool invocation', () => {
  it('invokes submitIssue handler, returns receipt, and records non-PII telemetry', async () => {
    const repo = new InMemoryLedgerRepository();
    const catalog = getDefaultCatalogIndex();
    const metrics: ToolCallMetricEvent[] = [];
    const submitted: unknown[] = [];

    const server = createPerksMcpServer({
      repo,
      catalog,
      clientName: 'test-agent',
      onToolCall: (evt) => {
        metrics.push(evt);
      },
      submitIssue: async (input, meta): Promise<AgentIssueReceipt> => {
        submitted.push({ input, meta });
        return {
          issueId: 'iss_test_001',
          status: 'open',
          category: input.category,
          title: input.title,
          ...(input.cardSlug ? { cardSlug: input.cardSlug } : {}),
          ...(input.benefitId ? { benefitId: input.benefitId } : {}),
          submittedAt: '2026-12-24T12:00:00.000Z',
        };
      },
    });

    const client = new Client({ name: 'test-client', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);

    try {
      const okRes = await client.callTool({
        name: 'report_issue',
        arguments: {
          category: 'missing_perk',
          title: 'Missing Chase Sapphire Reserve dining credit',
          description: 'Please add the new semi-annual dining credit announced on the official issuer page.',
          cardSlug: 'card:csr',
        },
      });
      expect(okRes.isError).toBeFalsy();
      const parsed = JSON.parse((okRes.content as Array<{ text: string }>)[0].text);
      expect(parsed).toEqual({
        issueId: 'iss_test_001',
        status: 'open',
        category: 'missing_perk',
        title: 'Missing Chase Sapphire Reserve dining credit',
        cardSlug: 'card:csr',
        submittedAt: '2026-12-24T12:00:00.000Z',
      });
      expect(submitted).toHaveLength(1);
      expect(metrics[0]).toMatchObject({
        toolName: 'report_issue',
        ok: true,
        summary: { category: 'missing_perk' },
      });

      const badRes = await client.callTool({
        name: 'report_issue',
        arguments: {
          category: 'bug',
          title: 'Leaked card number test',
          description: 'Card 4111-1111-1111-1111 failed during sync.',
        },
      });
      expect(badRes.isError).toBe(true);
      const errBody = JSON.parse((badRes.content as Array<{ text: string }>)[0].text);
      expect(errBody.error.code).toBe(PerksErrorCode.VALIDATION_ERROR);
      expect(errBody.error.message).toMatch(/payment card/i);
      expect(submitted).toHaveLength(1);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
