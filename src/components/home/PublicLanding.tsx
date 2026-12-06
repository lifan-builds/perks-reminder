// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import {
  benefitUsageWays,
  getDefaultCatalogIndex,
  inferBenefitUsageWaySlug,
  STATIC_CATALOG_UPDATED_AT,
} from '@perks-reminder/core';
import SignedInHomeRefresh from '@/components/home/SignedInHomeRefresh';
import WebMcpCatalogBridge from '@/components/home/WebMcpCatalogBridge';
import HumanAgentToggleShell from '@/components/home/HumanAgentToggleShell';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
import TensegrityHeroColumn from '@/components/home/TensegrityHeroColumn';
import AgentSessionTrace from '@/components/home/AgentSessionTrace';
import ToolContractSection, {
  type StaticCatalogPreviewCard,
} from '@/components/home/ToolContractSection';

const CATALOG_INDEX = getDefaultCatalogIndex();
const CARD_COUNT = CATALOG_INDEX.cards.length;
const BENEFIT_COUNT = CATALOG_INDEX.cards.reduce((sum, card) => sum + card.benefits.length, 0);
const USAGE_GUIDE_COUNT = benefitUsageWays.length;

const USAGE_WAY_TITLE_BY_SLUG = new Map<string, string>(
  benefitUsageWays.map((way) => [way.slug, way.title]),
);

const STATIC_CATALOG_PREVIEW: readonly StaticCatalogPreviewCard[] = [...CATALOG_INDEX.cards]
  .sort((a, b) => a.issuer.localeCompare(b.issuer) || a.name.localeCompare(b.name))
  .map((card) => ({
    catalogKey: card.catalogKey,
    name: card.name,
    issuer: card.issuer,
    annualFee: card.annualFee,
    benefits: card.benefits.map((benefit) => {
      const slug = inferBenefitUsageWaySlug({
        category: benefit.category,
        description: benefit.description,
        cardName: card.name,
      });
      return {
        catalogKey: benefit.catalogKey,
        description: benefit.description,
        category: benefit.category,
        maxAmount: benefit.maxAmount,
        frequency: benefit.frequency,
        usageGuideTitle: USAGE_WAY_TITLE_BY_SLUG.get(slug) ?? null,
      };
    }),
  }));

const FALLBACK_ONBOARDING_MARKDOWN = `# Perks Reminder — Agent Onboarding Runbook

Read https://www.perks-reminder.com/onboarding.md and run \`npx -y perks-reminder mcp\`.
`;

let cachedOnboardingMarkdown: string | null = null;

function readStaticOnboardingMarkdown(): string {
  if (cachedOnboardingMarkdown !== null) {
    return cachedOnboardingMarkdown;
  }
  try {
    cachedOnboardingMarkdown = readFileSync(
      path.join(process.cwd(), 'public', 'onboarding.md'),
      'utf8',
    );
    return cachedOnboardingMarkdown;
  } catch {
    return FALLBACK_ONBOARDING_MARKDOWN;
  }
}

const TRUST_BOUNDARY_ROWS = [
  {
    title: 'Zero bank logins or Plaid',
    spec: 'NO CREDENTIAL AGGREGATORS',
    detail:
      'Manual credit-card spreadsheets get abandoned and handing bank logins or Plaid tokens to third-party apps is a non-starter. Store only optional last 4–5 digits to distinguish duplicate cards across P1/P2 wallets.',
  },
  {
    title: 'Browser-approved /auth/cli PATs',
    spec: 'DEVICE-CODE · 0o600 TOKEN',
    detail:
      'Agents never handle your account password. Sign-in and new-account sign-up happen in your browser at /auth/cli, issuing a scoped Personal Access Token revocable in one click at /settings/agents.',
  },
  {
    title: 'Atomic runAtomicBatch + 1-call undo_audit_entry',
    spec: 'CAS REVISION · FULL SNAPSHOT',
    detail:
      'Bulk wallet onboarding and statement reconciliation execute atomically with optimistic concurrency checks, idempotency keys, and full pre-image snapshots for instant single-call rollback.',
  },
] as const;

