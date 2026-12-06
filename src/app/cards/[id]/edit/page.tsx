// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useState, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateCardAction } from './actions';
import { isAmexCard } from '@perks-reminder/core';
import { formatDateInput, getCardEventLabel } from '@perks-reminder/core';
import { Tooltip } from '@/components/ui/Tooltip';
import PageHeader from '@/components/ui/PageHeader';

type CardLifecycleStatus = 'ACTIVE' | 'CLOSED' | 'PRODUCT_CHANGED';
type CardEventType = 'ANNUAL_FEE' | 'RETENTION' | 'PRODUCT_CHANGE' | 'CLOSED' | 'SIGNUP_BONUS' | 'SPEND_DEADLINE' | 'NOTE';

interface CreditCardEvent {
  id: string;
  eventType: CardEventType | 'OPENED';
  eventDate: string | Date;
  description: string;
}

interface CreditCard {
  id: string;
  name: string;
  issuer: string;
  lastFourDigits: string | null;
  openedDate: Date | null;
  nickname: string | null;
  playerLabel?: string | null;
  lifecycleStatus: CardLifecycleStatus;
  closedDate: Date | string | null;
  annualFeeAmount: number | null;
  annualFeeDueDate: Date | string | null;
  signupBonusDeadline: Date | string | null;
  spendDeadline: Date | string | null;
  productChangedFrom: string | null;
  productChangedTo: string | null;
  lifecycleNotes: string | null;
  events: CreditCardEvent[];
}

const months = [
  { value: 1, label: 'January' }, { value: 2, label: 'February' }, { value: 3, label: 'March' },
  { value: 4, label: 'April' }, { value: 5, label: 'May' }, { value: 6, label: 'June' },
  { value: 7, label: 'July' }, { value: 8, label: 'August' }, { value: 9, label: 'September' },
  { value: 10, label: 'October' }, { value: 11, label: 'November' }, { value: 12, label: 'December' },
];

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 10 }, (_, i) => currentYear - i);

