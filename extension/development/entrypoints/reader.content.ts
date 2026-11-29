// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  mountAmexSyncHandoffBridge,
  resolveAmexSyncHandoffTarget,
} from '@/lib/amex-benefit-reader/sync-mailbox';
import { mountAmexBenefitReader } from '@/userscripts/amex-benefit-reader/reader-runtime';
import {
  BrowserCardIdentityService,
  BrowserMailboxStorage,
  BrowserResultStore,
  type ReaderStorage,
} from '@/userscripts/amex-benefit-reader/storage-port';

declare const __AMEX_EXTENSION_VERSION__: string;

export interface ChromeStorageArea {
  get(keys?: string | string[] | Record<string, unknown> | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

declare const chrome: { storage: { local: ChromeStorageArea } };

export class ChromeLocalStorage implements ReaderStorage {
  constructor(private readonly area: ChromeStorageArea = chrome.storage.local) {}

  async getValue(key: string, defaultValue?: unknown): Promise<unknown> {
    const values = await this.area.get(key);
    return Object.hasOwn(values, key) ? values[key] : defaultValue;
  }

  setValue(key: string, value: unknown): Promise<void> {
    return this.area.set({ [key]: value });
  }

  deleteValue(key: string): Promise<void> {
    return this.area.remove(key);
  }
}

const target = resolveAmexSyncHandoffTarget('production');
const AMEX_ORIGIN = 'https://global.americanexpress.com';

export function isExactHandoffUrl(locationValue: Pick<Location, 'origin' | 'pathname' | 'search'>): boolean {
  if (locationValue.origin !== target.origin || locationValue.pathname !== target.path) return false;
  const params = new URLSearchParams(locationValue.search);
  return Array.from(params.keys()).length === 1 && /^[a-f0-9]{32}$/.test(params.get('transfer') ?? '');
}

async function runReader(): Promise<void> {
  if (window.top !== window.self) return;
  const storage = new ChromeLocalStorage();
  if (isExactHandoffUrl(window.location)) {
    mountAmexSyncHandoffBridge(target, new BrowserMailboxStorage(storage), window);
    return;
  }
  if (window.location.origin !== AMEX_ORIGIN) return;
  await mountAmexBenefitReader(__AMEX_EXTENSION_VERSION__, 'production', {
    adapters: {
      store: new BrowserResultStore(storage),
      mailboxStorage: new BrowserMailboxStorage(storage),
      identity: new BrowserCardIdentityService(storage),
    },
  });
}

export default {
  matches: [
    'https://global.americanexpress.com/*',
    'https://www.perks-reminder.com/integrations/amex-sync',
  ],
  runAt: 'document_end',
  allFrames: false,
  async main() {
    await runReader();
  },
};