export default function PublicLanding() {
  const onboardingMarkdown = readStaticOnboardingMarkdown();

  return (
    <div className="w-full pb-12">
      <SignedInHomeRefresh />
      <WebMcpCatalogBridge />

      <HumanAgentToggleShell onboardingMarkdown={onboardingMarkdown}>
        {/* First Viewport: Asymmetric Two-Column Tensegrity Stage */}
        <section className="border-b border-border py-7 sm:py-9 lg:py-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:items-stretch lg:gap-10">
            {/* Left Column: Direct display headline + value line + 10-second executable handoff */}
            <div className="flex flex-col justify-between">
              <div>
                <h1 className="font-display text-[2.25rem] leading-[1.03] font-bold tracking-[-0.025em] text-foreground uppercase sm:text-[3.125rem] lg:text-[3.375rem]">
                  BALANCE EVERY CARD FEE WITH YOUR AGENT.
                </h1>

                <p className="mt-4 max-w-[62ch] text-base leading-7 text-muted-foreground">
                  The persistent benefit memory and context layer for your personal AI agent. Manual
                  trackers get abandoned and linking bank logins is a non-starter—give your agent
                  deterministic rules, reset clocks, and memory across{' '}
                  <span className="font-semibold text-foreground tabular-nums">
                    {CARD_COUNT} cards
                  </span>
                  ,{' '}
                  <span className="font-semibold text-foreground tabular-nums">
                    {BENEFIT_COUNT} statement credits
                  </span>
                  , and{' '}
                  <span className="font-semibold text-foreground tabular-nums">
                    {USAGE_GUIDE_COUNT} usage guides
                  </span>{' '}
                  via MCP and Skills, stored locally in{' '}
                  <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-[0.8125rem] text-foreground">
                    ledger.json
                  </code>{' '}
                  or synced with Web.
                </p>
              </div>

              <div className="mt-6">
                <AgentOnboardingCard showAuthActions />
              </div>
            </div>

            {/* Right Column: Interactive SVG Tensegrity Force Column */}
            <div className="flex min-w-0 flex-col">
              <TensegrityHeroColumn />
            </div>
          </div>
        </section>

        {/* Section 1: 3-Scenario Real Agent Trace */}
        <AgentSessionTrace />

        {/* Section 2: 14-Tool MCP Contract + Interactive Static Catalog Lookup */}
        <ToolContractSection
          catalogCards={STATIC_CATALOG_PREVIEW}
          cardCount={CARD_COUNT}
          benefitCount={BENEFIT_COUNT}
          usageGuideCount={USAGE_GUIDE_COUNT}
          catalogVersion={STATIC_CATALOG_UPDATED_AT}
        />

        {/* Section 3: Local vs. Web Architectural Comparison + Trust Boundary Spec */}
        <section id="modes" className="scroll-mt-20 pt-12 sm:pt-16">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="font-display text-2xl leading-tight tracking-tight text-foreground sm:text-3xl">
                Run locally or sync with Web
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                We stripped the manual click-through tracker down to a pure agent-first core (MCP
                and Skills). Keep your wallet privately in{' '}
                <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                  ledger.json
                </code>{' '}
                v2.0, or sync with the quiet Web ledger for email expiration alerts and household
                oversight.
              </p>
            </div>
          </div>

          {/* Hairline two-column comparison (no SaaS icon-card grid) */}
          <div className="mt-6 grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-2">
            {/* Local Column */}
            <div className="flex flex-col justify-between bg-card p-6">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-3">
                  <h3 className="font-display text-xl font-semibold text-foreground">
                    Perks Reminder Local
                  </h3>
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    Apache-2.0
                  </span>
                </div>

                <ul className="mt-4 space-y-2.5 text-sm leading-6 text-muted-foreground">
                  <li className="flex items-start gap-2.5">
                    <span
                      className="tensegrity-node tensegrity-node-active mt-2"
                      aria-hidden="true"
                    />
                    <span>
                      Private{' '}
                      <code className="font-mono text-xs text-foreground">
                        ~/.perks-reminder/ledger.json
                      </code>{' '}
                      on disk with zero account required.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="tensegrity-node mt-2" aria-hidden="true" />
                    <span>
                      Full 14-tool stdio MCP server, CLI, and portable{' '}
                      <code className="font-mono text-xs text-foreground">SKILL.md</code> for
                      Claude, ChatGPT, Codex, Gemini CLI, OpenClaw, Muse, and any MCP/Skill-capable
                      agent.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="tensegrity-node mt-2" aria-hidden="true" />
                    <span>
                      Deterministic calendar, anniversary, and 48-month cycle math, statement
                      reconciliation, RFC 5545 <code className="font-mono text-xs text-foreground">.ics</code> export,
                      and ETag-cached{' '}
                      <code className="font-mono text-xs text-foreground">/catalog.json</code>{' '}
                      updates.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 border-t border-hairline pt-3.5 font-mono text-xs text-foreground">
                $ npx -y perks-reminder mcp
              </div>
            </div>

            {/* Web Column */}
            <div className="flex flex-col justify-between bg-card p-6">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-3">
                  <h3 className="font-display text-xl font-semibold text-foreground">
                    Perks Reminder Web
                  </h3>
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    AGPL-3.0-only
                  </span>
                </div>

                <ul className="mt-4 space-y-2.5 text-sm leading-6 text-muted-foreground">
                  <li className="flex items-start gap-2.5">
                    <span
                      className="tensegrity-node tensegrity-node-active mt-2"
                      aria-hidden="true"
                    />
                    <span>
                      Quiet secondary browser ledger with household{' '}
                      <code className="font-mono text-xs text-foreground">P1</code> /{' '}
                      <code className="font-mono text-xs text-foreground">P2</code> oversight and
                      automated email reminders before credit windows close.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="tensegrity-node mt-2" aria-hidden="true" />
                    <span>
                      Lossless bidirectional sync via{' '}
                      <code className="font-mono text-xs text-foreground">perks-reminder pull</code>{' '}
                      and{' '}
                      <code className="font-mono text-xs text-foreground">perks-reminder push</code>{' '}
                      over Bearer PAT.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="tensegrity-node mt-2" aria-hidden="true" />
                    <span>
                      Browser-approved sign-in or sign-up at{' '}
                      <code className="font-mono text-xs text-foreground">/auth/cli</code> with
                      instant token revocation at{' '}
                      <code className="font-mono text-xs text-foreground">/settings/agents</code>.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 border-t border-hairline pt-3.5 font-mono text-xs text-foreground">
                $ npx -y perks-reminder auth login
              </div>
            </div>
          </div>

          {/* 3-Row Structural Trust Boundary Spec */}
          <div className="mt-8 border-t border-b border-border divide-y divide-hairline">
            {TRUST_BOUNDARY_ROWS.map((row) => (
              <div
                key={row.title}
                className="grid grid-cols-1 gap-2 py-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,0.6fr)_minmax(0,1.6fr)] md:items-baseline md:gap-6"
              >
                <h3 className="text-sm font-semibold text-foreground">{row.title}</h3>
                <div className="font-mono text-[0.7rem] font-medium text-stamp-text">{row.spec}</div>
                <p className="text-sm leading-6 text-muted-foreground">{row.detail}</p>
              </div>
            ))}
          </div>

          {/* Quiet closing action strip */}
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Give your personal agent persistent perk memory in ten seconds—or open the quiet Web
              ledger.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a href="#handoff" className="tensegrity-btn-primary min-h-10 px-4">
                Copy agent prompt
              </a>
              <Link href="/auth/signin" className="tensegrity-btn-secondary min-h-10 px-4">
                Sign in
              </Link>
              <Link
                href="/auth/signup"
                className="inline-flex min-h-10 items-center px-1 text-sm font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-stamp"
              >
                Create Web account
              </Link>
              <a
                href="https://github.com/lifan-builds/perks-reminder"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center px-1 text-sm font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-stamp"
              >
                GitHub
              </a>
            </div>
          </div>
        </section>
      </HumanAgentToggleShell>
    </div>
  );
}