export default function EditCardPage({ params }: { params: Promise<{ id: string }> }) {
  const [card, setCard] = useState<CreditCard | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cardId, setCardId] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<CardLifecycleStatus>('ACTIVE');
  const [playerLabelInput, setPlayerLabelInput] = useState('');
  const router = useRouter();

  useEffect(() => {
    async function fetchCard() {
      try {
        const { id } = await params;
        setCardId(id);
        const response = await fetch(`/api/user-cards/${id}`);
        if (!response.ok) {
          if (response.status === 404) {
            throw new Error('Card not found');
          }
          throw new Error('Failed to fetch card');
        }
        const cardData = await response.json();
        setCard(cardData);
        setSelectedStatus(cardData.lifecycleStatus || 'ACTIVE');
        setPlayerLabelInput(cardData.playerLabel || '');
      } catch (error) {
        console.error('Error fetching card:', error);
        setError(error instanceof Error ? error.message : 'Failed to load card');
      } finally {
        setIsLoading(false);
      }
    }

    fetchCard();
  }, [params]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      try {
        const result = await updateCardAction(formData);
        if (result.success) {
          router.push('/cards');
          router.refresh();
        } else {
          setError(result.error || 'Failed to update card');
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to update card');
      }
    });
  };

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="tensegrity-panel p-8 text-center">
          <p className="text-sm text-muted-foreground">Loading card...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="tensegrity-panel px-4 py-10 text-center">
          <p className="text-sm text-stamp">Error: {error}</p>
          <button
            type="button"
            onClick={() => router.push('/cards')}
            className="tensegrity-btn-secondary mt-4 min-h-10 px-4"
          >
            Back to Cards
          </button>
        </div>
      </div>
    );
  }

  if (!card) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="tensegrity-panel px-4 py-10 text-center">
          <p className="text-sm text-muted-foreground">Card not found</p>
          <button
            type="button"
            onClick={() => router.push('/cards')}
            className="tensegrity-btn-secondary mt-4 min-h-10 px-4"
          >
            Back to Cards
          </button>
        </div>
      </div>
    );
  }

  const openedDate = card.openedDate ? new Date(card.openedDate) : null;
  const sortedEvents = [...(card.events || [])].sort((a, b) => {
    return new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime();
  });

  const isAmex = isAmexCard(card.issuer);
  const maxLength = isAmex ? 5 : 4;
  const pattern = isAmex ? "[0-9]{4,5}" : "[0-9]{4}";
  const placeholder = isAmex ? "12345" : "1234";
  const label = isAmex ? "Last 5 Digits" : "Last 4 Digits";
  const helperText = isAmex
    ? "Enter exactly 5 digits to enable AMEX sync; legacy 4-digit entries remain supported for display"
    : "Helps identify your specific card if you have multiple of the same type";

  const fieldInputClass =
    'block min-h-11 w-full rounded-[2px] border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 disabled:bg-muted disabled:text-muted-foreground sm:text-sm';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title={`Edit ${card.nickname || card.name}`}
        description={`${card.name} · ${card.issuer}`}
      >
        <button
          type="button"
          onClick={() => router.push('/cards')}
          className="tensegrity-btn-secondary min-h-10 px-4"
        >
          Back to cards
        </button>
      </PageHeader>

      <form onSubmit={handleSubmit}>
        <input type="hidden" name="cardId" value={cardId || ''} />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            <section className="tensegrity-panel p-5 sm:p-6">
              <h2 className="text-base font-semibold text-foreground">Identity</h2>
              <p className="mt-1 text-sm text-muted-foreground">Name and distinguish this physical card.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="playerLabel" className="mb-1.5 flex items-center text-sm font-medium text-foreground">
                    Cardholder <span className="ml-1 text-xs font-normal text-muted-foreground">(optional)</span>
                    <Tooltip content="Set P1, P2, or a household member name to filter credits per player" />
                  </label>
                  <div className="flex items-center gap-1.5">
                    {(['P1', 'P2'] as const).map((preset) => {
                      const selected = playerLabelInput.trim().toUpperCase() === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setPlayerLabelInput(selected ? '' : preset)}
                          className={`min-h-11 rounded-[2px] border px-3 font-mono text-xs font-semibold transition-colors ${
                            selected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-foreground hover:border-foreground/50 hover:bg-muted'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                    <input
                      id="playerLabel"
                      type="text"
                      name="playerLabel"
                      maxLength={32}
                      value={playerLabelInput}
                      onChange={(e) => setPlayerLabelInput(e.target.value)}
                      placeholder="P1, P2, Partner..."
                      className={`${fieldInputClass} min-w-0 flex-1`}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="nickname" className="mb-1.5 flex items-center text-sm font-medium text-foreground">
                    Nickname <span className="ml-1 text-xs font-normal text-muted-foreground">(optional)</span>
                    <Tooltip content="Give this card a nickname to easily identify it" />
                  </label>
                  <input
                    id="nickname"
                    type="text"
                    name="nickname"
                    maxLength={50}
                    placeholder="Work Card, Personal Travel..."
                    defaultValue={card.nickname || ''}
                    className={fieldInputClass}
                  />
                </div>

                <div>
                  <label htmlFor="lastFourDigits" className="mb-1.5 flex items-center text-sm font-medium text-foreground">
                    {label} <span className="ml-1 text-xs font-normal text-muted-foreground">(optional)</span>
                    <Tooltip content={helperText} />
                  </label>
                  <input
                    id="lastFourDigits"
                    type="text"
                    name="lastFourDigits"
                    maxLength={maxLength}
                    pattern={pattern}
                    placeholder={placeholder}
                    defaultValue={card.lastFourDigits || ''}
                    className={`${fieldInputClass} font-mono tabular-nums`}
                    onInput={(e) => {
                      const target = e.target as HTMLInputElement;
                      const cleaned = target.value.replace(/[^0-9]/g, '');
                      target.value = cleaned.slice(0, maxLength);
                    }}
                  />
                </div>

                <div>
                  <label className="mb-1.5 flex items-center text-sm font-medium text-foreground">
                    Anniversary Date <span className="ml-1 text-xs font-normal text-muted-foreground">(optional)</span>
                    <Tooltip content="The card anniversary date affects when annual benefits reset" />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      name="openedMonth"
                      aria-label="Anniversary month"
                      className={fieldInputClass}
                      defaultValue={openedDate ? openedDate.getUTCMonth() + 1 : ''}
                    >
                      <option value="">Month...</option>
                      {months.map((month) => (
                        <option key={month.value} value={month.value}>{month.label}</option>
                      ))}
                    </select>
                    <select
                      name="openedYear"
                      aria-label="Anniversary year"
                      className={`${fieldInputClass} font-mono tabular-nums`}
                      defaultValue={openedDate ? openedDate.getUTCFullYear() : ''}
                    >
                      <option value="">Year...</option>
                      {years.map((year) => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </section>

            <section className="tensegrity-panel p-5 sm:p-6">
              <h2 className="text-base font-semibold text-foreground">Lifecycle</h2>
              <p className="mt-1 text-sm text-muted-foreground">Track dates that affect renewals, bonuses, and product changes.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lifecycleStatus" className="mb-1.5 block text-sm font-medium text-foreground">Status</label>
                  <select
                    id="lifecycleStatus"
                    name="lifecycleStatus"
                    value={selectedStatus}
                    onChange={(event) => setSelectedStatus(event.target.value as CardLifecycleStatus)}
                    className={fieldInputClass}
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="CLOSED">Closed</option>
                    <option value="PRODUCT_CHANGED">Product changed</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="closedDate" className="mb-1.5 block text-sm font-medium text-foreground">Closed date</label>
                  <input
                    id="closedDate"
                    type="date"
                    name="closedDate"
                    defaultValue={formatDateInput(card.closedDate)}
                    disabled={selectedStatus !== 'CLOSED'}
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="annualFeeAmount" className="mb-1.5 block text-sm font-medium text-foreground">Annual fee amount</label>
                  <input
                    id="annualFeeAmount"
                    type="number"
                    name="annualFeeAmount"
                    min="0"
                    step="1"
                    defaultValue={card.annualFeeAmount ?? ''}
                    placeholder="550"
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="annualFeeDueDate" className="mb-1.5 block text-sm font-medium text-foreground">Next annual fee date</label>
                  <input
                    id="annualFeeDueDate"
                    type="date"
                    name="annualFeeDueDate"
                    defaultValue={formatDateInput(card.annualFeeDueDate)}
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="signupBonusDeadline" className="mb-1.5 block text-sm font-medium text-foreground">Sign-up bonus deadline</label>
                  <input
                    id="signupBonusDeadline"
                    type="date"
                    name="signupBonusDeadline"
                    defaultValue={formatDateInput(card.signupBonusDeadline)}
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="spendDeadline" className="mb-1.5 block text-sm font-medium text-foreground">Spend deadline</label>
                  <input
                    id="spendDeadline"
                    type="date"
                    name="spendDeadline"
                    defaultValue={formatDateInput(card.spendDeadline)}
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="productChangedFrom" className="mb-1.5 block text-sm font-medium text-foreground">Product changed from</label>
                  <input
                    id="productChangedFrom"
                    type="text"
                    name="productChangedFrom"
                    defaultValue={card.productChangedFrom || ''}
                    disabled={selectedStatus !== 'PRODUCT_CHANGED'}
                    placeholder="Original card"
                    className={fieldInputClass}
                  />
                </div>

                <div>
                  <label htmlFor="productChangedTo" className="mb-1.5 block text-sm font-medium text-foreground">Product changed to</label>
                  <input
                    id="productChangedTo"
                    type="text"
                    name="productChangedTo"
                    defaultValue={card.productChangedTo || ''}
                    disabled={selectedStatus !== 'PRODUCT_CHANGED'}
                    placeholder="New card"
                    className={fieldInputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="lifecycleNotes" className="mb-1.5 block text-sm font-medium text-foreground">Lifecycle notes</label>
                  <textarea
                    id="lifecycleNotes"
                    name="lifecycleNotes"
                    rows={3}
                    defaultValue={card.lifecycleNotes || ''}
                    placeholder="Retention offer, downgrade plan, authorized user notes..."
                    className="block w-full rounded-[2px] border border-input bg-background px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
                  />
                </div>
              </div>
            </section>

            <section className="tensegrity-panel p-5 sm:p-6">
              <h2 className="text-base font-semibold text-foreground">Timeline note</h2>
              <p className="mt-1 text-sm text-muted-foreground">Optional. Add a dated note when something important happens.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-[170px_160px_minmax(0,1fr)]">
                <div>
                  <label htmlFor="eventType" className="mb-1.5 block text-sm font-medium text-foreground">Type</label>
                  <select
                    id="eventType"
                    name="eventType"
                    className={fieldInputClass}
                    defaultValue="NOTE"
                  >
                    <option value="NOTE">Note</option>
                    <option value="RETENTION">Retention</option>
                    <option value="ANNUAL_FEE">Annual fee</option>
                    <option value="PRODUCT_CHANGE">Product change</option>
                    <option value="CLOSED">Closed</option>
                    <option value="SIGNUP_BONUS">Sign-up bonus</option>
                    <option value="SPEND_DEADLINE">Spend deadline</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="eventDate" className="mb-1.5 block text-sm font-medium text-foreground">Date</label>
                  <input
                    id="eventDate"
                    type="date"
                    name="eventDate"
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="eventDescription" className="mb-1.5 block text-sm font-medium text-foreground">Description</label>
                  <input
                    id="eventDescription"
                    type="text"
                    name="eventDescription"
                    placeholder="Called for retention offer, fee posted, bonus met..."
                    className={fieldInputClass}
                  />
                </div>
              </div>
            </section>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => router.push('/cards')}
                className="tensegrity-btn-secondary min-h-10 px-5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="tensegrity-btn-primary min-h-10 px-5"
              >
                {isPending ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>

          <aside className="tensegrity-panel h-fit p-5">
            <h2 className="text-base font-semibold text-foreground">Timeline</h2>
            <p className="mt-1 text-sm text-muted-foreground">A simple history for this card.</p>
            {sortedEvents.length === 0 ? (
              <p className="mt-4 rounded-[2px] border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">
                No lifecycle events yet.
              </p>
            ) : (
              <ol className="mt-4 divide-y divide-border">
                {sortedEvents.map((event) => (
                  <li key={event.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <span className="rounded-[2px] border border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground">
                        {getCardEventLabel(event.eventType)}
                      </span>
                      <time className="font-mono text-xs tabular-nums text-muted-foreground">
                        {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(event.eventDate))}
                      </time>
                    </div>
                    <p className="mt-2 text-sm text-foreground">{event.description}</p>
                  </li>
                ))}
              </ol>
            )}
          </aside>
        </div>
      </form>
    </div>
  );
}
