// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { NextResponse } from 'next/server';
import { resolveRequestUser } from '@/lib/cli-auth';
import { resolveRemoteMcpAuth } from '@/lib/oauth';
import { prisma } from '@/lib/prisma';
import { exportUserLedgerV2 } from '@/lib/ledger-portability';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const hasBearer = Boolean(request.headers.get('authorization')?.trim());
  const authUser = hasBearer
    ? await resolveRemoteMcpAuth(request, { requiredScope: 'ledger:read' })
    : await resolveRequestUser(request, { requiredScope: 'ledger:read' });

  if (!authUser) {
    return NextResponse.json({ message: 'Not authenticated' }, { status: 401 });
  }

  try {
    const ledger = await exportUserLedgerV2(prisma, authUser.userId);
    const filename = `perks_reminder_ledger_v2_${new Date().toISOString().slice(0, 10)}.json`;

    return new NextResponse(`${JSON.stringify(ledger, null, 2)}\n`, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Ledger v2.0 export error:', error);
    return NextResponse.json(
      { message: 'Error exporting ledger v2.0' },
      { status: 500 }
    );
  }
}
