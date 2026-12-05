// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import {
  CheckIcon,
  MagnifyingGlassIcon,
  UserGroupIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { cn } from '@/lib/utils';
import type { RescueWalletSlot } from '@/lib/year-end-rescue-export';

export interface PickerCard {
  catalogKey: string;
  name: string;
  issuer: string;
  imageUrl: string | null;
}

const QUICK_PICKS = [
  'card:american-express-platinum-card',
  'card:csr',
  'card:american-express-gold-card',
  'card:american-express-business-platinum-card',
  'card:hilton-honors-american-express-aspire-card',
  'card:citi-strata-elite',
];

interface RescueCardPickerProps {
  cards: readonly PickerCard[];
  cardByKey: ReadonlyMap<string, PickerCard>;
  selected: readonly string[];
  p2Selected: readonly string[];
  hasHouseholdCards: boolean;
  editingWallet: RescueWalletSlot;
  onSelectEditingWallet: (slot: RescueWalletSlot) => void;
  onEnableHousehold: () => void;
  onToggleCard: (catalogKey: string) => void;
  onClearActiveWallet: () => void;
}

export default function RescueCardPicker({
  cards,
  cardByKey,
  selected,
  p2Selected,
  hasHouseholdCards,
  editingWallet,
  onSelectEditingWallet,
  onEnableHousehold,
  onToggleCard,
  onClearActiveWallet,
}: RescueCardPickerProps) {
  const [query, setQuery] = useState('');

  const activeWalletList = editingWallet === 'P2' ? p2Selected : selected;
  const activeWalletSet = useMemo(() => new Set(activeWalletList), [activeWalletList]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return cards
      .filter((card) => !activeWalletSet.has(card.catalogKey))
      .filter((card) => `${card.name} ${card.issuer}`.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [cards, query, activeWalletSet]);

  return (
    <div className="mt-8 max-w-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="rescue-card-search" className="field-label">
          Your cards
        </label>
        {!hasHouseholdCards ? (
          <button
            type="button"
            onClick={onEnableHousehold}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
          >
            <UserGroupIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Add P2 household cards
          </button>
        ) : (
          <div
            role="group"
            aria-label="Choose cardholder wallet to edit"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-0.5 text-xs"
          >
            {(['P1', 'P2'] as const).map((slot) => {
              const count = slot === 'P1' ? selected.length : p2Selected.length;
              const active = editingWallet === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectEditingWallet(slot)}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-semibold transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {slot} cards ({count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="relative mt-2">
        <MagnifyingGlassIcon
          className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id="rescue-card-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && matches[0]) {
              event.preventDefault();
              onToggleCard(matches[0].catalogKey);
              setQuery('');
            }
          }}
          placeholder={
            hasHouseholdCards
              ? `Search ${editingWallet} cards — Platinum, Sapphire Reserve, Aspire…`
              : 'Search Platinum, Sapphire Reserve, Aspire…'
          }
          aria-controls="rescue-card-matches"
          className="h-12 w-full rounded-lg border border-input bg-card pl-11 pr-4 text-base text-foreground shadow-sm shadow-black/[0.03] placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
        />
        {matches.length > 0 && (
          <ul
            id="rescue-card-matches"
            role="listbox"
            aria-label="Matching cards"
            className="absolute z-20 mt-2 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-lg shadow-black/10"
          >
            {matches.map((card) => (
              <li key={card.catalogKey} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => {
                    onToggleCard(card.catalogKey);
                    setQuery('');
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-foreground hover:bg-accent focus-visible:bg-accent"
                >
                  {card.imageUrl && (
                    <Image
                      src={card.imageUrl}
                      alt=""
                      width={44}
                      height={28}
                      unoptimized
                      className="h-7 w-11 rounded-[3px] object-cover"
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate">{card.name}</span>
                  <span className="text-xs text-muted-foreground">{card.issuer}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        className="mt-4 flex flex-wrap gap-2"
        aria-label={activeWalletList.length ? 'Selected cards' : 'Popular cards'}
      >
        {(activeWalletList.length
          ? activeWalletList
          : QUICK_PICKS.filter((key) => cardByKey.has(key))
        ).map((key) => {
          const card = cardByKey.get(key);
          if (!card) return null;
          const isSelected = activeWalletSet.has(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggleCard(key)}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                  : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent'
              )}
            >
              {isSelected ? (
                <XMarkIcon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckIcon className="h-4 w-4 opacity-40" aria-hidden="true" />
              )}
              {hasHouseholdCards && isSelected ? `${editingWallet}: ` : ''}
              {card.name.replace(/^American Express /, 'Amex ')}
            </button>
          );
        })}
        {activeWalletList.length > 0 && (
          <button
            type="button"
            onClick={onClearActiveWallet}
            className="min-h-9 px-2 text-sm font-medium text-muted-foreground underline hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
