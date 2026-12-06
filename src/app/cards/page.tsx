// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useEffect, useTransition, useMemo } from 'react';
import Link from 'next/link';
import { deleteCardAction, updateCardPlayerLabelAction } from './actions';
import type { CreditCard, Benefit } from '@/generated/prisma';
import { generateCardDisplayNames } from '@perks-reminder/core';
import { CardsPageSkeleton } from '@/components/ui/Skeleton';
import CardImageWell from '@/components/ui/CardImageWell';
import PageHeader from '@/components/ui/PageHeader';
import HouseholdPlayerBar from '@/components/HouseholdPlayerBar';
import {
  ALL_PLAYERS_FILTER,
  matchesPlayerFilter,
  PRESET_PLAYER_LABELS,
  resolveCardPlayerLabel,
  summarizeHouseholdPlayers,
} from '@perks-reminder/core';
import { formatDateInput } from '@perks-reminder/core';
import {
  CalendarDaysIcon,
  CommandLineIcon,
  CreditCardIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';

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
  const annualFeeText =
    typeof card.annualFeeAmount === 'number' && card.annualFeeAmount > 0
      ? `$${card.annualFeeAmount.toLocaleString('en-US', { maximumFractionDigits: 0 })}${card.annualFeeDueDate ? ` · ${formatOpenedDate(card.annualFeeDueDate)}` : '/yr'}`
      : card.annualFeeDueDate
        ? formatOpenedDate(card.annualFeeDueDate)
        : 'Not set';
  const annualFeeTitle = card.annualFeeDueDate
    ? `${formatDateInput(card.annualFeeDueDate)}${typeof card.annualFeeAmount === 'number' ? ` · $${card.annualFeeAmount.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : ''}`
    : annualFeeText;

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
    <article className="surface-card group flex flex-col overflow-hidden transition-colors hover:border-foreground/25">
      <CardImageWell
        imageUrl={card.imageUrl}
        alt={title}
        issuer={card.issuer}
        lastFourDigits={card.lastFourDigits}
        priority={priority}
        className="aspect-auto h-36 rounded-none border-b border-border/60"
        sizes="240px"
      />

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{card.issuer}</span>
            {card.lastFourDigits && (
              <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium tabular-nums text-foreground">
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
                  className={`cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-foreground/25 hover:text-foreground'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
            {resolvedPlayer && !PRESET_PLAYER_LABELS.includes(resolvedPlayer as 'P1' | 'P2') && (
              <span className="rounded-full border border-primary bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
                {resolvedPlayer}
              </span>
            )}
          </span>
        </div>

        <h2 className="mt-2 truncate text-base font-semibold tracking-[-0.01em] text-foreground" title={title}>
          {title}
        </h2>
        {showProductSubtitle && (
          <p className="mt-0.5 truncate text-xs text-muted-foreground" title={card.name}>
            {card.name}
          </p>
        )}
        {card.lifecycleStatus && card.lifecycleStatus !== 'ACTIVE' && (
          <span className="mt-1.5 inline-flex self-start rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {card.lifecycleStatus === 'CLOSED' ? 'Closed' : 'Product changed'}
          </span>
        )}

        <dl className="mt-3.5 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.45fr)_minmax(0,0.7fr)] gap-2 border-t border-border pt-3 text-xs">
          <div>
            <dt className="text-[11px] font-medium text-muted-foreground">Opened</dt>
            <dd className="mt-1 truncate font-medium tabular-nums text-foreground">
              {formatOpenedDate(card.openedDate)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-muted-foreground">Annual fee</dt>
            <dd className="mt-1 truncate font-medium tabular-nums text-foreground" title={annualFeeTitle}>
              {annualFeeText}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-muted-foreground">Credits</dt>
            <dd className="mt-1 truncate font-semibold tabular-nums text-visa">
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
            className="btn-secondary !min-h-8 flex-1 !gap-1.5 !px-3 !py-1 !text-xs"
          >
            <PencilSquareIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Link>
          <form onSubmit={handleDelete} className="shrink-0">
            <input type="hidden" name="cardId" value={card.id} />
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-[9px] border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-stamp/35 hover:bg-stamp-wash hover:text-stamp-text disabled:cursor-not-allowed disabled:opacity-50"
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
    <div className="w-full py-6">
      <PageHeader title="My Cards" description="Manage every physical card in your wallet and keep duplicates distinct.">
        {!isLoading && !error && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/cards/calendar"
              className="btn-secondary min-h-10 px-3.5"
            >
              <CalendarDaysIcon className="h-4 w-4" aria-hidden="true" />
              Calendar
            </Link>
            <Link
              href="/cards/new"
              className="btn-brand min-h-10 px-4"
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
          <div className="surface-card p-6 sm:p-10">
            <div className="mx-auto max-w-lg text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-foreground">
                <CreditCardIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="font-display text-xl font-semibold text-foreground">
                Track your card perks in one place
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Add your cards once, then let Perks Reminder calculate every cycle, from monthly credits to annual anniversary perks.
              </p>
              <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                <Link
                  href="/auth/signin?callbackUrl=/cards"
                  className="btn-brand min-h-10 w-full px-4 sm:w-auto"
                >
                  Sign in to view cards
                </Link>
                <Link
                  href="/auth/signup?callbackUrl=/cards"
                  className="btn-secondary min-h-10 w-full px-4 sm:w-auto"
                >
                  Create free account
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-stamp/30 bg-stamp-wash p-5 text-sm text-stamp-text" role="alert">
            Error: {error}
          </div>
        )
      )}

      {!isLoading && !error && cards.length === 0 && (
        <div className="surface-card overflow-hidden">
          <div className="border-b border-border bg-secondary/45 px-6 py-5">
            <h2 className="font-display text-lg font-semibold text-foreground">No cards yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add your first card to start tracking credits, fee dates, and expiring benefits.
            </p>
          </div>
          <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div className="flex flex-col justify-between gap-4 bg-card p-6">
              <div>
                <div className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-foreground">
                    <CommandLineIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>Connect an AI agent</span>
                </div>
                <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
                  Sync your cards and statements via CLI or MCP with browser-approved tokens.
                </p>
              </div>
              <div>
                <Link href="/settings/agents" className="btn-brand min-h-9 px-4 text-xs">
                  Connect an AI agent
                </Link>
              </div>
            </div>
            <div className="flex flex-col justify-between gap-4 bg-card p-6">
              <div>
                <div className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-foreground">
                    <CreditCardIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>Add cards manually</span>
                </div>
                <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
                  Pick from supported cards or bulk-add your wallet in one step.
                </p>
              </div>
              <div>
                <Link href="/cards/new" className="btn-secondary min-h-9 px-4 text-xs">
                  Add first card
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !error && cards.length > 0 && (
        <div className="space-y-5">
          <div className="surface-subtle flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <span>
                <strong className="font-semibold tabular-nums text-foreground">{visibleCards.length}</strong>{' '}
                <span className="text-muted-foreground">{visibleCards.length === 1 ? 'card' : 'cards'}</span>
              </span>
              {totalTrackedCredits > 0 && (
                <span>
                  <strong className="font-semibold tabular-nums text-visa">
                    ${Math.round(totalTrackedCredits).toLocaleString('en-US')}
                  </strong>{' '}
                  <span className="text-muted-foreground">tracked credits</span>
                </span>
              )}
              {totalAnnualFees > 0 && (
                <span>
                  <strong className="font-semibold tabular-nums text-foreground">
                    ${Math.round(totalAnnualFees).toLocaleString('en-US')}
                  </strong>{' '}
                  <span className="text-muted-foreground">recorded annual fees</span>
                </span>
              )}
            </div>
            <Link
              href="/benefits"
              className="text-xs font-medium text-brand-text hover:underline"
            >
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

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleCards.map((card, index) => (
              <CardItem key={card.id} card={card} priority={index < 6} setCards={setRawCards} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
