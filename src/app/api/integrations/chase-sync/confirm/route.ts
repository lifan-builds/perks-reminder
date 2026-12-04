// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { AmexSyncRequestError } from "@/lib/amex-sync/request";
import { resolveChaseSyncConfiguration } from "@/lib/chase-sync/mode";
import { parseChaseConfirmRequest } from "@/lib/chase-sync/request";
import { confirmChaseSync } from "@/lib/chase-sync/service";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: PRIVATE_HEADERS });
  }
  const configuration = resolveChaseSyncConfiguration();
  if (configuration.mode !== "write" || !configuration.hmacKey) {
    return NextResponse.json({ error: "write_disabled" }, { status: 403, headers: PRIVATE_HEADERS });
  }
  try {
    const parsed = await parseChaseConfirmRequest(request);
    const result = await confirmChaseSync({
      userId: session.user.id,
      envelope: parsed.envelope,
      proposalToken: parsed.proposalToken,
      hmacKey: configuration.hmacKey,
    });
    if (result.updatedCount > 0) {
      revalidatePath("/");
      revalidatePath("/benefits");
    }
    return NextResponse.json(result, { headers: PRIVATE_HEADERS });
  } catch (error) {
    if (error instanceof AmexSyncRequestError) {
      return NextResponse.json({ error: error.code }, { status: 400, headers: PRIVATE_HEADERS });
    }
    const code = error instanceof Error && error.message === "conflict_repreview_required"
      ? "conflict_repreview_required"
      : "confirmation_failed";
    return NextResponse.json({ error: code }, { status: code === "conflict_repreview_required" ? 409 : 400, headers: PRIVATE_HEADERS });
  }
}
