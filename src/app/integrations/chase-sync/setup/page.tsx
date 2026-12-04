// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowTopRightOnSquareIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import {
  AMEX_READER_SETUP_PATH,
  AMEX_READER_SUPPORT_URL,
  CHASE_READER_SETUP_PATH,
} from "@/lib/amex-benefit-reader/public-links";
import { AMEX_CHROME_WEB_STORE_URL } from "@/lib/amex-reader-suggestion";

export const metadata: Metadata = {
  title: "Set up the Chase & Amex benefit reader",
  description:
    "Install the Perks Reminder Chrome Extension (v2.0) to inspect Chase recurring card credits, Chase Offers, and Amex benefits locally before syncing.",
  alternates: {
    canonical: CHASE_READER_SETUP_PATH,
  },
};

const setupSteps = [
  {
    title: "Add the Chrome Extension (v2.0)",
    description:
      "Install Perks Reminder — AMEX & Chase Benefit Reader from the Chrome Web Store. One extension covers both Chase and American Express.",
  },
  {
    title: "Open Chase while signed in",
    description:
      "Visit your Chase card benefits or Chase Offers dashboard in the same browser session. The reader inspects visible DOM and same-origin session state without ever asking for your password or MFA code.",
  },
  {
    title: "Inspect local credits and offers",
    description:
      "Open the local reader drawer to review Sapphire Reserve, Sapphire Preferred, Ritz-Carlton, Freedom 5% quarterly categories, Ink, United, and Southwest credits alongside Chase Offers.",
  },
  {
    title: "Preview before confirming sync",
    description:
      "Choose Sync to Perks Reminder to preview matched benefits in a separate tab. Destination Chase cards must match the exact four ending digits shown by Chase before any update can be proposed.",
  },
];

export default function ChaseReaderSetupPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm shadow-black/[0.04]">
        <div className="border-b border-border bg-muted/35 px-6 py-8 sm:px-10 sm:py-10">
          <h1 className="font-display max-w-3xl text-4xl leading-tight text-foreground sm:text-5xl">
            Set up the Perks Reminder Chase &amp; Amex benefit reader
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1">
              <ShieldCheckIcon className="h-4 w-4" aria-hidden="true" />
              Read-only browser setup
            </span>
            <span className="rounded-full border border-border bg-background px-3 py-1">
              Chrome Extension v2.0
            </span>
          </div>
          <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg">
            Read normalized recurring statement credits and Chase Offers from your
            already signed-in Chase session—alongside American Express benefits—with
            zero credential storage. Observations stay in your browser until you
            explicitly preview and confirm a handoff to Perks Reminder.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <a
              href={AMEX_CHROME_WEB_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-ring/30 focus:ring-offset-2 focus:ring-offset-background"
            >
              Add to Chrome
              <ArrowTopRightOnSquareIcon className="ml-2 h-4 w-4" aria-hidden="true" />
            </a>
            <Link
              href={AMEX_READER_SETUP_PATH}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/30 focus:ring-offset-2 focus:ring-offset-background"
            >
              Amex &amp; Greasy Fork setup
            </Link>
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/30 focus:ring-offset-2 focus:ring-offset-background"
            >
              Read the privacy policy
            </Link>
          </div>
        </div>

        <div className="grid gap-10 px-6 py-8 sm:px-10 sm:py-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              Four steps to your first Chase scan
            </h2>
            <ol className="mt-6 space-y-6">
              {setupSteps.map((step, index) => (
                <li key={step.title} className="flex gap-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold text-foreground">{step.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside className="space-y-4" aria-label="Reader safety notes">
            <div className="rounded-xl border border-border bg-muted/30 p-5">
              <div className="flex items-start gap-3">
                <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h2 className="font-semibold text-foreground">What stays local</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    The reader stores normalized credit progress, Chase Offers, and a
                    local card fingerprint on this device. It never stores raw Chase
                    responses, full card numbers, passwords, cookies, MFA codes, or
                    session tokens.
                  </p>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="flex items-start gap-3">
                <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <div>
                  <h2 className="font-semibold text-amber-950 dark:text-amber-100">
                    Recurring credits sync; Chase Offers stay local
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-amber-900 dark:text-amber-200">
                    Recurring catalog benefits (such as Sapphire travel, dining, The
                    Edit, DoorDash, Apple TV+, Ritz-Carlton airline credits, and Freedom
                    5% quarterly trackers) preview and sync to matching Perks Reminder
                    cards. Merchant-specific Chase Offers remain browsable inside the
                    local browser reader.
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </div>

        <div className="border-t border-border px-6 py-6 sm:px-10">
          <p className="text-sm leading-6 text-muted-foreground">
            Need help with installation or a scan? Visit{" "}
            <a
              href={AMEX_READER_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              reader support
            </a>
            . Perks Reminder is independent and is not affiliated with or endorsed
            by JPMorgan Chase &amp; Co. or American Express.
          </p>
        </div>
      </section>
    </div>
  );
}
