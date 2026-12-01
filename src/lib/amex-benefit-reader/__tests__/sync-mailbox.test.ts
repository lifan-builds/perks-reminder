// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  AMEX_SYNC_MAILBOX_KEY,
  amexSyncHandoffUrl,
  clearAmexSyncMailbox,
  createAmexSyncMailbox,
  loadAmexSyncMailbox,
  LOCAL_AMEX_SYNC_HANDOFF_TARGET,
  mountAmexSyncHandoffBridge,
  PRODUCTION_AMEX_SYNC_HANDOFF_TARGET,
  storeAmexSyncMailbox,
  type MailboxStorage,
} from "../sync-mailbox";
import { parseAmexSyncEnvelope } from "../sync-contract";

class MemoryStorage implements MailboxStorage {
  readonly values = new Map<string, unknown>();
  async getValue(key: string, defaultValue?: unknown) { return this.values.get(key) ?? defaultValue; }
  async setValue(key: string, value: unknown) { this.values.set(key, value); }
  async deleteValue(key: string) { this.values.delete(key); }
}

const now = new Date("2026-07-15T12:00:00.000Z");
const envelope = parseAmexSyncEnvelope({
  envelopeVersion: "amex-sync-envelope/3",
  observationContractVersion: "amex-benefits/3",
  scanId: "22222222-2222-4222-8222-222222222222",
  scanFinishedAt: now.toISOString(),
  cards: [{
    sourceLocalCardId: "11111111-1111-4111-8111-111111111111",
    providerProductName: "American Express Platinum Card",
    productKey: "american-express-platinum-card",
    endingDigits: "12345",
    observedAt: now.toISOString(),
    parserVersion: "amex-api-us/3.0.0",
    rows: [],
  }],
  exclusions: [],
});

