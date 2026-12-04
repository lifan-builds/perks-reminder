// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { z } from "zod";
import { AmexSyncRequestError, assertSameOriginAmexSyncRequest } from "@/lib/amex-sync/request";
import { parseChaseSyncEnvelope, type ChaseSyncEnvelope } from "@/lib/chase-benefit-reader/sync-contract";

const CHASE_SYNC_REQUEST_MAX_BYTES = 300 * 1024;

const previewRequestShape = z.object({ envelope: z.unknown() }).strict();
const confirmRequestShape = z.object({
  envelope: z.unknown(),
  proposalToken: z.string().min(40).max(64_000),
}).strict();

export interface ParsedChasePreviewRequest {
  envelope: ChaseSyncEnvelope;
}

export interface ParsedChaseConfirmRequest extends ParsedChasePreviewRequest {
  proposalToken: string;
}

async function parseBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > CHASE_SYNC_REQUEST_MAX_BYTES) {
    throw new AmexSyncRequestError("request_too_large");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AmexSyncRequestError("request_invalid");
  }
}

export async function parseChasePreviewRequest(request: Request): Promise<ParsedChasePreviewRequest> {
  assertSameOriginAmexSyncRequest(request);
  const parsed = previewRequestShape.safeParse(await parseBody(request));
  if (!parsed.success) throw new AmexSyncRequestError("request_invalid");
  try {
    return { envelope: parseChaseSyncEnvelope(parsed.data.envelope) };
  } catch {
    throw new AmexSyncRequestError("request_invalid");
  }
}

export async function parseChaseConfirmRequest(request: Request): Promise<ParsedChaseConfirmRequest> {
  assertSameOriginAmexSyncRequest(request);
  const parsed = confirmRequestShape.safeParse(await parseBody(request));
  if (!parsed.success) throw new AmexSyncRequestError("request_invalid");
  try {
    return {
      envelope: parseChaseSyncEnvelope(parsed.data.envelope),
      proposalToken: parsed.data.proposalToken,
    };
  } catch {
    throw new AmexSyncRequestError("request_invalid");
  }
}
