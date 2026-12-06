// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useId, useState } from 'react';

type ScenarioId = 'onboarding' | 'reconcile' | 'ics-undo';

interface TraceScenario {
  id: ScenarioId;
  title: string;
  toolBadges: readonly string[];
  summary: string;
  userPrompt: string;
  toolCallName: string;
  toolCallJson: string;
  receiptTitle: string;
  receiptJson: string;
  auditNote: string;
}

const TRACE_SCENARIOS: readonly TraceScenario[] = [
  {
    id: 'onboarding',
    title: 'One-call wallet onboarding',
    toolBadges: ['ingest_benefit_status'],
    summary:
      'Turns free-form wallet notes into matched cards, active cycles, tracking modes, and an atomic undoable receipt.',
    userPrompt:
      '"I carry two Amex Plats (10001 P1, 20002 P2), a Sapphire Reserve, and a Hilton Aspire. Auto-claim Uber Cash on both Plats, mark Saks H2 used on 10001, and ignore Equinox."',
    toolCallName: 'ingest_benefit_status',
    toolCallJson: `{
  "cards": [
    {
      "card": "Amex Platinum",
      "lastFourDigits": "10001",
      "playerLabel": "P1",
      "benefits": [
        {
          "benefit": "Monthly Uber Cash",
          "trackingMode": "AUTO_CLAIM"
        },
        {
          "benefit": "Saks (Jul-Dec)",
          "status": "completed",
          "usedAmount": 50
        },
        {
          "benefit": "Equinox",
          "trackingMode": "IGNORE"
        }
      ]
    },
    {
      "card": "Amex Platinum",
      "lastFourDigits": "20002",
      "playerLabel": "P2"
    },
    { "card": "csr", "playerLabel": "P1" },
    { "card": "aspire", "playerLabel": "P1" }
  ],
  "createMissingCards": true,
  "idempotencyKey": "onboarding-2026-12-05"
}`,
    receiptTitle: 'Structured receipt · single atomic auditId',
    receiptJson: `{
  "applied": true,
  "auditId": "aud_01JE8K9W4M2X7R1V",
  "revision": 1,
  "cardsCreated": 4,
  "benefitsUpdated": 1,
  "trackingModesUpdated": 2,
  "needsDisambiguation": [],
  "walletTotals": {
    "annualFeesUsd": 3135,
    "claimedUsd": 65,
    "remainingUsd": 4125
  }
}`,
    auditNote:
      'Zero duplicate cards on retry via idempotencyKey; say "undo" to revert all 4 cards and updates in one call.',
  },
  {
    id: 'reconcile',
    title: 'Statement & screenshot reconciliation',
    toolBadges: ['reconcile_statement_lines'],
    summary:
      'Matches pasted CSV rows or extracted statement credits against open perks and deduplicates replays with SHA-256 fingerprints.',
    userPrompt:
      '"Reconcile these statement credits from my December portal export: -50.00 AMEX SAKS CREDIT (10001), -100.00 AMEX RESY CREDIT (10001), -200.00 HILTON RESORT CREDIT."',
    toolCallName: 'reconcile_statement_lines',
    toolCallJson: `{
  "mode": "apply",
  "lines": [
    {
      "postedDate": "2026-12-03",
      "description": "AMEX SAKS FIFTH AVE CREDIT",
      "amount": 50,
      "cardDigitsHint": "10001"
    },
    {
      "postedDate": "2026-12-04",
      "description": "AMEX RESY DINING CREDIT",
      "amount": 100,
      "cardDigitsHint": "10001"
    },
    {
      "postedDate": "2026-12-04",
      "description": "AMEX HILTON RESORT CREDIT",
      "amount": 200,
      "cardProductHint": "Hilton Aspire"
    }
  ],
  "idempotencyKey": "stmt-2026-12-05"
}`,
    receiptTitle: 'Fingerprinted ledger settlement',
    receiptJson: `{
  "auditId": "aud_01JE8M2N8Q5P9K3B",
  "revision": 2,
  "applied": [
    {
      "benefit": "Resy Q4",
      "amount": 100,
      "lineFingerprint": "sha256:9f4b...c21e"
    },
    {
      "benefit": "Hilton Resort H2",
      "amount": 200,
      "lineFingerprint": "sha256:3a81...7d04"
    }
  ],
  "alreadyClaimedBenefits": [
    {
      "benefit": "Saks (Jul-Dec)",
      "reason": "ALREADY_COMPLETED"
    }
  ],
  "ambiguousCredits": []
}`,
    auditNote:
      'Saks was already marked used so it is skipped safely; re-pasting the same CSV never double-counts.',
  },
  {
    id: 'ics-undo',
    title: 'Expiring .ics export & 1-call undo',
    toolBadges: ['export_expiring_ics', 'undo_audit_entry'],
    summary:
      'Exports safe-by charge calendar events with slow-posting buffers, and reverses any batch mutation with a compensating audit row.',
    userPrompt:
      '"Export calendar reminders for credits closing before year-end, and actually undo that last statement reconciliation so I can inspect the preview first."',
    toolCallName: 'export_expiring_ics → undo_audit_entry',
    toolCallJson: `// 1. Export safe-by charge reminders (7-day slow-posting floor)
export_expiring_ics({
  "horizonDays": 31,
  "baseBufferDays": 4
})

// 2. Revert prior batch cleanly by auditId
undo_audit_entry({
  "auditId": "aud_01JE8M2N8Q5P9K3B"
})`,
    receiptTitle: 'RFC 5545 calendar + compensating audit receipt',
    receiptJson: `{
  "ics": [
    "BEGIN:VCALENDAR",
    "SUMMARY:Safe-by: Plat FHR H2 ($300)",
    "DTSTART;VALUE=DATE:20261224",
    "BEGIN:VALARM",
    "TRIGGER:-PT15H",
    "END:VALARM"
  ],
  "eventCount": 4,
  "undo": {
    "undoneAuditId": "aud_01JE8M2N8Q5P9K3B",
    "compensatingAuditId": "aud_01JE8M9T1C4V6W8Z",
    "revision": 3,
    "restoredClaimedUsd": 65
  }
}`,
    auditNote:
      'Slow-posting airline, retail, and prepaid hotel credits automatically enforce a 7-day buffer before Dec 31.',
  },
];

