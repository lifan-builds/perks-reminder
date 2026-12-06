// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import {
  ArrowPathIcon,
  CheckIcon,
  LockClosedIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import {
  benefitUsageWays,
  getDefaultCatalogIndex,
  inferBenefitUsageWaySlug,
  STATIC_CATALOG_UPDATED_AT,
} from '@perks-reminder/core';
import SignedInHomeRefresh from '@/components/home/SignedInHomeRefresh';
import WebMcpCatalogBridge from '@/components/home/WebMcpCatalogBridge';
import HumanAgentToggleShell from '@/components/home/HumanAgentToggleShell';
import HeroCopyButton from '@/components/home/HeroCopyButton';
import ConsumerWorkspacePreview from '@/components/home/ConsumerWorkspacePreview';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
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

const PRINCIPLES = [
  {
    icon: SparklesIcon,
    title: 'Never update a tracker by hand',
    description:
      'Manual credit-card trackers always fall out of date. Tell your AI what cards you have or paste a statement—it handles reminders, resets, and logging right in chat.',
  },
  {
    icon: LockClosedIcon,
    title: 'Zero bank logins, ever',
    description:
      'No Plaid and no handing bank passwords to third-party apps. Keep your perks privately in a local ledger.json file, or sync optionally with browser-approved tokens.',
  },
  {
    icon: ArrowPathIcon,
    title: '60% less app, 100% agent memory',
    description:
      'We deleted ~60% of the old manual UI so Perks Reminder works natively as memory and context (MCP + Skills) with exact cycle math and 1-click undo.',
  },
] as const;

