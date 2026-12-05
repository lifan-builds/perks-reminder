// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import { searchCards, type SearchableCard } from '@/lib/cardSearchUtils';
import CardImageWell from '@/components/ui/CardImageWell';

export type SupportedCreditCardSummary = SearchableCard;

export default function SupportedCreditCards({ cards }: { cards: SupportedCreditCardSummary[] }) {
  const [showAll, setShowAll] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const fallbackResults = searchCards(cards, searchTerm);
  const filteredCards = fallbackResults.map(result => result.card);

  const displayedCards = showAll ? filteredCards : filteredCards.slice(0, 6);
  const cardCountLabel = `${cards.length} popular credit card${cards.length === 1 ? '' : 's'}`;

  const cardsByIssuer = displayedCards.reduce((acc, card) => {
    if (!acc[card.issuer]) {
      acc[card.issuer] = [];
    }
    acc[card.issuer].push(card);
    return acc;
  }, {} as Record<string, SupportedCreditCardSummary[]>);

  return (
    <section id="supported-cards" className="border-b border-border bg-background py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-3xl leading-tight text-foreground sm:text-4xl">
              Supported Credit Cards
            </h2>
            <p className="mt-2 max-w-2xl text-base leading-7 text-muted-foreground">
              Track benefits from {cardCountLabel}. Click any card to inspect its credit schedule and usage guides.
            </p>
          </div>
          <Link
            href="/cards/browse"
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            Browse full catalog
            <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="mb-8 max-w-md space-y-2">
          <div className="relative">
            <MagnifyingGlassIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id="card-search"
              name="card-search"
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Filter by card, issuer, or credit (e.g. Amex, Uber, airline)..."
              className="h-11 w-full rounded-lg border border-input bg-card pl-10 pr-4 text-base text-foreground shadow-xs placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
            />
          </div>
          {searchTerm && (
            <div className="text-xs text-muted-foreground">
              Found {filteredCards.length} card{filteredCards.length !== 1 ? 's' : ''} matching &ldquo;{searchTerm}&rdquo;
            </div>
          )}
        </div>

        <div className="space-y-8">
          {Object.entries(cardsByIssuer).map(([issuer, issuerCards]) => (
            <div key={issuer}>
              <h3 className="mb-4 border-b border-border pb-2 text-sm font-semibold text-foreground">
                {issuer}
              </h3>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {issuerCards.map((card, index) => {
                  const benefitCount = card.benefits?.length || 0;
                  return (
                    <Link
                      key={card.id}
                      href={`/cards/browse/${encodeURIComponent(card.name)}`}
                      className="group block overflow-hidden rounded-xl border border-border bg-card transition-all duration-150 hover:border-primary/40 hover:shadow-md hover:shadow-black/5"
                    >
                      <CardImageWell
                        imageUrl={card.imageUrl}
                        alt={card.name}
                        issuer={card.issuer}
                        priority={!showAll && index < 6}
                        className="h-32 rounded-none border-x-0 border-t-0"
                        sizes="220px"
                      />
                      <div className="p-4">
                        <h4 className="mb-1 text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
                          {card.name}
                        </h4>
                        <p className="text-xs text-muted-foreground tabular">
                          ${card.annualFee.toLocaleString('en-US')} annual fee · {benefitCount} tracked {benefitCount === 1 ? 'benefit' : 'benefits'}
                        </p>
                        {card.benefits && card.benefits.length > 0 && (
                          <div className="mt-3 space-y-1 border-t border-border/60 pt-2.5">
                            {card.benefits.slice(0, 2).map((benefit, benefitIndex) => (
                              <div key={benefitIndex} className="truncate text-xs text-muted-foreground">
                                • {benefit.description}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {filteredCards.length > 6 && (
          <div className="mt-8">
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {showAll ? (
                <>
                  Show fewer cards
                  <ChevronUpIcon className="ml-2 h-4 w-4" />
                </>
              ) : (
                <>
                  Show all {filteredCards.length} cards
                  <ChevronDownIcon className="ml-2 h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
