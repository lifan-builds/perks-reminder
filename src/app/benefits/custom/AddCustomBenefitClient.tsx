// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import CategoryIcon from '@/components/ui/CategoryIcon';
import PageHeader from '@/components/ui/PageHeader';
import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, PlusIcon } from '@heroicons/react/24/outline';
import { createCustomBenefitAction } from '../actions';

const categories = [
  { value: 'Travel', label: 'Travel' },
  { value: 'Dining', label: 'Dining' },
  { value: 'Shopping', label: 'Shopping' },
  { value: 'Entertainment', label: 'Entertainment' },
  { value: 'Transportation', label: 'Transportation' },
  { value: 'Other', label: 'Other' },
];

const frequencies = [
  { value: 'WEEKLY', label: 'Weekly', description: 'Resets every week' },
  { value: 'MONTHLY', label: 'Monthly', description: 'Resets every month' },
  { value: 'QUARTERLY', label: 'Quarterly', description: 'Resets every 3 months' },
  { value: 'YEARLY', label: 'Yearly', description: 'Resets every year' },
  { value: 'ONE_TIME', label: 'One-Time', description: 'Does not repeat' },
];

export default function AddCustomBenefitClient() {
  const [isPending, startTransition] = useTransition();
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedFrequency, setSelectedFrequency] = useState('MONTHLY');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedCategory) {
      setError('Please choose a category for this benefit.');
      return;
    }
    setError(null);

    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      try {
        await createCustomBenefitAction(formData);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create benefit');
      }
    });
  };

  const getDefaultStartDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  };

  return (
    <div className="mx-auto w-full max-w-2xl py-6">
      <PageHeader
        title="Add Custom Benefit"
        description="Track your own recurring coupons, discounts, or subscriptions."
      >
        <Link href="/benefits" className="btn-secondary min-h-10 px-3.5 text-sm">
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          Back to Benefits
        </Link>
      </PageHeader>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-stamp/30 bg-stamp-wash px-4 py-3 text-sm text-stamp-text"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="surface-card space-y-6 p-5 sm:p-6">
          <div>
            <label
              htmlFor="description"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Benefit Name *
            </label>
            <input
              type="text"
              id="description"
              name="description"
              required
              maxLength={200}
              placeholder="e.g., Walmart+ Monthly Delivery Credit, Starbucks Stars Reward"
              className="min-h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Enter a descriptive name for your benefit.
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground">
              Category *
            </label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedCategory(cat.value);
                      if (error === 'Please choose a category for this benefit.') {
                        setError(null);
                      }
                    }}
                    className={`flex cursor-pointer flex-col items-center rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-brand bg-brand-wash text-brand-text'
                        : 'border-border bg-card text-muted-foreground hover:border-foreground/25 hover:bg-secondary/50 hover:text-foreground'
                    }`}
                  >
                    <CategoryIcon category={cat.value} className="mb-1.5 h-5 w-5" />
                    <span className="text-xs font-medium">{cat.label}</span>
                  </button>
                );
              })}
            </div>
            <input type="hidden" name="category" value={selectedCategory} />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="maxAmount"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Value ($) *
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  $
                </span>
                <input
                  type="number"
                  id="maxAmount"
                  name="maxAmount"
                  required
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="min-h-11 w-full rounded-lg border border-input bg-background pl-8 pr-4 text-base tabular-nums text-foreground placeholder:text-muted-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                The value of this benefit per cycle.
              </p>
            </div>

            <div>
              <label
                htmlFor="startDate"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Start Date
              </label>
              <input
                type="date"
                id="startDate"
                name="startDate"
                defaultValue={getDefaultStartDate()}
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3.5 text-base tabular-nums text-foreground transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:text-sm"
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                When this cycle starts (defaults to today).
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground">
              Frequency *
            </label>
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {frequencies.map((freq) => {
                const isSelected = selectedFrequency === freq.value;
                return (
                  <label
                    key={freq.value}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors ${
                      isSelected ? 'bg-brand-wash/45' : 'bg-card hover:bg-secondary/45'
                    }`}
                  >
                    <input
                      type="radio"
                      name="frequency"
                      value={freq.value}
                      checked={isSelected}
                      onChange={(e) => setSelectedFrequency(e.target.value)}
                      className="sr-only"
                    />
                    <div className="min-w-0 flex-1 text-sm">
                      <span className="font-semibold text-foreground">{freq.label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">— {freq.description}</span>
                    </div>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isSelected ? 'border-brand bg-brand' : 'border-input bg-background'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse justify-end gap-2.5 sm:flex-row">
          <Link
            href="/benefits"
            className="btn-secondary min-h-10 px-5 text-center"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isPending}
            className="btn-brand min-h-10 cursor-pointer px-5"
          >
            {isPending ? (
              'Creating...'
            ) : (
              <>
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
                Add Benefit
              </>
            )}
          </button>
        </div>
      </form>

      <div className="surface-subtle mt-6 p-5">
        <h2 className="text-xs font-semibold text-foreground">What are custom benefits?</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Custom benefits let you track recurring discounts, coupons, or subscriptions that aren&apos;t
          tied to a specific credit card:
        </p>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>• Weekly store coupons or loyalty rewards</li>
          <li>• Monthly subscription perks (Walmart+, Amazon Prime benefits)</li>
          <li>• Quarterly membership discounts</li>
          <li>• Annual renewal bonuses</li>
        </ul>
      </div>
    </div>
  );
}