export default function PublicLanding() {
  const onboardingMarkdown = readStaticOnboardingMarkdown();

  return (
    <div className="w-full pb-16">
      <SignedInHomeRefresh />
      <WebMcpCatalogBridge />

      <HumanAgentToggleShell onboardingMarkdown={onboardingMarkdown}>
        {/* Hero: Centered Notion + Apple editorial clarity */}
        <section className="pt-9 pb-14 sm:pt-12 sm:pb-20 lg:pt-14">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-display text-[2.5rem] leading-[1.06] font-bold tracking-[-0.035em] text-foreground sm:text-[3.375rem] lg:text-[3.75rem]">
              Your AI remembers every credit card perk.
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-muted-foreground sm:text-[1.1875rem]">
              Persistent benefit memory and context for Claude, ChatGPT, Codex, Gemini, OpenClaw,
              or Muse. No manual tracking. No bank logins.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <HeroCopyButton />
              <Link
                href="/auth/signin"
                className="btn-secondary h-11 px-5 text-[0.9375rem]"
              >
                Open Web dashboard
              </Link>
            </div>

            <p className="mt-4 text-xs text-muted-foreground sm:text-sm">
              Free &amp; open source ·{' '}
              <span className="tabular-nums">{CARD_COUNT} cards</span> ·{' '}
              <span className="tabular-nums">{BENEFIT_COUNT} statement credits</span> ·{' '}
              <span className="tabular-nums">{USAGE_GUIDE_COUNT} usage guides</span>
            </p>
          </div>

          {/* Interactive Notion/Apple Flat Workspace Preview */}
          <ConsumerWorkspacePreview />
        </section>

        {/* One-Paste Setup Section */}
        <section id="setup" className="scroll-mt-20 border-t border-border py-16 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-2xl leading-tight tracking-[-0.025em] text-foreground sm:text-4xl">
              Connect your AI in ten seconds
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Paste one prompt into any personal assistant. Cloud agents connect directly via Remote
              MCP OAuth; local harnesses attach the open-source MCP/CLI with optional browser-approved
              Web sync—never asking for your password.
            </p>
          </div>

          <div className="mx-auto mt-8 max-w-3xl">
            <AgentOnboardingCard showAuthActions />
          </div>
        </section>

        {/* Manifesto / Principles Section */}
        <section className="border-t border-border py-16 sm:py-24">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl leading-tight tracking-[-0.025em] text-foreground sm:text-4xl">
                Built as memory for your agent, not another app to maintain
              </h2>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Even as the original author, keeping a manual perks tracker updated felt like a
                chore—and linking bank credentials to a third-party app is never worth the risk.
                Perks Reminder now lives cleanly inside the assistant you already use every day.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3">
              {PRINCIPLES.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="space-y-3">
                    <span
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-foreground"
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="text-base font-semibold tracking-[-0.015em] text-foreground">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-6 text-muted-foreground">{item.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Local vs. Web Section */}
        <section id="modes" className="scroll-mt-20 border-t border-border py-16 sm:py-24">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl leading-tight tracking-[-0.025em] text-foreground sm:text-4xl">
                Private on your device, or synced with Web
              </h2>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Both share the exact same open-source core. Start locally in a plain JSON file with
                no account, or turn on Web sync whenever you want email reminders and a calm
                browser dashboard.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Local */}
              <div className="surface-subtle flex flex-col justify-between p-6 sm:p-8">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
                      Perks Reminder Local
                    </h3>
                    <span className="shrink-0 whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      Apache-2.0
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Everything stays on your machine in{' '}
                    <code className="rounded-md bg-card px-1.5 py-0.5 font-mono text-xs text-foreground border border-border">
                      ~/.perks-reminder/ledger.json
                    </code>
                    . Zero account required.
                  </p>

                  <ul className="mt-6 space-y-3 text-sm leading-6 text-foreground">
                    <li className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-visa" aria-hidden="true" />
                      <span>
                        Works with Claude, ChatGPT, Codex, Gemini CLI, OpenClaw, Muse, and any
                        MCP/Skill-capable assistant.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-visa" aria-hidden="true" />
                      <span>
                        Exact monthly, quarterly, anniversary, and 48-month cycle rules plus
                        statement matching and{' '}
                        <code className="font-mono text-xs">.ics</code> calendar exports.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-visa" aria-hidden="true" />
                      <span>
                        Full pre-image snapshots for instant 1-click undo after any bulk update.
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="mt-7 rounded-xl border border-border bg-card px-3.5 py-2.5 font-mono text-xs text-foreground">
                  npx -y perks-reminder mcp
                </div>
              </div>

              {/* Web */}
              <div className="surface-card flex flex-col justify-between p-6 sm:p-8">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
                      Perks Reminder Web
                    </h3>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      AGPL-3.0-only
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    An optional hosted sync layer and calm secondary browser dashboard for P1/P2
                    households.
                  </p>

                  <ul className="mt-6 space-y-3 text-sm leading-6 text-foreground">
                    <li className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                      <span>
                        Automated email reminders before monthly, quarterly, or annual credits
                        expire.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                      <span>
                        Lossless two-way sync via{' '}
                        <code className="font-mono text-xs">perks-reminder pull</code> and{' '}
                        <code className="font-mono text-xs">push</code>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                      <span>
                        Browser-approved sign-in or sign-up at{' '}
                        <code className="font-mono text-xs">/auth/cli</code> with 1-click token
                        revocation in Settings.
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="mt-7 rounded-xl bg-secondary px-3.5 py-2.5 font-mono text-xs text-foreground">
                  npx -y perks-reminder auth login
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Supported Cards + 14 Tools under the hood */}
        <ToolContractSection
          catalogCards={STATIC_CATALOG_PREVIEW}
          cardCount={CARD_COUNT}
          benefitCount={BENEFIT_COUNT}
          usageGuideCount={USAGE_GUIDE_COUNT}
          catalogVersion={STATIC_CATALOG_UPDATED_AT}
        />

        {/* Calm Apple/Notion Closing Banner */}
        <section className="mx-auto max-w-5xl pt-4">
          <div className="surface-subtle px-6 py-12 text-center sm:px-12 sm:py-16">
            <h2 className="font-display text-2xl leading-tight tracking-[-0.025em] text-foreground sm:text-3xl">
              Stop leaving statement credits on the table.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-base leading-7 text-muted-foreground">
              Free forever, open source, and ready for your personal AI assistant in ten seconds.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <HeroCopyButton />
              <Link href="/auth/signin" className="btn-secondary h-11 px-5 text-[0.9375rem]">
                Sign in
              </Link>
              <a
                href="https://github.com/lifan-builds/perks-reminder"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                View on GitHub
              </a>
            </div>
          </div>
        </section>
      </HumanAgentToggleShell>
    </div>
  );
}
