// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useEffect, useTransition, useMemo } from 'react';
import Link from 'next/link';
import { deleteCardAction, updateCardPlayerLabelAction } from './actions';
import type { CreditCard, Benefit } from '@/generated/prisma';
import { generateCardDisplayNames } from '@/lib/cardDisplayUtils';
import { CardsPageSkeleton } from '@/components/ui/Skeleton';
import EmptyState from '@/components/ui/EmptyState';
import CardImageWell from '@/components/ui/CardImageWell';
import PageHeader from '@/components/ui/PageHeader';
import HouseholdPlayerBar from '@/components/HouseholdPlayerBar';
import {
  ALL_PLAYERS_FILTER,
  matchesPlayerFilter,
  PRESET_PLAYER_LABELS,
  resolveCardPlayerLabel,
  summarizeHouseholdPlayers,
} from '@/lib/household-players';
import { formatDateInput } from '@/lib/card-lifecycle';
import { CalendarDaysIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';

interface FetchedUserCard extends CreditCard {
  benefits: Benefit[];
  imageUrl?: string | null;
}

interface DisplayUserCard extends FetchedUserCard {
  displayName?: string;
}

const formatOpenedDate = (date: Date | null): string => {
  if (!date) return 'Not set';
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(dateObj.getTime())) return 'Not set';

  const utcMonth = dateObj.getUTCMonth();
  const utcYear = dateObj.getUTCFullYear();

  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  return `${monthNames[utcMonth]} ${utcYear}`;
};

