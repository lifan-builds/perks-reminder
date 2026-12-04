// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { z } from "zod";
import { canonicalJson } from "@/lib/amex-benefit-reader/sync-contract";
import type { AmexSyncHandoffTargetName, MailboxStorage } from "@/lib/amex-benefit-reader/sync-mailbox";
import {
  CHASE_SYNC_MAX_BYTES,
  chaseSyncEnvelopeSchema,
  digestChaseSyncEnvelope,
  parseChaseSyncEnvelope,
  type ChaseSyncEnvelope,
} from "./sync-contract";

export const CHASE_SYNC_HANDOFF_PATH = "/integrations/chase-sync" as const;

export interface ChaseSyncHandoffTarget {
  readonly name: AmexSyncHandoffTargetName;
  readonly origin: "https://www.perks-reminder.com" | "http://localhost:3000";
  readonly path: typeof CHASE_SYNC_HANDOFF_PATH;
}

export const PRODUCTION_CHASE_SYNC_HANDOFF_TARGET: ChaseSyncHandoffTarget = Object.freeze({
  name: "production",
  origin: "https://www.perks-reminder.com",
  path: CHASE_SYNC_HANDOFF_PATH,
});

export const LOCAL_CHASE_SYNC_HANDOFF_TARGET: ChaseSyncHandoffTarget = Object.freeze({
  name: "local",
  origin: "http://localhost:3000",
  path: CHASE_SYNC_HANDOFF_PATH,
});

export function resolveChaseSyncHandoffTarget(name: unknown): ChaseSyncHandoffTarget {
  if (name === "production") return PRODUCTION_CHASE_SYNC_HANDOFF_TARGET;
  if (name === "local") return LOCAL_CHASE_SYNC_HANDOFF_TARGET;
  throw new Error("Unsupported Chase sync handoff target.");
}

export function resolveChaseSyncHandoffTargetForOrigin(origin: string): ChaseSyncHandoffTarget | null {
  if (origin === PRODUCTION_CHASE_SYNC_HANDOFF_TARGET.origin) return PRODUCTION_CHASE_SYNC_HANDOFF_TARGET;
  if (origin === LOCAL_CHASE_SYNC_HANDOFF_TARGET.origin) return LOCAL_CHASE_SYNC_HANDOFF_TARGET;
  return null;
}

export const CHASE_SYNC_MAILBOX_KEY = "perksReminder.chaseBenefitReader.syncMailbox.v1" as const;
const CHASE_SYNC_MAILBOX_VERSION = "chase-sync-mailbox/1" as const;
const CHASE_SYNC_MAILBOX_TTL_MS = 10 * 60 * 1000;

const opaqueIdSchema = z.string().regex(/^[a-f0-9]{32}$/);

const chaseSyncMailboxSchema = z.object({
  mailboxVersion: z.literal(CHASE_SYNC_MAILBOX_VERSION),
  transferId: opaqueIdSchema,
  nonce: opaqueIdSchema,
  createdAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  envelope: chaseSyncEnvelopeSchema,
}).strict().superRefine((mailbox, context) => {
  const createdAt = Date.parse(mailbox.createdAt);
  const expiresAt = Date.parse(mailbox.expiresAt);
  const scanDeadline = Date.parse(mailbox.envelope.scanFinishedAt) + 30 * 60 * 1000;
  if (expiresAt <= createdAt || expiresAt - createdAt > CHASE_SYNC_MAILBOX_TTL_MS || expiresAt > scanDeadline) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["expiresAt"],
      message: "The sync mailbox expiry is outside its allowed lifetime.",
    });
  }
});
export type ChaseSyncMailbox = z.infer<typeof chaseSyncMailboxSchema>;

function randomOpaqueId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createChaseSyncMailbox(
  envelopeInput: ChaseSyncEnvelope,
  now = new Date(),
): Promise<ChaseSyncMailbox> {
  const envelope = parseChaseSyncEnvelope(envelopeInput);
  const scanDeadline = Date.parse(envelope.scanFinishedAt) + 30 * 60 * 1000;
  const expiresAt = Math.min(now.getTime() + CHASE_SYNC_MAILBOX_TTL_MS, scanDeadline);
  if (!Number.isFinite(scanDeadline) || expiresAt <= now.getTime()) {
    throw new Error("The reviewed scan has expired.");
  }
  return chaseSyncMailboxSchema.parse({
    mailboxVersion: CHASE_SYNC_MAILBOX_VERSION,
    transferId: randomOpaqueId(),
    nonce: randomOpaqueId(),
    createdAt: now.toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    digest: await digestChaseSyncEnvelope(envelope),
    envelope,
  });
}

export function chaseSyncHandoffUrl(
  transferId: string,
  targetName: AmexSyncHandoffTargetName = "production",
): string {
  const validated = opaqueIdSchema.parse(transferId);
  const target = resolveChaseSyncHandoffTarget(targetName);
  return `${target.origin}${target.path}?transfer=${validated}`;
}

export async function clearChaseSyncMailbox(
  storage: MailboxStorage,
  expectedTransferId?: string,
): Promise<void> {
  if (expectedTransferId === undefined) {
    await storage.deleteValue(CHASE_SYNC_MAILBOX_KEY);
    return;
  }
  const validatedTransferId = opaqueIdSchema.parse(expectedTransferId);
  const raw = await storage.getValue(CHASE_SYNC_MAILBOX_KEY, null);
  const parsed = chaseSyncMailboxSchema.safeParse(raw);
  if (parsed.success && parsed.data.transferId === validatedTransferId) {
    await storage.deleteValue(CHASE_SYNC_MAILBOX_KEY);
  }
}

