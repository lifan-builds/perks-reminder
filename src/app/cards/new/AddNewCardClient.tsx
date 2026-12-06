// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useTransition } from 'react';
import {
  AdjustmentsHorizontalIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { addCardAction, bulkAddCardsAction } from './actions';
import { isAmexCard } from '@perks-reminder/core';
import { parseBulkCardInput } from '@perks-reminder/core';
import { Tooltip } from '@/components/ui/Tooltip';
import CardImageWell from '@/components/ui/CardImageWell';
import PageHeader from '@/components/ui/PageHeader';

export interface CardWithBenefits {
  id: string;
  name: string;
  issuer: string;
  annualFee: number;
  imageUrl?: string | null;
  benefits: Array<{
    id: string;
    category: string;
    description: string;
    maxAmount: number | null;
    frequency: string;
  }>;
}

const ISSUER_ALIASES: Record<string, string[]> = {
  'american express': ['amex'],
  'capital one': ['cap1', 'cap one'],
  'bank of america': ['bofa', 'boa'],
  'u.s. bank': ['us bank', 'usbank'],
  'wells fargo': ['wf'],
};

function filterCatalogCards(
  cards: readonly CardWithBenefits[],
  rawQuery: string
): Array<{ card: CardWithBenefits; matchedFields: string[] }> {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return cards.map((card) => ({ card, matchedFields: [] }));
  }

  const tokens = query.split(/\s+/).filter(Boolean);
  const results: Array<{ card: CardWithBenefits; matchedFields: string[] }> = [];

  for (const card of cards) {
    const nameLower = card.name.toLowerCase();
    const issuerLower = card.issuer.toLowerCase();
    const aliases = ISSUER_ALIASES[issuerLower] ?? [];
    const benefitText = card.benefits
      .map((benefit) => `${benefit.category} ${benefit.description}`.toLowerCase())
      .join(' ');
    const haystack = `${nameLower} ${issuerLower} ${aliases.join(' ')} ${benefitText}`;

    if (!tokens.every((token) => haystack.includes(token))) {
      continue;
    }

    const matchedFields: string[] = [];
    if (tokens.some((token) => nameLower.includes(token))) matchedFields.push('Name');
    if (tokens.some((token) => issuerLower.includes(token) || aliases.some((alias) => alias.includes(token)))) {
      matchedFields.push('Issuer');
    }
    if (tokens.some((token) => benefitText.includes(token))) matchedFields.push('Benefit');
    results.push({ card, matchedFields });
  }

  return results;
}

const months = [
  { value: 1, label: 'January' }, { value: 2, label: 'February' }, { value: 3, label: 'March' },
  { value: 4, label: 'April' }, { value: 5, label: 'May' }, { value: 6, label: 'June' },
  { value: 7, label: 'July' }, { value: 8, label: 'August' }, { value: 9, label: 'September' },
  { value: 10, label: 'October' }, { value: 11, label: 'November' }, { value: 12, label: 'December' },
];

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 10 }, (_, i) => currentYear - i);

interface BulkReviewRow {
  rowId: string;
  input: string;
  cardId: string;
  owner: string;
  nickname: string;
  lastFourDigits: string;
  candidates: CardWithBenefits[];
  error?: string;
}