describe("private Amex sync mailbox", () => {
  it("creates opaque locator and nonce and builds only the exact first-party URL", async () => {
    const mailbox = await createAmexSyncMailbox(envelope, now);
    expect(mailbox.mailboxVersion).toBe("amex-sync-mailbox/2");
    expect(AMEX_SYNC_MAILBOX_KEY).toBe("perksReminder.amexBenefitReader.syncMailbox.v2");
    expect(mailbox.transferId).toMatch(/^[a-f0-9]{32}$/);
    expect(mailbox.nonce).toMatch(/^[a-f0-9]{32}$/);
    expect(mailbox.transferId).not.toBe(mailbox.nonce);
    const url = new URL(amexSyncHandoffUrl(mailbox.transferId));
    expect(url.origin).toBe(PRODUCTION_AMEX_SYNC_HANDOFF_TARGET.origin);
    expect(url.pathname).toBe("/integrations/amex-sync");
    expect(Array.from(url.searchParams.keys())).toEqual(["transfer"]);

    const localUrl = new URL(amexSyncHandoffUrl(mailbox.transferId, "local"));
    expect(localUrl.origin).toBe(LOCAL_AMEX_SYNC_HANDOFF_TARGET.origin);
    expect(localUrl.pathname).toBe("/integrations/amex-sync");
    expect(localUrl.searchParams.get("transfer")).toBe(mailbox.transferId);
  });

  it("stores one entry, verifies integrity, and clears it explicitly", async () => {
    const storage = new MemoryStorage();
    const mailbox = await createAmexSyncMailbox(envelope, now);
    await storeAmexSyncMailbox(storage, mailbox, now);
    await expect(loadAmexSyncMailbox(storage, mailbox.transferId, now)).resolves.toEqual(mailbox);
    await expect(storeAmexSyncMailbox(storage, await createAmexSyncMailbox(envelope, now), now)).rejects.toThrow("already waiting");
    await clearAmexSyncMailbox(storage);
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);
  });

  it("deletes expired, malformed, and integrity-failed entries while preserving a newer transfer on transferId mismatch", async () => {
    const storage = new MemoryStorage();
    const mailbox = await createAmexSyncMailbox(envelope, now);

    storage.values.set(AMEX_SYNC_MAILBOX_KEY, { bad: true });
    await expect(loadAmexSyncMailbox(storage, mailbox.transferId, now)).rejects.toThrow("invalid");
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);

    // A stale tab asking for an old transferId must NOT delete a newer transfer.
    storage.values.set(AMEX_SYNC_MAILBOX_KEY, mailbox);
    await expect(loadAmexSyncMailbox(storage, "f".repeat(32), now)).rejects.toThrow("invalid");
    expect(storage.values.get(AMEX_SYNC_MAILBOX_KEY)).toEqual(mailbox);

    // Guarded clearAmexSyncMailbox only deletes when transferId matches.
    await clearAmexSyncMailbox(storage, "f".repeat(32));
    expect(storage.values.get(AMEX_SYNC_MAILBOX_KEY)).toEqual(mailbox);
    await clearAmexSyncMailbox(storage, mailbox.transferId);
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);

    storage.values.set(AMEX_SYNC_MAILBOX_KEY, { ...mailbox, digest: "0".repeat(64) });
    await expect(loadAmexSyncMailbox(storage, mailbox.transferId, now)).rejects.toThrow("integrity");
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);

    storage.values.set(AMEX_SYNC_MAILBOX_KEY, mailbox);
    await expect(loadAmexSyncMailbox(storage, mailbox.transferId, new Date(mailbox.expiresAt))).rejects.toThrow("expired");
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);

    storage.values.set(AMEX_SYNC_MAILBOX_KEY, {
      ...mailbox,
      expiresAt: new Date(now.getTime() + 11 * 60 * 1000).toISOString(),
    });
    await expect(loadAmexSyncMailbox(storage, mailbox.transferId, now)).rejects.toThrow("invalid");
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);

    storage.values.set(AMEX_SYNC_MAILBOX_KEY, {
      ...mailbox,
      createdAt: new Date(now.getTime() + 2 * 60 * 1000).toISOString(),
    });
    await expect(loadAmexSyncMailbox(storage, mailbox.transferId, now)).rejects.toThrow("creation time");
    expect(storage.values.has(AMEX_SYNC_MAILBOX_KEY)).toBe(false);
  });

  it("guards bridge 20s expiry timer and stale tabs by transferId so a newer transfer is never deleted", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick"] });
    const liveNow = new Date("2026-07-15T12:00:00.000Z");
    jest.setSystemTime(liveNow);
    try {
      const storage = new MemoryStorage();
      const firstMailbox = await createAmexSyncMailbox(envelope, liveNow);
      const secondMailbox = await createAmexSyncMailbox(envelope, liveNow);
      await storeAmexSyncMailbox(storage, firstMailbox, liveNow);

      const listeners: Array<(event: MessageEvent<unknown>) => void> = [];
      const posted: unknown[] = [];
      let resolvePosted!: () => void;
      const postedPromise = new Promise<void>((resolve) => { resolvePosted = resolve; });
      const fakeWindow = {
        addEventListener: (_type: string, listener: (event: MessageEvent<unknown>) => void) => {
          listeners.push(listener);
        },
        removeEventListener: (_type: string, listener: (event: MessageEvent<unknown>) => void) => {
          const idx = listeners.indexOf(listener);
          if (idx >= 0) listeners.splice(idx, 1);
        },
        postMessage: (message: unknown) => {
          posted.push(message);
          resolvePosted();
        },
      } as unknown as Window;

      mountAmexSyncHandoffBridge(PRODUCTION_AMEX_SYNC_HANDOFF_TARGET, storage, fakeWindow);
      listeners[0]({
        source: fakeWindow,
        origin: PRODUCTION_AMEX_SYNC_HANDOFF_TARGET.origin,
        data: {
          type: "perks-reminder:amex-sync-ready",
          transferId: firstMailbox.transferId,
        },
      } as MessageEvent<unknown>);

      await postedPromise;
      expect(posted).toHaveLength(1);

      // Replace singleton mailbox with a newer transfer before the 20s timer fires.
      storage.values.set(AMEX_SYNC_MAILBOX_KEY, secondMailbox);

      // Fire the first tab's 20s expiry timer.
      jest.advanceTimersByTime(20_000);
      await new Promise<void>((resolve) => process.nextTick(resolve));

      expect(storage.values.get(AMEX_SYNC_MAILBOX_KEY)).toEqual(secondMailbox);
    } finally {
      jest.useRealTimers();
    }
  });
});
