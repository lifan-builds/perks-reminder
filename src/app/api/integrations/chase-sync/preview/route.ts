// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { AmexSyncRequestError } from "@/lib/amex-sync/request";
import { resolveChaseSyncConfiguration } from "@/lib/chase-sync/mode";
import { parseChasePreviewRequest } from "@/lib/chase-sync/request";
import { previewChaseSync } from "@/lib/chase-sync/service";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: PRIVATE_HEADERS });
  }
  const configuration = resolveChaseSyncConfiguration();
  if (configuration.mode === "off" || !configuration.hmacKey) {
    return NextResponse.json({ error: "sync_off" }, { status: 503, headers: PRIVATE_HEADERS });
  }
  try {
    const parsed = await parseChasePreviewRequest(request);
    const preview = await previewChaseSync({
      userId: session.user.id,
      envelope: parsed.envelope,
      mode: configuration.mode,
      hmacKey: configuration.hmacKey,
    });
    return NextResponse.json(preview, { headers: PRIVATE_HEADERS });
  } catch (error) {
    if (error instanceof AmexSyncRequestError) {
      return NextResponse.json({ error: error.code }, { status: 400, headers: PRIVATE_HEADERS });
    }
    return NextResponse.json({ error: "preview_failed" }, { status: 400, headers: PRIVATE_HEADERS });
  }
}