export async function storeChaseSyncMailbox(
  storage: MailboxStorage,
  mailbox: ChaseSyncMailbox,
  now = new Date(),
): Promise<void> {
  const validatedMailbox = chaseSyncMailboxSchema.parse(mailbox);
  if (new TextEncoder().encode(canonicalJson(validatedMailbox)).byteLength > CHASE_SYNC_MAX_BYTES + 2048) {
    throw new Error("The sync mailbox exceeds its byte limit.");
  }
  const existingValue = await storage.getValue(CHASE_SYNC_MAILBOX_KEY, null);
  if (existingValue != null) {
    const existing = chaseSyncMailboxSchema.safeParse(existingValue);
    if (existing.success && Date.parse(existing.data.expiresAt) > now.getTime()) {
      throw new Error("A sync handoff is already waiting. Cancel it or wait for it to expire.");
    }
    if (existing.success) {
      await clearChaseSyncMailbox(storage, existing.data.transferId);
    } else {
      await storage.deleteValue(CHASE_SYNC_MAILBOX_KEY);
    }
  }
  await storage.setValue(CHASE_SYNC_MAILBOX_KEY, validatedMailbox);
}

export async function loadChaseSyncMailbox(
  storage: MailboxStorage,
  transferId: string,
  now = new Date(),
): Promise<ChaseSyncMailbox> {
  const validatedTransferId = opaqueIdSchema.parse(transferId);
  const raw = await storage.getValue(CHASE_SYNC_MAILBOX_KEY, null);
  if (raw == null) throw new Error("The sync handoff is invalid or already consumed.");
  const parsed = chaseSyncMailboxSchema.safeParse(raw);
  if (!parsed.success) {
    await storage.deleteValue(CHASE_SYNC_MAILBOX_KEY);
    throw new Error("The sync handoff is invalid or already consumed.");
  }
  if (parsed.data.transferId !== validatedTransferId) {
    throw new Error("The sync handoff is invalid or already consumed.");
  }
  if (Date.parse(parsed.data.expiresAt) <= now.getTime()) {
    await clearChaseSyncMailbox(storage, validatedTransferId);
    throw new Error("The sync handoff expired.");
  }
  if (Date.parse(parsed.data.createdAt) > now.getTime() + 60_000) {
    await clearChaseSyncMailbox(storage, validatedTransferId);
    throw new Error("The sync handoff has an invalid creation time.");
  }
  const digest = await digestChaseSyncEnvelope(parsed.data.envelope);
  if (digest !== parsed.data.digest) {
    await clearChaseSyncMailbox(storage, validatedTransferId);
    throw new Error("The sync handoff failed its integrity check.");
  }
  return parsed.data;
}

export const chaseHandoffReadyMessageSchema = z.object({
  type: z.literal("perks-reminder:chase-sync-ready"),
  transferId: opaqueIdSchema,
}).strict();

export const chaseHandoffPayloadMessageSchema = z.object({
  type: z.literal("perks-reminder:chase-sync-payload"),
  transferId: opaqueIdSchema,
  nonce: opaqueIdSchema,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  envelope: chaseSyncEnvelopeSchema,
}).strict();

export const chaseHandoffAcceptedMessageSchema = z.object({
  type: z.literal("perks-reminder:chase-sync-accepted"),
  transferId: opaqueIdSchema,
  nonce: opaqueIdSchema,
}).strict();

export function mountChaseSyncHandoffBridge(
  target: ChaseSyncHandoffTarget,
  storage: MailboxStorage,
  pageWindow: Window = window,
): void {
  let activeMailbox: ChaseSyncMailbox | null = null;
  let clearTimer: number | null = null;
  let loading = false;

  const finish = (): void => {
    if (clearTimer !== null) window.clearTimeout(clearTimer);
    pageWindow.removeEventListener("message", receiveMessage);
  };

  const expire = (transferId: string): void => {
    activeMailbox = null;
    void clearChaseSyncMailbox(storage, transferId).finally(finish);
  };

  const receiveMessage = (event: MessageEvent<unknown>): void => {
    if (event.source !== pageWindow || event.origin !== target.origin) return;
    const accepted = chaseHandoffAcceptedMessageSchema.safeParse(event.data);
    if (accepted.success && activeMailbox
      && accepted.data.transferId === activeMailbox.transferId
      && accepted.data.nonce === activeMailbox.nonce) {
      const acceptedTransferId = activeMailbox.transferId;
      activeMailbox = null;
      void clearChaseSyncMailbox(storage, acceptedTransferId).finally(finish);
      return;
    }

    const ready = chaseHandoffReadyMessageSchema.safeParse(event.data);
    if (!ready.success || loading || activeMailbox) return;
    loading = true;
    void loadChaseSyncMailbox(storage, ready.data.transferId)
      .then((mailbox) => {
        activeMailbox = mailbox;
        pageWindow.postMessage({
          type: "perks-reminder:chase-sync-payload",
          transferId: mailbox.transferId,
          nonce: mailbox.nonce,
          digest: mailbox.digest,
          envelope: mailbox.envelope,
        }, target.origin);
        clearTimer = window.setTimeout(() => expire(mailbox.transferId), 20_000);
      })
      .catch(finish)
      .finally(() => { loading = false; });
  };

  pageWindow.addEventListener("message", receiveMessage);
}
