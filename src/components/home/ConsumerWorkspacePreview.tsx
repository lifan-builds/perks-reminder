// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useId, useRef, useState } from 'react';
import {
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';

type PreviewScenarioId = 'expiring' | 'setup' | 'reconcile';

interface PreviewPerkRow {
  id: string;
  cardName: string;
  issuerTint: string;
  perkTitle: string;
  dueLabel: string;
  amountLabel: string;
  statusLabel: string;
  statusTone: 'claimed' | 'expiring' | 'matched' | 'open';
  tip: string;
}

interface PreviewScenario {
  id: PreviewScenarioId;
  tabLabel: string;
  userMessage: string;
  assistantLead: string;
  assistantPoints: readonly string[];
  claimedYtd: string;
  annualFees: string;
  netBalance: string;
  netAhead: boolean;
  statusPill: string;
  toolSummary: string;
  technicalTrace: string;
  rows: readonly PreviewPerkRow[];
}

const PREVIEW_SCENARIOS: readonly PreviewScenario[] = [
  {
    id: 'expiring',
    tabLabel: 'Monthly check-in',
    userMessage: 'What credit card perks expire soon, and can you remind me before the cutoff?',
    assistantLead:
      'You have 3 statement credits closing Dec 31 ($320 left). I exported calendar reminders 4–7 days before each cutoff so charges have time to post.',
    assistantPoints: [
      'Amex Platinum · $50 Saks Credit — use by Dec 24 for safe posting',
      'Amex Platinum · $120 Airline Fee left — United TravelBank or seat fees',
      'Sapphire Reserve · $150 Dining Credit remaining this cycle',
    ],
    claimedYtd: '$3,885',
    annualFees: '$3,530',
    netBalance: '+$355',
    netAhead: true,
    statusPill: 'Ahead of fees',
    toolSummary: 'get_wallet_summary + export_expiring_ics · 1-click undo ready',
    technicalTrace: `get_wallet_summary({ expiringWithinDays: 30 })
→ claimedYtd: 3885, annualFees: 3530, netRoi: +355, openExpiring: 3

export_expiring_ics({ windowDays: 30, bufferDays: 4 })
→ 3 VEVENT reminders saved (7-day buffer for slow-posting Saks credit)

undo_audit_entry({ auditId: "aud_9a41c2" })
→ { reverted: true, compensatingAuditId: "aud_9a41d8" }`,
    rows: [
      {
        id: 'saks',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Saks Fifth Avenue Credit',
        dueLabel: 'Due Dec 31',
        amountLabel: '$50 left',
        statusLabel: 'Reminder set',
        statusTone: 'expiring',
        tip: 'Shop directly at Saks.com or in store; allow up to 7 days before Dec 31 for the charge to post.',
      },
      {
        id: 'airline',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Airline Fee Credit',
        dueLabel: 'Due Dec 31',
        amountLabel: '$120 left',
        statusLabel: 'In progress',
        statusTone: 'open',
        tip: 'Select one qualifying airline in Amex benefits before purchasing seat selection or checked bags.',
      },
      {
        id: 'csr-dining',
        cardName: 'Sapphire Reserve',
        issuerTint: 'bg-[#1D3557]',
        perkTitle: 'Exclusive Tables Dining',
        dueLabel: 'Due Dec 31',
        amountLabel: '$150 left',
        statusLabel: 'Reminder set',
        statusTone: 'expiring',
        tip: 'Book through the Sapphire Reserve Exclusive Tables collection for automatic statement credit.',
      },
      {
        id: 'uber',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Monthly Uber Cash',
        dueLabel: 'Dec cycle',
        amountLabel: '$35 / $35',
        statusLabel: 'Claimed',
        statusTone: 'claimed',
        tip: 'Automatically deposits into your linked Uber account on the 1st of each month ($35 in December).',
      },
    ],
  },
  {
    id: 'setup',
    tabLabel: 'Set up wallet',
    userMessage:
      'Add my Amex Platinum (ending 10001), Chase Sapphire Reserve, Hilton Aspire, and Venture X. I already used the $300 travel credit on CSR and $200 flight credit on Aspire.',
    assistantLead:
      'Added 4 cards to your local ledger, created all active monthly, quarterly, and annual cycles, and logged the $500 you already claimed.',
    assistantPoints: [
      '4 cards matched from the 45-card catalog with exact reset dates',
      '$500 logged across CSR Travel Credit and Hilton Aspire Flight Credit',
      'Saved locally in ~/.perks-reminder/ledger.json — zero bank login needed',
    ],
    claimedYtd: '$500',
    annualFees: '$2,635',
    netBalance: '$2,135 to go',
    netAhead: false,
    statusPill: 'Wallet initialized',
    toolSummary: 'ingest_benefit_status · 1 atomic transaction · 1-click undo',
    technicalTrace: `ingest_benefit_status({
  cards: ["plat 10001", "csr", "aspire", "vx"],
  updates: [
    { card: "csr", benefit: "travel credit", amountUsed: 300 },
    { card: "aspire", benefit: "flight credit", amountUsed: 200 }
  ]
})
→ { cardsAdded: 4, benefitsUpdated: 2, auditId: "aud_28f01a" }`,
    rows: [
      {
        id: 'csr-travel',
        cardName: 'Sapphire Reserve',
        issuerTint: 'bg-[#1D3557]',
        perkTitle: 'Annual Travel Credit',
        dueLabel: 'Anniversary',
        amountLabel: '$300 / $300',
        statusLabel: 'Claimed',
        statusTone: 'claimed',
        tip: 'Automatically applies to your first $300 in travel purchases every cardmember year.',
      },
      {
        id: 'aspire-flight',
        cardName: 'Hilton Aspire',
        issuerTint: 'bg-[#1F5673]',
        perkTitle: 'Quarterly Flight Credit',
        dueLabel: 'Q4 cycle',
        amountLabel: '$200 / $200',
        statusLabel: 'Claimed',
        statusTone: 'claimed',
        tip: '$50 per calendar quarter on flights booked directly with airlines or through Amex Travel.',
      },
      {
        id: 'vx-travel',
        cardName: 'Venture X',
        issuerTint: 'bg-[#3D405B]',
        perkTitle: 'Capital One Travel Credit',
        dueLabel: 'Anniversary',
        amountLabel: '$300 left',
        statusLabel: 'Tracking',
        statusTone: 'open',
        tip: 'Apply directly at checkout in the Capital One Travel portal before your card anniversary.',
      },
      {
        id: 'plat-digital',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Digital Entertainment',
        dueLabel: 'Monthly',
        amountLabel: '$25 left',
        statusLabel: 'Tracking',
        statusTone: 'open',
        tip: 'Enroll once in Amex Offers & Benefits; covers eligible streaming and news subscriptions monthly.',
      },
    ],
  },
  {
    id: 'reconcile',
    tabLabel: 'Match statement',
    userMessage: 'Here are 3 credit lines from my monthly statement — log whatever matches.',
    assistantLead:
      'Matched 3 statement credits automatically and skipped 1 duplicate from last week. Your year-to-date net value is now +$355 ahead of annual fees.',
    assistantPoints: [
      'AMEX DIGITAL ENT CREDIT (-$25.00) → Amex Platinum Digital Entertainment',
      'SAKS FIFTH AVE CREDIT (-$50.00) → Amex Platinum Saks Credit',
      'HIL RESORT CREDIT (-$200.00) → Hilton Aspire Resort Credit',
    ],
    claimedYtd: '$3,885',
    annualFees: '$3,530',
    netBalance: '+$355',
    netAhead: true,
    statusPill: '3 credits matched',
    toolSummary: 'reconcile_statement_lines · SHA-256 deduplicated · 1-click undo',
    technicalTrace: `reconcile_statement_lines({
  lines: [
    "2026-12-02 AMEX DIGITAL ENT CREDIT -25.00",
    "2026-12-03 SAKS FIFTH AVE CREDIT -50.00",
    "2026-12-04 HIL RESORT CREDIT -200.00"
  ]
})
→ { applied: 3, skippedDuplicates: 1, auditId: "aud_7c09e4" }`,
    rows: [
      {
        id: 'rec-saks',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Saks Fifth Avenue Credit',
        dueLabel: 'Dec 3',
        amountLabel: '$50 / $50',
        statusLabel: 'Matched',
        statusTone: 'matched',
        tip: 'Fingerprinted with SHA-256 so re-pasting the same statement never double-counts.',
      },
      {
        id: 'rec-digital',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Digital Entertainment',
        dueLabel: 'Dec 2',
        amountLabel: '$25 / $25',
        statusLabel: 'Matched',
        statusTone: 'matched',
        tip: 'Automatically matched across 44 statement merchant families without linking bank credentials.',
      },
      {
        id: 'rec-resort',
        cardName: 'Hilton Aspire',
        issuerTint: 'bg-[#1F5673]',
        perkTitle: 'Semi-Annual Resort Credit',
        dueLabel: 'Dec 4',
        amountLabel: '$200 / $200',
        statusLabel: 'Matched',
        statusTone: 'matched',
        tip: 'Applies at participating Hilton Resorts; resets every January 1 and July 1.',
      },
      {
        id: 'rec-airline',
        cardName: 'Amex Platinum',
        issuerTint: 'bg-[#2C4A7C]',
        perkTitle: 'Airline Fee Credit',
        dueLabel: 'Due Dec 31',
        amountLabel: '$120 left',
        statusLabel: 'Open',
        statusTone: 'open',
        tip: 'Still open for December — ask your agent to export a reminder before Dec 24.',
      },
    ],
  },
];

function statusPillClasses(tone: PreviewPerkRow['statusTone']): string {
  switch (tone) {
    case 'claimed':
      return 'bg-visa-wash text-visa';
    case 'matched':
      return 'bg-brand-wash text-brand-text';
    case 'expiring':
      return 'bg-foil-wash text-foil';
    default:
      return 'bg-secondary text-muted-foreground';
  }
}

export default function ConsumerWorkspacePreview() {
  const [activeId, setActiveId] = useState<PreviewScenarioId>('expiring');
  const [selectedRowId, setSelectedRowId] = useState<string>('saks');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const idPrefix = useId();

  const scenario =
    PREVIEW_SCENARIOS.find((item) => item.id === activeId) ?? PREVIEW_SCENARIOS[0];
  const activeRow =
    scenario.rows.find((row) => row.id === selectedRowId) ?? scenario.rows[0];

  const handleSelectScenario = (id: PreviewScenarioId) => {
    setActiveId(id);
    const nextScenario = PREVIEW_SCENARIOS.find((item) => item.id === id);
    if (nextScenario?.rows[0]) {
      setSelectedRowId(nextScenario.rows[0].id);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = PREVIEW_SCENARIOS.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      handleSelectScenario(PREVIEW_SCENARIOS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="mx-auto mt-8 max-w-5xl">
      {/* Subtle flat Notion/Apple outer frame */}
      <div className="rounded-[20px] border border-border bg-secondary/75 p-2 sm:p-3">
        <div className="overflow-hidden rounded-[14px] border border-border bg-card">
          {/* Clean segmented switcher bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border px-3.5 py-3 sm:px-5">
            <div
              role="tablist"
              aria-label="Interactive product scenarios"
              className="grid w-full grid-cols-3 items-center gap-1 rounded-xl bg-secondary p-1 sm:inline-flex sm:w-auto"
            >
              {PREVIEW_SCENARIOS.map((item, index) => {
                const selected = item.id === scenario.id;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`${idPrefix}-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${idPrefix}-panel-${item.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => handleSelectScenario(item.id)}
                    onKeyDown={(e) => handleKeyDown(e, index)}
                    className={`cursor-pointer rounded-lg px-2 py-1.5 text-center text-[11px] font-medium whitespace-nowrap transition-colors sm:px-3 sm:text-[0.8125rem] ${
                      selected
                        ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {item.tabLabel}
                  </button>
                );
              })}
            </div>

            <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Example wallet · Synthetic
            </span>
          </div>

          {/* Two-column workspace interior */}
          <div
            id={`${idPrefix}-panel-${scenario.id}`}
            role="tabpanel"
            aria-labelledby={`${idPrefix}-tab-${scenario.id}`}
            className="grid grid-cols-1 divide-y divide-border lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)] lg:divide-x lg:divide-y-0"
          >
            {/* Left pane: Natural conversation with your AI */}
            <div className="flex flex-col justify-between p-5 sm:p-6">
              <div className="space-y-4">
                <div className="flex justify-end">
                  <div className="max-w-[92%] rounded-2xl rounded-br-md bg-secondary px-4 py-3 text-sm leading-6 text-foreground">
                    {scenario.userMessage}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <span
                    className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-wash text-brand-text"
                    aria-hidden="true"
                  >
                    <SparklesIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-3">
                    <p className="text-sm leading-6 text-foreground">{scenario.assistantLead}</p>
                    <ul className="space-y-1.5">
                      {scenario.assistantPoints.map((point) => (
                        <li
                          key={point}
                          className="flex items-start gap-2 text-[0.8125rem] leading-5 text-muted-foreground"
                        >
                          <CheckCircleIcon
                            className="mt-0.5 h-4 w-4 shrink-0 text-visa"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Quiet disclosure for technical inspection */}
              <details className="mt-5 rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5 text-xs">
                <summary className="cursor-pointer select-none font-medium text-muted-foreground transition-colors hover:text-foreground">
                  {scenario.toolSummary}
                </summary>
                <pre className="mt-2.5 overflow-x-auto whitespace-pre-wrap border-t border-border pt-2.5 font-mono text-[0.75rem] leading-5 text-foreground">
                  {scenario.technicalTrace}
                </pre>
              </details>
            </div>

            {/* Right pane: Flat Notion/Apple Perks Ledger */}
            <div className="flex flex-col justify-between p-5 sm:p-6">
              <div>
                {/* Clean 3-stat horizontal summary strip */}
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-secondary/70 p-3 sm:p-3.5">
                  <div>
                    <div className="text-xs text-muted-foreground">Claimed YTD</div>
                    <div className="mt-0.5 text-lg font-semibold tracking-tight text-visa tabular-nums sm:text-xl">
                      {scenario.claimedYtd}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Annual fees</div>
                    <div className="mt-0.5 text-lg font-semibold tracking-tight text-foreground tabular-nums sm:text-xl">
                      {scenario.annualFees}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Net balance</div>
                    <div
                      className={`mt-0.5 text-lg font-semibold tracking-tight tabular-nums sm:text-xl ${
                        scenario.netAhead ? 'text-visa' : 'text-foreground'
                      }`}
                    >
                      {scenario.netBalance}
                    </div>
                  </div>
                </div>

                {/* Clean flat Notion-style perk rows */}
                <div className="mt-4 divide-y divide-border/80 rounded-xl border border-border">
                  {scenario.rows.map((row) => {
                    const isSelected = activeRow.id === row.id;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedRowId(row.id)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors first:rounded-t-xl last:rounded-b-xl ${
                          isSelected ? 'bg-secondary/65' : 'bg-card hover:bg-secondary/35'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${row.issuerTint}`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-foreground">
                              {row.perkTitle}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="truncate">{row.cardName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">{row.dueLabel}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="text-xs font-medium text-foreground tabular-nums sm:text-sm">
                            {row.amountLabel}
                          </span>
                          <span
                            className={`hidden rounded-full px-2.5 py-0.5 text-xs font-medium sm:inline-flex ${statusPillClasses(row.statusTone)}`}
                          >
                            {row.statusLabel}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Helpful 1-line guide note for selected row */}
              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-secondary/55 px-3.5 py-2.5 text-xs leading-5 text-muted-foreground">
                {activeRow.statusTone === 'expiring' ? (
                  <ClockIcon className="mt-0.5 h-4 w-4 shrink-0 text-foil" aria-hidden="true" />
                ) : (
                  <CalendarDaysIcon
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                    aria-hidden="true"
                  />
                )}
                <span>
                  <strong className="font-medium text-foreground">{activeRow.perkTitle}:</strong>{' '}
                  {activeRow.tip}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
