// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

let fallbackCounter = 0;

/**
 * Runtime-agnostic unique ID generator (Node 22+, Cloudflare Workers, browsers).
 * Produces prefixed identifiers like `aud_...`, `card_...`, `bst_...`.
 */
export function generateId(prefix: string): string {
  const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return `${prefix}_${webCrypto.randomUUID().replace(/-/g, '')}`;
  }
  fallbackCounter += 1;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  const seq = fallbackCounter.toString(36).padStart(4, '0');
  return `${prefix}_${ts}${seq}${rand}`;
}