function CardItem({
  card,
  priority,
  setCards,
}: {
  card: DisplayUserCard;
  priority: boolean;
  setCards: React.Dispatch<React.SetStateAction<FetchedUserCard[]>>;
}) {
  const [isPending, startTransition] = useTransition();
  const resolvedPlayer = resolveCardPlayerLabel(card);
  const totalPotentialValue = card.benefits.reduce((total, benefit) => total + (benefit.maxAmount ?? 0), 0);
  const annualFeeText = card.annualFeeDueDate
    ? `${formatDateInput(card.annualFeeDueDate)}${typeof card.annualFeeAmount === 'number' ? ` · $${card.annualFeeAmount.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : ''}`
    : typeof card.annualFeeAmount === 'number' && card.annualFeeAmount > 0
      ? `$${card.annualFeeAmount.toLocaleString('en-US', { maximumFractionDigits: 0 })}/yr`
      : 'Not set';

  const handlePlayerToggle = (nextLabel: string | null) => {
    const formData = new FormData();
    formData.append('cardId', card.id);
    formData.append('playerLabel', nextLabel ?? '');
    startTransition(async () => {
      const result = await updateCardPlayerLabelAction(formData);
      if (result?.success) {
        setCards((currentRawCards) =>
          currentRawCards.map((c) =>
            c.id === card.id ? { ...c, playerLabel: result.playerLabel ?? null } : c
          )
        );
      }
    });
  };

  const handleDelete = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (confirm(`Are you sure you want to remove the card "${card.displayName || card.name}"? This action cannot be undone.`)) {
      const formData = new FormData(event.currentTarget);
      startTransition(async () => {
        const result = await deleteCardAction(formData);
        if (result?.success) {
          setCards(currentRawCards => currentRawCards.filter(c => c.id !== card.id));
        } else {
          alert(result?.error || 'Failed to delete card. Please try again.');
        }
      });
    }
  };

  const title = card.displayName || card.name;
  const showProductSubtitle = Boolean(card.nickname && card.nickname.trim() && title !== card.name);

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs transition-all duration-150 hover:border-primary/35 hover:shadow-md hover:shadow-black/5">
      <CardImageWell
        imageUrl={card.imageUrl}
        alt={title}
        issuer={card.issuer}
        priority={priority}
        className="h-36 rounded-none border-x-0 border-t-0"
        sizes="240px"
      />

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{card.issuer}</span>
            {card.lastFourDigits && (
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                ••••{card.lastFourDigits}
              </span>
            )}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1" role="group" aria-label={`Cardholder for ${card.name}`}>
            {PRESET_PLAYER_LABELS.map((preset) => {
              const active = resolvedPlayer?.toUpperCase() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={isPending}
                  aria-pressed={active}
                  onClick={() => handlePlayerToggle(active ? null : preset)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
            {resolvedPlayer && !PRESET_PLAYER_LABELS.includes(resolvedPlayer as 'P1' | 'P2') && (
              <span className="rounded-full border border-primary bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                {resolvedPlayer}
              </span>
            )}
          </span>
        </div>

        <h2 className="mt-2 truncate text-base font-semibold text-foreground" title={title}>
          {title}
        </h2>
        {showProductSubtitle && (
          <p className="mt-0.5 truncate text-xs text-muted-foreground" title={card.name}>
            {card.name}
          </p>
        )}
        {card.lifecycleStatus && card.lifecycleStatus !== 'ACTIVE' && (
          <span className="mt-1.5 inline-flex self-start rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {card.lifecycleStatus === 'CLOSED' ? 'Closed' : 'Product changed'}
          </span>
        )}

        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border/70 pt-3 text-xs tabular">
          <div>
            <dt className="text-muted-foreground">Opened</dt>
            <dd className="mt-0.5 truncate font-semibold text-foreground">{formatOpenedDate(card.openedDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Annual fee</dt>
            <dd className="mt-0.5 truncate font-semibold text-foreground" title={annualFeeText}>{annualFeeText}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Credits</dt>
            <dd className="mt-0.5 truncate font-semibold text-visa">
              {totalPotentialValue > 0 ? `$${Math.round(totalPotentialValue).toLocaleString('en-US')}` : 'None'}
            </dd>
          </div>
        </dl>

        {card.benefits.length > 0 && (
          <p className="mt-3 truncate text-xs text-muted-foreground" title={card.benefits[0].description}>
            {card.benefits[0].description}
            {card.benefits.length > 1 ? ` + ${card.benefits.length - 1} more` : ''}
          </p>
        )}

        <div className="mt-auto flex items-center gap-2 pt-4">
          <Link
            href={`/cards/${card.id}/edit`}
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <PencilSquareIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Link>
          <form onSubmit={handleDelete} className="shrink-0">
            <input type="hidden" name="cardId" value={card.id} />
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-transparent px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
            >
              <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {isPending ? 'Removing' : 'Remove'}
            </button>
          </form>
        </div>
      </div>
    </article>
  );
}

export default function UserCardsPage() {
  const [rawCards, setRawCards] = useState<FetchedUserCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playerFilter, setPlayerFilter] = useState<string>(ALL_PLAYERS_FILTER);

  useEffect(() => {
    async function fetchUserCards() {
      try {
        const response = await fetch('/api/user-cards');
        if (!response.ok) {
          if (response.status === 401) {
            setError('Please sign in to view your cards.');
            setRawCards([]);
            return;
          }
          throw new Error('Failed to fetch cards');
        }
        const data: FetchedUserCard[] = await response.json();
        setRawCards(data);
      } catch (err: unknown) {
        console.error('Error fetching user cards:', err);
        setError(err instanceof Error ? err.message : 'Could not load cards.');
      } finally {
        setIsLoading(false);
      }
    }
    fetchUserCards();
  }, []);

  const cards = useMemo(() => generateCardDisplayNames(rawCards), [rawCards]);
  const householdSummary = useMemo(() => summarizeHouseholdPlayers(cards), [cards]);
  const visibleCards = useMemo(
    () => cards.filter((card) => matchesPlayerFilter(card, playerFilter)),
    [cards, playerFilter]
  );

  const totalTrackedCredits = useMemo(
    () =>
      visibleCards.reduce(
        (sum, card) =>
          sum + card.benefits.reduce((cardSum, b) => cardSum + (b.maxAmount ?? 0), 0),
        0
      ),
    [visibleCards]
  );
  const totalAnnualFees = useMemo(
    () => visibleCards.reduce((sum, card) => sum + (card.annualFeeAmount ?? 0), 0),
    [visibleCards]
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="My Cards" description="Manage every physical card in your wallet and keep duplicates distinct.">
        {!isLoading && !error && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/cards/calendar"
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
            >
              <CalendarDaysIcon className="h-4 w-4" aria-hidden="true" />
              Calendar
            </Link>
            <Link
              href="/cards/new"
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              Add card
            </Link>
          </div>
        )}
      </PageHeader>

      {isLoading && <CardsPageSkeleton />}

      {error && (
        error === 'Please sign in to view your cards.' ? (
          <EmptyState
            icon="credit-card"
            title="Track your card perks in one place"
            description="Add your cards once, then let Perks Reminder calculate every cycle, from monthly credits to annual anniversary perks."
            actionLabel="Sign in to view cards"
            actionHref="/auth/signin?callbackUrl=/cards"
            secondaryActionLabel="Create free account"
            secondaryActionHref="/auth/signup?callbackUrl=/cards"
          />
        ) : (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-sm text-destructive" role="alert">
            Error: {error}
          </div>
        )
      )}

      {!isLoading && !error && cards.length === 0 && (
        <EmptyState
          icon="credit-card"
          title="No cards yet"
          description="Add your first card to start tracking credits, fee dates, and expiring benefits."
          actionLabel="Add first card"
          actionHref="/cards/new"
        />
      )}

      {!isLoading && !error && cards.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 text-sm tabular">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span>
                <strong className="font-semibold text-foreground">{visibleCards.length}</strong>{' '}
                <span className="text-muted-foreground">{visibleCards.length === 1 ? 'card' : 'cards'}</span>
              </span>
              {totalTrackedCredits > 0 && (
                <span>
                  <strong className="font-semibold text-visa">
                    ${Math.round(totalTrackedCredits).toLocaleString('en-US')}
                  </strong>{' '}
                  <span className="text-muted-foreground">tracked credits</span>
                </span>
              )}
              {totalAnnualFees > 0 && (
                <span>
                  <strong className="font-semibold text-foreground">
                    ${Math.round(totalAnnualFees).toLocaleString('en-US')}
                  </strong>{' '}
                  <span className="text-muted-foreground">recorded annual fees</span>
                </span>
              )}
            </div>
            <Link href="/benefits" className="text-xs font-semibold text-primary hover:underline">
              Open benefits checklist →
            </Link>
          </div>

          {householdSummary.hasAnyPlayerLabels && (
            <HouseholdPlayerBar
              summary={householdSummary}
              activePlayer={playerFilter}
              onSelectPlayer={setPlayerFilter}
            />
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {visibleCards.map((card, index) => (
              <CardItem key={card.id} card={card} priority={index < 6} setCards={setRawCards} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
