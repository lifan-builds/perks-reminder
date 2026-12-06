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

export default function AddCustomBenefitPage() {
  const [isPending, startTransition] = useTransition();
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedFrequency, setSelectedFrequency] = useState('MONTHLY');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    
    const formData = new FormData(e.currentTarget);
    
    startTransition(async () => {
      try {
        await createCustomBenefitAction(formData);
        // Redirect happens in the action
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
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Add Custom Benefit"
        description="Track your own recurring coupons, discounts, or subscriptions."
      >
        <Link href="/benefits" className="tensegrity-btn-secondary min-h-10 px-3.5 text-sm">
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          Back to Benefits
        </Link>
      </PageHeader>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-[2px] border border-stamp/40 bg-stamp-wash px-4 py-3 text-sm text-stamp"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="tensegrity-panel space-y-6 p-5 sm:p-6">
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
              className="min-h-11 w-full rounded-[2px] border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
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
                    onClick={() => setSelectedCategory(cat.value)}
                    className={`flex flex-col items-center rounded-[2px] border p-3 transition-colors ${
                      isSelected
                        ? 'border-foreground bg-accent text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:border-foreground/50 hover:text-foreground'
                    }`}
                  >
                    <CategoryIcon category={cat.value} className="mb-1.5 h-5 w-5" />
                    <span className="text-xs font-medium">{cat.label}</span>
                  </button>
                );
              })}
            </div>
            <input type="hidden" name="category" value={selectedCategory} required />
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
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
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
                  className="min-h-11 w-full rounded-[2px] border border-input bg-background pl-8 pr-4 font-mono text-base tabular-nums text-foreground placeholder:text-muted-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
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
                className="min-h-11 w-full rounded-[2px] border border-input bg-background px-3.5 font-mono text-base tabular-nums text-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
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
            <div className="divide-y divide-border overflow-hidden rounded-[2px] border border-border">
              {frequencies.map((freq) => {
                const isSelected = selectedFrequency === freq.value;
                return (
                  <label
                    key={freq.value}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                      isSelected ? 'bg-accent/70' : 'bg-background hover:bg-muted/40'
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
                      className={`tensegrity-node ${isSelected ? 'tensegrity-node-active' : ''}`}
                      aria-hidden="true"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse justify-end gap-2.5 sm:flex-row">
          <Link
            href="/benefits"
            className="tensegrity-btn-secondary min-h-10 px-5 text-center"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isPending || !selectedCategory}
            className="tensegrity-btn-primary min-h-10 px-5"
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

      <div className="mt-6 rounded-[2px] border border-border bg-card p-4">
        <h2 className="field-label mb-2">What are custom benefits?</h2>
        <p className="text-sm text-muted-foreground">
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