function PredefinedCardForm({
  card,
  priority,
  matchedFields,
}: {
  card: CardWithBenefits;
  priority: boolean;
  matchedFields?: string[];
}) {
  const [isPending, startTransition] = useTransition();
  const [showBenefits, setShowBenefits] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [playerLabel, setPlayerLabel] = useState('');

  const isAmex = isAmexCard(card.issuer);
  const maxLength = isAmex ? 5 : 4;
  const pattern = isAmex ? '[0-9]{4,5}' : '[0-9]{4}';
  const placeholder = isAmex ? '12345' : '1234';
  const label = isAmex ? 'Last 5 digits' : 'Last 4 digits';
  const helperText = 'Helps identify your specific card when you hold multiple copies.';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => {
      addCardAction(formData);
    });
  };

  return (
    <form onSubmit={handleSubmit} className="h-full">
      <input type="hidden" name="predefinedCardId" value={card.id} />
      <div className="surface-card group flex h-full flex-col overflow-hidden transition-colors hover:border-foreground/25">
        <CardImageWell
          imageUrl={card.imageUrl}
          alt={card.name}
          issuer={card.issuer}
          priority={priority}
          className="aspect-auto h-36 rounded-none border-b border-border/60"
          sizes="240px"
        />

        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold leading-snug tracking-[-0.01em] text-foreground">
              {card.name}
            </h2>
            {matchedFields && matchedFields.length > 0 && (
              <div className="flex shrink-0 flex-wrap gap-1">
                {matchedFields.slice(0, 2).map((field) => (
                  <span key={field} className="rounded-full bg-brand-wash px-2 py-0.5 text-[11px] font-medium text-brand">
                    {field}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{card.issuer}</span>
            <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium tabular-nums text-foreground">
              ${card.annualFee.toLocaleString('en-US')}/yr
            </span>
          </div>

          {card.benefits && card.benefits.length > 0 && (
            <div className="mt-3 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setShowBenefits(!showBenefits)}
                className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="inline-flex items-center rounded-full bg-visa-wash px-2.5 py-0.5 text-xs font-medium tabular-nums text-visa">
                  {card.benefits.length} {card.benefits.length === 1 ? 'benefit' : 'benefits'}
                </span>
                <span className="inline-flex items-center gap-1">
                  {showBenefits ? 'Hide' : 'Preview'}
                  {showBenefits ? <ChevronUpIcon className="h-3.5 w-3.5" /> : <ChevronDownIcon className="h-3.5 w-3.5" />}
                </span>
              </button>

              {showBenefits && (
                <ul className="mt-2.5 space-y-1 text-xs text-muted-foreground">
                  {card.benefits.map((benefit, index) => (
                    <li key={index} className="leading-5">
                      • {benefit.description}{' '}
                      {benefit.maxAmount ? (
                        <span className="font-medium tabular-nums text-foreground">(${benefit.maxAmount})</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="mt-3 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              aria-expanded={showDetails}
              className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <AdjustmentsHorizontalIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Optional details (P1/P2, nickname, digits, date)
              </span>
              {showDetails ? <ChevronUpIcon className="h-3.5 w-3.5" /> : <ChevronDownIcon className="h-3.5 w-3.5" />}
            </button>

            {showDetails && (
              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor={`playerLabel-${card.id}`} className="mb-1 flex items-center text-xs font-medium text-foreground">
                    Cardholder
                    <Tooltip content="Use P1 / P2 or a name to keep household cards separate." />
                  </label>
                  <div className="flex items-center gap-1.5">
                    {(['P1', 'P2'] as const).map((preset) => {
                      const selected = playerLabel.trim().toUpperCase() === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setPlayerLabel(selected ? '' : preset)}
                          className={`min-h-11 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                            selected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-foreground hover:border-foreground/25 hover:bg-secondary'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                    <input
                      type="text"
                      id={`playerLabel-${card.id}`}
                      name="playerLabel"
                      maxLength={32}
                      value={playerLabel}
                      onChange={(e) => setPlayerLabel(e.target.value)}
                      placeholder="P1, P2, Alex..."
                      className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor={`nickname-${card.id}`} className="mb-1 flex items-center text-xs font-medium text-foreground">
                    Nickname
                    <Tooltip content="Helps distinguish duplicate cards (e.g. Personal, Work, P2)." />
                  </label>
                  <input
                    type="text"
                    id={`nickname-${card.id}`}
                    name="nickname"
                    maxLength={50}
                    placeholder="My Travel Card, Work Card..."
                    className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={`lastFourDigits-${card.id}`} className="mb-1 flex items-center text-xs font-medium text-foreground">
                      {label}
                      <Tooltip content={helperText} />
                    </label>
                    <input
                      type="text"
                      id={`lastFourDigits-${card.id}`}
                      name="lastFourDigits"
                      maxLength={maxLength}
                      pattern={pattern}
                      placeholder={placeholder}
                      className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-base tabular-nums text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                      onInput={(e) => {
                        const target = e.target as HTMLInputElement;
                        target.value = target.value.replace(/[^0-9]/g, '').slice(0, maxLength);
                      }}
                    />
                  </div>
                  <div>
                    <span className="mb-1 flex items-center text-xs font-medium text-foreground">
                      Opened
                      <Tooltip content="Used for anniversary benefits and annual fee reminders." />
                    </span>
                    <div className="flex gap-1.5">
                      <select
                        id={`openedMonth-${card.id}`}
                        name="openedMonth"
                        aria-label="Opened month"
                        className="min-h-11 w-1/2 rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-xs"
                        defaultValue=""
                      >
                        <option value="" disabled>Mo</option>
                        {months.map((month) => (
                          <option key={month.value} value={month.value}>{month.label.slice(0, 3)}</option>
                        ))}
                      </select>
                      <select
                        id={`openedYear-${card.id}`}
                        name="openedYear"
                        aria-label="Opened year"
                        className="min-h-11 w-1/2 rounded-lg border border-input bg-background px-2 text-base tabular-nums text-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-xs"
                        defaultValue=""
                      >
                        <option value="" disabled>Yr</option>
                        {years.map((year) => (
                          <option key={year} value={year}>{year}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-auto pt-4">
            <button
              type="submit"
              disabled={isPending}
              className="btn-primary min-h-10 w-full cursor-pointer"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              {isPending ? 'Adding...' : 'Add Card'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

export default function AddNewCardClient({
  initialCards,
}: {
  initialCards: CardWithBenefits[];
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [groupByIssuer, setGroupByIssuer] = useState(true);
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  const [bulkInput, setBulkInput] = useState('plat x2, gold, csr, aspire x3');
  const [bulkRows, setBulkRows] = useState<BulkReviewRow[]>([]);

  const searchResults = React.useMemo(
    () => filterCatalogCards(initialCards, searchTerm),
    [initialCards, searchTerm]
  );
  const filteredCards = React.useMemo(
    () => searchResults.map((result) => result.card),
    [searchResults]
  );
  const cardById = React.useMemo(
    () => new Map(initialCards.map((card) => [card.id, card])),
    [initialCards]
  );
  const bulkPayload = React.useMemo(() => {
    return JSON.stringify(
      bulkRows
        .filter((row) => row.cardId)
        .map((row) => ({
          predefinedCardId: row.cardId,
          owner: row.owner,
          nickname: row.nickname,
          lastFourDigits: row.lastFourDigits,
        }))
    );
  }, [bulkRows]);

  const parseBulkInput = () => {
    const parsed = parseBulkCardInput(bulkInput, initialCards);
    setBulkRows(
      parsed.map((item, index) => ({
        rowId: `${index}-${item.input}-${item.copyIndex}`,
        input: item.input,
        cardId: item.matchedCard?.id ?? '',
        owner: '',
        nickname: item.totalCopies > 1 ? `${item.input} ${item.copyIndex}` : '',
        lastFourDigits: '',
        candidates: item.candidates as CardWithBenefits[],
        error: item.error,
      }))
    );
  };

  const updateBulkRow = (rowId: string, updates: Partial<BulkReviewRow>) => {
    setBulkRows((rows) => rows.map((row) => (row.rowId === rowId ? { ...row, ...updates } : row)));
  };

  const groupedCards = React.useMemo(() => {
    if (!groupByIssuer) return { 'All Cards': filteredCards };
    const grouped = filteredCards.reduce((acc, card) => {
      if (!acc[card.issuer]) acc[card.issuer] = [];
      acc[card.issuer].push(card);
      return acc;
    }, {} as Record<string, CardWithBenefits[]>);

    return Object.keys(grouped)
      .sort()
      .reduce((acc, issuer) => {
        acc[issuer] = grouped[issuer];
        return acc;
      }, {} as Record<string, CardWithBenefits[]>);
  }, [filteredCards, groupByIssuer]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Select a Card to Add"
        description="Pick any supported card to create its recurring benefit checklist automatically."
      >
        <button
          type="button"
          onClick={() => setShowBulkAdd((open) => !open)}
          aria-expanded={showBulkAdd}
          className="btn-secondary min-h-10 cursor-pointer px-4"
        >
          {showBulkAdd ? 'Hide bulk add' : 'Bulk add wallet'}
        </button>
      </PageHeader>

      {showBulkAdd && (
        <div className="surface-card mb-6 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-foreground">Bulk add cards</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Paste shorthand like{' '}
                <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                  plat x2, gold, csr, aspire x3
                </code>
                , review matches, and confirm all at once.
              </p>
            </div>
            <button
              type="button"
              onClick={parseBulkInput}
              disabled={bulkInput.trim().length === 0}
              className="btn-brand min-h-10 shrink-0 cursor-pointer px-4"
            >
              Parse wallet
            </button>
          </div>
          <textarea
            value={bulkInput}
            onChange={(event) => setBulkInput(event.target.value)}
            rows={2}
            className="mt-3 w-full rounded-xl border border-input bg-background p-3.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
            placeholder="plat x2, gold, csr, aspire x3"
          />

          {bulkRows.length > 0 && (
            <form action={bulkAddCardsAction} className="mt-4 space-y-3" autoComplete="off">
              <input type="hidden" name="bulkCards" value={bulkPayload} />
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="grid grid-cols-12 gap-2 border-b border-border bg-secondary/60 px-3.5 py-2.5 text-xs font-medium text-muted-foreground">
                  <div className="col-span-12 sm:col-span-4">Matched card</div>
                  <div className="col-span-4 sm:col-span-2">Owner</div>
                  <div className="col-span-4 sm:col-span-3">Nickname</div>
                  <div className="col-span-4 sm:col-span-2">Last digits</div>
                  <div className="hidden sm:col-span-1 sm:block">Status</div>
                </div>
                <div className="divide-y divide-border">
                  {bulkRows.map((row) => {
                    const selectedCard = cardById.get(row.cardId);
                    const candidateOptions = row.candidates.length > 0 ? row.candidates : initialCards;
                    const maxLength = selectedCard && isAmexCard(selectedCard.issuer) ? 5 : 4;
                    const pattern = selectedCard && isAmexCard(selectedCard.issuer) ? '[0-9]{4,5}' : '[0-9]{4}';

                    return (
                      <div key={row.rowId} className="grid grid-cols-12 gap-2 px-3.5 py-3">
                        <div className="col-span-12 sm:col-span-4">
                          <label className="sr-only" htmlFor={`bulk-card-${row.rowId}`}>Matched card for {row.input}</label>
                          <select
                            id={`bulk-card-${row.rowId}`}
                            value={row.cardId}
                            onChange={(event) => updateBulkRow(row.rowId, { cardId: event.target.value, error: undefined })}
                            className="min-h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base text-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                            required
                          >
                            <option value="">Choose match for &ldquo;{row.input}&rdquo;</option>
                            {candidateOptions.map((card) => (
                              <option key={card.id} value={card.id}>{card.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="sr-only" htmlFor={`bulk-owner-${row.rowId}`}>Owner</label>
                          <input
                            id={`bulk-owner-${row.rowId}`}
                            value={row.owner}
                            onChange={(event) => updateBulkRow(row.rowId, { owner: event.target.value })}
                            maxLength={50}
                            placeholder="P1"
                            autoComplete="off"
                            className="min-h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-3">
                          <label className="sr-only" htmlFor={`bulk-nickname-${row.rowId}`}>Nickname</label>
                          <input
                            id={`bulk-nickname-${row.rowId}`}
                            value={row.nickname}
                            onChange={(event) => updateBulkRow(row.rowId, { nickname: event.target.value })}
                            maxLength={50}
                            placeholder="Travel, sock drawer..."
                            autoComplete="off"
                            className="min-h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <label className="sr-only" htmlFor={`bulk-digits-${row.rowId}`}>Last digits</label>
                          <input
                            id={`bulk-digits-${row.rowId}`}
                            value={row.lastFourDigits}
                            onChange={(event) =>
                              updateBulkRow(row.rowId, {
                                lastFourDigits: event.target.value.replace(/[^0-9]/g, '').slice(0, maxLength),
                              })
                            }
                            maxLength={maxLength}
                            pattern={pattern}
                            placeholder={maxLength === 5 ? '12345' : '1234'}
                            autoComplete="off"
                            className="min-h-11 w-full rounded-lg border border-input bg-background px-2.5 text-base tabular-nums text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-1 sm:flex sm:items-center">
                          {row.error ? (
                            <span className="inline-flex rounded-full bg-stamp-wash px-2 py-0.5 text-xs font-medium text-stamp">Review</span>
                          ) : (
                            <span className="inline-flex rounded-full bg-visa-wash px-2 py-0.5 text-xs font-medium text-visa">Ready</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs tabular-nums text-muted-foreground">
                  {bulkRows.filter((row) => row.cardId).length} card{bulkRows.filter((row) => row.cardId).length === 1 ? '' : 's'} ready.
                </p>
                <button
                  type="submit"
                  disabled={bulkRows.length === 0 || bulkRows.some((row) => !row.cardId)}
                  className="btn-brand min-h-10 cursor-pointer px-4"
                >
                  Add reviewed cards
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="surface-card mb-6 space-y-3 p-4 sm:p-5">
        <div className="relative">
          <MagnifyingGlassIcon
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Search by card name, issuer, benefits, or try 'amex', 'travel', 'dining', 'uber'..."
            className="min-h-11 w-full rounded-xl border border-input bg-background pl-10 pr-4 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {searchTerm ? (
            <p className="text-xs tabular-nums text-muted-foreground">
              Found {filteredCards.length} card{filteredCards.length !== 1 ? 's' : ''} matching &ldquo;{searchTerm}&rdquo;
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">Quick search:</span>
              {['amex', 'chase', 'travel', 'dining', 'uber', 'business'].map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setSearchTerm(example)}
                  className="cursor-pointer rounded-full border border-border bg-secondary/60 px-2.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/25 hover:bg-secondary"
                >
                  {example}
                </button>
              ))}
            </div>
          )}

          <label htmlFor="groupByIssuer" className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
            <input
              type="checkbox"
              id="groupByIssuer"
              checked={groupByIssuer}
              onChange={(e) => setGroupByIssuer(e.target.checked)}
              className="h-4 w-4 rounded-sm border-input accent-brand"
            />
            Group by issuer
          </label>
        </div>
      </div>

      <div className="space-y-8">
        {Object.entries(groupedCards).map(([issuer, cards]) => (
          <section key={issuer} className="space-y-4">
            {groupByIssuer && issuer !== 'All Cards' && (
              <div className="flex items-baseline justify-between border-b border-border pb-2">
                <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">{issuer}</h2>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {cards.length} {cards.length === 1 ? 'card' : 'cards'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {cards.map((card, index) => {
                const matchedFields = searchResults.find((result) => result.card.id === card.id)?.matchedFields || [];
                return (
                  <PredefinedCardForm
                    key={card.id}
                    card={card}
                    priority={index < 6}
                    matchedFields={matchedFields}
                  />
                );
              })}
            </div>
          </section>
        ))}

        {Object.keys(groupedCards).length === 0 && (
          <div className="surface-card py-12 text-center">
            <p className="text-sm font-medium text-foreground">No cards found matching &ldquo;{searchTerm}&rdquo;</p>
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="btn-secondary mt-3 min-h-9 cursor-pointer px-4 text-xs"
            >
              Clear search
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
