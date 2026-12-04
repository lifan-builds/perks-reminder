// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  mountAmexSyncHandoffBridge,
  resolveAmexSyncHandoffTarget,
} from '@/lib/amex-benefit-reader/sync-mailbox';
import {
  isChaseAuthOrLoginRoute,
  isSupportedChaseOrigin,
} from '@/lib/chase-benefit-reader/chase-collector';
import {
  mountChaseSyncHandoffBridge,
  resolveChaseSyncHandoffTarget,
} from '@/lib/chase-benefit-reader/sync-mailbox';
import { mountAmexBenefitReader } from '@/userscripts/amex-benefit-reader/reader-runtime';
import {
  BrowserCardIdentityService,
  BrowserMailboxStorage,
  BrowserResultStore,
  type ReaderStorage,
} from '@/userscripts/amex-benefit-reader/storage-port';
import { mountChaseBenefitReader } from '@/userscripts/chase-benefit-reader/reader-runtime';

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

const amexTarget = resolveAmexSyncHandoffTarget('production');
const chaseTarget = resolveChaseSyncHandoffTarget('production');
const AMEX_ORIGIN = 'https://global.americanexpress.com';

export function classifyHandoffUrl(
  locationValue: Pick<Location, 'origin' | 'pathname' | 'search'>,
): 'amex' | 'chase' | null {
  const params = new URLSearchParams(locationValue.search);
  const validTransfer = Array.from(params.keys()).length === 1
    && /^[a-f0-9]{32}$/.test(params.get('transfer') ?? '');
  if (!validTransfer) return null;
  if (locationValue.origin === amexTarget.origin && locationValue.pathname === amexTarget.path) {
    return 'amex';
  }
  if (locationValue.origin === chaseTarget.origin && locationValue.pathname === chaseTarget.path) {
    return 'chase';
  }
  return null;
}

export function isExactHandoffUrl(locationValue: Pick<Location, 'origin' | 'pathname' | 'search'>): boolean {
  return classifyHandoffUrl(locationValue) !== null;
}

async function runReader(): Promise<void> {
  if (window.top !== window.self) return;
  const storage = new ChromeLocalStorage();
  const handoffKind = classifyHandoffUrl(window.location);
  if (handoffKind === 'amex') {
    mountAmexSyncHandoffBridge(amexTarget, new BrowserMailboxStorage(storage), window);
    return;
  }
  if (handoffKind === 'chase') {
    mountChaseSyncHandoffBridge(chaseTarget, new BrowserMailboxStorage(storage), window);
    return;
  }
  if (window.location.origin === AMEX_ORIGIN) {
    await mountAmexBenefitReader(__AMEX_EXTENSION_VERSION__, 'production', {
      adapters: {
        store: new BrowserResultStore(storage),
        mailboxStorage: new BrowserMailboxStorage(storage),
        identity: new BrowserCardIdentityService(storage),
      },
    });
    return;
  }
  if (isSupportedChaseOrigin(window.location) && !isChaseAuthOrLoginRoute(window.location)) {
    await mountChaseBenefitReader(__AMEX_EXTENSION_VERSION__, 'production', { storage });
  }
}

export default {
  matches: [
    'https://global.americanexpress.com/*',
    'https://*.chase.com/*',
    'https://www.perks-reminder.com/integrations/amex-sync',
    'https://www.perks-reminder.com/integrations/chase-sync',
  ],
  runAt: 'document_end',
  allFrames: false,
  async main() {
    await runReader();
  },
};
