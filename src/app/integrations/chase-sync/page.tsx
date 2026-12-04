// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { resolveChaseSyncConfiguration } from "@/lib/chase-sync/mode";
import { AmexSyncHandoffClient } from "@/app/integrations/amex-sync/AmexSyncHandoffClient";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Review Chase sync",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

interface PageProps {
  searchParams: Promise<{ transfer?: string | string[] }>;
}

export default async function ChaseSyncPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const transfer = typeof params.transfer === "string" && /^[a-f0-9]{32}$/.test(params.transfer)
    ? params.transfer
    : null;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    const callback = transfer
      ? `/integrations/chase-sync?transfer=${transfer}`
      : "/integrations/chase-sync";
    redirect(`/api/auth/signin?callbackUrl=${encodeURIComponent(callback)}`);
  }
  const mode = resolveChaseSyncConfiguration().mode;
  return <AmexSyncHandoffClient transferId={transfer} initialMode={mode} issuer="chase" />;
}
