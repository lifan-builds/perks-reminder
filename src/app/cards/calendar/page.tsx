// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth/next';
import { PlusIcon } from '@heroicons/react/24/outline';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import PageHeader from '@/components/ui/PageHeader';
import { buildCardCalendarEvents } from '@/lib/card-lifecycle';
import { createCardDisplayNameMap } from '@/lib/cardDisplayUtils';
import { fetchEffectiveCardTerms } from '@/lib/effective-benefit';
import { fetchTrackedBenefitStatuses } from '@/lib/benefit-tracking-preferences';

export const dynamic = 'force-dynamic';

function formatMonth(date: Date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatDay(date: Date) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function getKindLabel(kind: string) {
  switch (kind) {
    case 'annual_fee':
      return 'Annual fee';
    case 'anniversary':
      return 'Anniversary';
    case 'signup_bonus_deadline':
      return 'Sign-up bonus';
    case 'spend_deadline':
      return 'Spend deadline';
    case 'benefit_expires':
      return 'Benefit expires';
    default:
      return 'Timeline';
  }
}

function getKindClass(kind: string) {
  switch (kind) {
    case 'annual_fee':
      return 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300';
    case 'benefit_expires':
      return 'border-stamp/30 bg-stamp-wash text-stamp';
    case 'signup_bonus_deadline':
    case 'spend_deadline':
      return 'border-primary/30 bg-accent text-primary';
    case 'anniversary':
      return 'border-visa/30 bg-visa-wash text-visa';
    default:
      return 'border-border bg-muted text-muted-foreground';
  }
}

export default async function CardCalendarPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=/cards/calendar');
  }

  const referenceDate = new Date();
  const horizonDate = new Date(referenceDate.getTime() + 120 * 24 * 60 * 60 * 1000);

  const [cards, benefitStatuses, cardTerms] = await Promise.all([
    prisma.creditCard.findMany({
      where: { userId: session.user.id },
      orderBy: [{ annualFeeDueDate: 'asc' }, { createdAt: 'desc' }],
      include: {
        events: {
          orderBy: { eventDate: 'asc' },
        },
      },
    }),
    fetchTrackedBenefitStatuses(prisma, {
      userId: session.user.id,
      completed: false,
      notUsable: false,
      cycleEndOnOrAfter: referenceDate,
      cycleEndOnOrBefore: horizonDate,
    }),
    fetchEffectiveCardTerms(prisma, session.user.id),
  ]);

  const benefitsByCard = new Map<string, Array<{
    id: string;
    description: string;
    benefitStatuses: Array<{
      id: string;
      cycleEndDate: Date;
      isCompleted: boolean;
      isNotUsable: boolean;
    }>;
  }>>();
  for (const status of benefitStatuses) {
    const cardId = status.benefit.creditCard?.id;
    if (!cardId) continue;
    const cardBenefits = benefitsByCard.get(cardId) ?? [];
    let benefit = cardBenefits.find((item) => item.id === status.benefit.id);
    if (!benefit) {
      benefit = {
        id: status.benefit.id,
        description: status.benefit.description,
        benefitStatuses: [],
      };
      cardBenefits.push(benefit);
    }
    benefit.benefitStatuses.push({
      id: status.id,
      cycleEndDate: status.cycleEndDate,
      isCompleted: status.isCompleted,
      isNotUsable: status.isNotUsable,
    });
    benefitsByCard.set(cardId, cardBenefits);
  }

  const termsByCardId = new Map(cardTerms.map((card) => [card.creditCardId, card]));
  const normalizedCards = cards.map((card) => {
    const terms = termsByCardId.get(card.id);
    return {
      ...card,
      name: terms?.name ?? card.name,
      issuer: terms?.issuer ?? card.issuer,
      annualFeeAmount: terms?.annualFee ?? card.annualFeeAmount,
    };
  });
  const displayNameMap = createCardDisplayNameMap(normalizedCards);

  const calendarCards = normalizedCards.map((card) => ({
    ...card,
    name: displayNameMap.get(card.id) ?? card.name,
    benefits: benefitsByCard.get(card.id) ?? [],
  }));
  const events = buildCardCalendarEvents(calendarCards, { referenceDate, daysAhead: 120 });
  const annualFeeCount = events.filter((event) => event.kind === 'annual_fee').length;
  const benefitExpirationCount = events.filter((event) => event.kind === 'benefit_expires').length;
  const groupedEvents = events.reduce<Record<string, typeof events>>((groups, event) => {
    const key = formatMonth(event.date);
    groups[key] = groups[key] || [];
    groups[key].push(event);
    return groups;
  }, {});

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Card Calendar"
        description="Upcoming annual fee dates, anniversaries, and expiring benefit cycles."
      >
        <div className="flex flex-wrap gap-2">
          <Link
            href="/cards"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
          >
            My Cards
          </Link>
          <Link
            href="/cards/new"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            Add Card
          </Link>
        </div>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-4 text-sm text-muted-foreground tabular">
        <span><strong className="font-semibold text-foreground">{cards.length}</strong> cards</span>
        <span><strong className="font-semibold text-foreground">{events.length}</strong> upcoming</span>
        <span><strong className="font-semibold text-foreground">{annualFeeCount}</strong> annual {annualFeeCount === 1 ? 'fee' : 'fees'}</span>
        <span><strong className="font-semibold text-foreground">{benefitExpirationCount}</strong> benefit {benefitExpirationCount === 1 ? 'expiration' : 'expirations'}</span>
      </div>

      {events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <h2 className="text-base font-semibold text-foreground">No upcoming card dates</h2>
          <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted-foreground">
            Add annual fee dates, spend deadlines, or timeline entries on each card to populate this view.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {Object.entries(groupedEvents).map(([month, monthEvents]) => (
            <section key={month} className="grid gap-3 md:grid-cols-[160px_minmax(0,1fr)]">
              <div className="pt-2">
                <h2 className="text-sm font-semibold text-foreground">{month}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground tabular">
                  {monthEvents.length} {monthEvents.length === 1 ? 'event' : 'events'}
                </p>
              </div>
              <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                {monthEvents.map((event) => (
                  <li key={event.id} className="p-4 transition-colors hover:bg-muted/25">
                    <div className="mb-2.5 flex items-center justify-between gap-3 sm:hidden">
                      <time className="text-xs font-semibold text-foreground tabular">{formatDay(event.date)}</time>
                      <Link
                        href={`/cards/${event.cardId}/edit`}
                        className="inline-flex min-h-8 items-center justify-center rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                      >
                        Edit
                      </Link>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:items-center">
                      <time className="hidden text-xs font-semibold text-muted-foreground tabular sm:block">
                        {formatDay(event.date)}
                      </time>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getKindClass(event.kind)}`}>
                            {getKindLabel(event.kind)}
                          </span>
                          {typeof event.amount === 'number' && (
                            <span className="text-xs font-semibold text-foreground tabular">
                              ${event.amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 truncate text-sm font-semibold text-foreground">{event.title}</h3>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {event.cardIssuer} · <span className="font-medium text-foreground/85">{event.cardName}</span>
                        </p>
                      </div>
                      <Link
                        href={`/cards/${event.cardId}/edit`}
                        className="hidden min-h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:inline-flex"
                      >
                        Edit
                      </Link>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
