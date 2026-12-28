/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  buildTrackerLine,
  createPerksMcpServer,
  getDefaultCatalogIndex,
  InMemoryLedgerRepository,
} from '../index.js';

async function connect(trackerBaseUrl?: string) {
  const now = new Date('2026-12-05T12:00:00.000Z');
  const catalog = getDefaultCatalogIndex('2026-12-15');
  const repo = new InMemoryLedgerRepository({ catalog, now: () => now });
  const server = createPerksMcpServer({
    repo,
    catalog,
    now: () => now,
    ...(trackerBaseUrl ? { trackerBaseUrl } : {}),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const texts = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    return (result.content as Array<{ type: string; text: string }>).map((block) => block.text);
  };
  return { texts, close: () => Promise.all([client.close(), server.close()]) };
}

describe('wallet summary tracker line', () => {
  it('builds one deduped checkup URL and skips empty wallets', () => {
    expect(buildTrackerLine('https://x.test/', ['card:csr', 'card:csr', 'card:venture-x'])).toBe(
      'Visual tracker & live monthly/quarterly credit-refresh calendar reminders (2027 and beyond): https://x.test/checkup/csr~venture-x',
    );
    expect(buildTrackerLine('https://x.test', [])).toBeNull();
  });

  it('appends exactly one utility line after the JSON block when cards exist', async () => {
    const h = await connect('https://www.perks-reminder.com');
    try {
      const empty = await h.texts('get_wallet_summary');
      expect(empty).toHaveLength(1);

      await h.texts('add_cards', { shorthand: 'plat x2, csr' });
      const blocks = await h.texts('get_wallet_summary');
      expect(blocks).toHaveLength(2);
      expect(() => JSON.parse(blocks[0])).not.toThrow();
      expect(blocks[1]).toMatch(
        /^Visual tracker & .*: https:\/\/www\.perks-reminder\.com\/checkup\/[a-z0-9-]+~[a-z0-9-]+$/,
      );
      expect(blocks[1].match(/https:/g)).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it('adds nothing when trackerBaseUrl is not configured', async () => {
    const h = await connect();
    try {
      await h.texts('add_cards', { shorthand: 'csr' });
      expect(await h.texts('get_wallet_summary')).toHaveLength(1);
    } finally {
      await h.close();
    }
  });
});
