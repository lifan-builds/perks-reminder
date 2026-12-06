// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth/next';
import { PlusIcon } from '@heroicons/react/24/outline';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import PageHeader from '@/components/ui/PageHeader';
import { buildCardCalendarEvents } from '@perks-reminder/core';
import { createCardDisplayNameMap } from '@perks-reminder/core';
import { fetchEffectiveCardTerms } from '@/lib/effective-benefit';
import { fetchTrackedBenefitStatuses } from '@/lib/benefit-tracking-preferences';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Card Calendar',
  description: 'Upcoming annual fee dates, anniversaries, and expiring benefit cycles.',
  alternates: {
    canonical: '/cards/calendar',
  },
};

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
      return 'bg-foil-wash text-foil';
    case 'benefit_expires':
      return 'bg-stamp-wash text-stamp-text';
    case 'signup_bonus_deadline':
    case 'spend_deadline':
      return 'bg-brand-wash text-brand-text';
    case 'anniversary':
      return 'bg-visa-wash text-visa';
    default:
      return 'bg-secondary text-muted-foreground';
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
    <div className="w-full py-6">
      <PageHeader
        title="Card Calendar"
        description="Upcoming annual fee dates, anniversaries, and expiring benefit cycles."
      >
        <div className="flex flex-wrap gap-2">
          <Link
            href="/cards"
            className="btn-secondary min-h-10 px-4"
          >
            My Cards
          </Link>
          <Link
            href="/cards/new"
            className="btn-brand min-h-10 px-4"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            Add Card
          </Link>
        </div>
      </PageHeader>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="surface-subtle px-4 py-3.5">
          <p className="text-xs font-medium text-muted-foreground">Cards</p>
          <p className="font-display mt-1 text-2xl font-semibold tabular-nums text-foreground">{cards.length}</p>
        </div>
        <div className="surface-subtle px-4 py-3.5">
          <p className="text-xs font-medium text-muted-foreground">Upcoming</p>
          <p className="font-display mt-1 text-2xl font-semibold tabular-nums text-foreground">{events.length}</p>
        </div>
        <div className="surface-subtle px-4 py-3.5">
          <p className="text-xs font-medium text-muted-foreground">Annual fees</p>
          <p className="font-display mt-1 text-2xl font-semibold tabular-nums text-foreground">{annualFeeCount}</p>
        </div>
        <div className="surface-subtle px-4 py-3.5">
          <p className="text-xs font-medium text-muted-foreground">Expiring</p>
          <p className={`font-display mt-1 text-2xl font-semibold tabular-nums ${benefitExpirationCount > 0 ? 'text-stamp-text' : 'text-foreground'}`}>
            {benefitExpirationCount}
          </p>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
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
                <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                  {monthEvents.length} {monthEvents.length === 1 ? 'event' : 'events'}
                </p>
              </div>
              <ol className="surface-card divide-y divide-border overflow-hidden">
                {monthEvents.map((event) => (
                  <li key={event.id} className="p-4 transition-colors hover:bg-secondary/45 sm:px-5">
                    <div className="mb-2 flex items-center justify-between gap-3 sm:hidden">
                      <time className="text-xs font-medium tabular-nums text-foreground">{formatDay(event.date)}</time>
                      <Link
                        href={`/cards/${event.cardId}/edit`}
                        className="btn-secondary !min-h-8 !px-3 !py-1 !text-xs"
                      >
                        Edit
                      </Link>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:items-center">
                      <time className="hidden text-xs font-medium tabular-nums text-muted-foreground sm:block">
                        {formatDay(event.date)}
                      </time>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${getKindClass(event.kind)}`}>
                            {getKindLabel(event.kind)}
                          </span>
                          {typeof event.amount === 'number' && (
                            <span className="text-xs font-semibold tabular-nums text-foreground">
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
                        className="btn-secondary hidden !min-h-8 !px-3 !py-1 !text-xs sm:inline-flex"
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
