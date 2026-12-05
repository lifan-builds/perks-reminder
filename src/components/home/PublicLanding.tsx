// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';
import {
  ArrowRightIcon,
  CalendarDaysIcon,
  CommandLineIcon,
  DocumentTextIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import SignedInHomeRefresh from '@/components/home/SignedInHomeRefresh';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
import { benefitUsageWays, predefinedCardsData } from '@perks-reminder/core';

const CARD_COUNT = predefinedCardsData.length;
const BENEFIT_COUNT = predefinedCardsData.reduce((sum, card) => sum + card.benefits.length, 0);
const USAGE_GUIDE_COUNT = benefitUsageWays.length;

export default function PublicLanding() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <SignedInHomeRefresh />

      <section className="border-b border-border pb-12">
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-semibold text-muted-foreground">
          Open source · Local &amp; Web for AI Agents
        </p>

        <h1 className="font-display mt-5 max-w-3xl text-4xl leading-tight tracking-tight text-foreground sm:text-5xl">
          The credit card benefits ledger built for AI agents and humans.
        </h1>

        <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
          Perks Reminder tracks recurring statement credits, reset windows, household P1/P2 wallets,
          and annual fee ROI across {CARD_COUNT} cards and {BENEFIT_COUNT} benefits — without bank
          logins. Run it locally with Claude Code, Codex, or Gemini CLI, or sync with Perks Reminder
          Web.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/auth/signup"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
          >
            Create account
            <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/auth/signin"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
          >
            Sign in
          </Link>
          <a
            href="https://github.com/lifan-builds/perks-reminder"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            View on GitHub
          </a>
        </div>

        <div className="mt-8">
          <AgentOnboardingCard />
        </div>

        <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-border/80 pt-6 sm:max-w-lg">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Supported cards</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{CARD_COUNT}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Tracked perks</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{BENEFIT_COUNT}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Usage guides</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{USAGE_GUIDE_COUNT}</dd>
          </div>
        </dl>
      </section>

      <section className="grid gap-6 py-12 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted/60 text-foreground">
            <CommandLineIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Perks Reminder Local</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Keep a portable <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">ledger.json</code> on
            your machine with zero account required. Connect any MCP-compatible coding or desktop
            agent to log credits, reconcile statements, and export calendar reminders.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted/60 text-foreground">
            <ShieldCheckIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Perks Reminder Web</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Cloud-synced ledger with automated email expiration reminders, household P1/P2
            filtering, and lossless JSON import/export so your data stays yours across Local and
            Web.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted/60 text-foreground">
            <DocumentTextIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Deterministic cycle math</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Handles calendar-month, quarterly, semi-annual, card-anniversary, and 48-month renewal
            windows automatically, with statement-credit matching and duplicate protection.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted/60 text-foreground">
            <CalendarDaysIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">No bank credentials</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Never link a bank login or Plaid token. Track perks directly in the web dashboard, via
            statement text or CSV/PDF, or through your preferred AI assistant.
          </p>
        </div>
      </section>
    </div>
  );
}