export default function AgentSessionTrace() {
  const [activeId, setActiveId] = useState<ScenarioId>('onboarding');
  const idPrefix = useId();
  const active =
    TRACE_SCENARIOS.find((scenario) => scenario.id === activeId) ?? TRACE_SCENARIOS[0];

  return (
    <section id="trace" className="scroll-mt-20 border-b border-border py-12 sm:py-16">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl leading-tight tracking-tight text-foreground sm:text-3xl">
            Inspect an agent session trace
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Illustrative synthetic wallet walkthrough showing how your agent handles the
            conversation while every write executes through deterministic MCP and Skill contracts
            with a single undoable{' '}
            <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              auditId
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-border bg-card px-2 py-0.5 text-[0.6875rem] font-semibold tracking-wider text-foreground uppercase">
            <span className="tensegrity-node" aria-hidden="true" />
            SAMPLE WALLET · SYNTHETIC
          </span>
          <span aria-hidden="true">·</span>
          <span>{active.toolBadges.join(' · ')}</span>
        </div>
      </div>

      {/* Scenario switcher bar */}
      <div
        role="tablist"
        aria-label="Agent session trace scenarios"
        className="mt-6 grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-3"
      >
        {TRACE_SCENARIOS.map((scenario) => {
          const selected = scenario.id === active.id;
          return (
            <button
              key={scenario.id}
              id={`${idPrefix}-tab-${scenario.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${scenario.id}`}
              onClick={() => setActiveId(scenario.id)}
              className={`relative flex cursor-pointer flex-col items-start gap-1.5 p-4 text-left transition-colors ${
                selected
                  ? 'bg-card text-foreground'
                  : 'bg-background/75 text-muted-foreground hover:bg-card/70 hover:text-foreground'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <span
                    className={`tensegrity-node ${selected ? 'tensegrity-node-active' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{scenario.title}</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-4">
                {scenario.toolBadges.map((toolName) => (
                  <span
                    key={toolName}
                    className={`font-mono text-[0.7rem] ${
                      selected ? 'font-semibold text-stamp-text' : 'text-muted-foreground'
                    }`}
                  >
                    {toolName}
                  </span>
                ))}
              </div>
              {selected && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-stamp"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 3-stage hairline trace ledger */}
      <div
        id={`${idPrefix}-panel-${active.id}`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-${active.id}`}
        className="mt-px grid grid-cols-1 gap-px border-x border-b border-border bg-border lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.14fr)_minmax(0,1.04fr)]"
      >
        {/* Stage 1: User Prompt */}
        <div className="flex flex-col justify-between bg-card p-5">
          <div>
            <div className="flex items-center justify-between border-b border-hairline pb-2">
              <span className="field-label">User Prompt</span>
              <span className="font-mono text-[0.6875rem] text-muted-foreground">FREE-FORM</span>
            </div>
            <p className="mt-3.5 text-sm leading-6 text-foreground">{active.userPrompt}</p>
          </div>
          <p className="mt-5 border-t border-hairline pt-3 text-xs leading-5 text-muted-foreground">
            {active.summary}
          </p>
        </div>

        {/* Stage 2: MCP Tool Call */}
        <div className="flex flex-col bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
            <span className="field-label">MCP Tool Call</span>
            <code className="font-mono text-[0.72rem] font-semibold text-stamp-text">
              {active.toolCallName}
            </code>
          </div>
          <pre className="mt-3.5 overflow-x-auto whitespace-pre font-mono text-[0.75rem] leading-[1.58] text-foreground">
            {active.toolCallJson}
          </pre>
        </div>

        {/* Stage 3: Structured Receipt */}
        <div className="flex flex-col justify-between bg-card p-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
              <span className="field-label">Structured Receipt</span>
              <span className="font-mono text-[0.6875rem] text-visa">OK · JSON</span>
            </div>
            <p className="mt-2.5 font-mono text-[0.72rem] text-muted-foreground">
              {active.receiptTitle}
            </p>
            <pre className="mt-2 overflow-x-auto whitespace-pre font-mono text-[0.75rem] leading-[1.58] text-foreground">
              {active.receiptJson}
            </pre>
          </div>
          <p className="mt-4 border-t border-hairline pt-3 text-xs leading-5 text-muted-foreground">
            {active.auditNote}
          </p>
        </div>
      </div>
    </section>
  );
}
