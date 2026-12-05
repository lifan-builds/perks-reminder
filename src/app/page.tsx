// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ArrowRightIcon,
  BanknotesIcon,
  BellAlertIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  CreditCardIcon,
  DocumentArrowUpIcon,
  ExclamationTriangleIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import DashboardBenefitRow from '@/components/DashboardBenefitRow';
import HouseholdPlayerBar from '@/components/HouseholdPlayerBar';
import PublicLanding from '@/components/home/PublicLanding';
import { ALL_PLAYERS_FILTER } from '@/lib/household-players';

function formatMoney(amount: number): string {
  return `$${Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function DashboardMetric({
  icon,
  label,
  value,
  detail,
  href,
  valueTone = 'text-foreground',
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  href?: string;
  valueTone?: string;
}) {
  const content = (
    <div className="h-full rounded-xl border border-border bg-card p-5 shadow-xs transition-colors hover:border-primary/35 hover:bg-muted/30">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className={`mt-2 text-2xl font-bold tabular-nums tracking-tight ${valueTone}`}>
            {value}
          </p>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-muted-foreground">
          {icon}
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground tabular">{detail}</p>
    </div>
  );

  if (!href) return content;

  return (
    <Link href={href} className="block h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background">
      {content}
    </Link>
  );
}

export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ getServerSession }, { authOptions }] = await Promise.all([
    import('next-auth'),
    import('@/lib/auth'),
  ]);
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return <PublicLanding />;
  }

  const resolvedParams = searchParams ? await searchParams : {};
  const playerFilter =
    typeof resolvedParams.player === 'string' && resolvedParams.player.trim()
      ? resolvedParams.player.trim()
      : ALL_PLAYERS_FILTER;

  const userId = session.user.id;
  const now = new Date();
  const nowIso = now.toISOString();

  let dashboardData: {
    cardCount: number;
    totalAnnualFees: number;
    totalClaimedValue: number;
    expiringSoonBenefits: Awaited<ReturnType<typeof import('@/lib/benefit-dashboard')['loadHomeDashboardSummaryForUser']>>['expiringSoonBenefits'];
    expiringWithin30DaysCount: number;
    expiringWithin30DaysValue: number;
    upcomingBenefits: Awaited<ReturnType<typeof import('@/lib/benefit-dashboard')['loadHomeDashboardSummaryForUser']>>['upcomingBenefits'];
    householdPlayers: Awaited<ReturnType<typeof import('@/lib/benefit-dashboard')['loadHomeDashboardSummaryForUser']>>['householdPlayers'];
    activePlayerFilter: string;
    amexReaderSuggestion: Awaited<ReturnType<typeof import('@/lib/amex-reader-suggestion.server')['loadAmexReaderSuggestion']>>;
    AmexReaderSuggestion: typeof import('@/components/AmexReaderSuggestion')['default'];
  } | null = null;

  try {
    const [{ loadHomeDashboardSummaryForUser }, { loadAmexReaderSuggestion }, { default: AmexReaderSuggestion }] = await Promise.all([
      import('@/lib/benefit-dashboard'),
      import('@/lib/amex-reader-suggestion.server'),
      import('@/components/AmexReaderSuggestion'),
    ]);
    const [{
      cardCount,
      totalAnnualFees,
      totalClaimedValue,
      expiringSoonBenefits,
      expiringWithin30DaysCount,
      expiringWithin30DaysValue,
      upcomingBenefits,
      householdPlayers,
      activePlayerFilter,
    }, amexReaderSuggestion] = await Promise.all([
      loadHomeDashboardSummaryForUser(userId, now, playerFilter),
      loadAmexReaderSuggestion(userId),
    ]);
    dashboardData = {
      cardCount,
      totalAnnualFees,
      totalClaimedValue,
      expiringSoonBenefits,
      expiringWithin30DaysCount,
      expiringWithin30DaysValue,
      upcomingBenefits,
      householdPlayers,
      activePlayerFilter,
      amexReaderSuggestion,
      AmexReaderSuggestion,
    };
  } catch (error) {
    console.error('Failed to load homepage dashboard:', error);
  }

  if (!dashboardData) {
    return <DashboardUnavailable />;
  }

  const {
    cardCount,
    totalAnnualFees,
    totalClaimedValue,
    expiringSoonBenefits,
    expiringWithin30DaysCount,
    expiringWithin30DaysValue,
    upcomingBenefits,
    householdPlayers,
    activePlayerFilter,
    amexReaderSuggestion,
    AmexReaderSuggestion,
  } = dashboardData;
  const netRoi = totalClaimedValue - totalAnnualFees;
  const benefitsHref =
    activePlayerFilter !== ALL_PLAYERS_FILTER
      ? `/benefits?player=${encodeURIComponent(activePlayerFilter)}`
      : '/benefits';
  const show30DaySummary = expiringSoonBenefits.length === 0 && expiringWithin30DaysCount > 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl leading-tight tracking-tight text-foreground sm:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            Track claimed value, annual fee ROI, and upcoming statement credit windows.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={
              activePlayerFilter !== ALL_PLAYERS_FILTER
                ? `/benefits?reconcile=1&player=${encodeURIComponent(activePlayerFilter)}`
                : '/benefits?reconcile=1'
            }
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
          >
            <DocumentArrowUpIcon className="h-4 w-4" aria-hidden="true" />
            Reconcile statement
          </Link>
          <Link
            href="/cards/new"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            Add card
          </Link>
        </div>
      </div>

      {householdPlayers.hasAnyPlayerLabels && (
        <div className="mt-5">
          <HouseholdPlayerBar
            summary={householdPlayers}
            activePlayer={activePlayerFilter}
            buildHref={(player) =>
              player === ALL_PLAYERS_FILTER ? '/' : `/?player=${encodeURIComponent(player)}`
            }
          />
        </div>
      )}

      {amexReaderSuggestion && (
        <div className="mt-5">
          <AmexReaderSuggestion {...amexReaderSuggestion} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric
          href="/cards"
          icon={<CreditCardIcon className="h-4 w-4" aria-hidden="true" />}
          label="Cards tracked"
          value={String(cardCount)}
          detail="Active cards in your wallet."
        />
        <DashboardMetric
          href={benefitsHref}
          icon={<CheckCircleIcon className="h-4 w-4" aria-hidden="true" />}
          label="Claimed this year"
          value={formatMoney(totalClaimedValue)}
          valueTone="text-visa"
          detail="Recorded from benefits marked as used."
        />
        <DashboardMetric
          href={benefitsHref}
          icon={<BanknotesIcon className="h-4 w-4" aria-hidden="true" />}
          label="Net annual fee ROI"
          value={`${netRoi >= 0 ? '+' : '−'}${formatMoney(netRoi)}`}
          valueTone={netRoi >= 0 ? 'text-visa' : 'text-stamp'}
          detail={`${formatMoney(totalAnnualFees)} in annual fees tracked.`}
        />
        <DashboardMetric
          href={benefitsHref}
          icon={<ClockIcon className="h-4 w-4" aria-hidden="true" />}
          label={show30DaySummary ? 'Due in 30 days' : 'Due in 7 days'}
          value={String(show30DaySummary ? expiringWithin30DaysCount : expiringSoonBenefits.length)}
          valueTone={
            expiringSoonBenefits.length > 0 || show30DaySummary
              ? 'text-stamp'
              : 'text-foreground'
          }
          detail={
            show30DaySummary
              ? `${formatMoney(expiringWithin30DaysValue)} in unclaimed credits closing soon.`
              : 'Benefits expiring in the next 7 days.'
          }
        />
      </div>

      {expiringSoonBenefits.length > 0 && (
        <section className="mt-10">
          <div className="mb-3.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-stamp/30 bg-stamp-wash px-2.5 py-0.5 text-xs font-semibold text-stamp">
                <BellAlertIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Action needed
              </div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">Expiring in 7 days</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Charge these before their current window closes.
              </p>
            </div>
            <Link
              href={benefitsHref}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
            >
              View all
              <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="overflow-hidden rounded-xl border border-stamp/30 bg-card shadow-xs">
            <ul role="list" className="divide-y divide-border">
              {expiringSoonBenefits.map((status) => (
                <DashboardBenefitRow
                  key={status.id}
                  status={status}
                  nowIso={nowIso}
                  isExpiringSoon
                />
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="mt-10">
        <div className="mb-3.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Upcoming benefits</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              The next benefit cycles that need your attention.
            </p>
          </div>
          <Link
            href={benefitsHref}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
          >
            View all benefits
            <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {upcomingBenefits.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <CalendarDaysIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-foreground">No upcoming benefits</h3>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">
              Add cards with benefits or check back later for upcoming cycles.
            </p>
            <Link
              href="/cards/new"
              className="mt-5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              Add first card
            </Link>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <ul role="list" className="divide-y divide-border">
              {upcomingBenefits.map((status) => (
                <DashboardBenefitRow key={status.id} status={status} nowIso={nowIso} />
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

function DashboardUnavailable() {
  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-stamp/30 bg-card p-6 text-center shadow-xs">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-stamp-wash text-stamp">
        <ExclamationTriangleIcon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-2xl text-foreground">
        Dashboard temporarily unavailable
      </h1>
      <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
        We cannot load your card and benefit data right now because the database is unavailable. Your account data is safe. Try again in a moment.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <Link
          href="/"
          className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
        >
          Try again
        </Link>
        <Link
          href="/pricing"
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
        >
          View public site
        </Link>
      </div>
    </div>
  );
}
